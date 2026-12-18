import type { PieceColor, PieceType } from './types';

// Animation seconds, measured from the start of the capture. The three
// physical scores describe existing poses without driving their choreography.
const beats = {
  p: [0.12, 0.18, 0.35, 0.35, 0.51, 0.65, 0.66],
  n: [0.04, 0.24, 0.30, 0.47, 0.51, 0.74, 0.54],
  r: [0.10, 0.33, 0.36, 0.60, 0.63, 0.84, 0.81],
  k: [0.08, 0.26, 0.64, 0.68, 0.78, 0.96, 0.84],
  q: [0.06, 0.21, 0.72, 0.74, 0.90, 1.09, 0.80],
  b: [0.08, 0.23, 0.55, 0.56, 0.74, 0, 0.76],
} as const;

export function attackTiming(piece: PieceType, distance: number) {
  const [charge, buildup, peak, gesture, release, contact, recovery] = beats[piece];
  const lane = Math.max(0, distance - 2.4);
  const rush = piece === 'r' ? lane * 0.087 : 0;
  const caster = piece === 'b' || piece === 'q';
  const travel = piece === 'b' ? 0.08 + 0.012 * distance : 0;
  const impact = travel ? release + travel : contact + rush;
  return {
    anticipation: 0, charge, buildup,
    ...(piece === 'q' ? { invocation: 0.46 } : {}),
    peak, gesture: gesture + rush,
    ...(piece === 'p' ? { firstCut: 0.48 } : {}),
    release: release + rush,
    ...(travel ? { travel: release } : {}),
    impact,
    ...(piece === 'p' ? {} : { shockwave: impact + (piece === 'q' ? 0.095 : piece === 'b' || piece === 'k' ? 0.075 : 0) }),
    defeat: impact + (caster ? 0.24 : 0.18),
    residual: impact + (caster ? 0.28 : 0.21),
    recovered: impact + recovery + (caster ? lane * 0.069 : 0),
  };
}

type Score = ReturnType<typeof attackTiming>;
export interface AttackEvent {
  piece: PieceType;
  side: PieceColor;
  from: string;
  to: string;
  victim: string;
  phase: keyof Score | 'cancelled';
  timeMs: number;
  impactMs: number;
  pace: number;
}

// A consumer can subscribe once per game. Time is the animation clock, so
// throttled frames, skips and speed changes need no independent timeouts.
export class AttackEvents extends EventTarget {
  subscribe(listener: (event: AttackEvent) => void) {
    const receive = (event: Event) => listener((event as CustomEvent<AttackEvent>).detail);
    this.addEventListener('phase', receive);
    return () => this.removeEventListener('phase', receive);
  }
  emit(detail: AttackEvent) {
    this.dispatchEvent(new CustomEvent('phase', { detail }));
  }
}
