import { CombatStrokes } from './combatStrokes';
import * as THREE from 'three';
import { WizardMaterials } from './materials';
import { PieceColor } from './types';

interface DebrisChunk {
  active: boolean;
  bucket: 0 | 1 | 2 | 3; // 0: wStone, 1: wTrim, 2: bStone, 3: bTrim
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: THREE.Vector3;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  age: number;
  life: number;
  baseScale: number;
}

interface SparkMote {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

interface DustParticle {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

interface PooledRing {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  maxScale: number;
}

interface ImpactFlash {
  active: boolean;
  light: THREE.PointLight;
  age: number;
  duration: number;
  peakIntensity: number;
}

interface MagicCircle {
  active: boolean;
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  spinSpeed: number;
  baseScale: number;
}


const NOOP_RAYCAST = () => {};
const MAX_DEBRIS_PER_BUCKET = 48;
const MAX_SPARKS = 180;
const MAX_DUST = 56;
const MAX_SHOCKWAVES = 12;
// Cast and contact use consecutive pulses. Keep only one point light in PBR shaders.
const MAX_FLASH_LIGHTS = 1;
const MAX_CIRCLES = 4;

export class WizardVFX {
  public readonly group = new THREE.Group();
  public shakeIntensity = 0;
  public particleScale = 1.0;

  // Instanced particle & debris pools
  private readonly debrisMeshes: THREE.InstancedMesh[] = [];
  private readonly debrisSlots: DebrisChunk[] = [];
  private readonly sparkInstanced: THREE.InstancedMesh;
  private readonly sparkSlots: SparkMote[] = [];

  // Pooled regular meshes & lights
  private readonly dustPool: DustParticle[] = [];
  private readonly shockwavePool: PooledRing[] = [];
  private readonly flashPool: ImpactFlash[] = [];

  private readonly circlePool: MagicCircle[] = [];

  // Shared unit geometries (never recreated or disposed mid-match)
  private readonly chunkGeo = new THREE.DodecahedronGeometry(0.105, 0);
  private readonly dustGeo = new THREE.SphereGeometry(0.12, 7, 7);
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.048, 0);
  private readonly shockwaveGeo = new THREE.RingGeometry(0.18, 0.36, 32).rotateX(-Math.PI / 2);
  private readonly circleOuterGeo = new THREE.RingGeometry(0.86, 1.0, 32).rotateX(-Math.PI / 2);
  private readonly circleInnerGeo = new THREE.RingGeometry(0.52, 0.62, 6).rotateX(-Math.PI / 2);
  private readonly circleCoreGeo = new THREE.CircleGeometry(0.3, 16).rotateX(-Math.PI / 2);

  // Reusable scratch objects (zero per-frame allocations)
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor(mats: WizardMaterials) {
    // Debris InstancedMesh buckets (0: wStone, 1: wTrim, 2: bStone, 3: bTrim)
    const debrisMats = [mats.whiteStone, mats.whiteTrim, mats.blackStone, mats.blackTrim];
    for (let b = 0; b < 4; b++) {
      const inst = new THREE.InstancedMesh(this.chunkGeo, debrisMats[b], MAX_DEBRIS_PER_BUCKET);
      inst.count = 0;
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      inst.raycast = NOOP_RAYCAST;
      this.group.add(inst);
      this.debrisMeshes.push(inst);
    }
    for (let i = 0; i < MAX_DEBRIS_PER_BUCKET * 2; i++) {
      this.debrisSlots.push({
        active: false,
        bucket: 0,
        pos: new THREE.Vector3(),
        rot: new THREE.Euler(),
        scale: new THREE.Vector3(1, 1, 1),
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        age: 0,
        life: 1,
        baseScale: 1,
      });
    }

    // Sparks & Celestial Motes single InstancedMesh
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkInstanced = new THREE.InstancedMesh(this.sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkInstanced.count = 0;
    this.sparkInstanced.frustumCulled = false;
    this.sparkInstanced.raycast = NOOP_RAYCAST;
    this.group.add(this.sparkInstanced);

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkSlots.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color(0xffffff),
        age: 0,
        life: 1,
        startScale: 1,
        endScale: 0.1,
      });
    }

    // Pooled Dust Puffs
    for (let i = 0; i < MAX_DUST; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xaab0ba,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.visible = false;
      mesh.raycast = NOOP_RAYCAST;
      this.group.add(mesh);
      this.dustPool.push({
        active: false,
        mesh,
        mat,
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        startScale: 0.5,
        endScale: 1.5,
      });
    }

    // Pooled Shockwaves
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.visible = false;
      mesh.raycast = NOOP_RAYCAST;
      this.group.add(mesh);
      this.shockwavePool.push({ active: false, mesh, mat, age: 0, duration: 0.5, maxScale: 2 });
    }

    // Pre-allocated PointLights (never added/removed dynamically -> 0 mid-combat shader recompiles)
    for (let i = 0; i < MAX_FLASH_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 3.2, 1.5);
      light.castShadow = false;
      this.group.add(light);
      this.flashPool.push({ active: false, light, age: 0, duration: 0.35, peakIntensity: 12 });
    }

    // Pooled Magic Circles
    for (let i = 0; i < MAX_CIRCLES; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const outerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
      const innerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
      const outer = new THREE.Mesh(this.circleOuterGeo, outerMat);
      const inner = new THREE.Mesh(this.circleInnerGeo, innerMat);
      const core = new THREE.Mesh(this.circleCoreGeo, coreMat);
      outer.raycast = NOOP_RAYCAST;
      inner.raycast = NOOP_RAYCAST;
      core.raycast = NOOP_RAYCAST;
      g.add(outer, inner, core);
      this.group.add(g);
      this.circlePool.push({ active: false, group: g, outerMat, innerMat, coreMat, age: 0, duration: 0.75, spinSpeed: 3.4, baseScale: 0.72 });
    }


    this.group.add(this.combat.mesh);
    this.sparkInstanced.setColorAt(0, this.tmpColor);
  }

  readonly combat = new CombatStrokes();
  private readonly bucketCounts = new Uint8Array(4);

  public configureCombat(tier: string, scale: number, reduced: boolean): void {
    this.combat.detail = reduced || tier === 'low' ? 0 : tier === 'medium' ? 1 : 2;
    this.combat.reduced = reduced;
    this.particleScale = reduced ? 0.18 : Math.min(scale, [0.35, 0.68, 1][this.combat.detail]);
  }

  public hasLiveEffects(): boolean {
    return this.combat.activeCount > 0 || this.sparkInstanced.count > 0 ||
      this.debrisMeshes.some(mesh => mesh.count > 0) || this.dustPool.some(p => p.active) ||
      this.shockwavePool.some(p => p.active) || this.circlePool.some(p => p.active) ||
      this.flashPool.some(p => p.active);
  }

  public clearCombat(): void {
    this.combat.reset();
    for (const slot of this.circlePool) slot.active = slot.group.visible = false;
    this.shakeIntensity = 0;
    this.sparkInstanced.count = 0;
    for (const mesh of this.debrisMeshes) mesh.count = 0;
    for (const slot of this.debrisSlots) slot.active = false;
    for (const slot of this.sparkSlots) slot.active = false;
    for (const slot of this.dustPool) slot.active = slot.mesh.visible = false;
    for (const slot of this.shockwavePool) slot.active = slot.mesh.visible = false;
    for (const slot of this.flashPool) {
      slot.active = false;
      slot.light.intensity = 0;
    }
  }

  public addShake(amount: number): void {
    if (this.combat.reduced) return;
    this.shakeIntensity = Math.min(0.5, Math.max(this.shakeIntensity, amount));
  }

  public spawnImpactFlash(pos: THREE.Vector3, colorHex: number, peakIntensity = 12, duration = 0.35): void {
    if (!this.combat.detail) return;
    peakIntensity *= this.combat.detail === 2 ? 1 : 0.55;
    const slot = this.flashPool[0];
    slot.active = true;
    slot.light.color.setHex(colorHex);
    slot.light.position.copy(pos);
    slot.light.intensity = peakIntensity;
    slot.age = 0;
    slot.duration = duration;
    slot.peakIntensity = peakIntensity;
  }

  public spawnMagicCircle(pos: THREE.Vector3, colorHex: number, radius = 0.72, duration = 0.75): void {
    const c = this.circlePool.find((item) => !item.active) ?? this.circlePool[0];
    c.active = true;
    c.group.position.set(pos.x, 0.04, pos.z);
    c.group.rotation.y = 0;
    c.group.scale.setScalar(radius * 0.01);
    c.outerMat.color.setHex(colorHex);
    c.outerMat.opacity = 0.95;
    c.innerMat.opacity = 0.9;
    c.coreMat.color.setHex(colorHex);
    c.coreMat.opacity = 0.45;
    c.group.visible = true;
    c.age = 0;
    c.duration = duration;
    c.spinSpeed = 3.4;
    c.baseScale = radius;
  }

  public spawnDebrisExplosion(
    origin: THREE.Vector3,
    victimColor: PieceColor,
    count = 36,
    power = 1.0
  ): void {
    const scaledCount = Math.min(MAX_DEBRIS_PER_BUCKET, Math.max(1, Math.round(count * this.particleScale)));
    const stoneBucket: 0 | 2 = victimColor === 'w' ? 0 : 2;
    const trimBucket: 1 | 3 = victimColor === 'w' ? 1 : 3;

    let spawned = 0;
    for (let i = 0; i < this.debrisSlots.length && spawned < scaledCount; i++) {
      const d = this.debrisSlots[i];
      if (d.active) continue;
      d.active = true;
      d.bucket = spawned % 5 === 0 ? trimBucket : stoneBucket;

      const baseScale = 0.32 + Math.random() * 0.74;
      d.baseScale = baseScale;
      d.scale.set(
        baseScale * (0.65 + Math.random() * 0.65),
        baseScale * (0.55 + Math.random() * 0.75),
        baseScale * (0.65 + Math.random() * 0.65)
      );
      d.pos.set(
        origin.x + (Math.random() - 0.5) * 0.36,
        origin.y + 0.12 + Math.random() * 0.63,
        origin.z + (Math.random() - 0.5) * 0.36
      );
      d.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

      const angle = Math.random() * Math.PI * 2;
      const speed = (1.8 + Math.random() * 4.5) * power;
      d.vel.set(Math.cos(angle) * speed, (2.4 + Math.random() * 4.8) * power, Math.sin(angle) * speed);
      d.angVel.set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
      d.age = 0;
      d.life = 0.46 + Math.random() * 0.25;
      spawned++;
    }
  }

  public spawnDustPuff(pos: THREE.Vector3, count = 6, scale = 1.0): void {
    const scaledCount = Math.max(1, Math.round(count * this.particleScale));
    let spawned = 0;
    for (let i = 0; i < this.dustPool.length && spawned < scaledCount; i++) {
      const p = this.dustPool[i];
      if (p.active) continue;
      p.active = true;
      p.mesh.visible = true;
      p.mat.opacity = 0.42;
      p.mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.3,
        pos.y + 0.08 + Math.random() * 0.14,
        pos.z + (Math.random() - 0.5) * 0.3
      );
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.35 + Math.random() * 0.95;
      p.vel.set(Math.cos(angle) * spd, 0.4 + Math.random() * 0.75, Math.sin(angle) * spd);
      p.age = 0;
      p.life = 0.55 + Math.random() * 0.35;
      p.startScale = 0.45 * scale;
      p.endScale = 1.5 * scale;
      p.mesh.scale.setScalar(p.startScale);
      spawned++;
    }
  }

  public spawnSparks(pos: THREE.Vector3, colorHex: number, count = 16, speed = 3.8): void {
    const scaledCount = Math.max(1, Math.round(count * this.particleScale));
    let spawned = 0;
    for (let i = 0; i < this.sparkSlots.length && spawned < scaledCount; i++) {
      const s = this.sparkSlots[i];
      if (s.active) continue;
      s.active = true;
      s.color.setHex(colorHex);
      s.pos.copy(pos);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.75;
      const spd = speed * (0.5 + Math.random() * 0.85);
      s.vel.set(Math.cos(theta) * Math.sin(phi) * spd, Math.cos(phi) * spd + 1.4, Math.sin(theta) * Math.sin(phi) * spd);
      s.age = 0;
      s.life = 0.24 + Math.random() * 0.24;
      s.startScale = 1.15;
      s.endScale = 0.08;
      spawned++;
    }
  }

  public spawnShockwave(pos: THREE.Vector3, colorHex: number, maxScale = 2.6, duration = 0.55): void {
    const s = this.shockwavePool.find((item) => !item.active) ?? this.shockwavePool[0];
    s.active = true;
    s.mat.color.setHex(colorHex);
    s.mat.opacity = 1;
    s.mesh.position.set(pos.x, 0.035, pos.z);
    s.mesh.scale.setScalar(1);
    s.mesh.visible = true;
    s.age = 0;
    s.duration = duration;
    s.maxScale = maxScale;
  }

  public update(dt: number): void {
    const gravity = -15.5;

    // Update Instanced Debris
    const bucketCounts = this.bucketCounts.fill(0);
    for (let i = 0; i < this.debrisSlots.length; i++) {
      const d = this.debrisSlots[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        continue;
      }

      d.vel.y += gravity * dt;
      d.pos.addScaledVector(d.vel, dt);
      d.rot.x += d.angVel.x * dt;
      d.rot.y += d.angVel.y * dt;
      d.rot.z += d.angVel.z * dt;

      if (d.pos.y < 0.06) {
        d.pos.y = 0.06;
        d.vel.y = Math.abs(d.vel.y) > 0.6 ? -d.vel.y * 0.42 : 0;
        d.vel.x *= 0.78;
        d.vel.z *= 0.78;
        d.angVel.multiplyScalar(0.7);
      }

      const t = d.age / d.life;
      const shrink = t > 0.7 ? Math.max(0.001, 1 - (t - 0.7) / 0.3) : 1;
      const idx = bucketCounts[d.bucket];
      if (idx < MAX_DEBRIS_PER_BUCKET) {
        this.tmpQuat.setFromEuler(d.rot);
        this.tmpScale.copy(d.scale).multiplyScalar(shrink);
        this.tmpMat4.compose(d.pos, this.tmpQuat, this.tmpScale);
        this.debrisMeshes[d.bucket].setMatrixAt(idx, this.tmpMat4);
        bucketCounts[d.bucket] = idx + 1;
      }
    }
    for (let b = 0; b < 4; b++) {
      const inst = this.debrisMeshes[b];
      inst.count = bucketCounts[b];
      if (bucketCounts[b] > 0) {
        inst.instanceMatrix.needsUpdate = true;
      }
    }

    // Update Instanced Sparks & Motes
    let sparkCount = 0;
    for (let i = 0; i < this.sparkSlots.length; i++) {
      const s = this.sparkSlots[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      const t = s.age / s.life;
      s.vel.y += gravity * 0.65 * dt;
      s.pos.addScaledVector(s.vel, dt);

      const scale = THREE.MathUtils.lerp(s.startScale, s.endScale, t);
      this.tmpQuat.identity();
      this.tmpScale.setScalar(Math.max(0.02, scale));
      this.tmpMat4.compose(s.pos, this.tmpQuat, this.tmpScale);
      this.sparkInstanced.setMatrixAt(sparkCount, this.tmpMat4);
      this.tmpColor.copy(s.color).multiplyScalar(1 - t);
      this.sparkInstanced.setColorAt(sparkCount, this.tmpColor);
      sparkCount++;
    }
    this.sparkInstanced.count = sparkCount;
    if (sparkCount > 0) {
      this.sparkInstanced.instanceMatrix.needsUpdate = true;
      if (this.sparkInstanced.instanceColor) {
        this.sparkInstanced.instanceColor.needsUpdate = true;
      }
    }

    // Update Pooled Dust Puffs
    for (let i = 0; i < this.dustPool.length; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.95);
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, t));
      p.mat.opacity = (1 - t) * 0.42;
    }

    // Update pooled shockwaves
    const pool = this.shockwavePool;
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.duration) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = s.age / s.duration;
      const ease = 1 - Math.pow(1 - t, 3);
      s.mesh.scale.setScalar(1 + ease * (s.maxScale - 1));
      s.mat.opacity = (1 - t) * (this.combat.reduced ? 0.22 : 0.54);
    }

    // Update Pooled PointLights
    for (let i = 0; i < this.flashPool.length; i++) {
      const f = this.flashPool[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.duration) {
        f.active = false;
        f.light.intensity = 0;
        continue;
      }
      const t = f.age / f.duration;
      f.light.intensity = f.peakIntensity * Math.pow(1 - t, 2);
    }

    // Pooled Magic Circles
    for (let i = 0; i < this.circlePool.length; i++) {
      const c = this.circlePool[i];
      if (!c.active) continue;
      c.age += dt;
      if (c.age >= c.duration) {
        c.active = false;
        c.group.visible = false;
        continue;
      }
      const t = c.age / c.duration;
      c.group.rotation.y += c.spinSpeed * dt;
      const pop = t < 0.18 ? t / 0.18 : 1;
      c.group.scale.setScalar(c.baseScale * pop * (1 + t * 0.18));
      const op = (t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1) * 0.85;
      c.outerMat.opacity = op;
      c.innerMat.opacity = op;
      c.coreMat.opacity = op * 0.5;
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.35);
  }
}
