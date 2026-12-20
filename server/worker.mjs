import { deadline, expireClock } from './game.mjs';
import { DurableObject } from 'cloudflare:workers';
import { alphabet, createRoom, join, seat, command, snapshot } from './room.mjs';

const bytes = new TextEncoder();
const hex = data => Array.from(new Uint8Array(data), x => x.toString(16).padStart(2,'0')).join('');
const protocols = {'Sec-WebSocket-Protocol':'chess'};
function reject(reason) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({fatal:reason}));
  server.close(4003,'Denied');
  return new Response(null,{status:101, webSocket:client, headers:protocols});
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!origin || !env.ORIGINS.split(',').includes(origin)) return new Response(null,{status:403});
    if (!env.GUEST_SECRET || env.GUEST_SECRET.length < 32) return new Response(null,{status:503});
    const ip = request.headers.get('CF-Connecting-IP') || 'dev';
    if (!(await env.CONNECTIONS.limit({key:ip})).success) return new Response(null,{status:429});
    const url = new URL(request.url);
    const key = await crypto.subtle.importKey('raw',bytes.encode(env.GUEST_SECRET),
      {name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
    if (url.pathname === '/guest' && request.method === 'POST') {
      const id = crypto.randomUUID();
      const signature = await crypto.subtle.sign('HMAC',key,bytes.encode(id));
      return new Response(id+'.'+hex(signature),{headers:{'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store'}});
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null,{status:404});
    const [protocol, token=''] = (request.headers.get('Sec-WebSocket-Protocol') || '').split(/,\s*/);
    const [id,sig] = token.split('.');
    if (protocol !== 'chess' || !/^[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(token) ||
        !await crypto.subtle.verify('HMAC',key,new Uint8Array(sig.match(/../g).map(x=>parseInt(x,16))),bytes.encode(id)))
      return reject('Guest session invalid.');
    const creating = url.pathname === '/create';
    const code = creating ? Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>alphabet[x%32]).join('') : url.pathname.slice(1);
    if (!/^[A-HJ-NP-Z2-9]{12}$/.test(code)) return reject('Invalid room code.');
    // Only verified identity and public settings cross the object boundary.
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
    return stub.fetch(url,{headers:{Upgrade:'websocket','Sec-WebSocket-Protocol':'chess','Player':id,'Room':code}});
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
        old.close(4001,'Opened elsewhere');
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
    for (const ws of sockets) ws.send(JSON.stringify(snapshot(this.room,this.side(ws),connected,Date.now())));
  }

  webSocketMessage(ws,data) {
    const side = this.side(ws);
    if (!side || typeof data !== 'string' || data.length > 512) return ws.close(4003,'Rejected');
    const now = Date.now();
    if (this.room.expires <= now) return this.alarm();
    if (expireClock(this.room,now)) return this.save();
    const client = ws.deserializeAttachment();
    if (!client.window || now-client.window > 10000) {
      client.window = now;
      client.count = 0;
    }
    if (++client.count > 40) return ws.close(4003,'Too many requests');
    ws.serializeAttachment(client);
    if (data === 'ping') return ws.send(JSON.stringify({pong:now}));
    let msg;
    try { msg = JSON.parse(data); } catch { return ws.close(4003,'Invalid message'); }
    if (!msg || typeof msg !== 'object') return ws.close(4003,'Invalid message');
    if (msg.type === 'loaded' && this.room.phase !== 'loading') return;
    try {
      command(this.room,side,msg,now,this.sockets().map(s=>this.side(s)));
    } catch (e) {
      ws.send(JSON.stringify({error:e.message}));
      return;
    }
    if (!this.side(ws)) ws.close(1000,'Left room');
    this.save();
  }

  webSocketClose(ws) {
    ws.close(1000,'Disconnected');
    this.broadcast();
  }

  webSocketError(ws) { this.webSocketClose(ws); }

  async alarm() {
    if (this.room && expireClock(this.room,Date.now())) return this.save();
    if (this.room && this.room.expires > Date.now()) return this.ctx.storage.setAlarm(deadline(this.room));
    for (const ws of this.sockets()) ws.close(4004,'Room expired');
    this.room = null;
    await this.ctx.storage.deleteAll();
  }
}
