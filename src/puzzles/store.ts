import { CONCRETE_CATEGORIES, ratingToTier } from './catalog.ts';
import type {
  ConcretePuzzleCategory,
  ConcretePuzzleTier,
  PuzzleCategory,
  PuzzleDifficulty,
  PuzzleManifest,
  PuzzlePackMeta,
  PuzzleRecord,
  RawPuzzleRow,
} from './types.ts';

const MANIFEST_URL = '/puzzles/manifest.json';
const CACHE_NAME = 'wizards-puzzles-v1';
const MAX_CACHED_PACKS = 4;

function decodeRow(
  row: RawPuzzleRow,
  category: ConcretePuzzleCategory,
  tier: ConcretePuzzleTier
): PuzzleRecord {
  const [id, fen, movesStr, rating, themesCsv, opening] = row;
  // In Lichess puzzles, `fen` is BEFORE the opponent's setup move `moves[0]`,
  // so the solver's color is the OPPOSITE of the FEN active color.
  const parts = fen.split(' ');
  const setupTurn = parts[1] === 'b' ? 'b' : 'w';
  const playerColor = setupTurn === 'w' ? 'b' : 'w';
  return {
    id,
    fen,
    moves: movesStr.split(' ').filter(Boolean),
    rating,
    themes: themesCsv ? themesCsv.split(' ').filter(Boolean) : [],
    opening: opening || '',
    category,
    tier,
    playerColor,
  };
}

async function fetchCachedJson<T>(url: string): Promise<T> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(url);
      if (hit) return (await hit.json()) as T;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
      void cache.put(url, res.clone()).catch(() => { /* ignore storage quota */ });
      return (await res.json()) as T;
    } catch {
      // Fall through to plain fetch if Cache API is unavailable.
    }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  return (await res.json()) as T;
}

/**
 * Lazy-loading puzzle repository:
 * - Loads only manifest.json (~4 KB) upfront.
 * - Fetches individual category × tier shards (~15 KB gzipped) on demand.
 * - Keeps at most MAX_CACHED_PACKS decoded shards in RAM (LRU eviction).
 * - Persists downloaded shards in Cache API for instant offline replay.
 */
export class PuzzleStore {
  private manifest?: PuzzleManifest;
  private manifestPromise?: Promise<PuzzleManifest>;
  private packCache = new Map<string, PuzzleRecord[]>();
  private inFlight = new Map<string, Promise<PuzzleRecord[]>>();
  private mixedCursor = 0;

  async getManifest(): Promise<PuzzleManifest> {
    if (this.manifest) return this.manifest;
    this.manifestPromise ??= fetchCachedJson<PuzzleManifest>(MANIFEST_URL)
      .then((m) => {
        if (!m || m.version !== 1 || !Array.isArray(m.packs)) {
          throw new Error('Invalid puzzle manifest');
        }
        this.manifest = m;
        return m;
      })
      .catch((err) => {
        this.manifestPromise = undefined;
        throw err;
      });
    return this.manifestPromise;
  }

  private findPackMeta(
    manifest: PuzzleManifest,
    category: ConcretePuzzleCategory,
    tier: ConcretePuzzleTier
  ): PuzzlePackMeta | undefined {
    const exact = manifest.packs.find((p) => p.category === category && p.tier === tier);
    if (exact) return exact;
    // Fallback to any available tier for this category if a rare tier is empty.
    return manifest.packs.find((p) => p.category === category);
  }

  async loadPack(meta: PuzzlePackMeta): Promise<PuzzleRecord[]> {
    const existing = this.packCache.get(meta.id);
    if (existing) {
      // Touch LRU ordering
      this.packCache.delete(meta.id);
      this.packCache.set(meta.id, existing);
      return existing;
    }
    const pending = this.inFlight.get(meta.id);
    if (pending) return pending;

    const promise = fetchCachedJson<RawPuzzleRow[]>(`/puzzles/${meta.file}`)
      .then((rows) => {
        const records = rows.map((r) => decodeRow(r, meta.category, meta.tier));
        this.packCache.set(meta.id, records);
        if (this.packCache.size > MAX_CACHED_PACKS) {
          const oldestKey = this.packCache.keys().next().value;
          if (oldestKey !== undefined) this.packCache.delete(oldestKey);
        }
        this.inFlight.delete(meta.id);
        return records;
      })
      .catch((err) => {
        this.inFlight.delete(meta.id);
        throw err;
      });
    this.inFlight.set(meta.id, promise);
    return promise;
  }

  async pickNext(options: {
    category: PuzzleCategory;
    difficulty: PuzzleDifficulty;
    playerRating: number;
    recentIds: readonly string[];
    excludeId?: string;
  }): Promise<PuzzleRecord> {
    const manifest = await this.getManifest();
    const tier: ConcretePuzzleTier = options.difficulty === 'auto'
      ? ratingToTier(options.playerRating)
      : options.difficulty;

    let targetCategory: ConcretePuzzleCategory;
    if (options.category === 'mixed') {
      const availCats = CONCRETE_CATEGORIES.filter((c) => !!this.findPackMeta(manifest, c, tier));
      const pool = availCats.length ? availCats : manifest.categories;
      targetCategory = pool[this.mixedCursor % pool.length];
      this.mixedCursor = (this.mixedCursor + 1) % pool.length;
    } else {
      targetCategory = options.category;
    }

    const meta = this.findPackMeta(manifest, targetCategory, tier) ?? manifest.packs[0];
    if (!meta) throw new Error('No puzzle packs available');
    const pack = await this.loadPack(meta);
    if (!pack.length) throw new Error(`Puzzle pack ${meta.id} is empty`);

    const seen = new Set(options.recentIds);
    if (options.excludeId) seen.add(options.excludeId);
    const unseen = pack.filter((p) => !seen.has(p.id));
    const candidates = unseen.length ? unseen : pack.filter((p) => p.id !== options.excludeId);
    const finalPool = candidates.length ? candidates : pack;

    // Prefer puzzles close to the player's puzzle rating when in "auto" mode.
    if (options.difficulty === 'auto' && finalPool.length > 12) {
      const ranked = [...finalPool].sort(
        (a, b) => Math.abs(a.rating - options.playerRating) - Math.abs(b.rating - options.playerRating)
      );
      const windowSize = Math.min(24, ranked.length);
      return ranked[Math.floor(Math.random() * windowSize)];
    }

    return finalPool[Math.floor(Math.random() * finalPool.length)];
  }

  get loadedPackCount(): number {
    return this.packCache.size;
  }

  clearMemoryCache(): void {
    this.packCache.clear();
  }
}
