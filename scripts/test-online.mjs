import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,join,command} from '../server/room.mjs';
import {deadline,expireClock} from '../server/game.mjs';
import { Chess } from 'chess.js';

function game(clock='180+2') {
  const r=createRoom('test','alice',{color:'w',clock,hall:'B'},0);
  join(r,'bob',1);
  const send=(side,type,fields={},now=1000)=>command(r,side,{type,round:r.round,ply:r.moves.length,...fields},now,['w','b']);
  for(const side of ['w','b']) {
    send(side,'name',{name:'Guest'});
    send(side,'ready',{ready:true});
  }
  assert.equal(r.phase,'loading');
  for(const side of ['w','b']) send(side,'loaded');
  const moves=line=>line.split(' ').forEach(uci=>send(r.turn,'move',{uci}));
  return {r,send,moves};
}
test('server checks turn, promotion, round and ply before increment',()=>{
  const {r,send}=game();
  for(const [side,fields] of [['b',{}],['w',{uci:'e2e5'}],['w',{uci:'e2e4q'}],['w',{round:0}]])
    assert.throws(()=>send(side,'move',{uci:'e2e4',...fields}));
  send('w','move',{uci:'e2e4'},4000);
  assert.equal(r.ms.w,179000);
  assert.equal(deadline(r),184900);
  assert.throws(()=>send('b','move',{uci:'e7e5',ply:0},5000));
  assert.throws(()=>send('w','move',{uci:'e2e4',ply:0},5000));
  send('b','move',{uci:'e7e5'},184900);
  assert.equal(r.result.reason,'timeout');
  assert.equal(r.moves.length,1);
});
test('checkmate, mutual rematch and stale replay',()=>{
  const {r,send,moves}=game();
  moves('f2f3 e7e5 g2g4 d8h4');
  assert.equal(r.result.winner,'b');
  for (const s of ['b','w']) send(s,'rematch',{ready:true});
  assert.equal(r.seats.b.id,'alice');
  assert.equal(r.round,2);
  assert.throws(()=>send('w','loaded',{round:1}));
});
test('repetition and agreement, unlimited and resignation',()=>{
  const {r,moves}=game();
  moves('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.equal(r.result.reason,'draw');
  const g=game('0+0');
  assert.equal(expireClock(g.r,5000000),false);
  g.send('w','draw'); g.send('b','draw');
  assert.equal(g.r.result.reason,'agreement');
  const h=game();
  h.send('b','resign');
  assert.equal(h.r.result.winner,'w');
});
test('castling, en passant, promotion and stalemate',()=>{
  const g=game();
  g.moves('e2e4 e7e5 g1f3 b8c6 f1e2 g8f6 e1g1');
  assert.equal(new Chess(g.r.fen).get('f1').type,'r');
  const h=game();
  h.moves('e2e4 a7a6 e4e5 d7d5 e5d6');
  assert.equal(new Chess(h.r.fen).get('d5'),undefined);
  const k=game();
  k.r.fen='7k/P7/8/8/8/8/8/K7 w - - 0 1';
  k.moves('a7a8r');
  assert.equal(new Chess(k.r.fen).get('a8').type,'r');
  const m=game();
  m.r.fen='7k/5K2/8/6Q1/8/8/8/8 w - - 0 1';
  m.moves('g5g6');
  assert.equal(m.r.result.reason,'stalemate');
});
