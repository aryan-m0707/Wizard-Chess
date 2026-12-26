import { Chess } from 'chess.js';
import type { PuzzleTraining } from '../ar/puzzlePlay';
import { PuzzleSession, type AlternativeChecker } from './engine';
import { isProvisional, loadProgress, recordAttempt, saveProgress } from './progression';
import { PuzzleStore } from './store';
import type {
  PuzzleCategory,
  PuzzleDifficulty,
  PuzzleManifest,
  PuzzleProgressState,
  PuzzleRecord,
} from './types';
import { PuzzleUI, type ArenaOption } from './ui';

export interface PuzzleHost {
  root: HTMLElement;
  arenas: readonly ArenaOption[];
  applyPresentation(prefs: {
    arenaId: string;
    visualStyle: 'classic' | 'manhwa';
    reducedAnimations: boolean;
  }): Promise<void>;
  loadPosition(fen: string, playerColor: 'w' | 'b'): void;
  animateMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n', fast?: boolean): Promise<void>;
  highlightSquares(squares: { from?: string; to?: string; lastFrom?: string; lastTo?: string; wrong?: string }): void;
  clearHighlights(): void;
  playSound(kind: 'correct' | 'wrong' | 'complete' | 'hint' | 'select'): void;
  checkAlternative?: AlternativeChecker;
  openAR?(training:PuzzleTraining):Promise<void>;
  cancelAlternative?():void;
  onEnterPuzzleMode(): void;
  onExitPuzzleMode(): void;
}

/**
 * Coordinates the Puzzle Dashboard, lazy-loaded PuzzleStore, headless PuzzleSession,
 * persistent local progression, and thin 3D board host callbacks.
 */
export class PuzzleController {
  readonly store = new PuzzleStore();
  private progress: PuzzleProgressState;
  private manifest?: PuzzleManifest;
  private ui: PuzzleUI;
  private host: PuzzleHost;
  private session?: PuzzleSession;
  private active = false;
  private recorded = false;
  private busy = false;
  private demoAbort = 0;
  private keyHandler: (e: KeyboardEvent) => void;
  private replyTimer = 0;
  private arOpening = false;

  constructor(host: PuzzleHost) {
    this.host = host;
    this.progress = loadProgress();
    this.ui = new PuzzleUI(host.root, host.arenas, {
      onCloseDashboard: () => this.exit(),
      onStartPuzzle: (cat, diff) => void this.startPuzzle(cat, diff),
      onQuickPuzzle: () => void this.startPuzzle('mixed', 'auto'),
      onStartAR: () => void this.startAR(),
      onContinueTraining: () => void this.startPuzzle(this.progress.prefs.category, this.progress.prefs.difficulty),
      onPrefChange: (partial) => this.updatePrefs(partial),
      onHint: () => this.triggerHint(),
      onRetry: () => this.retryCurrent(),
      onSkip: () => void this.skipCurrent(),
      onSolution: () => void this.showSolution(),
      onNext: () => void this.startPuzzle(this.progress.prefs.category, this.progress.prefs.difficulty),
      onReviewSolution: () => void this.reviewSolution(),
      onOpenDashboard: () => void this.openDashboard(),
      onExitToMenu: () => this.exit(),
    });

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active || this.arOpening) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.ui.dashboardEl.classList.contains('hidden')) {
          void this.openDashboard();
        } else {
          this.exit();
        }
      } else if (!this.ui.dashboardEl.classList.contains('hidden')) {
        return;
      } else if (e.key.toLowerCase() === 'h') {
        this.triggerHint();
      } else if (e.key.toLowerCase() === 'r') {
        this.retryCurrent();
      } else if (e.key.toLowerCase() === 'n') {
        void this.startPuzzle(this.progress.prefs.category, this.progress.prefs.difficulty);
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  get isActive(): boolean {
    return this.active;
  }

  get currentSession(): PuzzleSession | undefined {
    return this.session;
  }

  get currentChess(): Chess | undefined {
    return this.session?.chess;
  }

  get isBusy(): boolean {
    return this.busy;
  }

  get canPlayerMove(): boolean {
    return this.active && !!this.session && !this.session.isFinished && !this.busy &&
      this.ui.dashboardEl.classList.contains('hidden') &&
      this.session.chess.turn() === this.session.playerColor;
  }

  get playerColor(): 'w' | 'b' {
    return this.session?.playerColor ?? 'w';
  }

  getRatingBadge(): string {
    return `${this.progress.rating}${isProvisional(this.progress) ? '?' : ''}`;
  }

  async openDashboard(): Promise<void> {
    this.demoAbort++;
    clearTimeout(this.replyTimer);
    this.busy = false;
    if (!this.active) {
      this.active = true;
      this.host.onEnterPuzzleMode();
    }
    this.ui.renderDashboard(this.progress, this.manifest);
    this.ui.showDashboard();
    if (!this.manifest) {
      try {
        this.manifest = await this.store.getManifest();
        if (this.active && !this.ui.dashboardEl.classList.contains('hidden')) {
          this.ui.renderDashboard(this.progress, this.manifest);
        }
      } catch {
        // Offline before initial download; UI remains graceful.
      }
    }
  }

  private async startAR() {
    if (this.arOpening || !this.host.openAR) return;
    this.arOpening=true;
    this.ui.dashboardEl.inert=true;
    const p=this.progress, button=this.ui.dashboardEl.querySelector<HTMLButtonElement>('#pz-ar-btn');
    if(button) {button.disabled=true;button.textContent='Preparing AR…';}
    try {
      const puzzle=await this.store.pickNext({category:p.prefs.category,difficulty:p.prefs.difficulty,
        playerRating:p.rating,recentIds:p.recentIds,excludeId:this.session?.puzzle.id});
      if(!this.active) return;
      await this.host.openAR({first:new PuzzleSession(puzzle),store:this.store,progress:p,
        checkAlternative:this.host.checkAlternative,cancelAlternative:this.host.cancelAlternative});
    } catch(error) {
      console.warn('Puzzle AR unavailable',error);
      window.alert('Could not prepare AR puzzle. Check puzzle pack availability and try again.');
    } finally {
      this.arOpening=false;
      this.ui.dashboardEl.inert=false;
      if(this.active) await this.openDashboard();
    }
  }

  private updatePrefs(partial: Partial<PuzzleProgressState['prefs']>): void {
    this.progress.prefs = { ...this.progress.prefs, ...partial };
    saveProgress(this.progress);
    this.ui.renderDashboard(this.progress, this.manifest);
  }

  private async startPuzzle(category: PuzzleCategory, difficulty: PuzzleDifficulty): Promise<void> {
    if(this.arOpening) return;
    const token = ++this.demoAbort;
    clearTimeout(this.replyTimer);
    this.busy = true;
    this.recorded = false;
    this.progress.prefs.category = category;
    this.progress.prefs.difficulty = difficulty;
    saveProgress(this.progress);

    this.ui.showHud();
    this.ui.hideCompletion();
    this.ui.setControlsDisabled(true);
    this.ui.showFeedback('Loading puzzle…', 'neutral', 0);

    try {
      await this.host.applyPresentation({
        arenaId: this.progress.prefs.arenaId,
        visualStyle: this.progress.prefs.visualStyle,
        reducedAnimations: this.progress.prefs.reducedAnimations,
      });
      const excludeId = this.session?.puzzle.id;
      const puzzle = await this.store.pickNext({
        category,
        difficulty,
        playerRating: this.progress.rating,
        recentIds: this.progress.recentIds,
        excludeId,
      });
      if (token !== this.demoAbort || !this.active) return;
      await this.mountPuzzle(puzzle, token);
    } catch {
      if (token !== this.demoAbort) return;
      this.busy = false;
      this.ui.showFeedback('Puzzle pack unavailable offline. Check connection and retry.', 'bad', 0);
      this.ui.setControlsDisabled(false, true);
    }
  }

  private async mountPuzzle(puzzle: PuzzleRecord, token: number): Promise<void> {
    // Load the pre-setup FEN briefly so the player sees the opponent's triggering move animate.
    const session = new PuzzleSession(puzzle);
    this.session = session;
    this.recorded = false;
    this.ui.hideCompletion();
    this.ui.updateHeader({
      objective: session.objective,
      playerColor: session.playerColor,
      category: puzzle.category,
      rating: puzzle.rating,
      step: 0,
      totalSteps: session.totalPlayerMoves,
    });
    this.host.clearHighlights();
    this.host.loadPosition(puzzle.fen, session.playerColor);

    const setup = session.setupMove;
    const fast = this.progress.prefs.reducedAnimations;
    await new Promise((r) => setTimeout(r, fast ? 140 : 280));
    if (token !== this.demoAbort || !this.active) return;

    await this.host.animateMove(setup.from, setup.to, setup.promotion as 'q' | 'r' | 'b' | 'n' | undefined, true);
    if (token !== this.demoAbort || !this.active) return;

    this.host.highlightSquares({ lastFrom: setup.from, lastTo: setup.to });
    this.busy = false;
    this.ui.setControlsDisabled(false, false);
    this.ui.showFeedback(
      `${session.playerColor === 'w' ? 'White' : 'Black'} to move — find the best reply.`,
      'neutral',
      2200
    );
  }

  /** Handles a player move coming from the 3D board (drag, click, promotion, or future voice/AR). */
  async submitMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): Promise<void> {
    const session = this.session;
    if (!session || !this.canPlayerMove) return;
    const token = this.demoAbort;
    const fast = this.progress.prefs.reducedAnimations;

    // Validate against current position.
    const outcome = session.submitMove(from, to, promotion);
    if (outcome.kind === 'inactive') return;
    if (outcome.kind === 'illegal') {
      this.host.playSound('wrong');
      this.ui.showFeedback(outcome.message, 'bad', 1600);
      return;
    }

    if (outcome.kind === 'wrong') {
      // Check Stockfish only for plausible tactical alternatives (capture/check) to avoid wasted compute.
      const prevFen = session.chess.fen();
      let isAlt = false;
      if (this.host.checkAlternative && outcome.san && (outcome.san.includes('x') || outcome.san.includes('+'))) {
        const expected = session.expectedUci;
        if (expected) {
          this.busy = true;
          this.ui.showFeedback('Evaluating move…', 'neutral', 0);
          isAlt = await session.verifyAlternative(from, to, promotion, this.host.checkAlternative);
          this.busy = false;
          if (token !== this.demoAbort || !this.active) return;
        }
      }
      if (isAlt && session.chess.fen() !== prevFen) {
        await this.host.animateMove(from, to, promotion, fast);
        this.host.highlightSquares({ lastFrom: from, lastTo: to });
        this.finishPuzzle('Alternative winning move accepted!');
        return;
      }
      this.host.playSound('wrong');
      this.host.highlightSquares({ wrong: to });
      this.ui.showFeedback(outcome.message, 'bad', 2200);
      return;
    }

    // Correct, complete, or immediate checkmate alternative.
    this.busy = true;
    await this.host.animateMove(outcome.from!, outcome.to!, outcome.promotion, fast);
    if (token !== this.demoAbort || !this.active) return;
    this.host.highlightSquares({ lastFrom: outcome.from, lastTo: outcome.to });

    if (outcome.kind === 'complete' || outcome.kind === 'alternative') {
      this.busy = false;
      this.finishPuzzle(outcome.message);
      return;
    }

    this.host.playSound('correct');
    this.ui.updateHeader({
      objective: session.objective,
      playerColor: session.playerColor,
      category: session.puzzle.category,
      rating: session.puzzle.rating,
      step: session.currentStep,
      totalSteps: session.totalPlayerMoves,
    });
    this.ui.showFeedback(outcome.message, 'ok', 1600);

    // Automatically play the opponent's response after a crisp beat.
    this.replyTimer = window.setTimeout(async () => {
      if (token !== this.demoAbort || !this.active || this.session !== session) return;
      const reply = session.applyOpponentReply();
      if (!reply) {
        this.busy = false;
        if (session.isSolved) this.finishPuzzle('Puzzle solved!');
        return;
      }
      await this.host.animateMove(reply.from, reply.to, reply.promotion as 'q' | 'r' | 'b' | 'n' | undefined, true);
      if (token !== this.demoAbort || !this.active) return;
      this.host.highlightSquares({ lastFrom: reply.from, lastTo: reply.to });
      this.busy = false;
      if (session.isSolved) {
        this.finishPuzzle('Puzzle solved!');
      }
    }, fast ? 180 : 380);
  }

  private finishPuzzle(feedbackText: string): void {
    const session = this.session;
    if (!session) return;
    this.host.playSound(session.isSolved ? 'complete' : 'wrong');
    if (session.isSolved && this.progress.prefs.visualStyle === 'manhwa') {
      this.ui.showManhwaBanner(session.chess.isCheckmate() ? 'CHECKMATE!' : 'TACTICAL BREAKTHROUGH');
    }

    let delta = 0;
    if (!this.recorded) {
      this.recorded = true;
      const res = recordAttempt(this.progress, {
        id: session.puzzle.id,
        category: session.puzzle.category,
        puzzleRating: session.puzzle.rating,
        solved: session.isSolved,
        attempts: Math.max(1, session.attemptCount),
        wrongMoves: session.wrongMoveCount,
        hintsUsed: session.hintCount,
        timeMs: session.elapsedMs,
      });
      delta = res.delta;
      saveProgress(this.progress);
    }

    this.ui.updateHeader({
      objective: session.objective,
      playerColor: session.playerColor,
      category: session.puzzle.category,
      rating: session.puzzle.rating,
      step: session.totalPlayerMoves,
      totalSteps: session.totalPlayerMoves,
      finished: true,
    });
    this.ui.setControlsDisabled(false, true);
    this.ui.showFeedback(feedbackText, session.isSolved ? 'ok' : 'hint', 2400);
    this.ui.showCompletion(
      session.buildCompletionSummary(delta, this.progress.rating, isProvisional(this.progress))
    );
  }

  private triggerHint(): void {
    const session = this.session;
    if (!session || session.isFinished || this.busy) return;
    const hint = session.getHint();
    if (!hint) return;
    this.host.playSound('hint');
    this.host.highlightSquares({ from: hint.from, to: hint.to });
    this.ui.showFeedback(hint.message, 'hint', 3400);
  }

  private retryCurrent(): void {
    const session = this.session;
    if (!session) return;
    this.demoAbort++;
    clearTimeout(this.replyTimer);
    this.busy = false;
    session.retry();
    this.ui.hideCompletion();
    this.ui.setControlsDisabled(false, false);
    this.host.clearHighlights();
    this.host.loadPosition(session.chess.fen(), session.playerColor);
    this.host.highlightSquares({ lastFrom: session.setupMove.from, lastTo: session.setupMove.to });
    this.ui.updateHeader({
      objective: session.objective,
      playerColor: session.playerColor,
      category: session.puzzle.category,
      rating: session.puzzle.rating,
      step: 0,
      totalSteps: session.totalPlayerMoves,
    });
    this.ui.showFeedback('Position reset — try again.', 'neutral', 1800);
  }

  private async skipCurrent(): Promise<void> {
    const session = this.session;
    if (session && !session.isFinished && !this.recorded) {
      this.recorded = true;
      recordAttempt(this.progress, {
        id: session.puzzle.id,
        category: session.puzzle.category,
        puzzleRating: session.puzzle.rating,
        solved: false,
        attempts: session.attemptCount,
        wrongMoves: session.wrongMoveCount,
        hintsUsed: session.hintCount,
        timeMs: session.elapsedMs,
      });
      saveProgress(this.progress);
    }
    await this.startPuzzle(this.progress.prefs.category, this.progress.prefs.difficulty);
  }

  private async showSolution(): Promise<void> {
    const session = this.session;
    if (!session || this.busy) return;
    const token = ++this.demoAbort;
    clearTimeout(this.replyTimer);
    const remaining = session.revealSolution();
    this.finishPuzzle(`Solution: ${session.solutionSan.join(' ')}`);
    await this.playDemoMoves(remaining, token);
  }

  private async reviewSolution(): Promise<void> {
    const session = this.session;
    if (!session) return;
    const token = ++this.demoAbort;
    clearTimeout(this.replyTimer);
    const full = session.getFullSolution();
    this.host.clearHighlights();
    this.host.loadPosition(full.fen, session.playerColor);
    await this.playDemoMoves(full.uciMoves, token);
  }

  private async playDemoMoves(uciList: string[], token: number): Promise<void> {
    this.busy = true;
    const fast = this.progress.prefs.reducedAnimations;
    for (const uci of uciList) {
      await new Promise((r) => setTimeout(r, fast ? 320 : 620));
      if (token !== this.demoAbort || !this.active) return;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = uci[4] as 'q' | 'r' | 'b' | 'n' | undefined;
      await this.host.animateMove(from, to, promo, true);
      if (token !== this.demoAbort || !this.active) return;
      this.host.highlightSquares({ lastFrom: from, lastTo: to });
    }
    this.busy = false;
  }

  exit(): void {
    this.demoAbort++;
    clearTimeout(this.replyTimer);
    this.busy = false;
    this.active = false;
    this.session = undefined;
    this.ui.hideAll();
    this.host.clearHighlights();
    this.host.onExitPuzzleMode();
  }

  dispose(): void {
    this.exit();
    window.removeEventListener('keydown', this.keyHandler);
    this.ui.dispose();
  }
}
