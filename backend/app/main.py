import os, uuid, json, asyncio
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from dotenv import load_dotenv
from .telegram_adapter import TelegramVoiceAdapter

load_dotenv()
app = FastAPI(title="Telegram AI Voice Panel API")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
UPLOAD_DIR = Path("voice_samples"); UPLOAD_DIR.mkdir(exist_ok=True)
profiles, joined_chats = {}, {}
telegram = TelegramVoiceAdapter()

# Serve the built frontend (frontend/dist) from this app so / does not 404.
# Search several locations: env var override, source-relative, and CWD-relative
# (Docker/VM layouts where the repo is copied differently).
def _find_dist():
    candidates = []
    env_dir = os.getenv("FRONTEND_DIST_DIR", "").strip()
    if env_dir:
        candidates.append(Path(env_dir))
    here = Path(__file__).resolve()  # backend/app/main.py
    candidates += [here.parent.parent.parent / "frontend" / "dist",   # <repo>/frontend/dist
                   here.parent.parent / "frontend" / "dist",          # backend/../frontend/dist (copied layout)
                   here.parent.parent / "dist",                       # backend/dist (copied layout)
                   Path.cwd() / "frontend" / "dist",
                   Path.cwd() / "dist",
                   Path.cwd()]                                        # dist mounted at working dir
    for c in candidates:
        if (c / "index.html").is_file():
            return c.resolve()
    return None

DIST_DIR = _find_dist()

if DIST_DIR:
    # Serve hashed assets (js/css) from the built frontend.
    app.mount("/assets", StaticFiles(directory=DIST_DIR / "assets"), name="assets")

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(DIST_DIR / "index.html")

    # NOTE: the SPA catch-all is registered at the BOTTOM of this file (after
    # all /api routes) so it never shadows API endpoints like /api/health.
else:
    @app.get("/", include_in_schema=False)
    def index():
        return {"ok": True, "message": "Frontend build not found. Run: cd frontend && npm install && npm run build (or set FRONTEND_DIST_DIR to the built dist folder).", "docs": "/docs"}

@app.get("/api/health")
def health():
    return {"ok": True, "telegram_accounts": telegram.configured,
            "voice_conversion_provider": bool(os.getenv("VOICE_CONVERSION_WS_URL"))}

@app.get("/api/accounts")
def accounts():
    # Return only accounts from your secure Telegram session manager.
    return {"accounts": []}

@app.post("/api/voice-profile")
async def create_voice_profile(file: UploadFile = File(...)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".mp3", ".wav", ".m4a"}: raise HTTPException(400, "Only MP3, WAV and M4A are supported.")
    data = await file.read()
    if not data: raise HTTPException(400, "The uploaded file is empty.")
    if len(data) > 25 * 1024 * 1024: raise HTTPException(413, "Sample must be 25 MB or smaller.")
    profile_id = str(uuid.uuid4()); path = UPLOAD_DIR / f"{profile_id}{ext}"; path.write_bytes(data)
    profiles[profile_id] = {"filename": file.filename, "path": str(path)}
    return {"profile_id": profile_id, "filename": file.filename,
            "status": "Reference stored · AI profile provider required",
            "message": "The sample is stored as a reference and is never played into the voice chat. Configure a neural VC provider's enrollment endpoint to create its voice profile."}

@app.post("/api/voice-chat/join")
async def join_voice_chat(payload: dict):
    chat = str(payload.get("chat", "")).strip(); account_ids = payload.get("account_ids") or []
    if not chat or not account_ids: raise HTTPException(400, "Chat and at least one account are required.")
    raise HTTPException(501, "Telegram MTProto/PyTgCalls session adapter is not configured; no account has joined.")

@app.websocket("/ws/voice")
async def voice_stream(ws: WebSocket):
    await ws.accept()
    profile_id = ws.query_params.get("profile_id", "")
    if profile_id not in profiles:
        await ws.send_text(json.dumps({"type":"error","message":"Unknown voice profile"})); await ws.close(code=4404); return
    provider_url = os.getenv("VOICE_CONVERSION_WS_URL", "").strip()
    if not provider_url:
        await ws.send_text(json.dumps({"type":"error","message":"Neural voice-conversion provider is not configured. No raw audio will be transmitted."}))
        await ws.close(code=1011); return
    # Account/chat binding must be established by the authenticated join workflow.
    # The provider contract: start JSON, then PCM16 binary mic chunks; return converted PCM16.
    try:
        import websockets
        async with websockets.connect(provider_url, max_size=2**22) as provider:
            await provider.send(json.dumps({"type":"start","profile_id":profile_id,"sample_rate":48000,"format":"pcm_s16le"}))
            async def browser_to_provider():
                while True:
                    msg = await ws.receive()
                    if msg.get("type") == "websocket.disconnect": return
                    if msg.get("bytes") is not None: await provider.send(msg["bytes"])
                    elif msg.get("text"):
                        await provider.send(msg["text"])
                        if '"stop"' in msg["text"]: return
            async def provider_to_telegram():
                async for msg in provider:
                    if isinstance(msg, bytes):
                        # Fail closed: only converted provider output reaches this method.
                        await telegram.publish_converted_pcm([], "", msg, 48000)
                    else:
                        try: await ws.send_text(msg)
                        except Exception: return
            await asyncio.gather(browser_to_provider(), provider_to_telegram())
    except WebSocketDisconnect: pass
    except Exception as exc:
        try: await ws.send_text(json.dumps({"type":"error","message":str(exc)})); await ws.close(code=1011)
        except Exception: pass

# --- SPA catch-all: MUST stay after all /api routes so it never shadows them ---
if DIST_DIR:
    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        candidate = (DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(DIST_DIR)):
            return FileResponse(candidate)
        return FileResponse(DIST_DIR / "index.html")
