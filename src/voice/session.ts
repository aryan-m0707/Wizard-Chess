import type { Chess } from 'chess.js';
import { parseCommand, square } from './grammar.ts';
import { english, lookup, normalize, type Lexicon } from './lexicon.ts';
import { interpret, matches, resolve, type Candidate, type Result } from './interpret.ts';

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

// Relative costs, not probabilities. Compare only one changed sound in the
// destination. A substitution cannot erase a source, capture, check or piece.
const confusions = new Map<string, number>([
  ['bd', 0.24], ['ce', 0.26], ['eg', 0.28], ['dg', 0.31],
  ['bg', 0.36], ['cg', 0.38], ['de', 0.40], ['be', 0.44],
]);
const tolerance = 0.34;
const margin = 0.14;

function spokenMove(chess: Chess, event: Transcript, dict: Lexicon): Result {
  // Never infer a missing number by searching for a nearby legal rank.
  if (event.rankConfidence !== undefined && event.rankConfidence < 0.35) return { kind: 'insufficient' };
  const result = interpret(chess, event.text, event.alternatives, dict);
  if (result.kind === 'ambiguous' || (result.kind !== 'invalid' && !('move' in result))) return result;
  const invalid = result.kind === 'invalid';
  // Never use a secondary reading to rescue an illegal primary.
  if (invalid && event.alternatives?.length) return result;
  const text = normalize(event.text).toLowerCase();
  const intent = parseCommand(event.text, dict);
  const tokens = text.split(' ');
  const bare = typeof intent !== 'string' && !!intent.destination && square(tokens, dict) === intent.destination;
  const weakFile = event.fileConfidence !== undefined
    ? event.fileConfidence < (invalid || bare ? 0.86 : 0.78) : event.uncertain;
  // Very short bare squares can have saturated decoder confidence despite
  // a missing initial consonant. Let the closest legal rival compete.
  const short = event.squareMs !== undefined &&
    (event.squareMs <= 540 || (event.squareMs <= 600 && (event.fileConfidence === undefined || event.fileConfidence < 0.90)));
  if (!invalid && !weakFile && !event.uncertain && !short) return result;
  if (typeof intent === 'string' || !intent.destination || intent.promotion || intent.ep || intent.check) return result;
  const target = intent.destination;
  const explicitFile = tokens.at(-2) ?? '';
  const phonetic = /^[a-h]$/.test(explicitFile) || /^[a-h][1-8]$/.test(tokens.at(-1)!);
  const escape = invalid && (bare || intent.piece === 'k') && chess.inCheck();
  // Recover weak-confidence source-file confusion on explicit coordinate pawn
  // captures (e.g. "g four takes e five" -> dxe5) by asking confirmation only.
  if (invalid && !intent.piece && !intent.victim && intent.capture && intent.source?.length === 2 &&
      !intent.notation && phonetic && weakFile) {
    const rivals = chess.moves({ verbose: true }).filter(m =>
      m.piece === 'p' && !!m.captured && !m.promotion &&
      m.from[1] === intent.source![1] && m.to === target &&
      confusions.has([intent.source![0], m.from[0]].sort().join('')));
    if (rivals.length) {
      return {
        kind: 'ambiguous',
        ask: rivals.length === 1 ? 'choice' : 'source',
        candidates: rivals.map(m => ({
          from: m.from, to: m.to, san: m.san, score: 50, alternative: 1,
        })),
      };
    }
  }
  // If two spoken files conflict on a straight pawn push, neither file
  // wins automatically. Only offer a choice when both pushes are legal.
  if (invalid && !intent.piece && !intent.capture && intent.source?.length === 2 &&
      !intent.notation && /^[a-h] /.test(text) && phonetic &&
      confusions.has([intent.source[0], target[0]].sort().join(''))) {
    const routes = chess.moves({verbose:true}).filter(m => m.piece === 'p' && !m.captured && !m.promotion &&
      m.from[1] === intent.source![1] && m.to[1] === target[1] &&
      (m.from === intent.source || m.to === target));
    if (routes.length === 2) return resolve(routes.map(m => ({
      from: m.from, to: m.to, san: m.san, score: 50, alternative: 1,
    })));
  }
  // A bare illegal pawn push is not evidence of a different pawn push.
  const pawnCapture = intent.piece === 'p' && intent.capture && intent.source?.[0] === target[0];
  if (invalid && !escape && (bare || !intent.piece || (intent.piece === 'p' && !pawnCapture) || !weakFile)) return result;
  if (intent.notation && !bare) return result;
  const legal = chess.moves({ verbose: true });
  if (invalid && !pawnCapture && legal.some(m => m.to === target && (!bare || m.piece !== 'k'))) return result;
  const constraints = escape && bare ? { ...intent, piece: 'k' as const, capture: undefined } : intent;
  const ranked: { cost: number; move: Candidate }[] = [];
  const penalty = Math.max(
    short && bare ? 0.11 : 0,
    weakFile ? Math.max(bare ? 0.15 : 0, Math.min(0.25, (1 - (event.fileConfidence ?? 0.5)) * 0.46)) : 0,
  );
  // An explicit attacker and capture narrow the destination independently
  // of the file sound. Only use this evidence for a weak, unmatched file.
  const captureEvidence = invalid && intent.capture && intent.piece && weakFile ? 0.08 : 0;
  for (const m of legal) {
    if (m.promotion || m.to[1] !== target[1] || !matches(m, { ...constraints, destination: m.to })) continue;
    const exact = m.to === target;
    const pair = [target[0], m.to[0]].sort().join('');
    const substitution = confusions.get(pair);
    if (!exact && (!phonetic || substitution === undefined)) continue;
    // Discount the literal file only when the decoder itself is uncertain.
    const cost = exact ? penalty : substitution! - captureEvidence;
    ranked.push({ cost, move: { from: m.from, to: m.to, san: m.san,
      score: Math.round(100 - cost * 100), alternative: exact ? 0 : 1 } });
  }
  if (!ranked.length) return result;
  ranked.sort((a,b) => a.cost - b.cost || a.move.san.localeCompare(b.move.san));
  const best = ranked[0];
  if (best.cost > tolerance) return result;
  const close = ranked.filter(entry => entry.cost - best.cost < margin ||
    (bare && escape && entry.cost <= tolerance));
  if (close.length > 1) return resolve(close.map(entry => entry.move));
  return { kind: 'high-confidence', move: best.move };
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

  // A ranked parser suggestion is useful even if it isn't safe to execute.
  // Both microphone adapters must require independent confirmation of
  // phonetic repairs and weak readings, including clarification replies.
  receiveSpeech(current: Position, event: Transcript, now = performance.now()): Result {
    const previous = this.pending;
    // Brief B/D consonants can disappear even at a saturated decoder score.
    // Let the existing rival-file logic ask when both pushes are possible.
    const clipped = !previous && event.squareMs !== undefined && event.squareMs <= 690 &&
      /^(?:b|d) (?:one|two|three|four|five|six|seven|eight)$/i.test(event.text.trim());
    const result = this.receive(current, clipped ? {...event, fileConfidence:Math.min(.70, event.fileConfidence ?? 1)} : event, now);
    if (!('move' in result)) return result;
    const weak = event.uncertain || (event.fileConfidence ?? 1) < .78 || (event.rankConfidence ?? 1) < .78;
    if (!weak && (previous || !result.move.alternative)) return result;
    const candidates = previous?.candidates ?? [result.move];
    this.pending = {position:event.position, until:previous?.until ?? now+15000, candidates};
    return {kind:'ambiguous', ask:'choice', candidates};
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
