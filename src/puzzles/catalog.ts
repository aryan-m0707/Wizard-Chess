import type { ConcretePuzzleCategory, ConcretePuzzleTier, PuzzleCategory, PuzzleDifficulty } from './types';

export interface CategoryInfo {
  id: PuzzleCategory;
  label: string;
  shortDesc: string;
  /** Inline SVG inner paths for 24x24 viewBox (stroke-based, zero emoji). */
  icon: string;
}

export const PUZZLE_CATEGORIES: readonly CategoryInfo[] = [
  {
    id: 'mixed',
    label: 'Mixed',
    shortDesc: 'Balanced tactical drills across all motifs',
    icon: '<path d="M4 12h16M12 4v16M6.5 6.5l11 11M17.5 6.5l-11 11" stroke-linecap="round"/>',
  },
  {
    id: 'checkmate',
    label: 'Checkmate',
    shortDesc: 'Mate in 1, 2, 3 and mating nets',
    icon: '<path d="M5 19h14M7 16l1-8 4 3 4-3 1 8H7ZM12 3v3M10.5 4.5h3" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'fork',
    label: 'Fork',
    shortDesc: 'Attack two or more targets at once',
    icon: '<path d="M12 20v-7M12 13 6 7M12 13l6-6M6 10V7h3M18 10V7h-3" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'pin',
    label: 'Pin',
    shortDesc: 'Restrict defenders against higher value',
    icon: '<path d="M5 19 19 5M14 5h5v5M7 17l-2 2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.2"/>',
  },
  {
    id: 'skewer',
    label: 'Skewer',
    shortDesc: 'Drive a key piece away to win behind it',
    icon: '<path d="M3 12h18M17 8l4 4-4 4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8.5" cy="12" r="2.1"/><circle cx="14" cy="12" r="1.4"/>',
  },
  {
    id: 'discoveredAttack',
    label: 'Discovered Attack',
    shortDesc: 'Unmask hidden lines and double checks',
    icon: '<path d="M4 18 18 4M13 4h5v5" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 12h5m0-2.5L13 12l-3 2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/>',
  },
  {
    id: 'sacrifice',
    label: 'Sacrifice',
    shortDesc: 'Trade material for decisive attack',
    icon: '<path d="M12 3 6 11l6 10 6-10-6-8Z" stroke-linejoin="round"/><path d="M6 11h12" stroke-linecap="round"/>',
  },
  {
    id: 'endgame',
    label: 'Endgame',
    shortDesc: 'Practical king, pawn and rook finishes',
    icon: '<path d="M7 20h10M8.5 17l1-7h5l1 7h-7ZM10 10V7h4v3" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'defensive',
    label: 'Defensive Tactics',
    shortDesc: 'Save threatened and critical positions',
    icon: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" stroke-linejoin="round"/>',
  },
  {
    id: 'promotion',
    label: 'Promotion',
    shortDesc: 'Advance and crown pawns safely',
    icon: '<path d="M12 19V6M7.5 10.5 12 6l4.5 4.5M6 20h12" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'opening',
    label: 'Opening',
    shortDesc: 'Early traps and rapid tactical punishment',
    icon: '<path d="M4 19h16M6 19V8l6-3 6 3v11M10 19v-5h4v5" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'middlegame',
    label: 'Middlegame',
    shortDesc: 'Complex multi-piece combinations',
    icon: '<path d="M4 5h6v6H4zM14 5h6v6h-6zM4 13h6v6H4zM14 13h6v6h-6z" stroke-linejoin="round"/>',
  },
] as const;

export const CONCRETE_CATEGORIES: readonly ConcretePuzzleCategory[] = PUZZLE_CATEGORIES
  .filter((c): c is CategoryInfo & { id: ConcretePuzzleCategory } => c.id !== 'mixed')
  .map((c) => c.id);

export const DIFFICULTY_OPTIONS: readonly {
  id: PuzzleDifficulty;
  label: string;
  range: string;
}[] = [
  { id: 'auto', label: 'Matched', range: 'Near your rating' },
  { id: 'beginner', label: 'Beginner', range: '1100–1599' },
  { id: 'intermediate', label: 'Intermediate', range: '1650–2049' },
  { id: 'advanced', label: 'Advanced', range: '2100–2499' },
  { id: 'master', label: 'Master', range: '2500+' },
];

export const THEME_LABELS: Record<string, string> = {
  mate: 'Checkmate',
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  mateIn5: 'Mate in 5',
  smotheredMate: 'Smothered Mate',
  backRankMate: 'Back Rank Mate',
  arabianMate: 'Arabian Mate',
  bodenMate: 'Boden Mate',
  hookMate: 'Hook Mate',
  anastasiaMate: 'Anastasia Mate',
  fork: 'Fork',
  pin: 'Pin',
  skewer: 'Skewer',
  discoveredAttack: 'Discovered Attack',
  doubleCheck: 'Double Check',
  sacrifice: 'Sacrifice',
  endgame: 'Endgame',
  pawnEndgame: 'Pawn Endgame',
  rookEndgame: 'Rook Endgame',
  bishopEndgame: 'Bishop Endgame',
  knightEndgame: 'Knight Endgame',
  queenEndgame: 'Queen Endgame',
  defensiveMove: 'Defensive Move',
  promotion: 'Promotion',
  underPromotion: 'Underpromotion',
  opening: 'Opening',
  middlegame: 'Middlegame',
  enPassant: 'En Passant',
  castling: 'Castling',
  deflection: 'Deflection',
  decoy: 'Decoy',
  attraction: 'Attraction',
  clearance: 'Clearance',
  interference: 'Interference',
  xRayAttack: 'X-Ray Attack',
  zugzwang: 'Zugzwang',
  trappedPiece: 'Trapped Piece',
  hangingPiece: 'Hanging Piece',
  capturingDefender: 'Removing the Defender',
  quietMove: 'Quiet Move',
  intermezzo: 'Intermezzo',
  exposedKing: 'Exposed King',
  kingsideAttack: 'Kingside Attack',
  queensideAttack: 'Queenside Attack',
};

export function getCategoryInfo(id: PuzzleCategory): CategoryInfo {
  return PUZZLE_CATEGORIES.find((c) => c.id === id) ?? PUZZLE_CATEGORIES[0];
}

export function formatThemeLabel(theme: string): string {
  return THEME_LABELS[theme] ?? theme.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

export function ratingToTier(rating: number): ConcretePuzzleTier {
  if (rating < 1600) return 'beginner';
  if (rating < 2050) return 'intermediate';
  if (rating < 2500) return 'advanced';
  return 'master';
}

export function formatObjective(themes: readonly string[], playerMoves: number): string {
  for (const n of [1, 2, 3, 4, 5]) {
    if (themes.includes(`mateIn${n}`)) return `Mate in ${n}`;
  }
  if (themes.includes('mate')) return 'Find checkmate';
  if (themes.includes('defensiveMove')) return 'Defend the position';
  if (themes.includes('underPromotion')) return 'Find the underpromotion';
  if (themes.includes('promotion')) return 'Promote decisively';
  if (playerMoves === 1) return 'Find the winning move';
  return `Find the best sequence (${playerMoves} moves)`;
}
