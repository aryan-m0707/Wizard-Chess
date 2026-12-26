import type { PieceSymbol } from 'chess.js';
import { lookup, normalize, pieceName, type Lexicon } from './lexicon.ts';

export interface Intent {
  piece?: PieceSymbol;
  source?: string;
  destination?: string;
  destinationFile?: string;
  destinationRank?: string;
  capture?: boolean;
  victim?: PieceSymbol;
  promotion?: PieceSymbol;
  castle?: 'short' | 'long' | 'either';
  check?: '+' | '#';
  ep?: boolean;
  notation?: string;
  cost: number;
}

type Parse = Intent | 'unsupported' | 'insufficient' | 'invalid';

function rank(word: string, dict: Lexicon) {
  return /^[1-8]$/.test(word) ? word : lookup(dict.ranks, word);
}

export function square(words: string[], dict: Lexicon) {
  if (words.length === 1 && /^[a-h][1-8]$/.test(words[0])) return words[0];
  if (words.length !== 2) return;
  const file = lookup(dict.files, words[0]);
  const number = rank(words[1], dict);
  if (file && number) return file + number;
}

function notation(text: string): Intent | undefined {
  const castle = /^(?:O-O(-O)?|0-0(-0)?|o-o(-o)?)([+#])?$/.exec(text);
  if (castle) return {
    castle: castle[1] || castle[2] || castle[3] ? 'long' : 'short',
    check: castle[4] as Intent['check'], notation: text.replace(/[0o]/g, 'O'), cost: 0,
  };

  // Coordinate notation always supplies both squares. Keep SAN case significant
  // so bxc3 (pawn) and Bxc3 (bishop) cannot silently replace one another.
  const coord = /^([a-h][1-8])([-x]?)([a-h][1-8])(?:=?([qrbn]))?([+#])?$/i.exec(text);
  if (coord) return {
    source: coord[1].toLowerCase(), destination: coord[3].toLowerCase(),
    capture: coord[2].toLowerCase() === 'x' ? true : undefined,
    promotion: coord[4]?.toLowerCase() as PieceSymbol, check: coord[5] as Intent['check'],
    notation: text.toLowerCase(), cost: 0,
  };

  const san = /^([KQRBNP])?([a-h][1-8]?|[1-8])?(x?)([a-h][1-8])(?:=([QRBN]))?([+#])?$/.exec(text);
  if (!san || (!san[1] && san[2] && (!san[3] || !/^[a-h]$/.test(san[2])))) return;
  if (!san[1] && san[3] && !san[2]) return;
  return {
    piece: (san[1]?.toLowerCase() || 'p') as PieceSymbol, source: san[2],
    capture: !!san[3], destination: san[4], promotion: san[5]?.toLowerCase() as PieceSymbol,
    check: san[6] as Intent['check'], notation: text, cost: 0,
  };
}

function removeSuffix(words: string[], phrases: string[]) {
  for (const n of [2, 1]) {
    if (words.length < n) continue;
    const suffix = words.slice(-n).join(' ');
    if (phrases.includes(suffix)) {
      words.splice(-n);
      return suffix;
    }
  }
}

export function parseCommand(input: string, dict: Lexicon): Parse {
  const text = normalize(input);
  if (!text) return 'insufficient';
  const tokens = text.split(' ');
  if (tokens.length > 18) return 'unsupported';
  if (tokens.at(-1)?.toLowerCase() === 'please') tokens.pop();
  if (tokens[0]?.toLowerCase() === 'from' &&
      (square(tokens.slice(1, 2).map(t => t.toLowerCase()), dict) ||
       square(tokens.slice(1, 3).map(t => t.toLowerCase()), dict)) && tokens.length >= 4) tokens.shift();
  while (tokens.length && dict.prefixes.includes(tokens[0].toLowerCase())) tokens.shift();
  if (!tokens.length) return 'insufficient';
  // Some dictation engines join or hyphenate the file and rank, or
  // lowercase SAN. Avoid changing the ambiguous pawn file "b".
  const command = tokens.join(' ').replace(/\b([a-h])-([1-8])\b/gi, '$1$2')
    .replace(/\bcastell\b/gi, 'castle')
    .replace(/\b(king|queen)(?:['’]?s)?[ -]+side\b/gi, '$1side')
    .replace(/^castle (?:on |to )?(?:the )?(king|queen)[ -]?side$/i, 'castle $1side')
    .replace(/\bto (take|capture) /i, '$1 ')
    .replace(/\b(takes?|captures?|x)([a-h][1-8])\b/i, '$1 $2')
    .replace(/^(knight|night|rook|bishop|queen|king|pawn)([a-h][1-8])$/i, '$1 $2')
    .replace(/^([nrqk])(?=(?:[a-h][1-8]?|[1-8])?x?[a-h][1-8][+#]?$)/i, p => p.toUpperCase())
    .replace(/^en (?=(?:takes?|captures?|x|into) |(?:to )?[a-h](?: |[1-8]))/i, 'knight ');
  const direct = notation(command.replace(/^([KQRBN][a-h][1-8])-([a-h][1-8][+#]?)$/, '$1$2'));
  if (direct) return direct;
  const words = command.toLowerCase().replace(/([+#=])/g, ' $1 ').trim().split(/\s+/);
  const intent: Intent = { cost: 0 };
  const ending = removeSuffix(words, [...Object.keys(dict.endings), '+', '#']);
  if (ending) {
    const flag = lookup(dict.endings, ending) ?? ending;
    if (flag === 'ep') intent.ep = true;
    else intent.check = flag as Intent['check'];
    const annotated = notation(tokens[0]);
    if (annotated && words.length === 1 && words[0] === tokens[0].toLowerCase() && !annotated.check) {
      return { ...annotated, ...intent };
    }
  }
  const side = lookup(dict.castles, words.join(' '));
  if (side) return { ...intent, castle: side };

  const last = lookup(dict.pieces, words.at(-1) ?? '');
  if (last && words.length > 1) {
    const prefix = words.slice(0, -1);
    const prevSq = square(prefix.slice(-1), dict) ?? square(prefix.slice(-2), dict);
    const barePromo = 'qrbn'.includes(last) && !!prevSq && /[18]$/.test(prevSq);
    if (removeSuffix(prefix, dict.promotions) || barePromo) {
      if (!'qrbn'.includes(last)) return 'invalid';
      if (!prefix.length) return 'insufficient';
      intent.promotion = last;
      words.splice(prefix.length);
    }
  }
  const width = square(words.slice(-1), dict) ? 1 : 2;
  const target = square(words.slice(-width), dict);
  if (!target) {
    // Support rank-omitted pawn captures such as "D takes E", "D takes on E",
    // "E captures D", "D pawn takes E", "D4 takes E", and "B takes three".
    const sq1 = square(words.slice(0, 1), dict);
    const sq2 = !sq1 && words.length >= 3 ? square(words.slice(0, 2), dict) : undefined;
    const sourceSq = sq1 ?? sq2;
    const capIdx = sq1 ? 1 : sq2 ? 2 : words[1] === 'pawn' ? 2 : 1;
    const hasVerb = dict.captures.includes(words[capIdx] ?? '');
    if (hasVerb) {
      const source = sourceSq ?? lookup(dict.files, words[0]);
      if (source) {
        const rest = words.slice(capIdx + 1);
        if (rest[0] === 'on' || rest[0] === 'at') rest.shift();
        if (rest[0] === 'the') rest.shift();
        if (rest.length === 2 && rest[1] === 'file') rest.pop();
        if (rest.length === 1) {
          const lastWord = rest[0];
          const destinationRank = rank(lastWord, dict);
          if (destinationRank && lastWord !== 'to') {
            return { ...intent, piece: 'p', source, capture: true, destinationRank };
          }
          const destinationFile = lookup(dict.files, lastWord);
          if (destinationFile && (!sourceSq || sourceSq[0] !== destinationFile)) {
            return { ...intent, piece: 'p', source, capture: true, destinationFile };
          }
        }
      }
    }
    return words.every(w => lookup(dict.files, w) || rank(w, dict) || lookup(dict.pieces, w)
      || dict.captures.includes(w) || dict.joins.includes(w) || w === 'from' || w === 'promote' || w === 'on' || w === 'at' || w === 'file')
      ? 'insufficient' : 'unsupported';
  }
  intent.destination = target;
  if (width === 2 && (words.at(-2)!.length > 1 || ['for', 'to', 'too', 'ate'].includes(words.at(-1)!))) {
    intent.cost += 2;
  }
  words.splice(-width);
  // "E to E four" is the common split rendering of "E two, E four".
  if (words.length === 2 && words[1] === 'to' && words[0] !== 'b' &&
      lookup(dict.files, words[0]) === target[0]) {
    return { ...intent, source: target[0] + '2' };
  }
  const captureIndex = words.findIndex(word => dict.captures.includes(word));
  if (captureIndex !== -1) {
    intent.capture = true;
    const victim = words.splice(captureIndex).slice(1);
    if (victim.length === 1 && ['at', 'on'].includes(victim[0])) victim.pop();
    if (victim.length) {
      if (victim[0] === 'the') victim.shift();
      if (victim.at(-1) === 'on' || victim.at(-1) === 'at') victim.pop();
      if (victim.length !== 1) return 'unsupported';
      intent.victim = lookup(dict.pieces, victim[0]);
      if (!intent.victim) return 'unsupported';
    }
  } else if (words.at(-1) !== 'two' || !square(words.slice(-2), dict)) {
    const join = removeSuffix(words, dict.joins);
    if (join && !words.length) return 'insufficient';
  }

  // A full origin is stronger than a piece abbreviation ("b two to b four").
  const origin = square(words, dict);
  if (origin) return { ...intent, source: origin };

  if (words.length === 1 && intent.capture && lookup(dict.files, words[0])) {
    if (tokens[0] === 'B') return { ...intent, piece: 'b' };
    return { ...intent, piece: 'p', source: dict.files[words[0]] };
  }
  const name = pieceName(words[0] ?? '', dict);
  if (name) {
    intent.piece = name.piece;
    intent.cost += name.cost;
    words.shift();
  }
  if (words.length) {
    const prep = words[0];
    if (prep === 'from' || prep === 'on' || prep === 'at') words.shift();
    if (!words.length) {
      // Allow "knight on f3" / "bishop at c4" without forcing a source square.
      if (!intent.piece || prep === 'from') return 'unsupported';
    } else {
      intent.source = square(words, dict);
      if (!intent.source && words.length === 1 && intent.piece) {
        intent.source = lookup(dict.files, words[0]) ?? rank(words[0], dict);
      }
      if (!intent.source) return 'unsupported';
    }
  }
  if (!intent.source && !intent.piece) {
    intent.piece = 'p';
    // Spoken bare squares have the same quiet-pawn meaning as SAN.
    intent.capture ??= !!intent.ep;
  }
  return intent;
}
