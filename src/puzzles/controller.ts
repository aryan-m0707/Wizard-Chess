import { Chess } from 'chess.js';
import type { AnalysisResult } from '../game/ai';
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
  loadPosition(fen: string, playerColor: 'w' | 'b', resetCamera?: boolean): void;
  animateMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n', fast?: boolean): Promise<void>;
  slideMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n', durationSec?: number): Promise<void>;
  setAnalysisArrows(arrows: readonly { from: string; to: string }[]): void;
  clearAnalysisArrows(): void;
  analyzePosition?(fen: string): Promise<AnalysisResult | null>;
  cancelAnalysis?(): void;
  highlightSquares(squares: { from?: string; to?: string; lastFrom?: string; lastTo?: string; wrong?: string }): void;
  clearHighlights(): void;
  clearSelection(): void;
  playSound(kind: 'correct' | 'wrong' | 'complete' | 'hint' | 'select'): void;
  checkAlternative?: AlternativeChecker;
  onEnterPuzzleMode(): void;
  onExitPuzzleMode(): void;
}

interface TimelineStep {
  fen: string;
  lastFrom?: string;
  lastTo?: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  san?: string;
  isPlayer?: boolean;
}

/**
 * Coordinates the Puzzle Dashboard, lazy-loaded PuzzleStore, headless PuzzleSession,
 * step-by-step move timeline navigation, persistent local progression, and thin 3D board host.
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
  private token = 0;
  private replyTimer = 0;
  private keyHandler: (e: KeyboardEvent) => void;

  // Step-by-step timeline for manual Forward/Backward inspection (play & solution review).
  private timeline: TimelineStep[] = [];
  private navIndex = 0;
  private navMode: 'play' | 'solution' = 'play';
  private analysisEnabled = false;
  private analysisToken = 0;

  constructor(host: PuzzleHost) {
    this.host = host;
    this.progress = loadProgress();
    this.ui = new PuzzleUI(host.root, host.arenas, {
      onCloseDashboard: () => this.exit(),
      onStartPuzzle: (cat, diff) => void this.startPuzzle(cat, diff),
      onQuickPuzzle: () => void this.startPuzzle('mixed', 'auto'),
      onContinueTraining: () => void this.startPuzzle(this.progress.prefs.category, this.progress.prefs.difficulty),
      onPrefChange: (partial) => this.updatePrefs(partial),
      onHint: () => this.triggerHint(),
      onRetry: () => this.retryCurrent(),
      onSkip: () => void this.skipCurrent(),
      onSolution: () => this.showSolution(),
      onNext: () => void this.startPuzzle(this.progress.prefs.category, this.progress.prefs.difficulty),
      onReviewSolution: () => this.reviewSolution(),
      onStepTo: (idx) => this.stepTo(idx),
      onStepFirst: () => this.stepTo(0),
      onStepPrev: () => this.stepTo(this.navIndex - 1),
      onStepNext: () => this.stepTo(this.navIndex + 1),
      onStepLast: () => this.stepTo(this.timeline.length - 1),
      onOpenDashboard: () => void this.openDashboard(),
      onExitToMenu: () => this.exit(),
      onToggleAnalysis: () => this.toggleAnalysis(),
    });

    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.active) return;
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
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.stepTo(this.navIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.stepTo(this.navIndex + 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        this.stepTo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        this.stepTo(this.timeline.length - 1);
      } else if (e.key.toLowerCase() === 'h') {
        this.triggerHint();
      } else if (e.key.toLowerCase() === 'r') {
        this.retryCurrent();
      } else if (e.key.toLowerCase() === 'n') {
        void this.startPuzzle(this.progress.prefs.category, this.progress.prefs.difficulty);
      } else if (e.key.toLowerCase() === 'a') {
        this.toggleAnalysis();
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
    return (
      this.active &&
      !!this.session &&
      !this.session.isFinished &&
      this.navMode === 'play' &&
      this.navIndex === this.timeline.length - 1 &&
      !this.busy &&
      this.ui.dashboardEl.classList.contains('hidden') &&
      this.session.chess.turn() === this.session.playerColor
    );
  }

  get playerColor(): 'w' | 'b' {
    return this.session?.playerColor ?? 'w';
  }

  getRatingBadge(): string {
    return `${this.progress.rating}${isProvisional(this.progress) ? '?' : ''}`;
  }

  async openDashboard(): Promise<void> {
    this.token++;
    clearTimeout(this.replyTimer);
    this.busy = false;
    if (!this.active) {
      this.active = true;
      this.host.onEnterPuzzleMode();
    }
    this.ui.renderDashboard(this.progress);
    this.ui.showDashboard();
    if (!this.manifest) {
      try {
        this.manifest = await this.store.getManifest();
      } catch {
        // Offline before initial download; UI remains graceful.
      }
    }
  }

  private updatePrefs(partial: Partial<PuzzleProgressState['prefs']>): void {
    this.progress.prefs = { ...this.progress.prefs, ...partial };
    saveProgress(this.progress);
    this.ui.renderDashboard(this.progress);
  }

  private async startPuzzle(category: PuzzleCategory, difficulty: PuzzleDifficulty): Promise<void> {
    const token = ++this.token;
    clearTimeout(this.replyTimer);
    this.busy = true;
    this.recorded = false;
    this.progress.prefs.category = category;
    this.progress.prefs.difficulty = difficulty;
    saveProgress(this.progress);

    this.ui.showHud();
    this.ui.hideCompletion();
    this.ui.setControlsDisabled(true);
    this.ui.updateStepper([], 0, 'play');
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
      if (token !== this.token || !this.active) return;
      await this.mountPuzzle(puzzle, token);
    } catch {
      if (token !== this.token) return;
      this.busy = false;
      this.ui.showFeedback('Puzzle pack unavailable offline. Check connection and retry.', 'bad', 0);
      this.ui.setControlsDisabled(false, true);
    }
  }

  private toggleAnalysis(): void {
    this.analysisEnabled = !this.analysisEnabled;
    if (!this.analysisEnabled) {
      this.analysisToken++;
      this.host.cancelAnalysis?.();
      this.host.clearAnalysisArrows();
      this.ui.setAnalysisState(false);
      return;
    }
    this.ui.setAnalysisState(true, { whiteCp: 0, pending: true });
    this.refreshAnalysis();
  }

  private refreshAnalysis(): void {
    if (!this.analysisEnabled || !this.active || !this.host.analyzePosition) return;
    const step = this.timeline[this.navIndex];
    const fen = step?.fen ?? this.session?.chess.fen();
    if (!fen) return;
    const myToken = ++this.analysisToken;
    this.ui.setAnalysisState(true, { whiteCp: 0, pending: true });
    void this.host.analyzePosition(fen).then((res) => {
      if (myToken !== this.analysisToken || !this.analysisEnabled || !this.active) return;
      if (!res) {
        this.ui.setAnalysisState(true, { whiteCp: 0, pending: false });
        return;
      }
      this.ui.setAnalysisState(true, { whiteCp: res.whiteCp, whiteMate: res.whiteMate });
      const arrows = res.lines.slice(0, 2).map((l) => ({
        from: l.uci.slice(0, 2),
        to: l.uci.slice(2, 4),
      }));
      this.host.setAnalysisArrows(arrows);
    });
  }

  private async mountPuzzle(puzzle: PuzzleRecord, token: number): Promise<void> {
    const session = new PuzzleSession(puzzle);
    this.session = session;
    this.recorded = false;
    this.navMode = 'play';
    this.host.clearAnalysisArrows();
    const setup = session.setupMove;
    this.timeline = [
      {
        fen: session.chess.fen(),
        lastFrom: setup.from,
        lastTo: setup.to,
      },
    ];
    this.navIndex = 0;

    this.ui.hideCompletion();
    this.ui.updateHeader({
      objective: session.objective,
      playerColor: session.playerColor,
      category: puzzle.category,
      rating: puzzle.rating,
    });
    this.host.clearHighlights();
    this.host.loadPosition(puzzle.fen, session.playerColor, true);

    const fast = this.progress.prefs.reducedAnimations;
    await new Promise((r) => setTimeout(r, fast ? 120 : 260));
    if (token !== this.token || !this.active) return;

    await this.host.slideMove(setup.from, setup.to, setup.promotion as 'q' | 'r' | 'b' | 'n' | undefined, fast ? 0.16 : 0.28);
    if (token !== this.token || !this.active) return;

    this.host.highlightSquares({ lastFrom: setup.from, lastTo: setup.to });
    this.busy = false;
    this.ui.setControlsDisabled(false, false);
    this.syncStepper();
    this.refreshAnalysis();
    this.ui.showFeedback(
      `${session.playerColor === 'w' ? 'White' : 'Black'} to move`,
      'neutral',
      1800
    );
  }

  private syncStepper(): void {
    this.ui.updateStepper(this.timeline, this.navIndex, this.navMode);
  }

  private stepTo(index: number): void {
    const session = this.session;
    if (!session || !this.timeline.length) return;
    if (this.replyTimer) {
      clearTimeout(this.replyTimer);
      this.replyTimer = 0;
    }
    const clamped = Math.max(0, Math.min(this.timeline.length - 1, index));
    if (clamped === this.navIndex) return;
    const prevIndex = this.navIndex;
    const prevStep = this.timeline[prevIndex];
    const step = this.timeline[clamped];
    this.navIndex = clamped;
    this.host.clearSelection();
    this.host.clearAnalysisArrows();
    const myToken = ++this.token;

    if (clamped === prevIndex + 1 && step.lastFrom && step.lastTo) {
      // Smoothly walk/slide the piece forward when stepping 1 ply ahead.
      this.host.loadPosition(prevStep.fen, session.playerColor, false);
      this.busy = true;
      void this.host.slideMove(step.lastFrom, step.lastTo, step.promotion, 0.22)
        .finally(() => {
          if (myToken === this.token) this.busy = false;
        })
        .then(() => {
          if (myToken !== this.token || !this.active) return;
          this.host.highlightSquares({ lastFrom: step.lastFrom, lastTo: step.lastTo });
          this.refreshAnalysis();
        });
    } else if (clamped === prevIndex - 1 && prevStep.lastFrom && prevStep.lastTo) {
      // Smoothly slide the moved piece back when stepping 1 ply backward.
      this.host.loadPosition(prevStep.fen, session.playerColor, false);
      this.busy = true;
      void this.host.slideMove(prevStep.lastTo, prevStep.lastFrom, undefined, 0.18)
        .catch(() => {})
        .finally(() => {
          if (myToken === this.token) this.busy = false;
        })
        .then(() => {
          if (myToken !== this.token || !this.active) return;
          this.host.loadPosition(step.fen, session.playerColor, false);
          if (step.lastFrom && step.lastTo) {
            this.host.highlightSquares({ lastFrom: step.lastFrom, lastTo: step.lastTo });
          } else {
            this.host.clearHighlights();
          }
          this.refreshAnalysis();
        });
    } else {
      this.busy = false;
      this.host.loadPosition(step.fen, session.playerColor, false);
      if (step.lastFrom && step.lastTo) {
        this.host.highlightSquares({ lastFrom: step.lastFrom, lastTo: step.lastTo });
      } else {
        this.host.clearHighlights();
      }
      this.refreshAnalysis();
    }

    this.host.playSound('select');
    this.syncStepper();
    if (this.navMode === 'play' && this.navIndex < this.timeline.length - 1 && !session.isFinished) {
      this.ui.showFeedback('Viewing earlier move — step forward to resume.', 'neutral', 1800);
    }
  }

  private buildSolutionTimeline(session: PuzzleSession): TimelineStep[] {
    const full = session.getFullSolution();
    const chess = new Chess(full.fen);
    const steps: TimelineStep[] = [
      {
        fen: chess.fen(),
        lastFrom: session.setupMove.from,
        lastTo: session.setupMove.to,
      },
    ];
    for (let i = 0; i < full.uciMoves.length; i++) {
      const uci = full.uciMoves[i];
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
      });
      if (!move) break;
      steps.push({
        fen: chess.fen(),
        lastFrom: move.from,
        lastTo: move.to,
        promotion: move.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
        san: move.san,
        isPlayer: i % 2 === 0,
      });
    }
    return steps;
  }

  /** Handles a player move coming from the 3D board (drag, click, promotion, or future voice/AR). */
  async submitMove(from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): Promise<void> {
    const session = this.session;
    if (!session || !this.canPlayerMove) return;
    const token = this.token;
    const fast = this.progress.prefs.reducedAnimations;

    const outcome = session.submitMove(from, to, promotion);
    if (outcome.kind === 'inactive') return;
    if (outcome.kind === 'illegal') {
      this.host.clearSelection();
      this.host.playSound('wrong');
      this.ui.showFeedback(outcome.message, 'bad', 1600);
      return;
    }

    if (outcome.kind === 'wrong') {
      const prevFen = session.chess.fen();
      let isAlt = false;
      if (this.host.checkAlternative && outcome.san && (outcome.san.includes('x') || outcome.san.includes('+'))) {
        const expected = session.expectedUci;
        if (expected) {
          this.busy = true;
          this.ui.showFeedback('Checking move…', 'neutral', 0);
          isAlt = await session.verifyAlternative(from, to, promotion, this.host.checkAlternative);
          this.busy = false;
          if (token !== this.token || !this.active) return;
        }
      }
      if (isAlt && session.chess.fen() !== prevFen) {
        await this.host.animateMove(from, to, promotion, fast);
        this.timeline.push({ fen: session.chess.fen(), lastFrom: from, lastTo: to, san: outcome.san, isPlayer: true });
        this.navIndex = this.timeline.length - 1;
        this.host.highlightSquares({ lastFrom: from, lastTo: to });
        this.syncStepper();
        this.finishPuzzle('Alternative winning move accepted!');
        return;
      }
      this.host.clearSelection();
      this.host.playSound('wrong');
      this.host.highlightSquares({ wrong: to });
      this.ui.showFeedback(outcome.message, 'bad', 2200);
      return;
    }

    this.busy = true;
    try {
      await this.host.animateMove(outcome.from!, outcome.to!, outcome.promotion, fast);
    } catch (err) {
      console.error('Puzzle move animation failed', err);
      this.host.loadPosition(session.chess.fen(), session.playerColor, false);
    } finally {
      if (token === this.token) this.busy = false;
    }
    if (token !== this.token || !this.active) return;
    this.timeline.push({
      fen: session.chess.fen(),
      lastFrom: outcome.from,
      lastTo: outcome.to,
      san: outcome.san,
      isPlayer: true,
    });
    this.navIndex = this.timeline.length - 1;
    this.host.highlightSquares({ lastFrom: outcome.from, lastTo: outcome.to });
    this.syncStepper();

    if (outcome.kind === 'complete' || outcome.kind === 'alternative') {
      this.finishPuzzle(outcome.message);
      return;
    }

    this.host.playSound('correct');
    this.ui.updateHeader({
      objective: session.objective,
      playerColor: session.playerColor,
      category: session.puzzle.category,
      rating: session.puzzle.rating,
    });
    this.ui.showFeedback(outcome.message, 'ok', 1600);

    this.busy = true;
    this.replyTimer = window.setTimeout(async () => {
      this.replyTimer = 0;
      if (token !== this.token || !this.active || this.session !== session) {
        if (token === this.token) this.busy = false;
        return;
      }
      const reply = session.applyOpponentReply();
      if (!reply) {
        this.busy = false;
        if (session.isSolved) this.finishPuzzle('Puzzle solved!');
        return;
      }
      try {
        await this.host.slideMove(reply.from, reply.to, reply.promotion as 'q' | 'r' | 'b' | 'n' | undefined, fast ? 0.16 : 0.28);
      } catch (err) {
        console.error('Puzzle reply animation failed', err);
        this.host.loadPosition(session.chess.fen(), session.playerColor, false);
      } finally {
        if (token === this.token) this.busy = false;
      }
      if (token !== this.token || !this.active) return;
      this.timeline.push({
        fen: session.chess.fen(),
        lastFrom: reply.from,
        lastTo: reply.to,
        promotion: reply.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
        san: reply.san,
        isPlayer: false,
      });
      this.navIndex = this.timeline.length - 1;
      this.host.highlightSquares({ lastFrom: reply.from, lastTo: reply.to });
      this.syncStepper();
      this.refreshAnalysis();
      if (session.isSolved) {
        this.finishPuzzle('Puzzle solved!');
      }
    }, fast ? 180 : 340);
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
    });
    this.ui.setControlsDisabled(false, true);
    this.refreshAnalysis();
    this.ui.showFeedback(feedbackText, session.isSolved ? 'ok' : 'hint', 2400);
    this.ui.showCompletion(
      session.buildCompletionSummary(delta, this.progress.rating, isProvisional(this.progress))
    );
  }

  private triggerHint(): void {
    const session = this.session;
    if (!session || session.isFinished || this.busy) return;
    // Snap back to live position if inspecting an earlier ply.
    if (this.navIndex !== this.timeline.length - 1) this.stepTo(this.timeline.length - 1);
    const hint = session.getHint();
    if (!hint) return;
    this.host.playSound('hint');
    this.host.highlightSquares({ from: hint.from, to: hint.to });
    this.ui.showFeedback(hint.message, 'hint', 3400);
  }

  private retryCurrent(): void {
    const session = this.session;
    if (!session) return;
    this.token++;
    clearTimeout(this.replyTimer);
    this.busy = false;
    this.navMode = 'play';
    session.retry();
    this.timeline = [
      {
        fen: session.chess.fen(),
        lastFrom: session.setupMove.from,
        lastTo: session.setupMove.to,
      },
    ];
    this.navIndex = 0;
    this.ui.hideCompletion();
    this.ui.setControlsDisabled(false, false);
    this.host.clearHighlights();
    this.host.loadPosition(session.chess.fen(), session.playerColor, false);
    this.host.highlightSquares({ lastFrom: session.setupMove.from, lastTo: session.setupMove.to });
    this.syncStepper();
    this.ui.updateHeader({
      objective: session.objective,
      playerColor: session.playerColor,
      category: session.puzzle.category,
      rating: session.puzzle.rating,
    });
    this.refreshAnalysis();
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

  /** Enter manual step-by-step Solution inspection (no forced fast auto-animation). */
  private showSolution(): void {
    const session = this.session;
    if (!session || this.busy) return;
    this.token++;
    clearTimeout(this.replyTimer);
    session.revealSolution();
    this.timeline = this.buildSolutionTimeline(session);
    this.navMode = 'solution';
    this.navIndex = 0;
    this.host.clearSelection();
    this.host.loadPosition(this.timeline[0].fen, session.playerColor, false);
    this.host.highlightSquares({ lastFrom: this.timeline[0].lastFrom, lastTo: this.timeline[0].lastTo });
    this.syncStepper();
    this.finishPuzzle('Use < and > (or Arrow keys) to step through the solution.');
  }

  /** Review the solution line manually step-by-step from the start position. */
  private reviewSolution(): void {
    const session = this.session;
    if (!session) return;
    this.token++;
    clearTimeout(this.replyTimer);
    this.busy = false;
    this.timeline = this.buildSolutionTimeline(session);
    this.navMode = 'solution';
    // Step right to the first solution move when opening Review, keeping Back available.
    this.navIndex = Math.min(1, this.timeline.length - 1);
    this.ui.hideCompletion();
    const step = this.timeline[this.navIndex];
    this.host.clearSelection();
    this.host.loadPosition(step.fen, session.playerColor, false);
    if (step.lastFrom && step.lastTo) {
      this.host.highlightSquares({ lastFrom: step.lastFrom, lastTo: step.lastTo });
    }
    this.syncStepper();
    this.ui.showFeedback('Step through with < and > or tap a move.', 'hint', 2800);
  }

  exit(): void {
    this.token++;
    this.analysisToken++;
    clearTimeout(this.replyTimer);
    this.busy = false;
    this.active = false;
    this.session = undefined;
    this.timeline = [];
    this.navIndex = 0;
    this.host.cancelAnalysis?.();
    this.host.clearAnalysisArrows();
    this.ui.setAnalysisState(false);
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
