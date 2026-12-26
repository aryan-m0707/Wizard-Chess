const idleIntervals = [120,65,32] as const;
const tiers = ['low','medium','high'] as const;
export type Preset = typeof tiers[number] | 'auto' | 'performance';

// Session frequency is independent of the drawing buffer. Only request
// a modest uplift if the runtime explicitly advertises a faster mode.
export async function requestTableRate(session: XRSession) {
  const current = session.frameRate;
  if (!current || current >= 35 || !session.supportedFrameRates || !session.updateTargetFrameRate) return;
  const rate = Array.from(session.supportedFrameRates).filter(hz => hz >= 35 && hz <= 60)
    .sort((a,b) => a-b)[0];
  if (!rate) return;
  try { await session.updateTargetFrameRate(rate); }
  catch { /* Optional hint. The runtime may be ending or power-limited. */ }
}

// WebXR controls the camera resolution. Adapt the cost of board effects
// and idle bone uploads independently from the saved arena preference.
export function framebufferScale(preset: Preset = 'auto') {
  return {auto:.65, performance:.5, low:.5, medium:.75, high:1}[preset];
}

export class TableQuality {
  private total = 0;
  private count = 0;
  private fast = 0;
  private slow = 0;
  private spikes = 0;
  private level: number;
  constructor(private preset: Preset, initial: string) {
    const tier = preset === 'auto' ? initial : preset === 'performance' ? 'low' : preset;
    this.level = Math.max(0, tiers.findIndex(t => t === tier));
  }
  get tier() { return tiers[this.level]; }
  get idleMs() { return idleIntervals[this.level]; }

  sample(ms: number, busy: boolean) {
    if (this.preset !== 'auto' || ms <= 0 || !Number.isFinite(ms)) return false;
    if (ms > 48) this.spikes++;
    this.total += Math.min(ms, 250);
    this.count++;
    if (this.total < 1500 || busy) return false;
    const fps = this.count * 1000 / this.total;
    const pressure = this.spikes / this.count;
    this.total = this.count = this.spikes = 0;
    this.fast = fps > 52 && pressure < .02 ? this.fast + 1 : 0;
    this.slow = fps < 36 || pressure > .1 ? this.slow + 1 : 0;
    const before = this.level;
    if (this.slow >= 2 && this.level > 0) this.level--;
    if (this.fast >= 5 && this.level < 2) this.level++;
    if (before === this.level) return false;
    this.fast = this.slow = 0;
    return true;
  }
}
