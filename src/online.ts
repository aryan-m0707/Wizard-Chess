import type { Environment } from './game/environments/arena';

type Side = 'w' | 'b';
type Player = {name:string; ready:boolean; connected:boolean};
export interface RoomState {
  code:string; round:number; phase:'lobby'|'loading'|'play'|'ended';
  players:Partial<Record<Side,Player>>; side:Side; clock:string; hall:Environment;
  moves:string[]; fen:string; ms:Record<Side,number>; since:number; start:number;
  turn:Side; base:number; inc:number; now:number; offer:Side|null;
  result:{reason:string; winner:Side|null; at:number}|null;
}
const el = (id:string) => document.getElementById(id)!;
const field = (id:string) => el(id) as HTMLInputElement;
const setting = (import.meta as ImportMeta & {env:{VITE_ROOM_SERVER?:string}}).env.VITE_ROOM_SERVER;
const endpoint = setting || (['localhost','127.0.0.1'].includes(globalThis.location?.hostname) ? 'http://127.0.0.1:8787' : (globalThis.location?.origin || ''));
// Storage restrictions must not prevent local chess from starting.
function guestStorage() {
  try {
    const store = window.localStorage;
    store.setItem('wizard.storage-check','1');
    store.removeItem('wizard.storage-check');
    return store;
  } catch { return undefined; }
}
const storage = typeof window === 'undefined' ? undefined : guestStorage();
const guestKey = 'wizard.guest.' + endpoint;
const roomKey = 'wizard.room.' + endpoint;
const nameKey = 'wizard.name';
const valid = /^[A-HJ-NP-Z2-9]{12}$/;
const invite = new URLSearchParams(globalThis.location?.hash.slice(1)).get('room');

export class Online {
  state?: RoomState;
  connected = false;
  pending = false;
  private anchor = 0;
  private socket?: WebSocket;
  private dialog = el('friends') as HTMLDialogElement;
  private retry = 0;
  private generation = 0;
  private timer = 0;
  private queue = Promise.resolve();
  private heartbeat = 0;
  private heard = 0;
  private latency = 0;
  private sent = 0;

  constructor(private sync:(r:RoomState)=>Promise<void>, private exit:()=>void, private onConnection?:(connected:boolean)=>void) {
    field('guest-name').value = storage?.getItem(nameKey) || '';
    el('friends-open').onclick = () => this.open();
    el('friends-close').onclick = () => this.closePanel();
    this.dialog.oncancel = e => {e.preventDefault(); this.closePanel();};
    el('room-create').onclick = () => {
      const params = new URLSearchParams({color:field('room-color').value,clock:field('room-clock').value,hall:field('room-hall').value});
      void this.connect('create?'+params);
    };
    el('room-join').onclick = () => {
      const code = field('room-code').value.toUpperCase().replace(/[\s-]/g,'');
      if (!valid.test(code)) return this.note('Enter a 12-character invitation code.');
      void this.connect(code);
    };
    el('room-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href.split('#')[0]+'#room='+this.state!.code);
        this.note('Invitation copied.');
      } catch { this.note('Share the room code shown above.'); }
    };
    el('guest-save').onclick = () => {
      if (this.saveName()) {
        this.note('');
        this.send({type:'name',name:field('guest-name').value.trim()});
      }
    };
    el('room-ready').onclick = () => this.send({type:'ready',ready:!this.me?.ready});
    el('room-status').onclick = () => this.open();
    el('room-draw').onclick = () => this.send({type:'draw'});
    el('room-resign').onclick = () => {
      if (confirm('Resign this game? Your opponent will win.')) this.send({type:'resign'});
    };
    el('room-leave').onclick = () => this.leave();
    window.addEventListener('online',()=>this.resume());
    window.addEventListener('pageshow',e=>{if(e.persisted) this.resume();});
    window.addEventListener('pagehide',()=>this.socket?.close());
    document.addEventListener('visibilitychange',()=>{if(!document.hidden) this.ping();});
  }

  init() {
    const saved = storage?.getItem(roomKey);
    if (invite && invite !== saved) {
      field('room-code').value = invite;
      this.open();
      if (saved) this.note('Joining replaces your saved room. Existing clocks continue.');
    } else if (saved && valid.test(saved)) {
      this.open();
      void this.connect(saved);
    }
  }

  get me() { return this.state?.players[this.state.side]; }
  get opponent() { return this.state?.players[this.state.side === 'w' ? 'b' : 'w']; }

  open() {
    if (!this.dialog.open) this.dialog.showModal();
    if (!endpoint) this.note('Online play requires a configured room server.');
    else if (!storage) this.note('Allow browser storage to keep your guest seat.');
    field('room-create').disabled = field('room-join').disabled = !endpoint || !storage;
    this.render();
  }

  private closePanel() {
    if (this.state?.phase === 'lobby' || this.state?.phase === 'loading') return this.leave();
    if (!this.state) this.stop();
    this.dialog.close();
  }

  private note(message:string) {
    el('room-note').textContent = message;
  }

  private saveName() {
    const name = field('guest-name').value.trim().normalize();
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{0,19}$/u.test(name)) {
      this.note('Enter a name starting with a letter or number.');
      field('guest-name').focus();
      return false;
    }
    storage?.setItem(nameKey,name);
    return true;
  }

  private async connect(path:string) {
    if (!endpoint || !storage) return;
    if (!this.state && !this.saveName()) return;
    this.stop();
    const gen = this.generation;
    this.note('Connecting…');
    try {
      let token = storage?.getItem(guestKey);
      if (!token) {
        const res = await fetch(endpoint+'/guest',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(9000)});
        if (res.status === 401 || res.status === 403) {
          this.failed('Private beta access expired. Reload to sign in again.');
          return;
        }
        if (!res.ok) throw Error();
        token = await res.text();
        if (gen !== this.generation) return;
        storage?.setItem(guestKey,token);
      }
      const ws = new WebSocket(endpoint.replace(/^http/,'ws')+'/'+path,['chess',token]);
      this.socket = ws;
      let loadedRound = -1;
      this.timer = window.setTimeout(()=>ws.close(),12000);
      ws.onmessage = e => {
        if (gen !== this.generation) return;
        this.heard = performance.now();
        clearTimeout(this.timer);
        const msg = JSON.parse(e.data);
        if (msg.fatal) {
          if (msg.fatal.includes('session')) storage?.removeItem(guestKey);
          this.failed(msg.fatal);
          return;
        }
        if (msg.pong) {
          // Ignore delayed heartbeats from a suspended tab.
          if (this.heard-this.sent > 3000) return;
          this.latency = (this.heard-this.sent)/2;
          if (this.state) this.anchor = this.heard-(msg.pong-this.state.now)-this.latency;
          return;
        }
        if (msg.error) {
          this.pending = false;
          this.note(msg.error);
          this.open();
          this.onConnection?.(this.connected);
          return;
        }
        const next:RoomState = msg;
        const prev = this.state;
        const first = !this.connected;
        if (first || next.moves.length !== prev?.moves.length || next.phase !== 'play') this.pending = false;
        this.state = next;
        this.anchor = this.heard-this.latency;
        this.retry = 0;
        this.connected = true;
        storage?.setItem(roomKey,next.code);
        if (first) {
          this.note('');
          this.ping();
          this.heartbeat = window.setInterval(()=>this.ping(),20000);
          if (!this.me?.name) this.send({type:'name',name:storage?.getItem(nameKey)});
          else field('guest-name').value = this.me.name;
        }
        this.render();
        if (next.phase !== 'lobby') {
          if (next.phase !== 'play' || first || prev?.phase==='loading') this.dialog.close();
          this.queue = this.queue.then(async ()=>{
            if (this.state?.code !== next.code || this.state.round !== next.round) return;
            await this.sync(next);
            if (gen === this.generation && next.phase === 'loading' && this.state?.phase==='loading' &&
                loadedRound !== next.round && this.state.round === next.round) {
              loadedRound = next.round;
              this.send({type:'loaded'});
            }
          }).catch(()=>this.failed('Unable to restore the board. Rejoin using your room code.'));
        }
      };
      ws.onclose = e => {
        if (gen !== this.generation) return;
        if ([4001,4003,4004].includes(e.code)) this.failed(e.reason);
        // Once a seat is assigned even a host must retry its room code.
        else this.disconnected(this.state?.code ?? path);
      };
    } catch { if (gen===this.generation) this.disconnected(path); }
  }

  private ping() {
    if (!this.connected) return;
    this.sent = performance.now();
    if (this.sent-this.heard > 45000) { this.socket?.close(); return; }
    if (this.socket?.readyState === 1) this.socket.send('ping');
  }

  private disconnected(path:string) {
    this.stop();
    this.note('Connection lost. '+(valid.test(path) ? 'Reconnecting…' : 'Try creating the room again.'));
    this.render();
    this.onConnection?.(false);
    if (valid.test(path)) this.timer = window.setTimeout(()=>void this.connect(path),Math.min(12000,750*2**this.retry++));
  }

  private resume() {
    if (this.state && !this.connected) void this.connect(this.state.code);
  }

  private failed(reason:string) {
    const wasActive = !!this.state && this.state.phase !== 'lobby';
    this.stop();
    this.state = undefined;
    if (reason !== 'Opened elsewhere') storage?.removeItem(roomKey);
    if (wasActive) this.exit();
    this.open();
    this.note(reason);
  }

  private stop() {
    this.generation++;
    clearTimeout(this.timer);
    clearInterval(this.heartbeat);
    this.socket?.close();
    this.socket = undefined;
    this.connected = this.pending = false;
  }

  leave() {
    const phase = this.state?.phase;
    if (phase === 'play' && this.connected) return;
    if (phase === 'lobby') this.send({type:'leave'});
    this.stop();
    this.dialog.close();
    storage?.removeItem(roomKey);
    if (invite) history.replaceState(null,'',location.href.split('#')[0]);
    this.state = undefined;
    this.note('');
    this.render();
    if (phase && phase !== 'lobby') this.exit();
  }

  send(fields:Record<string,unknown>) {
    if (!this.state || !this.connected || this.socket?.readyState!==1) return;
    if (fields.type==='move') this.pending = true;
    this.socket.send(JSON.stringify({...fields,round:this.state.round,ply:this.state.moves.length}));
  }

  time(side:Side) {
    const r = this.state!;
    const elapsed = performance.now()-this.anchor + r.now-r.since;
    return Math.max(0,r.ms[side]-(r.phase==='play' && r.turn===side ? Math.max(0,elapsed) : 0));
  }

  private render() {
    const r = this.state;
    const active = r && r.phase!=='lobby';
    document.getElementById('app')!.toggleAttribute('data-online',!!active);
    el('room-entry').hidden = !!r;
    el('guest-save').hidden = !r;
    el('room-seats').hidden = !r;
    el('room-status').hidden = !active;
    if (!r) {
      field('btn-rematch').disabled = false;
      return;
    }
    el('room-invite').hidden = !!active;
    el('room-ready').hidden = !!active;
    field('room-ready').disabled = !this.connected || !this.me?.name;
    field('guest-save').disabled = !this.connected;
    field('btn-rematch').disabled = !this.connected;
    el('room-ready').textContent = this.me?.ready ? 'Cancel readiness' : 'Ready';
    el('room-key').textContent = r.code;
    el('room-summary').textContent = field('room-hall').querySelector('option[value="'+r.hall+'"]')!.textContent+
      ' · '+(r.clock==='0+0'?'Unlimited':r.clock.replace(/^\d+/,v=>String(Number(v)/60)));
    for (const side of ['w','b'] as const) {
      const player = r.players[side];
      el('seat-'+side).textContent = player ? (player.name || 'Guest')+(side===r.side?' (you)':'')+' · '+
        (!player.connected?'Offline':!active && player.ready?'Ready':'Connected') : 'Waiting for a friend';
    }
    const offer = r.offer && r.offer!==r.side;
    el('room-draw').textContent = offer?'Accept draw':r.offer?'Draw offered':'Offer draw';
    field('room-draw').disabled = r.offer===r.side;
    el('room-actions').hidden = r.phase!=='play' || !this.connected;
    el('room-leave').hidden = r.phase==='play' && this.connected;
    el('friends-close').title = !active ? 'Leave room' : 'Back to board';
    el('room-status').textContent = !this.connected?'Reconnecting…':r.phase==='loading'?'Waiting for board…':
      !this.opponent?.connected?'Opponent offline':offer?'Draw offered':(this.opponent.name+' · You play '+(r.side==='w'?'White':'Black'));
    el('btn-rematch').textContent = r.phase==='ended' ?
      (this.me?.ready?'Cancel rematch':this.opponent?.ready?'Accept rematch':'Rematch'):'Rematch';
  }
}
