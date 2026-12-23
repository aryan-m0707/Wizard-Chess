import type { Chess, Move } from 'chess.js';
import { parseCommand, type Intent } from './grammar.ts';
import { english, type Lexicon } from './lexicon.ts';

export interface Candidate {
  from: Move['from'];
  to: Move['to'];
  promotion?: 'q' | 'r' | 'b' | 'n';
  san: string;
  score: number;
  alternative: number;
}

export type Rejection = 'invalid' | 'unsupported' | 'insufficient' | 'cancelled'
  | 'duplicate' | 'stale' | 'inactive' | 'expired';

export type Result =
  | { kind: 'exact' | 'high-confidence'; move: Candidate }
  | { kind: 'ambiguous'; ask: 'source' | 'promotion' | 'choice'; candidates: Candidate[] }
  | { kind: Rejection };

export function matches(m: Move, intent: Intent) {
  const { piece, source, destination, capture, promotion, check, castle, ep } = intent;
  if (castle) {
    if (castle === 'short' && !m.isKingsideCastle()) return false;
    if (castle === 'long' && !m.isQueensideCastle()) return false;
    if (!m.isKingsideCastle() && !m.isQueensideCastle()) return false;
  } else if (intent.destinationRank) {
    if (m.to[1] !== intent.destinationRank) return false;
  } else if (intent.destinationFile) {
    if (m.to[0] !== intent.destinationFile) return false;
  } else if (destination !== m.to) return false;
  if (piece && piece !== m.piece) return false;
  if (source && !m.from.includes(source)) return false;
  if (capture !== undefined && capture !== !!m.captured) return false;
  if (intent.victim && intent.victim !== m.captured) return false;
  if (ep && !m.isEnPassant()) return false;
  if (promotion && promotion !== m.promotion) return false;
  if (check && !m.san.endsWith(check)) return false;
  return true;
}

// Evidence points order the clarification list only. A higher score can
// never override another legal reading or relax an explicit constraint.
function candidate(m: Move, intent: Intent, alternative: number): Candidate {
  const exact = intent.notation === m.san || intent.notation === m.lan;
  const score = exact ? 100 : 50 + (intent.destination ? 15 : 0) + (intent.castle ? 25 : 0)
    + (intent.piece ? 10 : 0) + (intent.source?.length ?? 0) * 6
    + (intent.capture ? 5 : 0) + (intent.promotion ? 5 : 0) - intent.cost;
  return {
    from: m.from, to: m.to, san: m.san, promotion: m.promotion as Candidate['promotion'],
    score: score - alternative * 2, alternative,
  };
}

export function resolve(candidates: Candidate[], requirePromotion = false): Result {
  if (!candidates.length) return { kind: 'invalid' };
  const first = candidates[0];
  if (candidates.length === 1 && !(requirePromotion && first.promotion)) {
    return { kind: first.score === 100 ? 'exact' : 'high-confidence', move: first };
  }
  const sameRoute = candidates.every(c => c.from === first.from && c.to === first.to);
  const bySource = candidates.every(c => c.to === first.to);
  return { kind: 'ambiguous', candidates, ask: sameRoute ? 'promotion' : bySource ? 'source' : 'choice' };
}

// Supply ordered, finalized alternatives for a single utterance. The primary
// must stand on its own. An illegal first choice cannot be "rescued" by ASR.
export function interpret(chess: Chess, text: string, alternatives: readonly string[] = [],
                          dict: Lexicon = english): Result {
  const primary = parseCommand(text, dict);
  if (typeof primary === 'string') return { kind: primary };
  if (chess.isGameOver()) return { kind: 'inactive' };
  const legal = chess.moves({ verbose: true });
  const choices = new Map<string, Candidate>();
  const readings = [primary, ...alternatives.map(t => parseCommand(t, dict))];
  for (const [index, reading] of readings.entries()) {
    if (typeof reading === 'string') continue;
    for (const move of legal) {
      if (!matches(move, reading)) continue;
      const choice = candidate(move, reading, index);
      if (choice.score > (choices.get(move.lan)?.score ?? -Infinity)) choices.set(move.lan, choice);
    }
    if (index === 0 && !choices.size) return { kind: 'invalid' };
  }
  const ranked = [...choices.values()].sort((a, b) => b.score - a.score || a.san.localeCompare(b.san, 'en'));
  // A check suffix can narrow a promotion to one piece. Still ask for it.
  return resolve(ranked, !primary.promotion);
}
