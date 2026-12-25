import { Chess, type Move } from 'chess.js';
import { formatObjective } from './catalog.ts';
import { buildGroundedExplanation } from './explanation.ts';
import type {
  PuzzleCompletionSummary,
  PuzzleHint,
  PuzzleMoveOutcome,
  PuzzleRecord,
} from './types.ts';

export type AlternativeChecker = (
  fen: string,
  candidateUci: string,
  expectedUci: string
) => Promise<boolean>;

function uciToParts(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
  };
}

/**
 * Pure, presentation-independent chess puzzle engine.
 * Reuses chess.js for validation, special rules (castling, en passant, promotion,
 * underpromotion), multi-move sequences, hints, and solution playback.
 * Exposes a voice-compatible Position snapshot for future Phase 14C AR/voice reuse.
 */
export class PuzzleSession {
  readonly puzzle: PuzzleRecord;
  readonly chess: Chess;
  readonly setupMove: Move;
  readonly playerColor: 'w' | 'b';
  readonly totalPlayerMoves: number;
  readonly objective: string;
  readonly explanation: string;
  readonly solutionSan: string[];

  private moveIndex = 1; // index into puzzle.moves (0 = opponent setup move already applied)
  private revision = 1;
  private attempts = 0;
  private wrongMoves = 0;
  private hintsUsed = 0;
  private hintLevel: 0 | 1 | 2 | 3 = 0;
  private solved = false;
  private revealed = false;
  private startedAt: number;
  private finishedAt?: number;
  private startFenAfterSetup: string;

  constructor(puzzle: PuzzleRecord, now = performance.now()) {
    this.puzzle = puzzle;
    this.chess = new Chess(puzzle.fen);
    const setup = this.chess.move(uciToParts(puzzle.moves[0]));
    if (!setup) {
      throw new Error(`Invalid setup move ${puzzle.moves[0]} for puzzle ${puzzle.id}`);
    }
    this.setupMove = setup;
    this.startFenAfterSetup = this.chess.fen();
    this.playerColor = this.chess.turn();
    this.totalPlayerMoves = Math.ceil((puzzle.moves.length - 1) / 2);
    this.objective = formatObjective(puzzle.themes, this.totalPlayerMoves);
    const info = buildGroundedExplanation(puzzle);
    this.explanation = info.summary;
    this.solutionSan = info.solutionSan;
    this.startedAt = now;
  }

  /** Compatible with src/voice/session.ts Position interface for future AR & voice reuse. */
  getVoicePosition(matchId = `puzzle:${this.puzzle.id}`) {
    return {
      chess: this.chess,
      matchId,
      revision: this.revision,
      canMove: !this.isFinished && this.chess.turn() === this.playerColor,
    };
  }

  get isFinished(): boolean {
    return this.solved || this.revealed;
  }

  get isSolved(): boolean {
    return this.solved;
  }

  get isRevealed(): boolean {
    return this.revealed;
  }

  get currentStep(): number {
    return Math.floor((this.moveIndex - 1) / 2);
  }

  get expectedUci(): string | undefined {
    return this.puzzle.moves[this.moveIndex];
  }

  get attemptCount(): number {
    return this.attempts;
  }

  get wrongMoveCount(): number {
    return this.wrongMoves;
  }

  get hintCount(): number {
    return this.hintsUsed;
  }

  get elapsedMs(): number {
    return Math.max(0, Math.round((this.finishedAt ?? performance.now()) - this.startedAt));
  }

  /**
   * Checks a player move against the current puzzle position.
   * Distinguishes: illegal move, legal wrong move, exact solution, immediate checkmate alternative,
   * and optional async Stockfish-verified alternative winning move.
   */
  submitMove(
    from: string,
    to: string,
    promotion?: 'q' | 'r' | 'b' | 'n'
  ): PuzzleMoveOutcome {
    if (this.isFinished || this.chess.turn() !== this.playerColor) {
      return { kind: 'inactive', message: 'Wait for the position to be ready.' };
    }

    const expected = this.puzzle.moves[this.moveIndex];
    if (!expected) {
      return { kind: 'inactive', message: 'Puzzle already complete.' };
    }

    const legal = this.chess.moves({ verbose: true });
    const match = legal.find(
      (m) => m.from === from && m.to === to && (m.promotion ? m.promotion === (promotion ?? 'q') : true)
    );
    if (!match) {
      return { kind: 'illegal', message: 'That move is not legal here.' };
    }

    const actualUci = match.from + match.to + (match.promotion ?? '');
    this.attempts++;

    // Exact match to puzzle solution.
    if (actualUci === expected) {
      this.chess.move(match);
      this.revision++;
      this.moveIndex++;
      this.hintLevel = 0;

      if (this.moveIndex >= this.puzzle.moves.length) {
        this.solved = true;
        this.finishedAt = performance.now();
        return {
          kind: 'complete',
          san: match.san,
          from: match.from,
          to: match.to,
          promotion: match.promotion as PuzzleMoveOutcome['promotion'],
          message: this.chess.isCheckmate() ? `Checkmate! ${match.san}` : `Solved! ${match.san}`,
        };
      }
      return {
        kind: 'correct',
        san: match.san,
        from: match.from,
        to: match.to,
        promotion: match.promotion as PuzzleMoveOutcome['promotion'],
        needsOpponentReply: true,
        message: `Correct — ${match.san}`,
      };
    }

    // Immediate checkmate alternative is always accepted when delivering mate in 1.
    const test = new Chess(this.chess.fen());
    test.move(match);
    if (test.isCheckmate()) {
      this.chess.move(match);
      this.revision++;
      this.solved = true;
      this.finishedAt = performance.now();
      return {
        kind: 'alternative',
        san: match.san,
        from: match.from,
        to: match.to,
        promotion: match.promotion as PuzzleMoveOutcome['promotion'],
        message: `Checkmate alternative accepted! ${match.san}`,
      };
    }

    // Legal but wrong move — do NOT mutate board state.
    this.wrongMoves++;
    return {
      kind: 'wrong',
      san: match.san,
      from: match.from,
      to: match.to,
      promotion: match.promotion as PuzzleMoveOutcome['promotion'],
      message: `${match.san} is not the best move. Try again.`,
    };
  }

  /**
   * Optional bounded Stockfish verification for a legal non-matching move that
   * might be an equally crushing alternative solution.
   */
  async verifyAlternative(
    from: string,
    to: string,
    promotion: 'q' | 'r' | 'b' | 'n' | undefined,
    checker: AlternativeChecker
  ): Promise<boolean> {
    if (this.isFinished || this.chess.turn() !== this.playerColor) return false;
    const expected = this.puzzle.moves[this.moveIndex];
    if (!expected) return false;
    const candidateUci = from + to + (promotion ?? '');
    if (candidateUci === expected) return false;
    const fen = this.chess.fen();
    const ok = await checker(fen, candidateUci, expected);
    if (!ok || this.isFinished || this.chess.fen() !== fen) return false;
    const applied = this.chess.move({ from, to, promotion });
    if (!applied) return false;
    this.revision++;
    this.solved = true;
    this.wrongMoves = Math.max(0, this.wrongMoves - 1);
    this.finishedAt = performance.now();
    return true;
  }

  /** Applies the scripted opponent response after a correct non-final player move. */
  applyOpponentReply(): Move | null {
    if (this.isFinished || this.moveIndex >= this.puzzle.moves.length) return null;
    if (this.chess.turn() === this.playerColor) return null;
    const uci = this.puzzle.moves[this.moveIndex];
    const reply = this.chess.move(uciToParts(uci));
    if (!reply) return null;
    this.revision++;
    this.moveIndex++;
    if (this.moveIndex >= this.puzzle.moves.length) {
      this.solved = true;
      this.finishedAt = performance.now();
    }
    return reply;
  }

  /** Progressive 3-stage hint: 1 = piece square, 2 = destination, 3 = full SAN move. */
  getHint(): PuzzleHint | null {
    if (this.isFinished) return null;
    const expected = this.puzzle.moves[this.moveIndex];
    if (!expected) return null;
    const parts = uciToParts(expected);
    if (this.hintLevel < 3) {
      this.hintLevel = (this.hintLevel + 1) as 1 | 2 | 3;
      this.hintsUsed++;
    }
    const piece = this.chess.get(parts.from as Move['from']);
    const pieceLabel = piece
      ? ({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[piece.type])
      : 'piece';

    if (this.hintLevel === 1) {
      return {
        level: 1,
        from: parts.from,
        message: `Consider moving the ${pieceLabel} on ${parts.from}.`,
      };
    }
    if (this.hintLevel === 2) {
      return {
        level: 2,
        from: parts.from,
        to: parts.to,
        message: `Move the ${pieceLabel} from ${parts.from} to ${parts.to}.`,
      };
    }
    const preview = new Chess(this.chess.fen());
    const move = preview.move(parts);
    return {
      level: 3,
      from: parts.from,
      to: parts.to,
      san: move?.san ?? expected,
      message: `Best move: ${move?.san ?? expected}`,
    };
  }

  /** Marks puzzle as revealed and returns remaining UCI moves from current position. */
  revealSolution(): string[] {
    if (!this.solved && !this.revealed) {
      this.revealed = true;
      this.finishedAt = performance.now();
    }
    return this.puzzle.moves.slice(this.moveIndex);
  }

  /** Returns the full solution move list starting right after the opponent's setup move. */
  getFullSolution(): { fen: string; uciMoves: string[]; sanMoves: string[] } {
    return {
      fen: this.startFenAfterSetup,
      uciMoves: this.puzzle.moves.slice(1),
      sanMoves: this.solutionSan,
    };
  }

  /** Resets the current puzzle cleanly back to the position right after the setup move. */
  retry(): void {
    this.chess.load(this.startFenAfterSetup);
    this.moveIndex = 1;
    this.hintLevel = 0;
    this.solved = false;
    this.revealed = false;
    this.finishedAt = undefined;
    this.revision++;
  }

  /** Complete restart including timer reset (used when explicitly restarting). */
  restart(now = performance.now()): void {
    this.retry();
    this.attempts = 0;
    this.wrongMoves = 0;
    this.hintsUsed = 0;
    this.startedAt = now;
  }

  buildCompletionSummary(
    ratingDelta: number,
    newRating: number,
    provisional: boolean
  ): PuzzleCompletionSummary {
    return {
      puzzleId: this.puzzle.id,
      category: this.puzzle.category,
      themes: this.puzzle.themes,
      rating: this.puzzle.rating,
      solved: this.solved,
      revealed: this.revealed,
      attempts: this.attempts,
      wrongMoves: this.wrongMoves,
      hintsUsed: this.hintsUsed,
      timeMs: this.elapsedMs,
      ratingDelta,
      newRating,
      provisional,
      explanation: this.explanation,
      solutionSan: this.solutionSan,
    };
  }
}
