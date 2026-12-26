import type { Chess } from 'chess.js';
import { parseCommand, square } from './grammar.ts';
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
  fileConfidence?: number;
  rankConfidence?: number;
  squareMs?: number;
}

const ranks = 'one two three four five six seven eight'.split(' ');
const nato = { a:'alpha', b:'bravo', c:'charlie', d:'delta', e:'echo', f:'foxtrot', g:'golf', h:'hotel' } as Record<string, string>;
const pieces = { p:'pawn', n:'knight', b:'bishop', r:'rook', q:'queen', k:'king' };
const spoken = (sq: string) => sq[0] + ' ' + ranks[Number(sq[1])-1];

export function choicePrompt(result: Extract<Result, {kind:'ambiguous'}>) {
  const {ask, candidates} = result;
  if (ask === 'source') {
    const name = ({N:'Knight', R:'Rook', B:'Bishop', Q:'Queen', K:'King'} as Record<string,string>)[candidates[0].san[0]] ?? 'Pawn';
    const sources = [...new Set(candidates.map(m => m.from.toUpperCase()))];
    const last = sources.pop();
    return name + ' from ' + sources.join(', ') + ' or ' + last + '?';
  }
  if (ask === 'promotion') return 'Promote to which piece?';
  return candidates.map((m,i) => (i+1)+' '+m.san).join(' · ');
}

export function hints(chess: Chess) {
  const priority = new Set<string>();
  const secondary = new Set<string>();
  for (const m of chess.moves({verbose:true})) {
    const target = spoken(m.to);
    const join = m.captured ? ' takes ' : ' to ';
    if (m.piece === 'p' && !m.captured) secondary.add('pawn ' + target);
    if (m.promotion) {
      const promoWord = pieces[m.promotion];
      priority.add(target + ' ' + promoWord);
      priority.add(target + ' promote to ' + promoWord);
    } else if (m.captured) {
      if (m.piece === 'p') {
        priority.add(m.from[0] + ' takes ' + m.to[0]);
        priority.add(m.from[0] + ' takes on ' + m.to[0]);
        priority.add(m.from[0] + ' captures ' + m.to[0]);
        priority.add(m.from[0] + ' takes ' + target);
        priority.add(m.from[0] + ' takes on ' + target);
        priority.add(nato[m.from[0]] + ' takes ' + nato[m.to[0]]);
        priority.add(spoken(m.from) + ' takes ' + target);
        if (m.isEnPassant()) priority.add(m.from[0] + ' takes ' + target + ' en passant');
      } else {
        priority.add(pieces[m.piece] + ' takes ' + target);
        priority.add(pieces[m.piece] + ' takes on ' + target);
        secondary.add(pieces[m.piece] + ' captures ' + target);
      }
    } else {
      priority.add((m.piece === 'p' ? target : pieces[m.piece] + ' to ' + target));
      if (m.piece !== 'p') {
        priority.add(pieces[m.piece] + ' ' + target);
        priority.add(pieces[m.piece] + ' on ' + target);
      }
    }
    if (m.isKingsideCastle() || m.isQueensideCastle()) priority.add(m.isKingsideCastle() ? 'castle king side' : 'castle queen side');
    secondary.add(spoken(m.from) + join + target);
  }
  return [...priority, ...secondary].slice(0, 256);
}

function clarify(chess: Chess, raw: string, candidates: Candidate[], dict: Lexicon): Result {
  const text = raw.toLowerCase();
  const words = text.replace(/^(?:from|file|on) /, '').split(' ');
  const number = text.replace(/^(option|number|choice) /, '');
  const ordinal = lookup(dict.ordinals, number.replace(/ one$/, '')) ??
    ['','one','two','three','four','five','six','seven','eight'].indexOf(number);
  const index = /^[1-8]$/.test(number) ? Number(number) : ordinal;
  if (index > 0) return resolve(candidates.slice(index - 1, index));
  const byTarget = candidates.some(c => c.to !== candidates[0].to) && !text.startsWith('from ');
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

  receiveSpeech(current: Position, event: Transcript, now = performance.now()): Result {
    return this.receive(current, event, now, true);
  }

  receive(current: Position, event: Transcript, now = performance.now(), speech = false): Result {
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

    // A questionable transcript is never evidence for a different square.
    // Keep genuine pending choices intact while asking for a clearer reply.
    // Bare squares lack the redundancy of a named piece or explicit
    // source. A marginal B/D transcription can be legal on both files.
    if (event.uncertain || (event.squareMs !== undefined && (event.fileConfidence ?? 1) < .9) ||
        [event.rankConfidence, event.fileConfidence].some(
      c => c !== undefined && (!Number.isFinite(c) || c < .78)) || text.includes('[unk]')) {
      return {kind:'uncertain'};
    }
    let result: Result;
    if (pending) {
      // Never reinterpret an unrecognized answer as an unrelated new move.
      result = clarify(current.chess, normalize(event.text), pending.candidates, this.dict);
      for (const alt of event.alternatives ?? []) {
        const other = clarify(current.chess, normalize(alt), pending.candidates, this.dict);
        if (JSON.stringify(result) !== JSON.stringify(other)) return { kind: 'insufficient' };
      }
    } else {
      const intent = parseCommand(event.text, this.dict);
      // Typed pawn shorthand is intentional. Live ASR can silently lose a
      // syllable, so require both coordinates before offering any move.
      if (speech && typeof intent !== 'string' && (intent.destinationFile || intent.destinationRank)) {
        return {kind:'insufficient'};
      }
      // Fuzzy spelling correction is useful in the text parser only.
      if (typeof intent !== 'string' && intent.cost >= 8) return {kind:'uncertain'};
      result = interpret(current.chess, event.text, event.alternatives, this.dict);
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
