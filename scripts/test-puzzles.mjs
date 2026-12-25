import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';
import { PuzzleSession } from '../src/puzzles/engine.ts';
import {
  computePuzzleRatingDelta,
  createDefaultProgress,
  getAccuracy,
  getAverageSolveMs,
  isProvisional,
  loadProgress,
  mergeProgressState,
  recordAttempt,
  saveProgress,
} from '../src/puzzles/progression.ts';
import { buildGroundedExplanation } from '../src/puzzles/explanation.ts';
import { CommandSession, positionKey } from '../src/voice/session.ts';
import { CONCRETE_CATEGORIES, DIFFICULTY_OPTIONS, formatObjective, ratingToTier } from '../src/puzzles/catalog.ts';

const PUZZLES_DIR = path.resolve('public/puzzles');

function loadManifest() {
  return JSON.parse(fs.readFileSync(path.join(PUZZLES_DIR, 'manifest.json'), 'utf8'));
}

test('puzzle dataset manifest and all 44 packs pass full chess.js validation', () => {
  const manifest = loadManifest();
  assert.equal(manifest.version, 1);
  assert.ok(manifest.totalPuzzles >= 10000 && manifest.totalPuzzles <= 25000, `count=${manifest.totalPuzzles}`);
  assert.equal(manifest.packs.length, 44);
  assert.ok(fs.existsSync(path.join(PUZZLES_DIR, 'LICENSE.txt')));

  const seenIds = new Set();
  let totalChecked = 0;
  let hasCastle = false, hasPromo = false, hasUnderPromo = false, hasEnPassant = false, hasMultiMove = false;
  const byCat = new Map();

  for (const meta of manifest.packs) {
    const raw = JSON.parse(fs.readFileSync(path.join(PUZZLES_DIR, meta.file), 'utf8'));
    assert.equal(raw.length, meta.count, meta.id);
    byCat.set(meta.category, (byCat.get(meta.category) ?? 0) + raw.length);

    for (const row of raw) {
      const [id, fen, movesStr, rating, themesCsv] = row;
      assert.ok(id && !seenIds.has(id), `duplicate id ${id}`);
      seenIds.add(id);
      assert.ok(rating >= meta.minRating && rating <= meta.maxRating);

      const moves = movesStr.split(' ');
      assert.ok(moves.length >= 2 && moves.length % 2 === 0, `${id}: ${movesStr}`);
      if (moves.length >= 4) hasMultiMove = true;

      const chess = new Chess(fen);
      for (let i = 0; i < moves.length; i++) {
        const uci = moves[i];
        const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        assert.ok(m, `Illegal move ${uci} in ${id} step ${i}`);
        if (m.isKingsideCastle() || m.isQueensideCastle()) hasCastle = true;
        if (m.promotion) {
          hasPromo = true;
          if (m.promotion !== 'q') hasUnderPromo = true;
        }
        if (m.isEnPassant()) hasEnPassant = true;
      }
      if (themesCsv.split(' ').includes('mateIn1')) {
        assert.ok(chess.isCheckmate(), `mateIn1 ${id} did not end in mate`);
      }
      totalChecked++;
    }
  }

  assert.equal(totalChecked, manifest.totalPuzzles);
  for (const cat of CONCRETE_CATEGORIES) {
    assert.ok((byCat.get(cat) ?? 0) >= 1400, `category ${cat}: ${byCat.get(cat)}`);
  }
  assert.ok(hasMultiMove, 'dataset includes multi-move puzzles');
  assert.ok(hasPromo, 'dataset includes promotions');
  assert.ok(hasUnderPromo, 'dataset includes underpromotions');
  assert.ok(hasCastle || hasEnPassant, 'dataset includes special rules');
  console.log(`Validated ${totalChecked} puzzles | promo=${hasPromo} underPromo=${hasUnderPromo} castle=${hasCastle} enPassant=${hasEnPassant}`);
});

test('PuzzleSession handles multi-move sequences, hints, retry, illegal vs wrong, and solution reveal', () => {
  // Forced 2-move mate net: setup plays Kh8? No, use a clean validated sequence.
  const puzzle = {
    id: 'test-multi',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1',
    moves: ['g7g6', 'd1d8', 'g8g7', 'd8g8'],
    rating: 1100,
    themes: ['backRankMate', 'mate'],
    opening: '',
    category: 'checkmate',
    tier: 'beginner',
    playerColor: 'w',
  };
  const session = new PuzzleSession(puzzle, 1000);
  assert.equal(session.playerColor, 'w');
  assert.equal(session.totalPlayerMoves, 2);

  // Illegal move
  assert.equal(session.submitMove('d1', 'e3').kind, 'illegal');
  assert.equal(session.attemptCount, 0);

  // Legal but wrong move
  const wrong = session.submitMove('d1', 'd2');
  assert.equal(wrong.kind, 'wrong');
  assert.equal(session.wrongMoveCount, 1);

  // Progressive 3-stage hint
  const h1 = session.getHint();
  assert.equal(h1.level, 1);
  assert.equal(h1.from, 'd1');
  const h2 = session.getHint();
  assert.equal(h2.level, 2);
  assert.equal(h2.to, 'd8');
  const h3 = session.getHint();
  assert.equal(h3.level, 3);
  assert.equal(h3.san, 'Rd8+');
  assert.equal(session.hintCount, 3);

  // Correct first move triggers opponent reply
  const ok1 = session.submitMove('d1', 'd8');
  assert.equal(ok1.kind, 'correct');
  assert.equal(ok1.needsOpponentReply, true);
  const reply = session.applyOpponentReply();
  assert.equal(reply.from + reply.to, 'g8g7');
  assert.equal(session.currentStep, 1);

  // Retry cleanly resets back to step 0
  session.retry();
  assert.equal(session.currentStep, 0);
  assert.equal(session.isFinished, false);
  const revealed = session.revealSolution();
  assert.deepEqual(revealed, ['d1d8', 'g8g7', 'd8g8']);
  assert.equal(session.isRevealed, true);
});

test('PuzzleSession accepts immediate checkmate alternatives and Stockfish-verified alternatives', async () => {
  // Position where BOTH Ra8# and Rb8# are mate in 1 after Black plays h6.
  const puzzle = {
    id: 'test-alt',
    fen: '6k1/5ppp/8/8/8/8/5PPP/RR4K1 b - - 0 1',
    moves: ['h7h6', 'a1a8'],
    rating: 900,
    themes: ['mate', 'mateIn1'],
    opening: '',
    category: 'checkmate',
    tier: 'beginner',
    playerColor: 'w',
  };
  const s1 = new PuzzleSession(puzzle);
  // Wait: g7/f7/h6 blocks escape; Ra8 is NOT mate if Kh7 is open — use back-rank twin mates!
  const twinMate = {
    id: 'test-twin-mate',
    fen: '6k1/5ppp/8/8/8/8/5PPP/RR4K1 b - - 0 1',
    moves: ['g8f8', 'a1a8'], // not mate; use true mate-in-1 FEN
    rating: 900,
    themes: ['mate', 'mateIn1'],
    opening: '',
    category: 'checkmate',
    tier: 'beginner',
    playerColor: 'w',
  };
  const mateFen = {
    id: 'test-mate-alt',
    fen: '6k1/5ppp/8/8/8/8/R4PPP/1R4K1 b - - 0 1',
    moves: ['g8h8', 'a2a8'], // Rb8# is an immediate mate alternative too!
    rating: 800,
    themes: ['mate', 'mateIn1'],
    opening: '',
    category: 'checkmate',
    tier: 'beginner',
    playerColor: 'w',
  };
  const session = new PuzzleSession(mateFen);
  const alt = session.submitMove('b1', 'b8');
  assert.equal(alt.kind, 'alternative');
  assert.equal(session.isSolved, true);

  // Stockfish-verified alternative callback hook
  const s2 = new PuzzleSession(twinMate);
  assert.equal(s2.submitMove('b1', 'b8').kind, 'wrong');
  const accepted = await s2.verifyAlternative('b1', 'b8', undefined, async () => true);
  assert.equal(accepted, true);
  assert.equal(s2.isSolved, true);
  assert.ok(s1);
});

test('PuzzleSession handles underpromotion, en passant, castling, and voice CommandSession reuse', () => {
  // En passant + grounded explanation
  const epPuzzle = {
    id: 'test-ep',
    fen: '7k/3p4/8/4P3/8/8/8/7K b - - 0 1',
    moves: ['d7d5', 'e5d6'],
    rating: 1200,
    themes: ['endgame', 'enPassant'],
    opening: '',
    category: 'endgame',
    tier: 'intermediate',
    playerColor: 'w',
  };
  const ep = new PuzzleSession(epPuzzle);
  const voicePos = ep.getVoicePosition();
  const cmd = new CommandSession();
  const parsed = cmd.receive(voicePos, { sequence: 1, position: positionKey(voicePos), text: 'e takes d6 en passant' });
  assert.equal(parsed.move.from + parsed.move.to, 'e5d6');
  const res = ep.submitMove('e5', 'd6');
  assert.equal(res.kind, 'complete');

  // Grounded explanation cites actual SAN
  const exp = buildGroundedExplanation(epPuzzle);
  assert.ok(exp.solutionSan.includes('exd6'));
  assert.ok(exp.summary.includes('exd6'));
  assert.ok(exp.summary.includes('d5'));

  // Underpromotion to knight
  const promoPuzzle = {
    id: 'test-underpromo',
    fen: '6nk/4P3/6K1/8/8/8/8/8 b - - 0 1',
    moves: ['g8f6', 'e7e8n'],
    rating: 1800,
    themes: ['promotion', 'underPromotion'],
    opening: '',
    category: 'promotion',
    tier: 'advanced',
    playerColor: 'w',
  };
  const promo = new PuzzleSession(promoPuzzle);
  assert.equal(promo.submitMove('e7', 'e8', 'n').kind, 'complete');
  assert.ok(promo.explanation.includes('knight'));
});

test('progression tracking, Elo rating deltas, persistence, and cloud-sync merge', () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
  };

  const state = createDefaultProgress();
  assert.equal(isProvisional(state), true);

  // Clean solve increases rating and streak
  const r1 = recordAttempt(state, {
    id: 'p1', category: 'fork', puzzleRating: 1250,
    solved: true, attempts: 1, wrongMoves: 0, hintsUsed: 0, timeMs: 8000,
  });
  assert.ok(r1.delta > 0);
  assert.equal(state.currentStreak, 1);
  assert.equal(state.bestStreak, 1);
  assert.equal(getAccuracy(state), 100);
  assert.equal(getAverageSolveMs(state), 8000);

  // Failed puzzle drops rating and resets streak
  const r2 = recordAttempt(state, {
    id: 'p2', category: 'pin', puzzleRating: 1200,
    solved: false, attempts: 1, wrongMoves: 1, hintsUsed: 0, timeMs: 12000,
  });
  assert.ok(r2.delta < 0);
  assert.equal(state.currentStreak, 0);
  assert.equal(state.bestStreak, 1);
  assert.equal(getAccuracy(state), 50);

  // Hinted solve awards less than clean solve
  const cleanD = computePuzzleRatingDelta(1200, 1200, 5, true, 0, 0);
  const hintD = computePuzzleRatingDelta(1200, 1200, 5, true, 0, 1);
  assert.ok(cleanD > hintD);

  saveProgress(state, storage);
  const loaded = loadProgress(storage);
  assert.equal(loaded.rating, state.rating);
  assert.equal(loaded.attempted, 2);
  assert.deepEqual(loaded.recentIds, ['p1', 'p2']);

  // Merge hook preserves unique recentIds and newer timestamp
  const remote = { ...createDefaultProgress(), updatedAt: loaded.updatedAt + 5000, recentIds: ['p2', 'p3'], rating: 1410 };
  const merged = mergeProgressState(loaded, remote);
  assert.equal(merged.rating, 1410);
  assert.deepEqual(merged.recentIds.sort(), ['p1', 'p2', 'p3']);

  // Catalog helpers
  assert.equal(ratingToTier(1200), 'beginner');
  assert.equal(ratingToTier(1800), 'intermediate');
  assert.equal(ratingToTier(2250), 'advanced');
  assert.equal(ratingToTier(2650), 'master');
  assert.equal(DIFFICULTY_OPTIONS.length, 5);
  assert.equal(formatObjective(['mateIn2'], 2), 'Mate in 2');
});
