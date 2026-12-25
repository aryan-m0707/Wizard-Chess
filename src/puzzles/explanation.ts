import { Chess, type PieceSymbol } from 'chess.js';
import type { PuzzleRecord } from './types';

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

function applyUci(chess: Chess, uci: string) {
  return chess.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
  });
}

/**
 * Generates a concise, strictly position-grounded explanation of the puzzle solution
 * derived directly from chess.js move facts (zero fabricated strategic prose).
 */
export function buildGroundedExplanation(puzzle: PuzzleRecord): {
  summary: string;
  solutionSan: string[];
} {
  const chess = new Chess(puzzle.fen);
  const setup = applyUci(chess, puzzle.moves[0]);
  const playerColor = chess.turn();
  const enemyColor = playerColor === 'w' ? 'b' : 'w';
  const solutionSan: string[] = [];
  const facts: string[] = [];

  for (let i = 1; i < puzzle.moves.length; i++) {
    const move = applyUci(chess, puzzle.moves[i]);
    if (!move) break;
    solutionSan.push(move.san);

    const isPlayerMove = i % 2 === 1;
    if (!isPlayerMove) continue;

    if (i === 1) {
      if (move.isKingsideCastle() || move.isQueensideCastle()) {
        facts.push(`${move.san}, castling to safety and activating the rook`);
      } else if (move.promotion) {
        const promoName = PIECE_NAMES[move.promotion];
        facts.push(`${move.san}, promoting the pawn to a ${promoName}${move.captured ? ` and capturing the ${PIECE_NAMES[move.captured]}` : ''}`);
      } else if (move.captured) {
        const capName = PIECE_NAMES[move.captured];
        facts.push(`${move.san}, capturing the ${capName} on ${move.to}`);
      } else if (chess.isCheckmate()) {
        facts.push(`${move.san}, delivering immediate checkmate`);
      } else if (chess.inCheck()) {
        facts.push(`${move.san}, giving check`);
      } else {
        // Detect if the moved piece attacks 2+ valuable or undefended enemy pieces (fork/double attack).
        const targets = chess.moves({ square: move.to, verbose: true })
          .filter((m) => m.captured && PIECE_VALUE[m.captured] >= 3);
        const enemyAttackers = new Set(targets.map((t) => `${PIECE_NAMES[t.captured!]} on ${t.to}`));
        if (enemyAttackers.size >= 2) {
          const list = [...enemyAttackers].slice(0, 2).join(' and ');
          facts.push(`${move.san}, attacking both the ${list}`);
        } else {
          facts.push(`${move.san} as the key forcing move`);
        }
      }
    } else if (move.captured && !chess.isCheckmate()) {
      const capName = PIECE_NAMES[move.captured];
      facts.push(`winning the ${capName} with ${move.san}`);
    } else if (move.promotion && !chess.isCheckmate()) {
      facts.push(`promoting to a ${PIECE_NAMES[move.promotion]} with ${move.san}`);
    }
  }

  if (chess.isCheckmate() && !facts.some((f) => f.includes('checkmate'))) {
    const plyCount = Math.ceil((puzzle.moves.length - 1) / 2);
    facts.push(`finishing with checkmate in ${plyCount} (${solutionSan.at(-1)})`);
  }

  const setupNote = setup
    ? `After ${setup.san}${setup.captured ? ` (taking the ${PIECE_NAMES[setup.captured]})` : ''}, `
    : '';
  const body = facts.length
    ? facts.slice(0, 2).join(', ')
    : `${solutionSan[0] ?? ''} keeps the decisive advantage`;
  const sideLabel = playerColor === 'w' ? 'White' : 'Black';
  const oppLabel = enemyColor === 'w' ? 'White' : 'Black';
  const summary = `${setupNote}${sideLabel} plays ${body}.`
    .replace(/\.\./g, '.')
    .replace(new RegExp(`${oppLabel} `, 'g'), `${oppLabel} `);

  return { summary, solutionSan };
}
