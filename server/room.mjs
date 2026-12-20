import { play, prepare } from './game.mjs';
export const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const controls = ['180+0','180+2','300+0','300+5','600+0','600+5','900+10','0+0'];
export const other = side => side === 'w' ? 'b' : 'w';

export function createRoom(code, id, options, now) {
  const {color, clock, hall} = options;
  if (!['w','b'].includes(color) || !controls.includes(clock) || !['A','B','C','legacy'].includes(hall))
    throw Error('Choose a valid color, clock and hall.');
  return {
    code, clock, hall, phase:'lobby', round:0, expires:now + 1800000,
    seats:{[color]:{id, name:'', ready:false}}, moves:[]
  };
}

export function seat(room, id) {
  if (!id) return undefined;
  return ['w','b'].find(side => room.seats[side]?.id === id);
}

export function join(room, id, now) {
  if (!id || !room || now >= room.expires) throw Error('Room missing or expired.');
  const existing = seat(room,id);
  if (existing) return existing;
  const side = room.seats.w ? 'b' : 'w';
  if (room.phase !== 'lobby' || room.seats[side]) throw Error('Both seats are taken.');
  room.seats[side] = {id, name:'', ready:false};
  return side;
}

export function command(room, side, msg, now, online) {
  const player = room.seats[side];
  if (!player || msg.round !== room.round) throw Error('Room changed. Try again.');
  if (msg.type === 'name') {
    const name = typeof msg.name === 'string' ? msg.name.trim().normalize() : '';
    if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{0,19}$/u.test(name)) throw Error('Use 1–20 letters or numbers and simple punctuation.');
    player.name = name;
    return;
  }
  if (msg.type === 'leave' && room.phase === 'lobby') {
    delete room.seats[side];
    const peer = room.seats[other(side)];
    if (peer) peer.ready = false;
    else room.expires = now;
    return;
  }
  if (msg.type === 'ready' && room.phase === 'lobby' && player.name) {
    player.ready = msg.ready === true;
    return prepare(room,now,online);
  }
  return play(room,side,msg,now,online);
}

export function snapshot(room, side, connected, now) {
  const {seats, positions, ...state} = room;
  const players = {};
  for (const [color,{name,ready}] of Object.entries(seats))
    players[color] = {name, ready, connected:connected.includes(color)};
  return {...state, players, side, now};
}
