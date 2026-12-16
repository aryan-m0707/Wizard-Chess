import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Chess } from 'chess.js';
import { Vector3, Group } from 'three';
import { createServer } from 'vite';

// Load the production controller. Replace only browser presentation and I/O.
const server = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
});
const { WizardChessGame } = await server.ssrLoadModule('/src/game/WizardChessGame.ts');
after(() => server.close());

function element() {
  const classes = new Set(['hidden']);
  return { classList: {
    contains: name => classes.has(name),
    add: name => classes.add(name),
    toggle: (name, value) => value ? classes.add(name) : classes.delete(name),
  }};
}

function fixture(t) {
  let now = 10000;
  const advance = ms => { now += ms; };
  t.mock.method(performance, 'now', () => now);
  globalThis.document = { hidden: false };
  t.after(() => { delete globalThis.document; });
  const game = Object.create(WizardChessGame.prototype);
  const noop = () => {};
  const endings = [];
  Object.assign(game, {
    chess: new Chess(), gameMode: 'local', matchStarted: true,
    prefs: { timeControlSec: 5, timeIncrementSec: 1 },
    aiGeneration: 0, aiTimerId: null, reviewControlsEl: element(), combatFeedEl: {},
    camera: { position: new Vector3() }, controls: { target: new Vector3() },
    engine: { cancelSearch: noop, notifyNewGame: noop },
    cathedral: { setClockState: noop, setBrazierExtinguished: noop },
    pieceRigs: new Map(), piecesGroup: new Group(),
    animator: { walkTo: async () => { advance(700); game.updateMatchClock(); }, rotateTowards: noop },
    runUnifiedMatchEnding: result => endings.push(result),
  });
  for (const name of ['settings','newMatch','credits','promo','gameOver']) game[name+'ModalEl'] = element();
  for (const method of ['clearSelection','clearDragState','logCombat','updateHUD','refreshHighlights',
    'syncBoardFromChess','setCinematicHudActive','recomputeCapturedFromBoard','setCameraPreset']) game[method] = noop;
  for (const [square,color] of [['e2','w'],['e7','b']]) {
    game.pieceRigs.set(square,{ root: new Group(), body: new Group(), color });
  }
  game.resetClocks();
  return { game, advance, endings };
}

test('charges normal frames, a 250 ms stall and a multi-second stall exactly once', t => {
  const { game, advance } = fixture(t);
  for (const delay of [16, 250, 2100]) { advance(delay); game.updateMatchClock(); }
  game.updateMatchClock();
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [2634, 5000]);
});

test('overlapping modal and background pauses settle at each boundary', t => {
  const { game, advance } = fixture(t);
  advance(123);
  game.setClockModalVisible(game.settingsModalEl, true);
  document.hidden = true;
  game.updateMatchClock();
  advance(60000);
  game.setClockModalVisible(game.settingsModalEl, false);
  advance(3000);
  document.hidden = false;
  game.updateMatchClock();
  advance(77);
  game.updateMatchClock();
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [4800, 5000]);
});

test('both turns settle before increments and exclude movement animation', async t => {
  const { game, advance } = fixture(t);
  advance(250);
  await game.performMove('e2','e4');
  assert.deepEqual(game.clockSnapshots[0], {whiteMs:4750, blackMs:5000});
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [5750, 5000]);
  advance(320);
  await game.performMove('e7','e5');
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [5750,5680]);
  advance(600);
  game.undoMove();
  advance(80);
  game.updateMatchClock();
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [5750,4600]);
});

test('late input at the deadline flags once before any move or increment', async t => {
  const { game, advance, endings } = fixture(t);
  advance(5000);
  await game.performMove('e2','e4');
  advance(900);
  game.updateMatchClock();
  await game.performMove('e2','e4');
  assert.equal(game.chess.history().length, 0);
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [0,5000]);
  assert.deepEqual(endings.map(e=>[e.kind,e.loser]), [['timeout','w']]);
});

test('AI thinking consumes Black time and a late AI response loses on time', async t => {
  const { game, advance, endings } = fixture(t);
  await game.performMove('e2','e4');
  game.gameMode = 'ai';
  advance(8000);
  await game.performMove('e7','e5');
  assert.equal(game.chess.history().length, 1);
  assert.equal(endings[0].loser,'b');
});

test('reset discards previous anchor, ply history and timeout', async t => {
  const { game, advance } = fixture(t);
  await game.performMove('e2','e4');
  advance(8000);
  game.updateMatchClock();
  advance(4000);
  game.resetMatch();
  advance(250);
  game.updateMatchClock();
  assert.equal(game.clockExpired,false);
  assert.equal(game.clockSnapshots.length,0);
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [4750,5000]);
});

test('unlimited matches never flag or accrue increments', async t => {
  const { game, advance, endings } = fixture(t);
  game.prefs.timeControlSec = 0;
  game.resetMatch();
  advance(90000);
  await game.performMove('e2','e4');
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs, endings.length], [0,0,0]);
});

test('resuming a paused promotion never charges the selection delay', async t => {
  const { game, advance } = fixture(t);
  advance(200);
  game.setClockModalVisible(game.promoModalEl, true);
  advance(9000);
  game.setClockModalVisible(game.promoModalEl, false);
  assert.equal(game.whiteTimeMs, 4800);
  advance(100);
  game.updateMatchClock();
  assert.equal(game.whiteTimeMs, 4700);
});

test('timeout keeps the existing insufficient-material draw adjudication', t => {
  const { game, advance, endings } = fixture(t);
  game.chess.load('7k/8/8/8/8/8/P7/K7 w - - 0 1');
  advance(5100);
  game.updateMatchClock();
  assert.equal(endings.length, 1);
  assert.equal(endings[0].outcome, 'draw');
});

test('match setup and pre-start menus consume no playing time', t => {
  const { game, advance } = fixture(t);
  game.matchStarted = false;
  game.resetClocks();
  advance(30000);
  game.updateMatchClock();
  game.matchStarted = true;
  game.resetMatch();
  advance(30);
  game.updateMatchClock();
  assert.deepEqual([game.whiteTimeMs, game.blackTimeMs], [4970,5000]);
});
