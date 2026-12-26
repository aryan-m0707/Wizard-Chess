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

test('illegal files cannot be repaired even when the king is in check', () => {
  const current = {chess:new Chess('4k3/8/8/8/8/8/8/K3R3 b - - 0 1'),matchId:'check',revision:0,canMove:true};
  for (const text of ['b8','b eight','king b eight','king to b8','rook b8']) {
    assert.equal(new CommandSession().receiveSpeech(current, {text,sequence:1,position:positionKey(current)}).kind,'invalid');
  }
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

test('uncertainty never generates candidates, including for source and target conflicts', () => {
  for (const text of ['bishop to d five','knight takes c five','knight takes on d five','knight takes e five',
    'bishop to delta five','knight from b one takes c five','knight takes bishop on c five',
    'knight takes [unk] five','g four takes e five','d takes d five','g two to d four','b four','knight to f three']) {
    const {send}=setup('open');
    assert.equal(send(text,{uncertain:true,fileConfidence:.52}).kind,'uncertain',text);
    assert.equal(label(send('option one')),'-');
  }
  for(const [text,san] of [['d three','d3'],['b four','b4'],['delta three','d3']]){
    assert.equal(setup('start').send(text,{squareMs:530,fileConfidence:1}).move.san,san);
  }
  assert.equal(setup('start').send('knigt f3').kind,'uncertain');
  assert.equal(setup('start').send('Nb1-c3').move.san,'Nc3');
  assert.equal(setup('start').send('g two to d four').kind,'invalid');
  const {send}=setup();
  assert.equal(send('knight d2',{uncertain:true}).kind,'uncertain');
  assert.equal(send('knight d2').candidates.length,2);
  assert.equal(send('option one',{rankConfidence:.3}).kind,'uncertain');
  assert.equal(send('from b1').move.from,'b1');
});

test('Phase 9E: knight on f3, rank-omitted pawn captures, ambiguity and fragments', () => {
  const start = new Chess();
  for (const phrase of ['knight on f3', 'knight on f three', 'knight at f three', 'bishop on c4']) {
    const pos = phrase.startsWith('bishop') ? new Chess('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2') : start;
    const expected = phrase.startsWith('bishop') ? 'f1c4' : 'g1f3';
    assert.equal(label(interpret(pos, phrase)), expected, phrase);
  }
  assert.equal(interpret(start, 'three').kind, 'insufficient');
  assert.equal(interpret(start, 'on f3').kind, 'unsupported');
  assert.equal(interpret(start, 'from f3').kind, 'unsupported');

  const whiteCap = new Chess();
  whiteCap.move('d4');
  whiteCap.move('e5');
  for (const phrase of ['d takes e', 'd takes on e', 'd captures e', 'd captures on e', 'd pawn takes e', 'd4 takes e', 'd4 takes e5', 'delta takes echo', 'd takes e file']) {
    assert.equal(label(interpret(whiteCap, phrase)), 'd4e5', phrase);
  }
  assert.ok(hints(whiteCap).includes('d takes e'));
  assert.ok(hints(whiteCap).includes('d takes on e'));
  assert.ok(hints(whiteCap).includes('delta takes echo'));
  assert.ok(hints(start).includes('knight on f three'));
  for (const bad of ['d takes', 'takes e', 'e takes d', 'd takes f', 'three']) {
    assert.ok(!('move' in interpret(whiteCap, bad)), bad);
  }

  const blackCap = new Chess();
  blackCap.move('e4');
  blackCap.move('d5');
  blackCap.move('Nf3');
  assert.equal(label(interpret(blackCap, 'd takes e')), 'd5e4');
  assert.equal(label(interpret(blackCap, 'd takes on e')), 'd5e4');
  assert.equal(label(interpret(blackCap, 'd captures e')), 'd5e4');

  const ambiguous = new Chess('7k/8/4p3/3Pp3/3P4/8/8/7K w - - 0 1');
  const ambRes = interpret(ambiguous, 'd takes e');
  assert.equal(ambRes.kind, 'ambiguous');
  assert.equal(ambRes.ask, 'choice');
  assert.equal(label(ambRes), 'd4e5 d5e6');

  const promoCap = new Chess('4n2k/3P4/8/8/8/8/8/7K w - - 0 1');
  const promoRes = interpret(promoCap, 'd takes e');
  assert.equal(promoRes.kind, 'ambiguous');
  assert.equal(promoRes.ask, 'promotion');

  const f = new Fragments();
  assert.deepEqual(f.read('d takes e', false, 0), { text: 'd takes e', uncertain: false });
  assert.deepEqual(f.read('d takes on e', false, 500), { text: 'd takes on e', uncertain: false });
  assert.deepEqual(f.read('e captures d', false, 1000), { text: 'e captures d', uncertain: false });
  assert.deepEqual(f.read('delta takes echo', false, 1500), { text: 'delta takes echo', uncertain: false });
  assert.equal(f.read('d takes', false, 2000), undefined);
  assert.equal(f.read('knight takes e', false, 6000), undefined);
  assert.equal(f.read('d takes d', false, 10000), undefined);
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
  assert.deepEqual(conflict,{kind:'uncertain'});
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

test('live speech never auto-plays a weak, corrected or stale interpretation', () => {
  const current = {chess:new Chess(), revision:1, matchId:'speech',canMove:true};
  const session = new CommandSession();
  let sequence=0;
  const say=(text, fields={})=>session.receiveSpeech(current,
    {text,sequence:++sequence,position:positionKey(current),...fields});
  assert.equal(say('night eff three',{uncertain:true}).kind,'uncertain');
  assert.equal(say('d three',{fileConfidence:.787408,rankConfidence:1,squareMs:630}).kind,'uncertain');
  assert.equal(say('option one',{uncertain:true}).kind,'uncertain');
  assert.equal(say('cancel').kind,'cancelled');
  const clipped = say('d three',{fileConfidence:1,rankConfidence:1,squareMs:570});
  assert.equal(clipped.move.san,'d3');
  assert.equal(say('bravo three').move.san,'b3');
  assert.equal(say('pawn e for').move.san,'e4');
  assert.equal(say('knight f three',{rankConfidence:.54}).kind,'uncertain');
  assert.equal(label(say('option one')),'-');
  assert.equal(say('see four').move.san,'c4');
  assert.equal(say('gee four').move.san,'g4');
  current.chess.load('4k3/8/8/8/8/8/8/K3R3 b - - 0 1');
  assert.equal(say('king b ate').kind,'invalid');
  assert.equal(say('cancel').kind,'cancelled');
  assert.equal(say('king dee ate').move.san,'Kd8');
  current.canMove=false;
  assert.equal(say('king d8').kind,'inactive');
});

test('Phase 12F: universal commands, bare promotion, spoken castling and multi-pause fragments', () => {
  const start = new Chess();
  for (const [phrase, san] of [
    ['e4', 'e4'], ['pawn e4', 'e4'], ['pawn to e4', 'e4'], ['e2 e4', 'e4'],
    ['Nc3', 'Nc3'], ['N C three', 'Nc3'], ['knight c3', 'Nc3'], ['night c3', 'Nc3'], ['knight to c3', 'Nc3'],
  ]) {
    assert.equal(interpret(start, phrase).move.san, san, phrase);
  }
  const ruyStart = new Chess('r1bqk2r/pppp1ppp/2n2n2/2b1p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4');
  for (const [phrase, san] of [
    ['Bb5', 'Bb5'], ['bishop b5', 'Bb5'], ['bishop to b5', 'Bb5'],
  ]) {
    assert.equal(interpret(ruyStart, phrase).move.san, san, phrase);
  }
  const mid = new Chess('r1bqk2r/pppp1ppp/2n2n2/1Bb1p3/4P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 4');
  for (const [phrase, san] of [
    ['bishop takes c6', 'Bxc6'], ['Bxc6', 'Bxc6'], ['bishop capture c6', 'Bxc6'],
    ['castle kingside', 'O-O'], ['short castle', 'O-O'], ['O-O', 'O-O'], ['oh oh', 'O-O'], ['zero zero', 'O-O'],
  ]) {
    assert.equal(interpret(mid, phrase).move.san, san, phrase);
  }
  const royals = new Chess('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  for (const [phrase, san] of [
    ['Kd2', 'Kd2'], ['king d2', 'Kd2'], ['king to d2', 'Kd2'],
    ['long castle', 'O-O-O'], ['O-O-O', 'O-O-O'], ['oh oh oh', 'O-O-O'], ['zero zero zero', 'O-O-O'],
  ]) {
    assert.equal(interpret(royals, phrase).move.san, san, phrase);
  }
  const rq = new Chess('4k3/8/8/8/8/8/K7/3Q3R w - - 0 1');
  for (const [phrase, san] of [
    ['Re1', 'Re1+'], ['rook e1', 'Re1+'], ['rook to e1', 'Re1+'],
    ['Qh5', 'Qh5+'], ['queen h5', 'Qh5+'], ['queen to h5', 'Qh5+'],
  ]) {
    assert.equal(interpret(rq, phrase).move.san, san, phrase);
  }
  const disambig = new Chess('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
  assert.equal(interpret(disambig, 'Nbd2').move.san, 'Nbd2');
  assert.equal(interpret(disambig, 'knight from b1 to d2').move.san, 'Nbd2');
  const promo = new Chess('7k/4P3/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(interpret(promo, 'e8 queen').move.san, 'e8=Q+');
  assert.equal(interpret(promo, 'e eight knight').move.san, 'e8=N');
  assert.equal(interpret(promo, 'promote to knight').kind, 'insufficient');
  assert.equal(interpret(promo, 'e8=Q').move.san, 'e8=Q+');
  assert.ok(hints(promo).includes('e eight queen'));

  // Multi-pause fragment stitching (natural >350ms pauses across 4000ms window)
  const f = new Fragments();
  assert.equal(f.read('night', false, 0), undefined);
  assert.equal(f.read('to f', false, 900), undefined);
  assert.equal(f.read('three', false, 1800).text, 'night to f three');
  assert.equal(f.read('e eight promote', false, 2000), undefined);
  assert.equal(f.read('to queen', false, 2900).text, 'e eight promote to queen');
});

test('live commands require an explicit destination and resolve only genuine source ambiguity', async () => {
  const {choicePrompt} = await import('../src/voice/session.ts');
  const current = {chess:new Chess(), revision:1, matchId:'speech',canMove:true};
  let sequence = 0;
  const session = new CommandSession();
  const say = (text, alternatives=[]) => session.receiveSpeech(current,
    {text,sequence:++sequence,position:positionKey(current),alternatives});
  for (const text of ['Knight to C3','Knight C3','Night C3','Nite C3','Nc3']) {
    assert.equal(say(text).move.san,'Nc3');
  }
  for (const file of ['ay','bee','sea','dee','ee','ef','gee','aitch']) {
    assert.equal(say('pawn to '+file+' four').move.san,english.files[file]+'4');
  }
  for (const text of ['Knight to three','Bishop two','Pawn four','Queen five','three']) {
    assert.equal(say(text).kind,'insufficient',text);
  }
  current.chess.load('7k/8/8/8/8/p7/1P6/7K w - - 0 1');
  assert.equal(say('b takes three',['b takes a three']).kind,'insufficient');
  assert.equal(say('b takes a').kind,'insufficient');
  assert.equal(say('b takes a three').move.san,'bxa3');
  current.chess.load('8/4k3/8/8/8/8/8/K6R b - - 0 1');
  assert.equal(say('King to D8',['King E8']).kind,'uncertain');
  current.chess.load('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
  for (const [answer,san] of [['B1','Nbd2'],['F3','Nfd2'],['first','Nbd2'],['second','Nfd2']]) {
    const result=say('Knight to D2');
    assert.equal(choicePrompt(result),'Knight from B1 or F3?');
    assert.equal(say(answer).move.san,san);
  }
  assert.equal(say('Knight from B1 to D2').move.san,'Nbd2');
});

test('browser finals preserve source constraints across pauses and alternative destinations', () => {
  const f = new Fragments(true);
  assert.equal(f.finals(['knight from B1'],false,0),undefined);
  assert.deepEqual(f.finals(['to D2','to dee two'],false,1200).final,
    ['knight from b 1 to d 2','knight from b 1 to dee two']);
  assert.equal(f.finals(['king to'],false,2000),undefined);
  assert.deepEqual(f.finals(['D8','E8'],false,3000).final,['king to d 8','king to e 8']);
  assert.equal(f.finals(['knight to'],false,4000),undefined);
  assert.equal(f.finals(['see three'],false,5000).final[0],'knight to see three');
  assert.equal(f.finals(['Bxc3'],false,6000).final[0],'Bxc3');
  assert.equal(f.finals(['b takes a'],false,7000),undefined);
  assert.equal(f.finals(['three'],false,8200).final[0],'b takes a three');
});
