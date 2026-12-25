export type PuzzleCategory =
  | 'mixed'
  | 'checkmate'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'discoveredAttack'
  | 'sacrifice'
  | 'endgame'
  | 'defensive'
  | 'promotion'
  | 'opening'
  | 'middlegame';

export type ConcretePuzzleCategory = Exclude<PuzzleCategory, 'mixed'>;

export type PuzzleDifficulty = 'auto' | 'beginner' | 'intermediate' | 'advanced' | 'master';
export type ConcretePuzzleTier = Exclude<PuzzleDifficulty, 'auto'>;

export type TrainingPreset = 'standard' | 'fast-classic' | 'manhwa' | 'mobile-lite';

/** Compact on-disk row: [id, fen, uciMoves, rating, themesCsv, openingTag]. */
export type RawPuzzleRow = [string, string, string, number, string, string];

export interface PuzzleRecord {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
  opening: string;
  category: ConcretePuzzleCategory;
  tier: ConcretePuzzleTier;
  /** Color of the solver (side to move AFTER moves[0] setup move). */
  playerColor: 'w' | 'b';
}

export interface PuzzlePackMeta {
  id: string;
  category: ConcretePuzzleCategory;
  tier: ConcretePuzzleTier;
  file: string;
  count: number;
  minRating: number;
  maxRating: number;
  bytes: number;
  gzipBytes: number;
}

export interface PuzzleManifest {
  version: number;
  source: string;
  sourceUrl: string;
  generatedAt: string;
  totalPuzzles: number;
  totalPacks: number;
  ratingRange: [number, number];
  rawBytes: number;
  gzipBytes: number;
  categories: ConcretePuzzleCategory[];
  tiers: { id: ConcretePuzzleTier; label: string; min: number; max: number }[];
  packs: PuzzlePackMeta[];
}

export interface CategoryStats {
  attempted: number;
  solved: number;
  totalMs: number;
}

export interface PuzzleAttemptRecord {
  id: string;
  category: ConcretePuzzleCategory;
  rating: number;
  solved: boolean;
  attempts: number;
  hintsUsed: number;
  timeMs: number;
  ratingDelta: number;
  timestamp: number;
}

export interface PuzzlePreferences {
  category: PuzzleCategory;
  difficulty: PuzzleDifficulty;
  preset: TrainingPreset;
  arenaId: string;
  visualStyle: 'classic' | 'manhwa';
  reducedAnimations: boolean;
}

/** Local persistent progression state — structured for future cloud sync. */
export interface PuzzleProgressState {
  version: 1;
  updatedAt: number;
  rating: number;
  ratingGames: number;
  attempted: number;
  solved: number;
  currentStreak: number;
  bestStreak: number;
  totalSolveMs: number;
  byCategory: Partial<Record<ConcretePuzzleCategory, CategoryStats>>;
  recentIds: string[];
  recentActivity: PuzzleAttemptRecord[];
  prefs: PuzzlePreferences;
}

export type MoveFeedbackKind =
  | 'correct'
  | 'complete'
  | 'alternative'
  | 'wrong'
  | 'illegal'
  | 'inactive';

export interface PuzzleMoveOutcome {
  kind: MoveFeedbackKind;
  san?: string;
  from?: string;
  to?: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  message: string;
  needsOpponentReply?: boolean;
  hintUsed?: boolean;
}

export interface PuzzleHint {
  level: 1 | 2 | 3;
  from: string;
  to?: string;
  san?: string;
  message: string;
}

export interface PuzzleCompletionSummary {
  puzzleId: string;
  category: ConcretePuzzleCategory;
  themes: string[];
  rating: number;
  solved: boolean;
  revealed: boolean;
  attempts: number;
  wrongMoves: number;
  hintsUsed: number;
  timeMs: number;
  ratingDelta: number;
  newRating: number;
  provisional: boolean;
  explanation: string;
  solutionSan: string[];
}
