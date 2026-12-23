import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, validateFen } from 'chess.js';
import { interpret } from '../src/voice/interpret.ts';
import { english } from '../src/voice/lexicon.ts';
import { CommandSession, positionKey, hints } from '../src/voice/session.ts';
import { positions, rows } from './voice-corpus.mjs';
import { Fragments } from '../src/voice/fragments.ts';

test('position hints, unseen phonetic routes and overlapping endpoints', () => {
  const chess = new Chess();
  assert.ok(hints(chess).includes('g one to f three'));
  assert.ok(!hints(chess).includes('knight to f six'));
  for (const phrase of ['from golf one to foxtrot tree', 'night to foxtrot free', 'knight g one to f three']) {
    assert.equal(interpret(chess, phrase).move.san, 'Nf3', phrase);
  }
  chess.move('Nf3');
  assert.ok(hints(chess).includes('knight to f six'));
  assert.equal(interpret(chess, 'golf eight to foxtrot sic').move.san, 'Nf6');
  const f = new Fragments();
  assert.equal(f.read('knight', false, 0), undefined);
  assert.equal(f.read('knight to f', false, 1200), undefined);
  assert.equal(f.read('f three', false, 2800).text, 'knight to f three');
  assert.equal(f.read('g one to', false, 4000), undefined);
  assert.equal(f.read('to f three', false, 5200).text, 'g one to f three');
  const check = new Chess('4k3/8/8/8/8/8/8/K3R3 b - - 0 1');
  assert.equal(interpret(check, 'king delta eight').move.san, 'Kd8');
  assert.equal(interpret(check, 'king bravo eight').kind, 'invalid');
});

test('spoken B/D confusion preserves legal readings and limits king recovery to check', () => {
  function say(chess, text, uncertain = false, alternatives = []) {
    const pos = { chess, matchId: 'check', revision: 0, canMove: true };
    return new CommandSession().receive(pos, { text, uncertain, alternatives, sequence: 1, position: positionKey(pos) });
  }
  const checked = new Chess('4k3/8/8/8/8/8/8/K3R3 b - - 0 1');
  for (const text of ['b8', 'b eight', 'king b eight', 'king to b8']) {
    assert.equal(say(checked, text).move.san, 'Kd8');
    assert.equal(say(checked, text).move.alternative, 1);
  }
  assert.equal(say(checked, 'b8', false, ['king f eight']).kind, 'invalid');
  assert.equal(say(checked, 'rook b8').kind, 'invalid');
  assert.equal(say(new Chess('4k3/8/8/8/8/8/8/K6R b - - 0 1'), 'b8').kind, 'invalid');
  const both = new Chess('2k5/8/8/8/8/8/8/K1R5 b - - 0 1');
  assert.equal(say(both, 'king b8').move.san, 'Kb8');
  assert.equal(say(both, 'b8').kind, 'ambiguous');
  assert.equal(say(new Chess(), 'b four').move.san, 'b4');
  assert.equal(say(new Chess(), 'b four', true).kind, 'ambiguous');
});

test('missing file requires a unique legal pawn capture or a destination choice', () => {
  const setup = rank => new Chess('7k/8/8/8/8/' + rank + '/1P6/7K w - - 0 1');
  const one = setup('p7');
  for (const text of ['b takes three', 'B takes 3', 'bee take on three']) {
    assert.equal(interpret(one, text).move.san, 'bxa3');
  }
  assert.equal(interpret(one, 'b three').move.san, 'b3');
  for (const text of ['b takes c three', 'b takes four', 'b takes [unk] three']) {
    assert.ok(!('move' in interpret(one, text)));
  }
  assert.equal(interpret(setup('8'), 'b takes three').kind, 'invalid');
  assert.equal(interpret(setup('2p5'), 'b takes three').move.san, 'bxc3');
  const position = { chess: setup('p1p5'), revision: 1, matchId: 'files', canMove: true };
  for (const [reply, san] of [['a three','bxa3'], ['c','bxc3']]) {
    const session = new CommandSession();
    const say = (text, sequence) => session.receive(position, { position: positionKey(position), text, sequence });
    assert.equal(say('b takes three', 1).kind, 'ambiguous');
    assert.equal(say(reply, 2).move.san, san);
  }
  for (const text of ['knight f3', 'knight to f3', 'knight f three', 'knight to f three']) {
    assert.equal(interpret(new Chess(), text).move.san, 'Nf3');
  }
});

test('weighted matching respects target confidence, source and capture evidence', () => {
  const send = (text, fields = {}) => setup('open').send(text, {
    uncertain: true, fileConfidence: 0.52, rankConfidence: 1, ...fields,
  });
  assert.equal(label(send('bishop to d five')), 'f1b5');
  assert.equal(label(send('knight takes on d five')), 'f3e5');
  assert.equal(label(send('knight takes c five')), 'f3e5');
  assert.equal(label(send('knight takes c five', {fileConfidence: 0.99})), '-');
  for (const text of ['bishop to delta five', 'knight takes charlie five',
    'knight takes bishop on c five', 'knight from b one takes c five',
    'bishop captures d five', 'knight takes c five check', 'do not move bishop to d five',
    'knight takes [unk] five', 'knight takes', 'knight takes c']) {
    assert.equal(label(send(text)), '-', text);
  }
  assert.equal(label(send('knight takes e five', {rankConfidence: 0.1})), '-');
  assert.equal(label(send('bishop to d five', {alternatives:['bishop b five']})), '-');
  assert.equal(label(setup('start').send('knight to f three', {uncertain:true, fileConfidence:1})), 'g1f3');
  assert.equal(label(setup('start').send('b four', {uncertain:true, fileConfidence: 0.99})), 'b2b4');
  const trial = setup('start');
  const choices = trial.send('b four', {uncertain:true,fileConfidence:0.5});
  assert.equal(choices.kind, 'ambiguous');
  assert.ok(choices.candidates.some(m => m.to === 'd4'));
  assert.equal(label(trial.send('delta four')), 'd2d4');
  const clipped = { squareMs: 570, fileConfidence: 1 };
  assert.equal(label(setup('start').send('d three', clipped)), 'b2b3 d2d3');
  assert.equal(label(setup('start').send('delta three', clipped)), 'd2d3');
  assert.equal(label(setup('start').send('g two to d four')), 'd2d4 g2g4');
  assert.equal(label(setup('start').send('golf two to delta four')), '-');
  const pawn = setup('start');
  pawn.current.chess.move('d4');
  pawn.current.chess.move('e5');
  assert.equal(label(pawn.send('d takes d five', {fileConfidence: 0.65})), 'd4e5');
  assert.equal(label(pawn.send('d takes d five', {fileConfidence: 1})), '-');
});

test('wake word, source, and target can arrive in separate finals', () => {
  const f = new Fragments();
  for (const [i, part] of ['wizard','knight','from g','one','to f'].entries()) {
    assert.equal(f.read(part, false, i * 1100), undefined);
  }
  assert.equal(f.read('f three', false, 5500).text, 'wizard knight from g one to f three');
});

test('offline endpoints preserve captures, uncertainty and phrase boundaries', () => {
  const f = new Fragments();
  const chess = new Chess('7k/8/8/8/8/6p1/5P2/K7 b - - 0 1');
  for (const parts of [['g take','f two'], ['g','takes','f two'], ['g','f two']]) {
    let result;
    parts.forEach((part, i) => { result = f.read(part, false, i * 900); });
    assert.equal(interpret(chess, result.text).move.san, 'gxf2');
    assert.equal(result.uncertain, parts.join(' ') === 'g f two');
  }
  assert.equal(f.read('d', true, 0), undefined);
  assert.deepEqual(f.read('four', false, 900), {text:'d four', uncertain:true});
  f.read('g', false, 0);
  assert.equal(f.read('f two', false, 4000).text, 'f two');
  f.read('g', false, 0);
  assert.equal(f.read('cancel', false, 700).text, 'cancel');
  assert.equal(f.read('e four', false, 800).text, 'e four');
  f.read('knight', false, 900);
  assert.equal(f.read('knight takes on e five', false, 2800).text, 'knight takes on e five');
});

function board(id) {
  const setup = positions[id];
  if (!setup.includes('/')) {
    const chess = new Chess();
    if (setup) for (const san of setup.split(' ')) chess.move(san, { strict: true });
    return chess;
  }
  assert.ok(validateFen(setup).ok, id);
  const chess = new Chess(setup);
  const opposite = chess.turn() === 'w' ? 'b' : 'w';
  const king = chess.board().flat().find(piece => piece?.type === 'k' && piece.color === opposite);
  assert.ok(!chess.isAttacked(king.square, chess.turn()), id + ' leaves the previous king in check');
  return chess;
}

const uci = m => m.from + m.to + (m.promotion ?? '');
const label = r => 'move' in r ? uci(r.move) : r.kind === 'ambiguous'
  ? r.candidates.map(uci).sort().join(' ') : '-';

test('labelled transcript corpus — safety, recognition and timing', () => {
  const errors = [], samples = [], seen = new Set();
  let wrongMove = 0, clarification = 0, rejection = 0;
  for (const [id, cases] of Object.entries(rows)) {
    const chess = board(id);
    const fen = chess.fen();
    const legal = chess.moves({ verbose: true }).map(m => m.lan);
    for (const [expected, ...phrases] of cases) {
      if (expected !== '-') {
        for (const route of expected.split(' ')) assert.ok(legal.includes(route), id + ' ' + route + ' ' + legal);
      }
      for (const phrase of phrases) {
        const key = id + ': ' + phrase;
        assert.ok(!seen.has(key), key);
        seen.add(key);
        const start = performance.now();
        const result = interpret(chess, phrase);
        samples.push(performance.now() - start);
        const actual = label(result);
        if (actual !== expected.split(' ').sort().join(' ')) {
          errors.push({ key, expected, actual, kind: result.kind });
          if ('move' in result) wrongMove++;
        }
        if (actual === '-') rejection++;
        if (result.kind === 'ambiguous') clarification++;
        assert.equal(chess.fen(), fen);
      }
    }
  }
  const n = samples.length;
  samples.sort((a,b) => a - b);
  const pct = k => (100 * k / n).toFixed(2) + '%';
  const latency = q => samples[Math.ceil(n * q) - 1].toFixed(3);
  console.log('Text only, including chess.js legal generation', {
    n, correct: pct(n - errors.length), wrongMove, incorrectAcceptance: pct(wrongMove),
    clarification, clarificationRate: pct(clarification), rejection, rejectionRate: pct(rejection),
    medianMs: latency(.5), p95Ms: latency(.95), maxMs: latency(1),
  });
  assert.ok(n >= 200);
  assert.deepEqual(errors, []);
  assert.equal(wrongMove, 0);
});

test('all chess.js SAN and coordinate routes round-trip across the fixtures', () => {
  let routes = 0;
  for (const id of Object.keys(positions)) {
    const chess = board(id);
    const fen = chess.fen();
    const history = chess.history();
    for (const move of chess.moves({ verbose: true })) {
      for (const text of [move.san, move.lan]) {
        const result = interpret(chess, text);
        assert.equal(label(result), move.lan, id + ' ' + text);
        assert.equal(result.kind, 'exact', id + ' ' + text);
        routes++;
      }
    }
    assert.equal(chess.fen(), fen);
    assert.deepEqual(chess.history(), history);
  }
  console.log('SAN and coordinate round trips', routes);
});

test('exact notation, insufficient detail, unsupported speech and illegal routes are distinct', () => {
  const chess = board('start');
  for (const [text, kind] of [
    ['Nf3', 'exact'], ['g1f3', 'exact'], ['night f three', 'high-confidence'],
    ['knight', 'insufficient'], ['resign', 'unsupported'], ['Nf5', 'invalid'],
  ]) assert.equal(interpret(chess, text).kind, kind);
  const dict = { ...english, pieces: { ...english.pieces, ghoda: 'n' } };
  assert.equal(label(interpret(chess, 'ghoda f3', [], dict)), 'g1f3');
  assert.equal(label(interpret(chess, 'ghoda f3')), '-');
});

test('recognition alternatives never override an invalid primary or select between legal routes', () => {
  const chess = board('start');
  assert.equal(label(interpret(chess, 'knight e3', ['knight f3'])), '-');
  assert.equal(label(interpret(chess, 'resign', ['d4'])), '-');
  assert.equal(label(interpret(chess, 'e4', ['E four', 'echo four'])), 'e2e4');
  const conflict = interpret(chess, 'night f three', ['Nc3']);
  assert.equal(conflict.ask, 'choice');
  assert.equal(label(conflict), 'b1c3 g1f3');
  assert.ok(conflict.candidates[0].score > conflict.candidates[1].score);
  assert.equal(label(interpret(board('knights'), 'Nd2', ['Nbd2'])), 'b1d2 f3d2');
});

function setup(id = 'knights') {
  const current = { chess: board(id), matchId: 'one', revision: 0, canMove: true };
  const session = new CommandSession();
  let seq = 0;
  const send = (text, overrides = {}, now = 0) => session.receive(current, {
    text, sequence: ++seq, position: positionKey(current), ...overrides,
  }, now);
  return { send, current };
}

test('rook clarifications accept SAN, file, square or ordinal within the pending list', () => {
  for (const answer of ['g', 'file golf', 'from g one', 'Rgd1', 'rook g to d one', 'second one']) {
    const {send} = setup('rooks');
    assert.deepEqual(send('Rd1').candidates.map(c => c.san), ['Rad1', 'Rgd1']);
    assert.equal(label(send('Rh1')), '-');
    assert.equal(label(send(answer)), 'g1d1', answer);
  }
});

test('clarification narrows only the returned list and cannot be replayed', () => {
  for (const [answer, expected] of [['B1', 'b1d2'], ['F three', 'f3d2'], ['first one', 'b1d2'], ['Second one', 'f3d2']]) {
    const { send } = setup();
    const first = send('knight to d2');
    assert.equal(first.ask, 'source');
    first.candidates[0].to = 'h8';
    assert.equal(label(send('a1')), '-');
    assert.equal(label(send('e4')), '-');
    assert.equal(label(send(answer)), expected);
    assert.equal(send(answer, { sequence: 4 }).kind, 'duplicate');
    assert.equal(send(answer, { sequence: 1 }).kind, 'duplicate');
  }
  const { send } = setup();
  send('Nd2');
  assert.equal(send('b1', { alternatives: ['F3'] }).kind, 'insufficient');
  assert.equal(send('cancel').kind, 'cancelled');
  assert.equal(label(send('second one')), '-');
});

test('promotion requires a choice and handles all four pieces', () => {
  const forced = setup('knightCheck');
  assert.equal(forced.send('e8+').ask, 'promotion');
  assert.equal(forced.send('e7').ask, 'promotion');
  assert.equal(label(forced.send('promote to knight')), 'e7e8n');
  for (const [piece, suffix] of [['queen','q'], ['rook','r'], ['bishop','b'], ['knight','n']]) {
    const { send } = setup('promote');
    assert.equal(send('e8').ask, 'promotion');
    assert.equal(label(send('promote to king')), '-');
    assert.equal(label(send('promote to ' + piece)), 'e7e8' + suffix);
  }
});

test('position changes, rematches, turn changes, timeouts, duplicate events and expiry fail closed', () => {
  for (const change of [
    c => c.chess.move('e3'),
    c => { c.matchId = 'two'; },
    c => { c.chess.move('e3'); c.chess.undo(); c.revision++; },
    c => { c.canMove = false; },
    c => { c.chess = board('blackKnights'); },
  ]) {
    const { current, send } = setup();
    const position = positionKey(current);
    send('Nd2');
    change(current);
    assert.equal(label(send('F3')), '-');
    assert.equal(label(send('d4', { position })), '-');
    assert.equal(label(send('first one')), '-');
  }
  const { send } = setup();
  send('Nd2');
  assert.equal(send('F3', {}, 15000).kind, 'expired');
  assert.equal(send('first one', {}, 15001).kind, 'unsupported');
  const fresh = setup('start');
  assert.equal(label(fresh.send('e4')), 'e2e4');
  assert.equal(fresh.send('e4', { sequence: 1 }).kind, 'duplicate');
  assert.equal(fresh.send('d4', { alternatives: ['cancel'] }).kind, 'cancelled');
  const oldPosition = positionKey(fresh.current);
  fresh.current.revision++;
  assert.equal(fresh.send('d4', { position: oldPosition }).kind, 'stale');

  // F3 is also a legal pawn move on a fresh board. A delayed source reply
  // must not be interpreted as that pawn move on a newly started match.
  const rematch = setup();
  rematch.send('Nd2');
  rematch.current.chess.reset();
  rematch.current.matchId = 'next';
  assert.equal(rematch.send('F3').kind, 'stale');
});
