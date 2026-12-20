import { Chess } from 'chess.js';

const opponent = side => side === 'w' ? 'b' : 'w';
const position = fen => fen.split(' ').slice(0,4).join(' ');
const both = (r, online) => ['w','b'].every(c=>r.seats[c]?.ready && online.includes(c));

function finish(r, reason, winner, now) {
  r.phase = 'ended';
  r.result = {reason,winner,at:now};
  r.expires = now + 1800000;
  for (const player of Object.values(r.seats)) player.ready = false;
}

export function deadline(r) {
  return r.phase === 'play' && r.base ? r.since + r.ms[r.turn] : r.expires;
}

export function expireClock(r,now) {
  if (r.phase !== 'play' || !r.base || now < deadline(r)) return false;
  const winner = opponent(r.turn);
  const pieces = new Chess(r.fen).board().flat().filter(p=>p && p.color===winner && p.type!=='k');
  const insufficient = !pieces.length || (pieces.length===1 && ['b','n'].includes(pieces[0].type));
  const at = deadline(r);
  r.ms[r.turn] = 0;
  finish(r,'timeout',insufficient ? null : winner,at);
  return true;
}

export function prepare(r,now,online) {
  if (!both(r,online)) return;
  if (r.phase === 'ended') [r.seats.w,r.seats.b] = [r.seats.b,r.seats.w];
  for (const player of Object.values(r.seats)) player.ready = false;
  const [base,inc] = r.clock.split('+').map(Number);
  const fen = new Chess().fen();
  Object.assign(r,{phase:'loading',round:r.round+1,fen,positions:[position(fen)],moves:[],
    turn:'w',base,inc,ms:{w:base*1000,b:base*1000},result:null,offer:null,expires:now+180000});
}

export function play(r,side,msg,now,online) {
  const player = r.seats[side];
  if (r.phase === 'ended' && msg.type === 'rematch') {
    player.ready = msg.ready === true;
    return prepare(r,now,online);
  }
  if (r.phase === 'loading' && msg.type === 'loaded') {
    player.ready = true;
    if (both(r,online)) {
      r.phase = 'play';
      r.start = r.since = now;
      r.expires = now+86400000;
    }
    return;
  }
  if (r.phase !== 'play') throw Error('Game is not active.');
  if (expireClock(r,now)) return;
  const remaining = Math.max(0,r.ms[r.turn]-Math.max(0,now-r.since));
  if (msg.type === 'resign') {
    r.ms[r.turn] = remaining;
    return finish(r,'resign',opponent(side),now);
  }
  if (msg.ply !== r.moves.length) throw Error('Stale move.');
  if (msg.type === 'draw') {
    if (r.offer === opponent(side)) {
      r.ms[r.turn] = remaining;
      return finish(r,'agreement',null,now);
    }
    r.offer = side;
    return;
  }
  if (msg.type !== 'move' || side !== r.turn || typeof msg.uci !== 'string' ||
      !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(msg.uci)) throw Error('Invalid move or turn.');
  const chess = new Chess(r.fen);
  const u = msg.uci;
  let move;
  try {
    move = chess.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});
  } catch { throw Error('Illegal move.'); }
  if (move.lan !== u) throw Error('Invalid promotion.');
  r.moves.push(u);
  r.fen = chess.fen();
  if (move.captured || move.piece === 'p') r.positions = [];
  const key = position(r.fen);
  r.positions.push(key);
  if (r.offer !== side) r.offer = null;
  r.ms[side] = remaining + r.inc*1000;
  r.turn = chess.turn();
  // Fixed presentation allowance, never based on a client timestamp or acknowledgment.
  r.since = now + (move.captured ? 4500 : 900);
  r.expires = now+86400000;
  if (chess.isCheckmate()) finish(r,'checkmate',side,now);
  else if (chess.isStalemate()) finish(r,'stalemate',null,now);
  else if (chess.isDraw() || r.positions.filter(k=>k===key).length>=3) finish(r,'draw',null,now);
}
