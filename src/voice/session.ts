import type { Chess } from 'chess.js';
import { square } from './grammar.ts';
import { english, lookup, normalize, type Lexicon } from './lexicon.ts';
import { interpret, resolve, type Candidate, type Result } from './interpret.ts';

export interface Position {
  chess: Chess;
  matchId: string;
  // Advance on moves, undo, rematches, or changes in control, even if FEN repeats.
  revision: number;
  canMove: boolean;
}

// Snapshot at input start, then provide the current position at delivery.
export function positionKey(position: Position) {
  return JSON.stringify([position.matchId, position.revision, position.chess.fen()]);
}

export interface Transcript {
  sequence: number; // monotonically increasing within this session
  position: string;
  text: string;
  alternatives?: readonly string[];
  uncertain?: boolean;
}

const ranks = 'one two three four five six seven eight'.split(' ');
const pieces = { p:'pawn', n:'knight', b:'bishop', r:'rook', q:'queen', k:'king' };
const spoken = (sq: string) => sq[0] + ' ' + ranks[Number(sq[1])-1];

export function hints(chess: Chess) {
  const phrases = new Set<string>();
  for (const m of chess.moves({verbose:true})) {
    const target = spoken(m.to);
    const join = m.captured ? ' takes ' : ' to ';
    phrases.add((m.piece === 'p' && m.captured ? m.from[0] : pieces[m.piece]) + join + target);
    phrases.add(spoken(m.from) + join + target);
    if (m.isKingsideCastle() || m.isQueensideCastle()) phrases.add(m.isKingsideCastle() ? 'castle king side' : 'castle queen side');
  }
  return [...phrases].slice(0, 128);
}

// One acoustic ambiguity at a time. Do not rewrite source, capture,
// promotion, or check constraints. NATO files are explicit.
const groups = ['bd', 'ceg', 'bg', 'de', 'ah'];
function spokenMove(chess: Chess, event: Transcript, dict: Lexicon): Result {
  const result = interpret(chess, event.text, event.alternatives, dict);
  if (result.kind === 'ambiguous' || event.alternatives?.length || result.kind !== 'invalid' && !('move' in result)) return result;
  const match = /^(?:(pawn|king|queen|rook|knight|night|horse|bishop) (?:to )?)?([a-h]) ?([1-8]|one|two|three|four|five|six|seven|eight)$/i.exec(normalize(event.text));
  if (!match) return result;
  const [, name, file, rank] = match;
  const heard = square([file.toLowerCase(), rank.toLowerCase()], dict);
  if (!heard) return result;
  const recovery = !('move' in result);
  if (recovery && (!chess.inCheck() || name && name.toLowerCase() !== 'king')) return result;
  if (!recovery && !event.uncertain) return result;
  const legal = chess.moves({verbose:true});
  if (recovery && legal.some(m => m.to === heard && m.piece !== 'k')) return result;
  const piece = 'move' in result ? legal.find(m => m.san === result.move.san)?.piece : 'k';
  const candidates = new Map<string,Candidate>();
  if ('move' in result) candidates.set(result.move.san,result.move);
  for (const m of legal) {
    if (m.piece !== piece || m.promotion || !name && !recovery && m.captured) continue;
    const similarFile = m.to[1] === heard[1] && groups.some(group => group.includes(heard[0]) && group.includes(m.to[0]));
    if (m.to !== heard && !similarFile) continue;
    candidates.set(m.san, {from:m.from,to:m.to,san:m.san,score:40,alternative:1});
  }
  const decision = resolve([...candidates.values()]);
  if ('move' in decision && recovery) decision.move.review = true;
  return decision;
}

function clarify(chess: Chess, raw: string, candidates: Candidate[], dict: Lexicon): Result {
  const text = raw.toLowerCase();
  const words = text.replace(/^(?:from|file|on) /, '').split(' ');
  const number = text.replace(/^(option|number|choice) /, '');
  const ordinal = lookup(dict.ordinals, number.replace(/ one$/, '')) ??
    ['','one','two','three','four','five','six','seven','eight'].indexOf(number);
  const index = /^[1-8]$/.test(number) ? Number(number) : ordinal;
  if (index > 0) return resolve(candidates.slice(index - 1, index));
  const byTarget = candidates.every(c => c.from === candidates[0].from) &&
    candidates.some(c => c.to !== candidates[0].to) && !text.startsWith('from ');
  const field = byTarget ? 'to' : 'from';
  const selection = square(words, dict);
  if (selection) return resolve(candidates.filter(c => c[field] === selection), true);
  const file = words.length === 1 && lookup(dict.files, words[0]);
  if (file && (byTarget || new Set(candidates.map(c => c.from)).size > 1)) {
    return resolve(candidates.filter(c => c[field][0] === file), true);
  }
  const piece = lookup(dict.pieces, words.at(-1)!);
  if (piece && (words.length === 1 || dict.promotions.includes(words.slice(0, -1).join(' ')))) {
    return resolve(candidates.filter(c => c.promotion === piece));
  }
  // A repeated, disambiguated command can only select an offered route.
  const reply = interpret(chess, raw, [], dict);
  if ('move' in reply) return resolve(candidates.filter(c => c.san === reply.move.san));
  return { kind: 'unsupported' };
}

export class CommandSession {
  private latest = -1;
  private pending?: { position: string; until: number; candidates: Candidate[] };
  private readonly dict: Lexicon;

  constructor(dict = english) {
    this.dict = dict;
  }

  receive(current: Position, event: Transcript, now = performance.now()): Result {
    if (!Number.isSafeInteger(event.sequence) || event.sequence <= this.latest) return { kind: 'duplicate' };
    this.latest = event.sequence;
    const position = positionKey(current);
    const pending = this.pending;
    if (pending && (pending.position !== position || !current.canMove || now >= pending.until)) {
      this.pending = undefined;
    }
    if (!current.canMove || current.chess.isGameOver()) return { kind: 'inactive' };
    if (event.position !== position || (pending && pending.position !== position)) return { kind: 'stale' };
    const text = normalize(event.text).toLowerCase();
    if (this.dict.cancel.includes(text) ||
        event.alternatives?.some(alt => this.dict.cancel.includes(normalize(alt).toLowerCase()))) {
      this.pending = undefined;
      return { kind: 'cancelled' };
    }
    if (pending && now >= pending.until) return { kind: 'expired' };

    let result: Result;
    if (pending) {
      // Never reinterpret an unrecognized answer as an unrelated new move.
      result = clarify(current.chess, normalize(event.text), pending.candidates, this.dict);
      for (const alt of event.alternatives ?? []) {
        const other = clarify(current.chess, normalize(alt), pending.candidates, this.dict);
        if (JSON.stringify(result) !== JSON.stringify(other)) return { kind: 'insufficient' };
      }
    } else {
      result = spokenMove(current.chess, event, this.dict);
    }
    if (result.kind === 'ambiguous') {
      this.pending = { position, until: pending?.until ?? now + 15_000,
        candidates: result.candidates.map(c => ({ ...c })) };
    } else if ('move' in result) {
      this.pending = undefined;
    }
    return result;
  }
}
