import * as THREE from 'three';

const CAPACITY = 1024;
const HISTORY = 16;
const TAU = Math.PI * 2;
const point = () => new THREE.Vector3();

// Two fixed-length histories for the pawn's blades. Positions are sampled in
// world space so a lunge, a turning wrist and a moving mount all affect the arc.
class BladeHistory {
  readonly tips = Array.from({ length: HISTORY }, point);
  readonly roots = Array.from({ length: HISTORY }, point);
  readonly times = new Float32Array(HISTORY);
  cursor = 0;
  size = 0;
}

/** One additive draw for all active spell lines and weapon ribbons. */
export class CombatStrokes {
  private readonly positions = new THREE.BufferAttribute(new Float32Array(CAPACITY * 12), 3);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(CAPACITY * 16), 4);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.MeshBasicMaterial({
    transparent: true, side: THREE.DoubleSide,
    // A small amount of coverage keeps saturated lines legible on white tiles.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false, vertexColors: true, toneMapped: false,
  });
  readonly mesh = new THREE.Mesh(this.geometry, this.material);
  readonly eye = point();
  private readonly axis = point();
  private readonly lastSide = point();
  private readonly view = point();
  private readonly a = point();
  private readonly b = point();
  private readonly c = point();
  private readonly d = point();
  private readonly p = point();
  private readonly q = point();
  private readonly blades = [new BladeHistory(), new BladeHistory()];
  private count = 0;
  detail = 2;
  reduced = false;
  get activeCount(): number { return Number(this.mesh.visible); }

  constructor() {
    const indices = new Uint16Array(CAPACITY * 6);
    for (let i = 0; i < CAPACITY; i++) {
      const j = i * 4;
      indices.set([j, j+1, j+2, j+2, j+3, j], i*6);
    }
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    this.geometry.setAttribute('position', this.positions.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', this.colors.setUsage(THREE.DynamicDrawUsage));
    this.material.forceSinglePass = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = 5;
  }

  reset(): void {
    this.mesh.visible = false;
    this.geometry.setDrawRange(0, 0);
    for (const blade of this.blades) blade.size = 0;
  }

  begin(): void { this.count = 0; }

  flush(): void {
    this.mesh.visible = this.count > 0;
    this.geometry.setDrawRange(0, this.count * 6);
    if (this.count) {
      this.positions.clearUpdateRanges();
      this.colors.clearUpdateRanges();
      this.positions.addUpdateRange(0, this.count * 12);
      this.colors.addUpdateRange(0, this.count * 16);
      this.positions.needsUpdate = true;
      this.colors.needsUpdate = true;
    }
  }

  private vertex(i: number, v: THREE.Vector3, color: THREE.Color, gain: number): void {
    this.positions.setXYZ(i, v.x, v.y, v.z);
    this.colors.setXYZW(i, color.r * gain, color.g * gain, color.b * gain, Math.min(0.82, gain * 0.64));
  }

  private quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3,
               color: THREE.Color, gain: number, inner = 1): void {
    if (this.count >= CAPACITY || gain <= 0) return;
    const i = this.count++ * 4;
    if (this.reduced) gain *= 0.52;
    this.vertex(i, a, color, gain * inner);
    this.vertex(i+1, b, color, gain);
    this.vertex(i+2, c, color, gain);
    this.vertex(i+3, d, color, gain * inner);
  }

  line(start: THREE.Vector3, end: THREE.Vector3, width: number, color: THREE.Color, gain: number): void {
    if (gain <= 0) return;
    const side = this.axis.subVectors(end, start).cross(this.view.subVectors(this.eye, start)).setLength(width * 0.5);
    this.quad(this.a.copy(start).sub(side), this.b.copy(start).add(side),
      this.c.copy(end).add(side), this.d.copy(end).sub(side), color, gain);
  }

  // Feather to zero at the edge using the batch's vertex colors. The core
  // stays visible on Low even without a bloom pass.
  beam(start: THREE.Vector3, end: THREE.Vector3, width: number, color: THREE.Color, gain: number,
       continuous = false): void {
    if (gain <= 0) return;
    const side = this.axis.subVectors(end, start).cross(this.view.subVectors(this.eye, start)).setLength(width * 0.5);
    // Reuse the previous edge on curved runs to avoid wedge-shaped gaps.
    const edge = continuous ? this.lastSide : side;
    this.quad(this.a.copy(start).sub(edge), start, end, this.b.copy(end).sub(side), color, gain, 0);
    this.quad(this.a.copy(start).add(edge), start, end, this.b.copy(end).add(side), color, gain, 0);
    this.lastSide.copy(side);
  }

  // Kite-shaped sparks with a hot center and four transparent tips.
  shard(start: THREE.Vector3, end: THREE.Vector3, width: number, color: THREE.Color, gain: number): void {
    if (gain <= 0) return;
    const side = this.axis.subVectors(end, start).cross(this.view.subVectors(this.eye, start)).setLength(width*0.5);
    const mid = this.c.lerpVectors(start, end, 0.27);
    this.a.copy(mid).add(side);
    this.b.copy(mid).sub(side);
    if (this.count+2 > CAPACITY) return;
    const i = this.count*4;
    this.count += 2;
    for (let j = i; j <= i+4; j += 4) {
      this.vertex(j, mid, color, gain*(this.reduced ? 0.52 : 1));
      this.vertex(j+1, this.a, color, 0);
      this.vertex(j+2, j === i ? start : end, color, 0);
      this.vertex(j+3, this.b, color, 0);
    }
  }

  halo(center: THREE.Vector3, radius: number, color: THREE.Color, gain: number): void {
    if (gain <= 0 || radius <= 0) return;
    const view = this.view.subVectors(this.eye, center).normalize();
    const right = this.axis.set(view.z, 0, -view.x).normalize();
    const up = this.c.crossVectors(view, right);
    const steps = 8 + this.detail*4;
    for (let i = 0; i <= steps; i++) {
      const u = i * TAU / steps;
      this.b.copy(center).addScaledVector(right, radius*Math.cos(u)).addScaledVector(up, radius*Math.sin(u));
      if (i) this.quad(this.a, center, center, this.b, color, gain, 0);
      this.a.copy(this.b);
    }
  }

  flare(center: THREE.Vector3, radius: number, color: THREE.Color, gain: number): void {
    if (radius <= 0 || gain <= 0) return;
    const rays = 4 + this.detail * 2;
    for (let i = 0; i < rays; i++) {
      const angle = i * TAU / rays;
      const r = radius * (i % 2 ? 0.52 : 1);
      this.p.set(Math.cos(angle)*r, Math.sin(angle)*r, Math.sin(angle*3)*r).add(center);
      this.q.lerpVectors(center, this.p, 0.38);
      this.line(center, this.p, radius * 0.12, color, gain * 0.65);
      this.line(center, this.q, radius * 0.36, color, gain);
    }
  }

  // An inscribed star and radial marks sit just above the tile or crown.
  seal(center: THREE.Vector3, radius: number, angle: number, points: number,
       color: THREE.Color, gain: number): void {
    if (gain <= 0) return;
    const segments = points * (4 + this.detail * 2);
    for (let i = 0; i <= segments; i++) {
      const t = angle + i * TAU / segments;
      const x = Math.cos(t) * radius, z = Math.sin(t) * radius;
      this.q.set(center.x+x, center.y, center.z+z);
      if (i) this.line(this.p, this.q, 0.014, color, gain);
      if (i < segments && i % (segments / points) === 0) {
        const end = t + TAU * 2 / points;
        this.p.set(Math.cos(end)*radius, 0, Math.sin(end)*radius).add(center);
        this.line(this.p, this.q, 0.012, color, gain*0.68);
        if (this.detail) {
          this.p.set(x*1.17, 0, z*1.17).add(center);
          this.line(this.p, this.q, 0.025, color, gain);
        }
      }
      this.p.copy(this.q);
    }
  }

  trail(index: number, time: number, hilt: THREE.Vector3, tip: THREE.Vector3,
        color: THREE.Color, gain: number): void {
    const blade = this.blades[index];
    const i = blade.cursor = (blade.cursor + 1) % HISTORY;
    blade.tips[i].copy(tip);
    blade.roots[i].lerpVectors(hilt, tip, 0.32);
    blade.times[i] = time;
    blade.size = Math.min(HISTORY, blade.size + 1);
    const life = 0.075 + this.detail * 0.046;
    for (let j = 1; j < blade.size; j++) {
      const prev = (i + HISTORY - j) % HISTORY;
      const next = (prev+1) % HISTORY;
      const k = (1 - (time - blade.times[prev]) / life) * gain;
      if (k <= 0) break;
      this.quad(blade.roots[prev], blade.tips[prev], blade.tips[next], blade.roots[next], color, k*0.72, 0.04);
      this.line(blade.tips[prev], blade.tips[next], 0.026, color, k*1.8);
    }
    this.line(hilt, tip, 0.022, color, gain);
  }
}
