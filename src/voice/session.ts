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

// Restrict sound-alike recovery to live speech, never typed notation or
// replies to a pending choice. Keep the spoken rank and any explicit piece.
function spokenMove(chess: Chess, event: Transcript, dict: Lexicon): Result {
  const result = interpret(chess, event.text, event.alternatives, dict);
  const match = /^(king (?:to )?)?([bd]) ?([1-8]|one|two|three|four|five|six|seven|eight)$/i.exec(normalize(event.text));
  if (!match || event.alternatives?.length) return result;
  const [, king, file, rank] = match;
  const other = (file.toLowerCase() === 'b' ? 'd' : 'b') + ' ' + rank;
  if ('move' in result) {
    if (!event.uncertain) return result;
    const second = interpret(chess, (king ?? '') + other, [], dict);
    return 'move' in second ? resolve([result.move, second.move]) : result;
  }
  if (result.kind !== 'invalid' || !chess.inCheck()) return result;
  const heard = square([file.toLowerCase(), rank.toLowerCase()], dict);
  if (!heard) return result;
  const exact = chess.moves({ verbose: true }).filter(m => m.to === heard);
  if (exact.length) {
    if (king || exact.some(m => m.piece !== 'k')) return result;
    return interpret(chess, 'king ' + heard, ['king ' + other], dict);
  }
  return interpret(chess, 'king ' + other, [], dict);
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
