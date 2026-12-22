import { deadline, expireClock } from './game.mjs';
import { DurableObject } from 'cloudflare:workers';
import { alphabet, createRoom, join, seat, command, snapshot } from './room.mjs';

const bytes = new TextEncoder();
const hex = data => Array.from(new Uint8Array(data), x => x.toString(16).padStart(2,'0')).join('');
const fromHex = str => new Uint8Array(str.match(/../g).map(x => parseInt(x, 16)));
const protocols = {'Sec-WebSocket-Protocol':'chess'};
const BETA_COOKIE = 'wc_beta';
const BETA_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function securityHeaders(extra = {}) {
  return {
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    ...extra,
  };
}

function reject(reason) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({fatal:reason}));
  server.close(4003,'Denied');
  return new Response(null,{status:101, webSocket:client, headers:protocols});
}

function allowedOrigins(env) {
  return (env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
}

function parseCookie(header, name) {
  if (!header) return '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return '';
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey('raw', bytes.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);
}

async function verifyBetaCookie(request, env, now = Date.now()) {
  if (!env.BETA_CODE) return true;
  if (!env.GUEST_SECRET || env.GUEST_SECRET.length < 32) return false;
  const raw = parseCookie(request.headers.get('Cookie'), BETA_COOKIE);
  const match = /^(\d{13})\.([0-9a-f]{64})$/.exec(raw);
  if (!match) return false;
  const [, expStr, sigHex] = match;
  if (Number(expStr) <= now) return false;
  const key = await importHmacKey(env.GUEST_SECRET + ':beta:' + env.BETA_CODE);
  return crypto.subtle.verify('HMAC', key, fromHex(sigHex), bytes.encode('beta:' + expStr));
}

async function issueBetaCookie(env, isHttps, now = Date.now()) {
  const expStr = String(now + BETA_TTL_MS);
  const key = await importHmacKey(env.GUEST_SECRET + ':beta:' + env.BETA_CODE);
  const sig = hex(await crypto.subtle.sign('HMAC', key, bytes.encode('beta:' + expStr)));
  const secure = isHttps ? '; Secure' : '';
  return `${BETA_COOKIE}=${expStr}.${sig}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=${Math.floor(BETA_TTL_MS / 1000)}`;
}

async function verifyBetaCode(candidate, env) {
  if (typeof candidate !== 'string' || !candidate || !env.BETA_CODE || !env.GUEST_SECRET) return false;
  const key = await importHmacKey(env.GUEST_SECRET + ':gate');
  const expectedSig = await crypto.subtle.sign('HMAC', key, bytes.encode(env.BETA_CODE));
  return crypto.subtle.verify('HMAC', key, expectedSig, bytes.encode(candidate.trim()));
}

function betaGateHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="robots" content="noindex,nofollow" />
<title>Wizard's Chess 3D — Private Beta</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:radial-gradient(circle at 50% 25%,#1a1f2e 0%,#090c14 70%);color:#e8dfd0;font-family:Georgia,"Times New Roman",serif}
  main{width:100%;max-width:400px;background:rgba(12,16,26,.92);border:1px solid rgba(212,168,75,.38);padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,.6)}
  h1{margin:0 0 8px;font-size:22px;letter-spacing:.06em;text-transform:uppercase;color:#e2b656;font-weight:600}
  p{margin:0 0 18px;font-size:14px;line-height:1.5;color:#b8b1a3;font-family:system-ui,-apple-system,sans-serif}
  label{display:block;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#9ea6b6;margin-bottom:6px;font-family:system-ui,-apple-system,sans-serif}
  input{width:100%;padding:11px 12px;font-size:15px;color:#f5efe4;background:#0c101a;border:1px solid rgba(212,168,75,.35);outline:none;font-family:ui-monospace,Consolas,monospace}
  input:focus{border-color:#e2b656}
  button{margin-top:14px;width:100%;padding:11px 14px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#120e08;background:#e2b656;border:0;font-weight:600;cursor:pointer;font-family:system-ui,-apple-system,sans-serif}
  button:hover{background:#f0c96f}
  button:disabled{opacity:.6;cursor:wait}
  #msg{min-height:18px;margin-top:12px;font-size:13px;color:#ff9b8f;font-family:system-ui,-apple-system,sans-serif}
</style>
</head>
<body>
<main>
  <h1>Private Beta</h1>
  <p>Wizard's Chess 3D is currently invite-only. Enter your beta access code to enter the cathedral. Your invitation link will be preserved.</p>
  <form id="f">
    <label for="c">Access Code</label>
    <input id="c" type="password" autocomplete="current-password" placeholder="Enter beta code" required autofocus />
    <button id="b" type="submit">Enter Cathedral</button>
    <div id="msg" role="alert"></div>
  </form>
</main>
<script>
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = document.getElementById('b');
  const m = document.getElementById('msg');
  b.disabled = true;
  m.textContent = '';
  try {
    const res = await fetch('/beta-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: document.getElementById('c').value })
    });
    if (res.ok) { location.reload(); return; }
    m.textContent = res.status === 429 ? 'Too many attempts. Wait a moment.' : 'Invalid access code.';
  } catch {
    m.textContent = 'Connection error. Please try again.';
  }
  b.disabled = false;
});
</script>
</body>
</html>`;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const ip = request.headers.get('CF-Connecting-IP') || 'dev';

    if (url.pathname === '/robots.txt') {
      return new Response('User-agent: *\nDisallow: /\n', {
        headers: securityHeaders({'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=3600'}),
      });
    }

    const origins = allowedOrigins(env);
    const origin = request.headers.get('Origin');
    const isApiRoute =
      url.pathname === '/guest' ||
      url.pathname === '/create' ||
      url.pathname === '/beta-login' ||
      url.pathname === '/beta-logout' ||
      request.headers.get('Upgrade')?.toLowerCase() === 'websocket';

    if (isApiRoute) {
      const originAllowed = Boolean(origin && origins.includes(origin));
      if (request.method === 'OPTIONS') {
        if (!originAllowed) return new Response(null, {status:403, headers:securityHeaders()});
        return new Response(null, {
          status: 204,
          headers: securityHeaders({
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Access-Control-Allow-Credentials': 'true',
            'Vary': 'Origin',
          }),
        });
      }
      if (!originAllowed) return new Response(null, {status:403, headers:securityHeaders()});
      if (!env.GUEST_SECRET || env.GUEST_SECRET.length < 32) return new Response(null, {status:503, headers:securityHeaders()});

      if (url.pathname === '/beta-login' && request.method === 'POST') {
        if (!(await env.CONNECTIONS.limit({key: ip + ':beta'})).success) {
          return new Response(JSON.stringify({error:'Too many requests'}), {status:429, headers:securityHeaders({'Content-Type':'application/json','Cache-Control':'no-store'})});
        }
        if (!env.BETA_CODE) {
          return new Response(JSON.stringify({ok:true}), {headers:securityHeaders({'Content-Type':'application/json','Cache-Control':'no-store'})});
        }
        let body;
        try { body = await request.json(); } catch { body = null; }
        const ok = await verifyBetaCode(body?.code, env);
        if (!ok) {
          return new Response(JSON.stringify({error:'Invalid code'}), {status:401, headers:securityHeaders({'Content-Type':'application/json','Cache-Control':'no-store'})});
        }
        const cookie = await issueBetaCookie(env, url.protocol === 'https:');
        return new Response(JSON.stringify({ok:true}), {
          headers: securityHeaders({
            'Content-Type': 'application/json',
            'Set-Cookie': cookie,
            'Cache-Control': 'no-store',
          }),
        });
      }

      if (url.pathname === '/beta-logout' && request.method === 'POST') {
        const secure = url.protocol === 'https:' ? '; Secure' : '';
        return new Response(JSON.stringify({ok:true}), {
          headers: securityHeaders({
            'Content-Type': 'application/json',
            'Set-Cookie': `${BETA_COOKIE}=; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=0`,
            'Cache-Control': 'no-store',
          }),
        });
      }

      if (!(await env.CONNECTIONS.limit({key:ip})).success) return new Response(null,{status:429, headers:securityHeaders()});

      const betaOk = await verifyBetaCookie(request, env);
      const corsHeaders = {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
        'Vary': 'Origin',
        'Cache-Control': 'no-store',
      };

      if (url.pathname === '/guest' && request.method === 'POST') {
        if (!betaOk) return new Response('Private beta access required.', {status:403, headers:securityHeaders(corsHeaders)});
        const key = await importHmacKey(env.GUEST_SECRET);
        const id = crypto.randomUUID();
        const signature = await crypto.subtle.sign('HMAC', key, bytes.encode(id));
        return new Response(id+'.'+hex(signature), {headers:securityHeaders(corsHeaders)});
      }

      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null,{status:404, headers:securityHeaders()});
      if (!betaOk) return reject('Private beta access required.');
      const key = await importHmacKey(env.GUEST_SECRET);
      const [protocol, token=''] = (request.headers.get('Sec-WebSocket-Protocol') || '').split(/,\s*/);
      const [id,sig] = token.split('.');
      if (protocol !== 'chess' || !/^[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(token) ||
          !await crypto.subtle.verify('HMAC',key,fromHex(sig),bytes.encode(id)))
        return reject('Guest session invalid.');
      const creating = url.pathname === '/create';
      const code = creating ? Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>alphabet[x%32]).join('') : url.pathname.slice(1);
      if (!/^[A-HJ-NP-Z2-9]{12}$/.test(code)) return reject('Invalid room code.');
      // Only verified identity and public settings cross the object boundary.
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(url,{headers:{Upgrade:'websocket','Sec-WebSocket-Protocol':'chess','Player':id,'Room':code}});
    }

    // Static assets (when deployed with Workers Static Assets binding)
    if (!env.ASSETS) return new Response(null, {status:404, headers:securityHeaders()});

    if (env.BETA_CODE && !(await verifyBetaCookie(request, env))) {
      const accept = request.headers.get('Accept') || '';
      const wantsHtml = accept.includes('text/html') || url.pathname === '/' || url.pathname === '/index.html';
      if (wantsHtml) {
        return new Response(betaGateHtml(), {
          status: 401,
          headers: securityHeaders({'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}),
        });
      }
      return new Response('Private beta access required.', {
        status: 401,
        headers: securityHeaders({'Cache-Control':'no-store'}),
      });
    }

    // The optional model exceeds the single static asset limit. Keep both
    // reads behind the same beta gate and stream without buffering in JS.
    if (url.pathname === '/voice/india04.tar.gz' && request.method === 'GET') {
      const parts = await Promise.all([0, 1].map(i =>
        env.ASSETS.fetch(new URL('/voice/india04-' + i + '.bin', url).href)));
      if (parts.some(p => !p.ok || !p.body || p.headers.get('content-type')?.includes('text/html'))) {
        return new Response(null, {status: 503});
      }
      const { readable, writable } = new TransformStream();
      ctx.waitUntil(parts[0].body.pipeTo(writable, {preventClose: true})
        .then(() => parts[1].body.pipeTo(writable)).catch(e => writable.abort(e)));
      return new Response(readable, {headers: securityHeaders({
        'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=31536000, immutable',
      })});
    }
    const assetRes = await env.ASSETS.fetch(request);
    const headers = new Headers(assetRes.headers);
    for (const [k, v] of Object.entries(securityHeaders())) headers.set(k, v);
    return new Response(assetRes.body, {status:assetRes.status, statusText:assetRes.statusText, headers});
  }
};

export class Room extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    ctx.blockConcurrencyWhile(async () => { this.room = await ctx.storage.get('room'); });
  }

  sockets() {
    return this.ctx.getWebSockets().filter(ws=>ws.readyState === 1 && this.side(ws));
  }

  side(ws) {
    return this.room && seat(this.room, ws.deserializeAttachment()?.id);
  }

  fetch(request) {
    const url = new URL(request.url);
    const now = Date.now(), id = request.headers.get('Player');
    try {
      if (url.pathname === '/create') {
        if (this.room) return reject('Please create another room.');
        this.room = createRoom(request.headers.get('Room'),id,Object.fromEntries(url.searchParams),now);
      }
      join(this.room,id,now);
      expireClock(this.room,now);
    } catch (e) { return reject(e.message); }
    for (const old of this.sockets()) {
      if (old.deserializeAttachment().id === id) {
        old.serializeAttachment(null);
        try { old.close(4001,'Opened elsewhere'); } catch {}
      }
    }
    const [client,server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({id});
    this.save();
    return new Response(null,{status:101, webSocket:client, headers:protocols});
  }

  save() {
    this.ctx.storage.put('room',this.room);
    this.ctx.storage.setAlarm(deadline(this.room));
    this.broadcast();
  }

  broadcast() {
    const sockets = this.sockets(), connected = sockets.map(ws=>this.side(ws));
    for (const ws of sockets) {
      try { ws.send(JSON.stringify(snapshot(this.room,this.side(ws),connected,Date.now()))); } catch {}
    }
  }

  webSocketMessage(ws,data) {
    const side = this.side(ws);
    if (!side || typeof data !== 'string' || data.length > 512) {
      try { ws.close(4003,'Rejected'); } catch {}
      return;
    }
    const now = Date.now();
    if (this.room.expires <= now) return this.alarm();
    if (expireClock(this.room,now)) return this.save();
    const client = ws.deserializeAttachment();
    if (!client.window || now-client.window > 10000) {
      client.window = now;
      client.count = 0;
    }
    if (++client.count > 40) {
      try { ws.close(4003,'Too many requests'); } catch {}
      return;
    }
    ws.serializeAttachment(client);
    if (data === 'ping') {
      try { ws.send(JSON.stringify({pong:now})); } catch {}
      return;
    }
    let msg;
    try { msg = JSON.parse(data); } catch {
      try { ws.close(4003,'Invalid message'); } catch {}
      return;
    }
    if (!msg || typeof msg !== 'object') {
      try { ws.close(4003,'Invalid message'); } catch {}
      return;
    }
    if (msg.type === 'loaded' && this.room.phase !== 'loading') return;
    try {
      command(this.room,side,msg,now,this.sockets().map(s=>this.side(s)));
    } catch (e) {
      try { ws.send(JSON.stringify({error:e.message})); } catch {}
      return;
    }
    if (!this.side(ws)) {
      try { ws.close(1000,'Left room'); } catch {}
    }
    this.save();
  }

  webSocketClose(ws) {
    try { ws.close(1000,'Disconnected'); } catch {}
    this.broadcast();
  }

  webSocketError(ws) { this.webSocketClose(ws); }

  async alarm() {
    if (this.room && expireClock(this.room,Date.now())) return this.save();
    if (this.room && this.room.expires > Date.now()) return this.ctx.storage.setAlarm(deadline(this.room));
    for (const ws of this.sockets()) {
      try { ws.close(4004,'Room expired'); } catch {}
    }
    this.room = null;
    await this.ctx.storage.deleteAll();
  }
}
