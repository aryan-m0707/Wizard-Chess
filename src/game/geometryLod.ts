export type GeometryLevel = 0 | 1 | 2;
export type GeometryTier = 'low' | 'medium' | 'high';

export function initialLevel(tier: GeometryTier): GeometryLevel {
  return tier === 'high' ? 0 : tier === 'medium' ? 1 : 2;
}

// One level per board preserves the material batches. Project a representative
// 1.6-unit piece at the board center, including the tabletop's world scale.
export function piecePixels(height: number, projectionY: number, distance: number, scale = 1) {
  return height * Math.abs(projectionY) * 0.8 * scale / Math.max(0.01, distance);
}

export class GeometryPolicy {
  private candidate?: GeometryLevel;
  private since = 0;
  private changed = -Infinity;

  sample(current: GeometryLevel, tier: GeometryTier, pixels: number, fps: number, now: number, board = false) {
    // High starts with the master rigs. In XR use the measured footprint
    // even on fast devices, with wider margins for handheld camera sway.
    let next = initialLevel(tier);
    if (tier === 'high' && board) {
      next = pixels > (current === 0 ? 176 : 218) ? 0
        : pixels < (current === 2 ? 73 : 55) ? 2 : 1;
    } else if (tier === 'high' && pixels > 0) {
      next = pixels > (current === 0 ? 155 : 205) ? 0
        : pixels < (current === 2 ? 85 : 58) ? 2 : 1;
    } else if (tier === 'low') {
      if (pixels > (current === 1 ? 155 : 200) && fps >= (current === 1 ? 32 : 48)) next = 1;
    } else if (tier === 'medium') {
      if (pixels > (current === 0 ? 205 : 260) && fps >= (current === 0 ? 40 : 53)) next = 0;
      else if (pixels < (current === 2 ? 82 : 58) || fps < (current === 2 ? 39 : 30)) next = 2;
    }
    if (next !== this.candidate || now < this.since) {
      this.candidate = next;
      this.since = now;
    }
    if (now - this.changed < 4500 || now - this.since < (next < current ? 1800 : 1000)) return current;
    return next;
  }

  committed(now: number) {
    this.changed = now;
    this.candidate = undefined;
  }
}
