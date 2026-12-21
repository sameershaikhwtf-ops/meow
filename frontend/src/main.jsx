import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, AudioLines, Bot, Check, CircleStop, Headphones, Mic, MicOff, PhoneCall, Plus, Radio, ShieldCheck, Upload, Users, Wifi, X } from 'lucide-react';
import './style.css';

// Default to same-origin: the FastAPI backend serves the built panel.
const API = import.meta.env.VITE_API_BASE || (import.meta.env.PROD ? '' : 'http://localhost:8000');

function App() {
  const [accounts, setAccounts] = useState([]);
  const [selected, setSelected] = useState([]);
  const [chat, setChat] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileStatus, setProfileStatus] = useState('No reference voice uploaded');
  const [micOn, setMicOn] = useState(false);
  const [aiOn, setAiOn] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [notice, setNotice] = useState('Backend connection not checked yet');
  const [busy, setBusy] = useState(false);
  const streamRef = useRef(null);
  const wsRef = useRef(null);

  useEffect(() => {
    fetch(`${API}/api/accounts`).then(r => r.json()).then(d => setAccounts(d.accounts || []))
      .catch(() => setNotice('Backend unavailable — start the FastAPI server.'));
    return () => {
      stopMic();
    };
  }, []);

  const toggleAccount = id => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const stopMic = () => {
    if (wsRef.current) { try { wsRef.current.send(JSON.stringify({type:'stop'})); wsRef.current.close(); } catch {} wsRef.current = null; }
    if (streamRef.current) { if (streamRef.current._cleanup) streamRef.current._cleanup(); streamRef.current.getTracks().forEach(t => t.stop()); }
    streamRef.current = null;
    setMicOn(false); setAiOn(false); setProcessing(false);
  };

  async function uploadSample(e) {
    const file = e.target.files?.[0]; if (!file) return;
    const allowed = ['audio/mpeg','audio/wav','audio/x-wav','audio/mp4','audio/x-m4a'];
    const extOK = /\.(mp3|wav|m4a)$/i.test(file.name);
    if (!extOK && !allowed.includes(file.type)) { setNotice('Please choose an MP3, WAV or M4A audio file.'); return; }
    if (file.size > 25 * 1024 * 1024) { setNotice('Sample must be 25 MB or smaller.'); return; }
    const fd = new FormData(); fd.append('file', file);
    setProfileStatus('Uploading and analyzing…'); setBusy(true);
    try {
      const r = await fetch(`${API}/api/voice-profile`, {method:'POST', body:fd});
      const d = await r.json(); if (!r.ok) throw new Error(d.detail || 'Upload failed');
      setProfile(d); setProfileStatus(d.status || 'Uploaded');
      setNotice(d.message || 'Reference sample uploaded.'); 
    } catch(err) { setProfileStatus('Not ready'); setNotice(err.message); }
    finally { setBusy(false); e.target.value = ''; }
  }

  async function joinChat() {
    if (!chat.trim() || selected.length === 0) { setNotice('Enter a chat username/ID and select at least one account.'); return; }
    setBusy(true);
    try {
      const r = await fetch(`${API}/api/voice-chat/join`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat:chat.trim(),account_ids:selected})});
      const d = await r.json(); if (!r.ok) throw new Error(d.detail || 'Could not join');
      setNotice(d.message || 'Join request submitted.');
    } catch(err) { setNotice(err.message); }
    finally { setBusy(false); }
  }

  async function startMic() {
    if (!profile?.profile_id) { setNotice('Upload a reference voice and wait for its profile before enabling AI Voice.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1, echoCancellation:true, noiseSuppression:true, autoGainControl:true}});
      streamRef.current = stream;
      const wsURL = API.replace(/^http/,'ws') + `/ws/voice?profile_id=${encodeURIComponent(profile.profile_id)}`;
      const ws = new WebSocket(wsURL); ws.binaryType = 'arraybuffer'; wsRef.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({type:'start',sample_rate:48000,format:'pcm_s16le'}));
        setMicOn(true); setAiOn(true); setProcessing(true);
        setNotice('Microphone is live. Audio is being sent to the configured conversion bridge.');
      };
      ws.onerror = () => setNotice('Voice conversion WebSocket failed. Check backend and conversion service.');
      ws.onclose = () => { setMicOn(false); setAiOn(false); setProcessing(false); };
      // Capture/encode PCM in the browser. AudioWorklet is used to avoid sending a prerecorded loop.
      await new Promise((resolve,reject) => { ws.onopen = resolve; ws.onerror = reject; });
      const ctx = new AudioContext({sampleRate:48000});
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096,1,1);
      const mute = ctx.createGain(); mute.gain.value = 0;
      source.connect(processor); processor.connect(mute); mute.connect(ctx.destination);
      processor.onaudioprocess = ev => {
        if (ws.readyState !== WebSocket.OPEN || !aiOnRef.current) return;
        const input = ev.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(input.length);
        for (let i=0;i<input.length;i++) pcm[i] = Math.max(-1,Math.min(1,input[i])) * 32767;
        ws.send(pcm.buffer);
      };
      streamRef.current._cleanup = () => { processor.disconnect(); source.disconnect(); mute.disconnect(); ctx.close(); };
    } catch(err) { stopMic(); setNotice(`Microphone could not start: ${err.message}`); }
  }
  const aiOnRef = useRef(false);
  useEffect(() => { aiOnRef.current = aiOn; }, [aiOn]);

  const turnOff = () => stopMic();
  const stopAll = () => stopMic();

  return <div className="shell">
    <header className="top"><div className="brand"><div className="brandIcon"><AudioLines size={22}/></div><div><b>Voice Studio</b><small>Telegram · AI Voice Panel</small></div></div><div className="topRight"><span className="secure"><ShieldCheck size={15}/> Private session</span><div className="avatar">M</div></div></header>
    <main>
      <section className="hero"><div><div className="eyebrow">REAL-TIME VOICE WORKSPACE</div><h1>Telegram Voice Chat</h1><p>Manage accounts, join a voice chat and configure live AI voice conversion.</p></div><div className="heroIcon"><Radio size={34}/><span className="pulse"/></div></section>
      <div className="grid">
        <section className="panel accounts">
          <div className="panelHead"><div><h2><Users size={18}/> Accounts</h2><small>{selected.length} selected · {accounts.length} available</small></div><div className="actions"><button className="textBtn" onClick={()=>setSelected(accounts.map(a=>a.id))}>Select all</button><button className="textBtn" onClick={()=>setSelected([])}>Clear</button></div></div>
          {accounts.length ? accounts.map(a=><label className="account" key={a.id}><input type="checkbox" checked={selected.includes(a.id)} onChange={()=>toggleAccount(a.id)}/><div className="accountAvatar">{(a.label||'A')[0]}</div><div className="accountInfo"><b>{a.label}</b><small>{a.detail || 'Telegram account'}</small></div><span className={`dot ${a.connected?'green':''}`}/></label>) : <div className="empty"><Users size={25}/><b>No Telegram accounts connected</b><span>Connect a server-side Telegram session to populate this list.</span></div>}
          <div className="joinBox"><label>CHAT USERNAME OR ID</label><div className="inputWrap"><span>@</span><input value={chat} onChange={e=>setChat(e.target.value)} placeholder="groupname or -1001234567890"/></div><button className="primary wide" disabled={busy} onClick={joinChat}><PhoneCall size={17}/> Join Voice Chat</button><small className="hint">Uses the selected Telegram account(s). Chat must already have an active voice chat.</small></div>
        </section>
        <section className="panel voice">
          <div className="panelHead"><div><h2><Bot size={18}/> AI Voice Conversion</h2><small>Live microphone → neural conversion</small></div><span className="tag">BETA</span></div>
          <div className="upload"><div className="uploadIcon"><Upload size={22}/></div><div className="uploadText"><b>Reference voice sample</b><small>MP3, WAV or M4A · Max 25 MB</small><strong>{profile?.filename || 'No sample selected'}</strong></div><label className="uploadBtn">{busy?'Working…':'Upload sample'}<input type="file" accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/mp4" onChange={uploadSample} disabled={busy}/></label></div>
          <div className="statusLine"><span className={`statusDot ${profile?.profile_id?'ok':''}`}/><div><b>Voice profile status</b><small>{profileStatus}</small></div></div>
          <div className="divider"/>
          <div className="micRow"><div className="micBadge">{micOn?<Mic size={22}/>:<MicOff size={22}/>}</div><div><b>Microphone</b><small>{micOn?'LIVE · capturing audio':'OFF · microphone inactive'}</small></div><span className={`liveTag ${micOn?'live':''}`}>{micOn?'LIVE':'OFF'}</span></div>
          <div className="micRow"><div className="micBadge ai"><Activity size={22}/></div><div><b>AI conversion</b><small>{processing?'Processing streaming audio chunks':'Waiting for AI Voice Mode'}</small></div><span className={`liveTag ${processing?'live':''}`}>{processing?'ACTIVE':'IDLE'}</span></div>
          <div className="controls"><button className={`toggle ${aiOn?'enabled':''}`} onClick={aiOn?turnOff:startMic} disabled={busy || (!aiOn && !profile?.profile_id)}><span className="toggleKnob"/>{aiOn?'AI VOICE ON':'AI VOICE OFF'}</button><button className="stop" onClick={stopAll}><CircleStop size={17}/> STOP</button></div>
          <p className="disclaimer">The uploaded file is a voice reference only. It is not replayed into the chat. Live conversion requires a compatible neural streaming service and Telegram audio bridge.</p>
        </section>
      </div>
      <section className="notice"><Wifi size={17}/><div><b>System status</b><span>{notice}</span></div></section>
      <footer>Use only voices you own or have permission to use. Clearly disclose AI voice conversion to chat participants.</footer>
    </main>
  </div>
}
createRoot(document.getElementById('root')).render(<App/>);
