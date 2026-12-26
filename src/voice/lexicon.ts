import type { PieceSymbol } from 'chess.js';

// Aliases are looked up only in their grammatical slot. In particular, "to"
// may be a separator or a rank and "b" may name a bishop or a file.
export interface Lexicon {
  files: Record<string, string>;
  ranks: Record<string, string>;
  pieces: Record<string, PieceSymbol>;
  captures: string[];
  joins: string[];
  prefixes: string[];
  promotions: string[];
  castles: Record<string, 'short' | 'long' | 'either'>;
  endings: Record<string, '+' | '#' | 'ep'>;
  ordinals: Record<string, number>;
  cancel: string[];
}

export const english: Lexicon = {
  files: {
    a: 'a', ay: 'a', aye: 'a', alpha: 'a', alfa: 'a',
    b: 'b', bee: 'b', be: 'b', bravo: 'b',
    c: 'c', see: 'c', sea: 'c', charlie: 'c',
    d: 'd', dee: 'd', delta: 'd',
    e: 'e', ee: 'e', echo: 'e',
    f: 'f', ef: 'f', eff: 'f', foxtrot: 'f',
    g: 'g', gee: 'g', ji: 'g', golf: 'g',
    h: 'h', aitch: 'h', haitch: 'h', hach: 'h', age: 'h', hotel: 'h',
  },
  ranks: {
    one: '1', won: '1', two: '2', too: '2', to: '2', tu: '2', three: '3', tree: '3', free: '3', threee: '3',
    four: '4', for: '4', fore: '4', five: '5', faiv: '5', fife: '5', six: '6', siks: '6', sic: '6', sics: '6',
    seven: '7', eight: '8', ate: '8', ait: '8',
  },
  pieces: {
    k: 'k', king: 'k', q: 'q', queen: 'q', r: 'r', rook: 'r', rukh: 'r',
    b: 'b', bishop: 'b', n: 'n', knight: 'n', night: 'n', nights: 'n', nite: 'n', horse: 'n', p: 'p', pawn: 'p',
  },
  captures: ['takes', 'take', 'capture', 'captures', 'x', 'into'],
  joins: ['to', 'onto', 'goes to', 'moves to', 'move to', 'two', 'too'],
  prefixes: ['please', 'move', 'play', 'the', 'my'],
  promotions: ['promote to', 'promotes to', 'promote', 'promotes', 'equals', '='],
  castles: {
    castle: 'either', 'castle kingside': 'short', 'castle king side': 'short',
    'short castle': 'short', 'castle short': 'short', 'kingside castle': 'short',
    'short castling': 'short', 'oh oh': 'short', 'o o': 'short', 'double oh': 'short', 'zero zero': 'short',
    'castle queenside': 'long', 'castle queen side': 'long', 'long castle': 'long',
    'castle long': 'long', 'queenside castle': 'long', 'long castling': 'long',
    'oh oh oh': 'long', 'o o o': 'long', 'triple oh': 'long', 'zero zero zero': 'long',
  },
  endings: { check: '+', checkmate: '#', mate: '#', 'check mate': '#', 'en passant': 'ep', 'e.p': 'ep' },
  ordinals: { first: 1, second: 2, third: 3, fourth: 4 },
  cancel: ['cancel', 'never mind', 'nevermind'],
};

export function lookup<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

export function normalize(text: string): string {
  if (text.length > 160) return '';
  return text.normalize('NFKC').trim().replace(/[,!?]+$/u, '').replace(/\.$/u, '')
    .replace(/,\s+/gu, ' ').replace(/\s+/gu, ' ').trim();
}

// Only a single insertion, deletion or substitution in a long piece name.
// Never edit squares, notation, short words, or guess between different pieces.
function oneEdit(a: string, b: string): boolean {
  if (a.length > b.length) return oneEdit(b, a);
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1);
}

export function pieceName(token: string, dict: Lexicon) {
  const piece = lookup(dict.pieces, token);
  if (piece) return { piece, cost: token === 'night' ? 2 : 0 };
  if (!/^[a-z]{5,7}$/.test(token)) return;
  const near = new Set(Object.entries(dict.pieces)
    .filter(([name]) => name.length >= 6 && oneEdit(token, name)).map(([, value]) => value));
  if (near.size === 1) return { piece: [...near][0], cost: 8 };
}
