/**
 * Streams Lichess CC0 1.0 puzzle database (database.lichess.org/lichess_db_puzzle.csv.zst)
 * through zstd, strictly validates every puzzle with chess.js, and writes compact,
 * lazy-loadable category × rating-tier JSON shards to public/puzzles/.
 *
 * Usage: node scripts/build-puzzle-packs.mjs [--target-per-bucket=450] [--max-lines=450000]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { Chess } from 'chess.js';

const SOURCE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const ZSTD_BIN = fs.existsSync('C:\\msys64\\ucrt64\\bin\\zstd.exe')
  ? 'C:\\msys64\\ucrt64\\bin\\zstd.exe'
  : 'zstd';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  })
);
const TARGET_PER_BUCKET = Math.max(50, Number(args['target-per-bucket'] || 450));
const MAX_LINES = Math.max(50000, Number(args['max-lines'] || 550000));

const OUT_DIR = path.resolve('public/puzzles');
const PACKS_DIR = path.join(OUT_DIR, 'packs');

const TIERS = [
  { id: 'beginner', label: 'Beginner', min: 1100, max: 1599 },
  { id: 'intermediate', label: 'Intermediate', min: 1650, max: 2049 },
  { id: 'advanced', label: 'Advanced', min: 2100, max: 2499 },
  { id: 'master', label: 'Master', min: 2500, max: 3600 },
];

// Concrete categories (the 12th category "mixed" draws across these packs at runtime).
const CATEGORY_MATCHERS = [
  ['checkmate', (t) => t.has('mate') || t.has('mateIn1') || t.has('mateIn2') || t.has('mateIn3') || t.has('mateIn4') || t.has('mateIn5') || t.has('smotheredMate') || t.has('backRankMate') || t.has('arabianMate') || t.has('bodenMate') || t.has('hookMate') || t.has('anastasiaMate')],
  ['fork', (t) => t.has('fork')],
  ['pin', (t) => t.has('pin')],
  ['skewer', (t) => t.has('skewer')],
  ['discoveredAttack', (t) => t.has('discoveredAttack') || t.has('doubleCheck')],
  ['sacrifice', (t) => t.has('sacrifice')],
  ['endgame', (t) => t.has('endgame') || t.has('pawnEndgame') || t.has('rookEndgame') || t.has('bishopEndgame') || t.has('knightEndgame') || t.has('queenEndgame')],
  ['defensive', (t) => t.has('defensiveMove')],
  ['promotion', (t) => t.has('promotion') || t.has('underPromotion')],
  ['opening', (t) => t.has('opening')],
  ['middlegame', (t) => t.has('middlegame')],
];

// Themes worth keeping in compact shard metadata (drops noisy Lichess-only length tags when unneeded).
const KEEP_THEMES = new Set([
  'mate', 'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5',
  'smotheredMate', 'backRankMate', 'arabianMate', 'bodenMate', 'hookMate', 'anastasiaMate',
  'fork', 'pin', 'skewer', 'discoveredAttack', 'doubleCheck', 'sacrifice',
  'endgame', 'pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame',
  'defensiveMove', 'promotion', 'underPromotion', 'opening', 'middlegame',
  'enPassant', 'castling', 'deflection', 'decoy', 'attraction', 'clearance',
  'interference', 'xRayAttack', 'zugzwang', 'trappedPiece', 'hangingPiece',
  'capturingDefender', 'quietMove', 'intermezzo', 'exposedKing', 'kingsideAttack', 'queensideAttack',
]);

function getTier(rating) {
  for (const tier of TIERS) {
    if (rating >= tier.min && rating <= tier.max) return tier.id;
  }
  return null;
}

function validatePuzzle(fen, movesStr, themeSet) {
  const moves = movesStr.trim().split(' ').filter(Boolean);
  if (moves.length < 2 || moves.length % 2 !== 0 || moves.length > 14) return null;
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  let lastMove = null;
  for (let i = 0; i < moves.length; i++) {
    const uci = moves[i];
    if (uci.length < 4 || uci.length > 5) return null;
    try {
      lastMove = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      });
    } catch {
      return null;
    }
    if (!lastMove) return null;
  }
  // Ensure mate-labeled puzzles actually end in checkmate.
  if ((themeSet.has('mate') || themeSet.has('mateIn1') || themeSet.has('mateIn2') || themeSet.has('mateIn3'))
      && !chess.isCheckmate()) {
    return null;
  }
  return { movesCount: moves.length, endsInMate: chess.isCheckmate() };
}

function compactThemes(rawThemes, endsInMate, playerMoves) {
  const out = [];
  for (const t of rawThemes) {
    if (KEEP_THEMES.has(t)) out.push(t);
    if (out.length >= 6) break;
  }
  if (endsInMate && !out.includes('mate')) out.unshift('mate');
  if (endsInMate && playerMoves <= 3 && !out.some((t) => t.startsWith('mateIn'))) {
    out.push('mateIn' + playerMoves);
  }
  return out.join(' ');
}

function main() {
  fs.rmSync(PACKS_DIR, { recursive: true, force: true });
  fs.mkdirSync(PACKS_DIR, { recursive: true });

  const buckets = new Map();
  const seenIds = new Set();
  for (const [cat] of CATEGORY_MATCHERS) {
    for (const tier of TIERS) {
      buckets.set(`${cat}-${tier.id}`, []);
    }
  }

  let totalBucketsFull = 0;
  const totalBuckets = buckets.size;

  const isBucketFull = (key) => buckets.get(key).length >= TARGET_PER_BUCKET;

  console.log(`Streaming ${SOURCE_URL} via ${ZSTD_BIN} (target=${TARGET_PER_BUCKET}/bucket, ${totalBuckets} buckets, maxLines=${MAX_LINES})...`);

  const curl = spawn('curl.exe', ['-sL', '--fail', SOURCE_URL], { stdio: ['ignore', 'pipe', 'inherit'] });
  const zstd = spawn(ZSTD_BIN, ['-dc', '--no-check'], { stdio: ['pipe', 'pipe', 'ignore'] });
  curl.stdout.on('error', () => {});
  zstd.stdin.on('error', () => {});
  curl.stdout.pipe(zstd.stdin);

  const rl = readline.createInterface({ input: zstd.stdout, crlfDelay: Infinity });
  let lines = 0;
  let passedFilter = 0;
  let validated = 0;
  let rejected = 0;
  let stopped = false;

  const finish = () => {
    if (stopped) return;
    stopped = true;
    rl.close();
    try { curl.kill(); } catch {}
    try { zstd.kill(); } catch {}

    console.log(`Scanned ${lines} rows | passedFilter=${passedFilter} | validated=${validated} | rejected=${rejected} | fullBuckets=${totalBucketsFull}/${totalBuckets}`);

    const manifestPacks = [];
    let totalPuzzles = 0;
    let totalRawBytes = 0;
    let totalGzipBytes = 0;
    let globalMinRating = Infinity;
    let globalMaxRating = 0;

    for (const [cat] of CATEGORY_MATCHERS) {
      for (const tier of TIERS) {
        const key = `${cat}-${tier.id}`;
        const rows = buckets.get(key);
        if (!rows.length) continue;
        // Sort by rating inside each pack for smooth progression/sampling.
        rows.sort((a, b) => a[3] - b[3]);
        let minR = Infinity;
        let maxR = 0;
        for (const r of rows) {
          if (r[3] < minR) minR = r[3];
          if (r[3] > maxR) maxR = r[3];
          if (r[3] < globalMinRating) globalMinRating = r[3];
          if (r[3] > globalMaxRating) globalMaxRating = r[3];
        }
        const json = JSON.stringify(rows);
        const fileName = `${key}.json`;
        const filePath = path.join(PACKS_DIR, fileName);
        fs.writeFileSync(filePath, json);
        const rawBytes = Buffer.byteLength(json);
        const gzipBytes = zlib.gzipSync(json, { level: 9 }).byteLength;
        totalRawBytes += rawBytes;
        totalGzipBytes += gzipBytes;
        totalPuzzles += rows.length;
        manifestPacks.push({
          id: key,
          category: cat,
          tier: tier.id,
          file: `packs/${fileName}`,
          count: rows.length,
          minRating: minR,
          maxRating: maxR,
          bytes: rawBytes,
          gzipBytes,
        });
      }
    }

    const manifest = {
      version: 1,
      source: 'Lichess Puzzle Database (CC0 1.0 Public Domain)',
      sourceUrl: 'https://database.lichess.org/#puzzles',
      generatedAt: new Date().toISOString().slice(0, 10),
      totalPuzzles,
      totalPacks: manifestPacks.length,
      ratingRange: [globalMinRating, globalMaxRating],
      rawBytes: totalRawBytes,
      gzipBytes: totalGzipBytes,
      categories: CATEGORY_MATCHERS.map(([id]) => id),
      tiers: TIERS,
      packs: manifestPacks,
    };
    fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

    const license = [
      "Wizard's Chess 3D — Tactical Puzzle Packs",
      '',
      'Source: Lichess Puzzle Database',
      'URL: https://database.lichess.org/#puzzles',
      'License: Creative Commons CC0 1.0 Universal (Public Domain Dedication)',
      'License URL: https://creativecommons.org/publicdomain/zero/1.0/',
      '',
      'Puzzles were sampled, quality-filtered, and move-validated with chess.js',
      'into compact category x rating-tier JSON shards by scripts/build-puzzle-packs.mjs.',
      'Original puzzle IDs are preserved for traceability.',
      '',
    ].join('\n');
    fs.writeFileSync(path.join(OUT_DIR, 'LICENSE.txt'), license);

    console.log(`\nWrote ${manifestPacks.length} packs | ${totalPuzzles} puzzles | rating ${globalMinRating}–${globalMaxRating}`);
    console.log(`Total size: ${(totalRawBytes / 1024 / 1024).toFixed(2)} MB raw | ${(totalGzipBytes / 1024).toFixed(1)} KB gzipped`);

    // Compact summary per category
    const byCat = {};
    for (const p of manifestPacks) byCat[p.category] = (byCat[p.category] || 0) + p.count;
    console.log('Per category:', byCat);
    process.exit(0);
  };

  rl.on('line', (line) => {
    if (stopped) return;
    lines++;
    if (lines === 1 && line.startsWith('PuzzleId,')) return;
    if (lines > MAX_LINES) return finish();

    const cols = line.split(',');
    if (cols.length < 8) return;
    const id = cols[0];
    if (seenIds.has(id)) return;
    const fen = cols[1];
    const movesStr = cols[2];
    const rating = Number(cols[3]);
    const rd = Number(cols[4]);
    const pop = Number(cols[5]);
    const plays = Number(cols[6]);
    const themesRaw = cols[7];
    const opening = cols[9] ? cols[9].split(' ')[0].replace(/_/g, ' ') : '';

    // Quality filters (slightly looser for harder-to-find rare categories like skewer/defensive/promotion).
    if (!Number.isFinite(rating) || rd > 105 || pop < 65 || plays < 80) return;
    passedFilter++;

    const rawThemes = themesRaw.split(' ').filter(Boolean);
    const themeSet = new Set(rawThemes);
    const tierId = getTier(rating);
    if (!tierId) return;
    // Enforce genuine tactical depth in upper tiers (Master requires 3+ player moves on core themes,
    // and 2+ sharp moves on rarer themes like skewer/opening/promotion so all packs stay rich and fast).
    const moveTokens = movesStr.trim().split(' ').filter(Boolean);
    const rareMasterTheme = themeSet.has('skewer') || themeSet.has('opening') || themeSet.has('promotion') || themeSet.has('underPromotion');
    if (tierId === 'master' && moveTokens.length < (rareMasterTheme ? 4 : 6)) return;
    if (tierId === 'advanced' && moveTokens.length < 4) return;
    if (tierId === 'intermediate' && moveTokens.length < 4 && !themeSet.has('defensiveMove')) return;

    // Find the first matching concrete category whose bucket isn't full (prefer rarer categories first!).
    // Order: rare tactical motifs first so every category hits target without getting starved by middlegame/endgame.
    const priorityOrder = [
      'skewer', 'defensive', 'promotion', 'discoveredAttack', 'sacrifice',
      'pin', 'fork', 'opening', 'checkmate', 'endgame', 'middlegame',
    ];
    let targetCat = null;
    for (const cat of priorityOrder) {
      const matcher = CATEGORY_MATCHERS.find(([c]) => c === cat)[1];
      if (!matcher(themeSet)) continue;
      const key = `${cat}-${tierId}`;
      if (!isBucketFull(key)) {
        // Extra quality bar for abundant categories
        if ((cat === 'middlegame' || cat === 'endgame' || cat === 'checkmate') && (pop < 82 || rd > 90)) {
          continue;
        }
        targetCat = cat;
        break;
      }
    }
    if (!targetCat) return;

    const valid = validatePuzzle(fen, movesStr, themeSet);
    if (!valid) {
      rejected++;
      return;
    }

    const playerMoves = valid.movesCount / 2;
    const packedThemes = compactThemes(rawThemes, valid.endsInMate, playerMoves);
    const row = [id, fen, movesStr.trim(), rating, packedThemes, opening.slice(0, 40)];
    const key = `${targetCat}-${tierId}`;
    const bucket = buckets.get(key);
    bucket.push(row);
    seenIds.add(id);
    validated++;
    if (bucket.length === TARGET_PER_BUCKET) totalBucketsFull++;

    if (validated % 2500 === 0) {
      console.log(`  ...validated ${validated} (scanned ${lines}, full ${totalBucketsFull}/${totalBuckets})`);
    }
    if (totalBucketsFull >= totalBuckets) finish();
  });

  rl.on('close', finish);
  zstd.on('close', finish);
}

main();
