import { Chess, Move, PieceSymbol } from 'chess.js';
import { ELO_DEFAULT, STOCKFISH_MAX_UCI_ELO, STOCKFISH_MIN_UCI_ELO, clampElo } from './elo';

export type EngineStatus = 'unloaded' | 'loading' | 'ready' | 'thinking' | 'error';

export interface EngineMoveResult {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  source: 'stockfish' | 'fallback';
}

export interface AnalysisLine {
  multipv: number;
  uci: string;
  /** Centipawns from side-to-move perspective. */
  cp: number;
  /** Mate-in from side-to-move perspective (if forced mate). */
  mate?: number;
}

export interface AnalysisResult {
  fen: string;
  turn: 'w' | 'b';
  /** Centipawns normalized to WHITE's perspective for the eval bar. */
  whiteCp: number;
  /** Mate-in normalized to WHITE's perspective (+ = White mates, - = Black mates). */
  whiteMate?: number;
  lines: AnalysisLine[];
}

interface CandidateLine {
  multipv: number;
  uciMove: string;
  cp: number; // Centipawns from side-to-move perspective
  mate?: number;
}

const STOCKFISH_WORKER_URL = '/engine/stockfish-17.1-lite-single-03e3232.js';

const PIECE_WEIGHT: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

/**
 * Fallback lightweight synchronous evaluator used ONLY if WebAssembly fails to initialize.
 */
export function fallbackBestMove(chess: Chess): Move | null {
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  moves.sort((a, b) => {
    const sa = (a.captured ? PIECE_WEIGHT[a.captured] * 10 : 0) + (a.san.includes('+') ? 60 : 0);
    const sb = (b.captured ? PIECE_WEIGHT[b.captured] * 10 : 0) + (b.san.includes('+') ? 60 : 0);
    return sb - sa;
  });
  return moves[0];
}

function parseUciBestMove(uci: string, legalMoves: Move[]): Move | null {
  if (!uci || uci === '(none)' || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci.length >= 5 ? uci[4] : undefined;
  return (
    legalMoves.find((m) => m.from === from && m.to === to && (!promo || m.promotion === promo)) ??
    null
  );
}

/**
 * For ratings below Stockfish 19's advertised UCI_Elo minimum (1320), we evaluate up to 6
 * legal candidate moves with Stockfish MultiPV and pick a calibrated human-like move that
 * introduces difficulty-appropriate inaccuracies and occasional blunders without pure randomness.
 */
function pickCalibratedLowerEloMove(
  candidates: CandidateLine[],
  legalMoves: Move[],
  elo: number,
  chess: Chess
): Move | null {
  const validCandidates = candidates
    .map((c) => ({ ...c, move: parseUciBestMove(c.uciMove, legalMoves) }))
    .filter((c): c is CandidateLine & { move: Move } => c.move !== null)
    .sort((a, b) => b.cp - a.cp);

  if (validCandidates.length === 0) {
    return legalMoves[0] ?? null;
  }

  // Always take an immediate mate-in-1 at 700+, and 65% of the time even at 400–600
  const best = validCandidates[0];
  if (best.cp >= 90000 && (elo >= 700 || Math.random() < 0.65)) {
    return best.move;
  }

  // Normalized skill factor across 400..1300 -> 0.0..1.0
  const skill = Math.max(0, Math.min(1, (elo - 400) / 900));

  // Probability of choosing best vs inaccuracy vs blunder
  const blunderChance = lerpNum(0.34, 0.03, Math.pow(skill, 1.15));
  const inaccuracyChance = lerpNum(0.42, 0.16, skill);
  const maxCpDrop = Math.round(lerpNum(460, 95, skill));

  // Filter out candidates that walk into immediate mate-in-1 when Elo >= 800
  const nonMateDrops = validCandidates.filter((c) => c.cp > -90000);
  const pool = nonMateDrops.length > 0 && elo >= 800 ? nonMateDrops : validCandidates;

  const roll = Math.random();
  if (roll > blunderChance + inaccuracyChance || pool.length === 1) {
    return pool[0].move;
  }

  const withinBudget = pool.filter((c, idx) => idx > 0 && best.cp - c.cp <= maxCpDrop);
  if (withinBudget.length > 0 && roll > blunderChance) {
    const pickIdx = Math.min(
      withinBudget.length - 1,
      Math.floor(Math.pow(Math.random(), 1 + skill * 1.4) * withinBudget.length)
    );
    return withinBudget[pickIdx].move;
  }

  const blunderPool = pool.slice(1).filter((c) => best.cp - c.cp <= maxCpDrop * 1.65);
  if (blunderPool.length > 0) {
    return blunderPool[Math.floor(Math.random() * blunderPool.length)].move;
  }

  if (elo <= 700 && legalMoves.length > 3 && Math.random() < 0.25) {
    const safeLooking = legalMoves.filter((m) => {
      if (m.captured) return true;
      chess.move(m);
      const givesMate = chess.isCheckmate();
      chess.undo();
      return !givesMate;
    });
    if (safeLooking.length > 0) {
      return safeLooking[Math.floor(Math.random() * Math.min(safeLooking.length, 8))];
    }
  }

  return pool[Math.min(pool.length - 1, 1)].move;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class StockfishEngineController {
  private worker: Worker | null = null;
  private initPromise: Promise<boolean> | null = null;
  private status: EngineStatus = 'unloaded';
  // UCI replies carry no request IDs. Each stopped search still emits one
  // bestmove, which must drain before the next search can supply candidates.
  private stoppedSearches = 0;
  private pendingGo?: () => void;
  private newGamePending = false;
  private activeRequestId = 0;
  private handshakeTimer?: number;
  private searchTimer?: number;
  private readyResolve?: (ok: boolean) => void;
  private searchStarted = 0;
  lastSearchMs?: number;
  private activeResolve: ((result: EngineMoveResult | null) => void) | null = null;
  private activeEvalResolve: ((cp: number | null) => void) | null = null;
  private activeAnalysisResolve: ((result: AnalysisResult | null) => void) | null = null;
  private activeAnalysisFen = '';
  private activeChess: Chess | null = null;
  private activeElo = ELO_DEFAULT;
  private activeCandidates = new Map<number, CandidateLine>();
  private lastSentLimitStrength: boolean | null = null;
  private lastSentElo: number | null = null;
  private lastSentSkill: number | null = null;
  private lastSentMultiPv: number | null = null;
  private readyOkResolvers: Array<() => void> = [];
  private uciOkResolvers: Array<() => void> = [];
  private onStatusChange?: (status: EngineStatus, message?: string) => void;

  constructor(onStatusChange?: (status: EngineStatus, message?: string) => void) {
    this.onStatusChange = onStatusChange;
  }

  public getStatus(): EngineStatus {
    return this.status;
  }

  private setStatus(status: EngineStatus, msg?: string): void {
    this.status = status;
    this.onStatusChange?.(status, msg);
  }

  public async ensureReady(): Promise<boolean> {
    if (this.status === 'ready' || this.status === 'thinking') return true;
    if (this.status === 'error') return false;
    if (this.initPromise) return this.initPromise;

    this.setStatus('loading', 'Summoning Stockfish engine…');
    this.initPromise = new Promise<boolean>((resolve) => {
      this.readyResolve = resolve;
      try {
        const worker = new Worker(STOCKFISH_WORKER_URL);
        this.worker = worker;

        this.handshakeTimer = window.setTimeout(() => {
          if (worker === this.worker && this.status === 'loading') {
            this.failWorker();
          }
        }, 12000);

        worker.onmessage = (ev: MessageEvent) => {
          if (worker !== this.worker) return;
          const line = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
          this.handleEngineLine(line);
        };

        worker.onerror = worker.onmessageerror = () => {
          if (worker === this.worker) this.failWorker();
        };

        this.uciOkResolvers.push(() => {
          // Conservative hardware settings for integrated GPUs / low-memory laptops
          this.send('setoption name Hash value 16');
          this.send('setoption name Threads value 1');
          this.send('isready');
          this.readyOkResolvers.push(() => {
            clearTimeout(this.handshakeTimer);
            this.readyResolve = undefined;
            this.setStatus('ready');
            resolve(true);
          });
        });

        this.send('uci');
      } catch {
        this.failWorker();
      }
    });

    return this.initPromise;
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private handleEngineLine(raw: string): void {
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed === 'uciok') {
        const list = this.uciOkResolvers.splice(0);
        list.forEach((fn) => fn());
        continue;
      }

      if (trimmed === 'readyok') {
        const list = this.readyOkResolvers.splice(0);
        list.forEach((fn) => fn());
        continue;
      }

      if (this.stoppedSearches) {
        if (trimmed.startsWith('bestmove ') && --this.stoppedSearches === 0) {
          if (this.newGamePending) this.resetHash();
          this.pendingGo?.();
        }
        continue;
      }

      if (trimmed.startsWith('info ') && trimmed.includes(' pv ') && this.activeChess) {
        const mpvMatch = trimmed.match(/\bmultipv (\d+)/);
        const multipv = mpvMatch ? Number(mpvMatch[1]) : 1;
        const cpMatch = trimmed.match(/\bscore cp (-?\d+)/);
        const mateMatch = trimmed.match(/\bscore mate (-?\d+)/);
        const pvMatch = trimmed.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
        if (pvMatch) {
          let cp = 0;
          let mate: number | undefined;
          if (cpMatch) {
            cp = Number(cpMatch[1]);
          } else if (mateMatch) {
            const mateIn = Number(mateMatch[1]);
            mate = mateIn;
            cp = mateIn > 0 ? 100000 - mateIn * 100 : -100000 - mateIn * 100;
          }
          this.activeCandidates.set(multipv, {
            multipv,
            uciMove: pvMatch[1],
            cp,
            mate,
          });
        }
        continue;
      }

      if (trimmed.startsWith('bestmove ')) {
        const match = trimmed.match(/^bestmove\s+(\S+)/);
        const uciBest = match ? match[1] : '';
        this.finishActiveSearch(uciBest);
      }
    }
  }

  private failWorker() {
    this.releaseWorker();
    this.setStatus('error', 'Stockfish unavailable. Fallback AI');
    // Preserve the current request ID while resolving the one eligible turn.
    if (this.activeResolve) this.finishActiveSearch('', true);
  }

  private finishActiveSearch(uciBest: string, failed = false): void {
    clearTimeout(this.searchTimer);
    if (this.activeAnalysisResolve) {
      const done = this.activeAnalysisResolve;
      const fen = this.activeAnalysisFen;
      const turn: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';
      const sign = turn === 'w' ? 1 : -1;
      const lines = Array.from(this.activeCandidates.values())
        .sort((a, b) => a.multipv - b.multipv)
        .map((c) => ({ multipv: c.multipv, uci: c.uciMove, cp: c.cp, mate: c.mate }));
      this.activeAnalysisResolve = null;
      this.activeAnalysisFen = '';
      this.activeChess = null;
      this.activeCandidates.clear();
      if (this.status === 'thinking') this.setStatus('ready');
      if (failed || !lines.length) {
        done(null);
        return;
      }
      const best = lines[0];
      done({
        fen,
        turn,
        whiteCp: best.cp * sign,
        whiteMate: best.mate !== undefined ? best.mate * sign : undefined,
        lines,
      });
      return;
    }
    if (this.activeEvalResolve) {
      const evalDone = this.activeEvalResolve;
      const top = this.activeCandidates.get(1);
      this.activeEvalResolve = null;
      this.activeCandidates.clear();
      if (this.status === 'thinking') this.setStatus('ready');
      evalDone(failed || !top ? null : top.cp);
      return;
    }
    if (this.activeResolve) this.lastSearchMs = performance.now() - this.searchStarted;
    const resolve = this.activeResolve;
    const chess = this.activeChess;
    const elo = this.activeElo;
    const candidates = Array.from(this.activeCandidates.values());

    this.activeResolve = null;
    this.activeChess = null;
    this.activeCandidates.clear();

    if (this.status === 'thinking') {
      this.setStatus('ready');
    }

    if (!resolve || !chess) return;

    const legalMoves = chess.moves({ verbose: true });
    let chosen: Move | null = null;

    if (!failed && elo < STOCKFISH_MIN_UCI_ELO && candidates.length > 0) {
      chosen = pickCalibratedLowerEloMove(candidates, legalMoves, elo, chess);
    }
    if (!chosen) {
      chosen = parseUciBestMove(uciBest, legalMoves);
    }
    if (!chosen) {
      if (!failed) {
        this.releaseWorker();
        this.setStatus('error', 'Invalid engine reply. Fallback AI');
      }
      failed = true;
      chosen = fallbackBestMove(chess);
    }

    if (!chosen) {
      resolve(null);
      return;
    }

    resolve({
      from: chosen.from,
      to: chosen.to,
      promotion: chosen.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
      source: failed ? 'fallback' : 'stockfish',
    });
  }

  public cancelSearch(): void {
    clearTimeout(this.searchTimer);
    this.activeRequestId++;
    if (this.activeResolve) {
      const res = this.activeResolve;
      this.activeResolve = null;
      this.activeChess = null;
      this.activeCandidates.clear();
      if (this.pendingGo) this.pendingGo = undefined;
      else {
        this.stoppedSearches++;
        this.send('stop');
      }
      if (this.status === 'thinking') {
        this.setStatus('ready');
      }
      res(null);
    }
  }

  public notifyNewGame(): void {
    this.cancelSearch();
    if (this.worker && (this.status === 'ready' || this.status === 'thinking')) {
      if (this.stoppedSearches) this.newGamePending = true;
      else this.resetHash();
    }
  }

  private resetHash() {
    this.newGamePending = false;
    this.send('ucinewgame');
    this.send('setoption name Clear Hash');
  }

  private computeSearchBudgetMs(elo: number, remainingClockMs?: number): {
    movetimeMs: number;
    depthLimit?: number;
  } {
    let movetimeMs: number;
    let depthLimit: number | undefined;

    if (elo < STOCKFISH_MIN_UCI_ELO) {
      const t = (elo - 400) / (STOCKFISH_MIN_UCI_ELO - 400);
      movetimeMs = Math.round(130 + t * 150);
      depthLimit = Math.round(4 + t * 3);
    } else {
      const t = (elo - STOCKFISH_MIN_UCI_ELO) / (3000 - STOCKFISH_MIN_UCI_ELO);
      movetimeMs = Math.round(220 + t * 680);
    }

    if (typeof remainingClockMs === 'number' && remainingClockMs > 0) {
      const clockCap = Math.max(85, Math.floor(remainingClockMs * 0.14));
      movetimeMs = Math.min(movetimeMs, clockCap);
    }

    return { movetimeMs, depthLimit };
  }

  private applyEloOptions(elo: number, legalCount: number): void {
    const clamped = clampElo(elo);
    const useMultiPv = clamped < STOCKFISH_MIN_UCI_ELO ? Math.min(6, Math.max(1, legalCount)) : 1;
    const targetUciElo = Math.max(STOCKFISH_MIN_UCI_ELO, Math.min(STOCKFISH_MAX_UCI_ELO, clamped));
    const targetSkill =
      clamped < STOCKFISH_MIN_UCI_ELO
        ? Math.round(((clamped - 400) / (STOCKFISH_MIN_UCI_ELO - 400)) * 5)
        : 20;

    if (this.lastSentLimitStrength !== true) {
      this.send('setoption name UCI_LimitStrength value true');
      this.lastSentLimitStrength = true;
    }
    if (this.lastSentElo !== targetUciElo) {
      this.send(`setoption name UCI_Elo value ${targetUciElo}`);
      this.lastSentElo = targetUciElo;
    }
    if (this.lastSentSkill !== targetSkill) {
      this.send(`setoption name Skill Level value ${targetSkill}`);
      this.lastSentSkill = targetSkill;
    }
    if (this.lastSentMultiPv !== useMultiPv) {
      this.send(`setoption name MultiPV value ${useMultiPv}`);
      this.lastSentMultiPv = useMultiPv;
    }
  }

  public async chooseMove(
    chessSnapshot: Chess,
    elo: number,
    remainingClockMs?: number
  ): Promise<EngineMoveResult | null> {
    this.cancelSearch();
    const requestId = ++this.activeRequestId;
    const requestedElo = clampElo(elo);

    const ready = await this.ensureReady();
    if (requestId !== this.activeRequestId) {
      return null;
    }

    const legalMoves = chessSnapshot.moves({ verbose: true });
    if (legalMoves.length === 0) return null;

    if (!ready || !this.worker) {
      const fb = fallbackBestMove(chessSnapshot);
      return fb
        ? {
            from: fb.from,
            to: fb.to,
            promotion: fb.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
            source: 'fallback',
          }
        : null;
    }

    const fen = chessSnapshot.fen();
    const { movetimeMs, depthLimit } = this.computeSearchBudgetMs(requestedElo, remainingClockMs);

    return new Promise<EngineMoveResult | null>((resolve) => {
      if (requestId !== this.activeRequestId) {
        resolve(null);
        return;
      }

      this.searchStarted = performance.now();
      this.activeResolve = resolve;
      this.activeChess = new Chess(fen);
      this.activeElo = requestedElo;
      this.activeCandidates.clear();
      this.setStatus('thinking');

      // Stockfish Lite can drop a second go while a previous search is
      // stopping. Queue exactly one position until its bestmove arrives.
      const go = () => {
        this.pendingGo = undefined;
        clearTimeout(this.searchTimer);
        this.applyEloOptions(requestedElo, legalMoves.length);
        this.send(`position fen ${fen}`);

        const goCmd = depthLimit
          ? `go depth ${depthLimit} movetime ${movetimeMs}`
          : `go movetime ${movetimeMs}`;
        this.send(goCmd);

        this.searchTimer = window.setTimeout(() => {
          if (this.activeRequestId !== requestId || !this.activeResolve) return;
          this.send('stop');
          this.searchTimer = window.setTimeout(() => {
            if (this.activeRequestId === requestId && this.activeResolve) this.failWorker();
          }, 700);
        }, movetimeMs + 2200);
      };
      if (this.stoppedSearches) {
        this.pendingGo = go;
        this.searchTimer = window.setTimeout(() => {
          if (this.pendingGo === go) this.failWorker();
        }, 1500);
      } else go();
    });
  }

  private releaseWorker() {
    clearTimeout(this.handshakeTimer);
    clearTimeout(this.searchTimer);
    this.readyResolve?.(false);
    this.readyResolve = undefined;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.lastSentLimitStrength = this.lastSentElo = this.lastSentSkill = this.lastSentMultiPv = null;
    this.stoppedSearches = 0;
    this.newGamePending = false;
    this.pendingGo = undefined;
    this.uciOkResolvers.length = this.readyOkResolvers.length = 0;
    this.initPromise = null;
  }

  /**
   * Bounded Stockfish check for whether a legal non-matching puzzle move is an
   * equally decisive winning alternative (returns false if busy or unavailable).
   */
  public async isWinningAlternative(
    fen: string,
    candidateUci: string,
    expectedUci: string,
    movetimeMs = 260
  ): Promise<boolean> {
    if (this.status !== 'ready' || !this.worker || this.activeResolve || this.activeEvalResolve || this.stoppedSearches) {
      return false;
    }
    const evalMove = (uci: string) => new Promise<number | null>((resolve) => {
      if (!this.worker || this.status !== 'ready' || this.activeResolve || this.activeEvalResolve) return resolve(null);
      this.activeEvalResolve = resolve;
      this.activeCandidates.clear();
      this.activeChess = new Chess(fen);
      this.setStatus('thinking');
      this.applyEloOptions(2800, 1);
      this.send(`position fen ${fen} moves ${uci}`);
      this.send(`go depth 8 movetime ${movetimeMs}`);
      this.searchTimer = window.setTimeout(() => {
        if (this.activeEvalResolve === resolve) this.send('stop');
      }, movetimeMs + 600);
    });
    try {
      const expScore = await evalMove(expectedUci);
      if (expScore === null) return false;
      const candScore = await evalMove(candidateUci);
      if (candScore === null) return false;
      // Scores are from the opponent's perspective after each move: lower = better for solver.
      return candScore <= -500 && candScore <= expScore + 80;
    } catch {
      return false;
    }
  }

  public cancelAnalysis(): void {
    if (!this.activeAnalysisResolve) return;
    clearTimeout(this.searchTimer);
    const done = this.activeAnalysisResolve;
    this.activeAnalysisResolve = null;
    this.activeAnalysisFen = '';
    this.activeChess = null;
    this.activeCandidates.clear();
    this.stoppedSearches++;
    this.send('stop');
    if (this.status === 'thinking') this.setStatus('ready');
    done(null);
  }

  /**
   * Bounded MultiPV=2 position analysis for the Puzzle Analysis bar and board arrows.
   * Ensures rendering stays smooth by capping movetime and depth.
   */
  public async analyzeTopMoves(fen: string, movetimeMs = 480, multipv = 2): Promise<AnalysisResult | null> {
    this.cancelAnalysis();
    const ready = await this.ensureReady();
    if (!ready || !this.worker || this.activeResolve || this.activeEvalResolve) return null;

    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const turn = chess.turn();
      const isMate = chess.isCheckmate();
      return {
        fen,
        turn,
        whiteCp: isMate ? (turn === 'w' ? -100000 : 100000) : 0,
        whiteMate: isMate ? (turn === 'w' ? -0 : 0) : undefined,
        lines: [],
      };
    }

    const pvCount = Math.min(multipv, Math.max(1, chess.moves().length));
    return new Promise<AnalysisResult | null>((resolve) => {
      const go = () => {
        this.pendingGo = undefined;
        clearTimeout(this.searchTimer);
        this.activeAnalysisResolve = resolve;
        this.activeAnalysisFen = fen;
        this.activeChess = chess;
        this.activeCandidates.clear();
        this.setStatus('thinking');
        if (this.lastSentLimitStrength !== false) {
          this.send('setoption name UCI_LimitStrength value false');
          this.lastSentLimitStrength = false;
        }
        if (this.lastSentSkill !== 20) {
          this.send('setoption name Skill Level value 20');
          this.lastSentSkill = 20;
        }
        if (this.lastSentMultiPv !== pvCount) {
          this.send(`setoption name MultiPV value ${pvCount}`);
          this.lastSentMultiPv = pvCount;
        }
        this.send(`position fen ${fen}`);
        this.send(`go depth 12 movetime ${movetimeMs}`);
        this.searchTimer = window.setTimeout(() => {
          if (this.activeAnalysisResolve === resolve) this.send('stop');
        }, movetimeMs + 700);
      };
      if (this.stoppedSearches) {
        this.pendingGo = go;
      } else {
        go();
      }
    });
  }

  public dispose(): void {
    this.cancelAnalysis();
    this.cancelSearch();
    this.releaseWorker();
    this.setStatus('unloaded');
  }
}
