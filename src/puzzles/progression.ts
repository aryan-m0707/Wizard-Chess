import type {
  ConcretePuzzleCategory,
  PuzzleAttemptRecord,
  PuzzlePreferences,
  PuzzleProgressState,
} from './types';

export const PUZZLE_PROGRESS_KEY = 'wizards.puzzles.v1';
const MAX_RECENT_IDS = 300;
const MAX_RECENT_ACTIVITY = 12;

export const DEFAULT_PUZZLE_PREFS: PuzzlePreferences = {
  category: 'mixed',
  difficulty: 'auto',
  preset: 'standard',
  arenaId: 'sanctum',
  visualStyle: 'classic',
  reducedAnimations: false,
};

export function createDefaultProgress(): PuzzleProgressState {
  return {
    version: 1,
    updatedAt: Date.now(),
    rating: 1200,
    ratingGames: 0,
    attempted: 0,
    solved: 0,
    currentStreak: 0,
    bestStreak: 0,
    totalSolveMs: 0,
    byCategory: {},
    recentIds: [],
    recentActivity: [],
    prefs: { ...DEFAULT_PUZZLE_PREFS },
  };
}

export function loadProgress(storage?: Pick<Storage, 'getItem'>): PuzzleProgressState {
  const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!s) return createDefaultProgress();
  try {
    const raw = s.getItem(PUZZLE_PROGRESS_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<PuzzleProgressState>;
    if (parsed.version !== 1) return createDefaultProgress();
    const def = createDefaultProgress();
    return {
      ...def,
      ...parsed,
      rating: typeof parsed.rating === 'number' && Number.isFinite(parsed.rating)
        ? Math.max(400, Math.min(3200, Math.round(parsed.rating))) : def.rating,
      byCategory: parsed.byCategory && typeof parsed.byCategory === 'object' ? parsed.byCategory : {},
      recentIds: Array.isArray(parsed.recentIds) ? parsed.recentIds.slice(-MAX_RECENT_IDS) : [],
      recentActivity: Array.isArray(parsed.recentActivity) ? parsed.recentActivity.slice(0, MAX_RECENT_ACTIVITY) : [],
      prefs: { ...DEFAULT_PUZZLE_PREFS, ...(parsed.prefs ?? {}) },
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(state: PuzzleProgressState, storage?: Pick<Storage, 'setItem'>): void {
  const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!s) return;
  try {
    state.updatedAt = Date.now();
    s.setItem(PUZZLE_PROGRESS_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota / private browsing errors cleanly.
  }
}

export function isProvisional(state: PuzzleProgressState): boolean {
  return state.ratingGames < 10;
}

export function getAccuracy(state: PuzzleProgressState): number {
  return state.attempted > 0 ? Math.round((state.solved / state.attempted) * 100) : 0;
}

export function getAverageSolveMs(state: PuzzleProgressState): number {
  return state.solved > 0 ? Math.round(state.totalSolveMs / state.solved) : 0;
}

/**
 * Elo-based puzzle rating delta with provisional K-factor:
 * - Clean first-try solve (0 wrong moves, 0 hints): score = 1.0
 * - Solved with 1 wrong move or 1 hint: partial credit (0.6 / 0.5)
 * - Solved with multiple hints/errors: small credit (0.25)
 * - Failed / revealed solution: score = 0.0
 */
export function computePuzzleRatingDelta(
  playerRating: number,
  puzzleRating: number,
  ratingGames: number,
  solved: boolean,
  wrongMoves: number,
  hintsUsed: number
): number {
  const k = ratingGames < 10 ? 48 : ratingGames < 30 ? 32 : 20;
  const expected = 1 / (1 + Math.pow(10, (puzzleRating - playerRating) / 400));
  let score = 0;
  if (solved) {
    if (wrongMoves === 0 && hintsUsed === 0) score = 1;
    else if (wrongMoves + hintsUsed === 1) score = 0.55;
    else score = 0.25;
  }
  const delta = Math.round(k * (score - expected));
  // Ensure clean solves against peers always feel rewarding (+1 min) and clean failures drop gently (-1 min).
  if (solved && wrongMoves === 0 && hintsUsed === 0 && delta < 1) return 1;
  if (!solved && delta > -1) return -1;
  return delta;
}

export function recordAttempt(
  state: PuzzleProgressState,
  input: {
    id: string;
    category: ConcretePuzzleCategory;
    puzzleRating: number;
    solved: boolean;
    attempts: number;
    wrongMoves: number;
    hintsUsed: number;
    timeMs: number;
  }
): { delta: number; entry: PuzzleAttemptRecord } {
  const delta = computePuzzleRatingDelta(
    state.rating,
    input.puzzleRating,
    state.ratingGames,
    input.solved,
    input.wrongMoves,
    input.hintsUsed
  );
  state.rating = Math.max(400, Math.min(3200, state.rating + delta));
  state.ratingGames++;
  state.attempted++;
  const cleanSolve = input.solved && input.wrongMoves === 0 && input.hintsUsed === 0;
  if (input.solved) {
    state.solved++;
    state.totalSolveMs += Math.max(0, input.timeMs);
    if (cleanSolve) {
      state.currentStreak++;
      if (state.currentStreak > state.bestStreak) state.bestStreak = state.currentStreak;
    } else {
      state.currentStreak = 0;
    }
  } else {
    state.currentStreak = 0;
  }

  const cat = state.byCategory[input.category] ?? { attempted: 0, solved: 0, totalMs: 0 };
  cat.attempted++;
  if (input.solved) {
    cat.solved++;
    cat.totalMs += Math.max(0, input.timeMs);
  }
  state.byCategory[input.category] = cat;

  if (!state.recentIds.includes(input.id)) {
    state.recentIds.push(input.id);
    if (state.recentIds.length > MAX_RECENT_IDS) state.recentIds.splice(0, state.recentIds.length - MAX_RECENT_IDS);
  }

  const entry: PuzzleAttemptRecord = {
    id: input.id,
    category: input.category,
    rating: input.puzzleRating,
    solved: input.solved,
    attempts: input.attempts,
    hintsUsed: input.hintsUsed,
    timeMs: input.timeMs,
    ratingDelta: delta,
    timestamp: Date.now(),
  };
  state.recentActivity.unshift(entry);
  if (state.recentActivity.length > MAX_RECENT_ACTIVITY) {
    state.recentActivity.length = MAX_RECENT_ACTIVITY;
  }
  state.updatedAt = Date.now();
  return { delta, entry };
}

/** Merge hook reserved for future authenticated cloud sync (latest timestamp wins prefs/rating). */
export function mergeProgressState(
  local: PuzzleProgressState,
  remote: PuzzleProgressState
): PuzzleProgressState {
  const newer = remote.updatedAt >= local.updatedAt ? remote : local;
  const recentIds = Array.from(new Set([...local.recentIds, ...remote.recentIds])).slice(-MAX_RECENT_IDS);
  const activityMap = new Map<string, PuzzleAttemptRecord>();
  for (const a of [...local.recentActivity, ...remote.recentActivity]) {
    activityMap.set(`${a.id}:${a.timestamp}`, a);
  }
  const recentActivity = [...activityMap.values()]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_RECENT_ACTIVITY);
  return {
    ...newer,
    recentIds,
    recentActivity,
  };
}
