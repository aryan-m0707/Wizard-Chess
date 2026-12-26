import { Chess, type Color, type Square } from 'chess.js';
import { StockfishEngineController, fallbackBestMove, type EngineMoveResult } from '../game/ai';
import { displayTime } from '../game/environments/clocks';
import type { Online, RoomState } from '../online';
import type { TableScene } from './scene';

type Balance = { whiteMs: number; blackMs: number };
export interface Setup {
  chess: Chess;
  puzzle?: import("./puzzlePlay").PuzzleTraining;
  promotion?: {from: Square; to: Square; fen: string};
  human?: Color;
  clock?: Balance & { snapshots: Balance[]; incrementMs: number };
  elo: number;
  seconds: number;
  online?: Online;
  engine?: StockfishEngineController;
  diagnostics?: boolean;
  voice?: 'offline' | 'browser';
}
const route = (uci: string) => ({from:uci.slice(0,2), to:uci.slice(2,4), promotion:uci[4]});
const side = (color: Color) => color === 'w' ? 'White' : 'Black';

export class TablePlay {
  private readonly ai?: StockfishEngineController;
  private readonly online?: Online;
  private room?: RoomState;
  private connection = '';
  private generation = 0;
  private thinking = false;
  private deadline = 0;
  private engineFailed = false;
  private fallback = false;
  private running = false;
  private visible = false;
  private last = 0;
  private times: Balance;
  private snapshots: Balance[];
  private readonly computer: Color;
  private timeout = '';
  private readonly match;
  private readonly chess;
  private over = false;
  private revision = -1;
  captures = '';

  constructor(private table: TableScene, private setup: Setup) {
    this.match = table.match;
    this.chess = this.match.chess;
    this.online = setup.online;
    this.computer = setup.human === 'b' ? 'w' : 'b';
    this.times = setup.clock ?? {whiteMs:setup.seconds*1000,blackMs:setup.seconds*1000};
    this.snapshots = setup.clock?.snapshots ?? [];
    if (this.online) {
      this.match.send = uci => {
        if (this.human()) this.online!.send({type:'move',uci});
      };
      this.syncRoom();
    } else {
      if (setup.elo) {
        this.ai = setup.engine ?? new StockfishEngineController();
        // Start warming the worker while the phone scans for a surface.
        if (typeof Worker !== 'undefined') void this.ai.ensureReady();
      }
      this.match.beforeMove = () => {
        if (this.tick() || this.timeout) return false;
        const {whiteMs, blackMs} = this.times;
        this.snapshots.push({whiteMs, blackMs});
        this.times[this.balance(this.chess.turn())] += this.setup.clock?.incrementMs ?? 0;
        return true;
      };
    }
    const pending = setup.promotion;
    if (pending && pending.fen === this.chess.fen() &&
        this.chess.moves({square:pending.from, verbose:true}).some(m=>m.to===pending.to && m.promotion)) {
      this.match.tap(pending.from);
      this.match.tap(pending.to);
      this.table.changed();
    }
  }

  private syncRoom() {
    const net = this.online;
    const next = net?.state;
    // An interrupted animation can be waiting for a tracked frame. In that
    // case commit the latest snapshot now and let present() sync the rigs.
    if (!net || !next || (this.table.busy && this.visible)) return false;
    const connection = String(net.connected)+net.pending;
    if (next === this.room && connection === this.connection) return false;
    const previous = this.room;
    this.room = next;
    this.connection = connection;
    if (this.running && previous?.round === next.round && previous.code === next.code &&
      this.chess.fen() === previous.fen && next.moves.length === previous.moves.length + 1) {
      const move = this.chess.move(route(next.moves.at(-1)!));
      if (this.chess.fen() === next.fen) {
        this.match.clear();
        this.table.changed(move);
        return true;
      }
    }
    if (this.chess.fen() !== next.fen || this.chess.history().length !== next.moves.length) {
      this.chess.reset();
      for (const uci of next.moves) this.chess.move(route(uci));
      this.match.clear();
      if (!this.table.busy) this.table.rebuild();
    } else if ((!net.connected && !this.match.promotion) || next.phase !== 'play') {
      this.match.clear();
      this.table.changed();
    }
    return true;
  }

  human() {
    if (!this.running || this.timeout || this.over || this.table.busy) return false;
    if (this.online) {
      const r = this.online.state;
      return !!r && r === this.room && this.online.connected && !this.online.pending &&
        r.phase === 'play' && r.turn === r.side && r.fen === this.chess.fen();
    }
    return !this.ai || this.chess.turn() !== this.computer;
  }

  get status() {
    const r = this.room;
    if (r?.result) return r.result.reason + ' · ' + (r.result.winner ? side(r.result.winner)+' wins' : 'Draw');
    if (this.online && !this.online.connected) return 'Reconnecting…';
    if (this.online?.pending) return 'Waiting for server…';
    if (this.timeout) return this.timeout;
    return this.match.status + (r ? ' · You play '+side(r.side) : this.thinking ? ' · Thinking…' : '');
  }

  private balance(color: Color) { return color === 'w' ? 'whiteMs' : 'blackMs'; }

  get info() { return this.clocks + this.captures; }

  get clocks() {
    const time = (color:Color) => displayTime(this.online?.state ? this.online.time(color) : this.times[this.balance(color)],
      !(this.room ? this.room.base : this.setup.seconds));
    return (this.ai ? (this.fallback ? 'Fallback AI' : 'AI '+this.setup.elo)+' · ' : '') +
      'W '+time('w')+'  /  B '+time('b');
  }

  private tick(now = performance.now()) {
    const elapsed = Math.max(0, now-this.last);
    this.last = now;
    if (this.online || this.match.promotion || !this.running || !this.setup.seconds || this.timeout || this.over) return false;
    const turn = this.chess.turn();
    const key = this.balance(turn);
    this.times[key] = Math.max(0, this.times[key]-elapsed);
    if (this.times[key]) return false;
    const winner = turn === 'w' ? 'b' : 'w';
    const pieces = this.chess.board().flat().filter(p=>p && p.color===winner && p.type!=='k');
    this.timeout = !pieces.length || (pieces.length===1 && ['b','n'].includes(pieces[0]!.type))
      ? 'Time · Draw' : 'Time · '+side(winner)+' wins';
    this.match.clear();
    this.table.changed();
    return true;
  }

  frame() {
    if (this.syncRoom() || this.tick()) this.table.notify();
    // XR frames remain active even when Android throttles window timers.
    if (this.thinking && performance.now() >= this.deadline) this.recoverEngine();
    else if (this.engineFailed && this.running && !this.thinking && this.chess.turn() === this.computer) {
      this.recoverEngine();
    }
  }

  update(active: boolean, visible = active) {
    this.visible = visible;
    // Debit up to the transition. beforeMove charged the previous player.
    if (!active && this.running && this.revision === this.match.revision) this.tick();
    if (this.revision !== this.match.revision) {
      this.revision = this.match.revision;
      this.over = this.chess.isGameOver();
      const lost = {w:'', b:''};
      for (const m of this.chess.history({verbose:true})) {
        if (m.captured) lost[m.color === 'w' ? 'b' : 'w'] += m.captured.toUpperCase();
      }
      this.captures = lost.w || lost.b ? ' · Lost W '+(lost.w||'–')+' / B '+(lost.b||'–') : '';
    }
    if (!this.running) this.last = performance.now();
    this.running = active && !this.over && !this.timeout;
    if (!this.running || this.chess.turn() !== this.computer) return this.cancel();
    if (this.ai && !this.thinking && !this.engineFailed) {
      this.thinking = true;
      this.deadline = performance.now() + (this.ai.getStatus() === 'ready' ? 4500 : 10000);
      const generation = ++this.generation;
      const fen = this.chess.fen();
      void this.ai.chooseMove(new Chess(fen), this.setup.elo, this.times[this.balance(this.computer)] || undefined)
        .then(move => {
          if (generation !== this.generation || !this.running || this.chess.fen() !== fen) return;
          if (!move) return this.recoverEngine();
          this.thinking = false;
          this.fallback = move.source === 'fallback';
          if (this.fallback) { this.engineFailed = true; this.ai?.dispose(); }
          this.applyEngineMove(move);
        }).catch(() => {
          if (generation === this.generation) this.recoverEngine();
        });
    }
  }

  private applyEngineMove(move: Pick<EngineMoveResult,'from'|'to'|'promotion'>) {
    if (!this.running || this.table.busy || this.chess.turn() !== this.computer || this.chess.isGameOver()) return;
    if (!this.chess.moves({verbose:true}).some(m => m.from === move.from && m.to === move.to && m.promotion === move.promotion)) {
      return this.recoverEngine();
    }
    this.table.changed(this.match.submit(move));
    this.table.notify();
  }

  private recoverEngine() {
    this.cancel();
    if (!this.engineFailed) this.ai?.dispose();
    this.engineFailed = this.fallback = true;
    if (!this.running || this.table.busy || this.chess.turn() !== this.computer || this.chess.isGameOver()) return;
    const legal = fallbackBestMove(this.chess);
    if (legal) this.applyEngineMove({from:legal.from,to:legal.to,promotion:legal.promotion as EngineMoveResult['promotion']});
  }

  get searching() { return this.thinking; }
  get searchMs() { return this.ai?.lastSearchMs; }
  get canRetry() { return this.engineFailed && !this.over && !this.timeout; }

  retry() {
    if (!this.canRetry || !this.ai || this.table.busy) return;
    this.cancel();
    this.ai.dispose();
    this.engineFailed = this.fallback = false;
    void this.ai.ensureReady();
  }

  get canUndo() {
    const opening = this.ai && this.computer === 'w' ? 1 : 0;
    return !this.online && this.snapshots.length > opening && !this.table.busy;
  }
  undo() {
    if (!this.canUndo) return;
    this.cancel();
    do {
      this.chess.undo();
      Object.assign(this.times, this.snapshots.pop()!);
    } while (this.ai && this.chess.turn() === this.computer && this.snapshots.length);
    this.last = performance.now();
    this.timeout = '';
    this.match.clear();
    this.table.rebuild();
  }

  private cancel() {
    if (!this.thinking) return;
    this.thinking = false;
    this.generation++;
    this.ai?.cancelSearch();
  }

  dispose() {
    this.update(false);
    const {selected, promotion} = this.match;
    this.setup.promotion = selected && promotion && !this.timeout ?
      {from:selected, to:promotion, fen:this.chess.fen()} : undefined;
    if (!this.setup.engine) this.ai?.dispose();
  }
}
