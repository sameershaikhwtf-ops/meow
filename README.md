# Telegram AI Voice Chat Panel

A starter project for a Telegram voice-chat dashboard with:
- Telegram account selection UI
- Join voice chat by public username or numeric chat ID
- Upload and validate MP3/WAV/M4A reference samples
- Microphone ON/OFF and STOP controls
- A WebSocket audio-chunk transport layer for a separately hosted neural voice-conversion service

## Important: what is and isn't wired up

The dashboard and upload/microphone controls are implemented. The backend exposes real API routes and a streaming WebSocket bridge, but **Telegram voice-chat transmission and neural voice conversion require credentials and compatible services**. This project does not fake either capability and does not play the uploaded sample as chat audio.

To complete live operation, configure:
1. A Telegram MTProto client/session and a PyTgCalls-compatible voice-chat adapter.
2. A neural voice-conversion service that accepts streaming PCM chunks and a reference voice profile, and returns converted PCM chunks.
3. A Telegram audio-output adapter that sends only converted chunks to the selected voice chat.

Only use a reference voice that you own or have explicit permission to use. Tell listeners when an AI-converted voice is being used; don't use it to mislead people about who is speaking.

## Run (one command)

### Docker / VM (recommended)
```bash
docker compose up -d --build
```
Panel opens at http://<VM-IP>:8080 — frontend build and backend both handled automatically.

### Without Docker
```bash
# Linux/VM
bash start.sh
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File start.ps1
```

### Manual (backend only)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173.

The frontend expects the backend at `http://localhost:8000`. Set `VITE_API_BASE` if needed.

## Telegram setup

Create a Telegram application at https://my.telegram.org and put the API ID/hash in `backend/.env`.
Do not share your API hash, bot token, phone login code, 2FA password, or `.session` files.
This starter intentionally does not accept credentials in the browser. Add a secure server-side login/session manager before production use.

## Voice conversion service contract

Set `VOICE_CONVERSION_WS_URL` to a trusted service implementing a WebSocket protocol:
- First JSON message: `{"type":"start","profile_id":"...","sample_rate":48000,"format":"pcm_s16le"}`
- Then binary messages: microphone PCM chunks (`pcm_s16le`, mono, 48 kHz)
- Service replies with binary converted PCM chunks
- Send `{"type":"stop"}` to finish

The backend bridge forwards binary chunks and JSON control messages. The conversion provider must support streaming voice conversion (not TTS or sample playback).

## Production checklist
- Use HTTPS/WSS.
- Add authentication, per-user authorization, rate limits, audit logs, and encrypted session storage.
- Add explicit reference-voice consent verification.
- Add audio buffering/jitter handling and backpressure.
- Ensure raw microphone audio is never routed to Telegram while AI mode is on.
- Test with varied phrases, languages, accents, pauses, and longer sessions.


## Important integration boundary

This project intentionally fails closed: it will not claim that a Telegram account joined
or that converted audio was transmitted when no real adapters are configured. The
`backend/app/telegram_adapter.py` file is the integration point for a server-side
MTProto/PyTgCalls publisher. The voice provider must enroll the uploaded reference
sample into a speaker profile and accept/return streaming PCM chunks. The current
starter stores the reference sample but does not itself extract a voice identity.
Do not expose Telegram credentials or provider secrets in frontend code.
