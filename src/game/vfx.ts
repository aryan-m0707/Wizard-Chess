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
  orbitCenter: THREE.Vector3 | null;
  orbitAngle: number;
  orbitSpeed: number;
  orbitRadius: number;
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

interface PooledProjectile {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  duration: number;
  arcHeight: number;
  colorHex: number;
}

interface ImpactFlash {
  active: boolean;
  light: THREE.PointLight;
  age: number;
  duration: number;
  peakIntensity: number;
}

interface ArcaneBeam {
  group: THREE.Group;
  age: number;
  duration: number;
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

interface LightPillar {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  baseRadius: number;
  baseHeight: number;
}

interface CelestialVortex {
  active: boolean;
  group: THREE.Group;
  ringOuter: THREE.Mesh;
  ringInner: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  innerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  baseRadius: number;
}

interface CelestialColumn {
  active: boolean;
  group: THREE.Group;
  core: THREE.Mesh;
  shell: THREE.Mesh;
  shellMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  baseRadius: number;
  baseHeight: number;
}

interface SwordTrail {
  active: boolean;
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

const NOOP_RAYCAST = () => {};
const MAX_DEBRIS_PER_BUCKET = 48;
const MAX_SPARKS = 180;
const MAX_DUST = 56;
const MAX_SHOCKWAVES = 12;
const MAX_SLASHES = 6;
const MAX_PROJECTILES = 4;
const MAX_FLASH_LIGHTS = 2;
const MAX_CIRCLES = 4;
const MAX_PILLARS = 4;
const MAX_VORTICES = 3;
const MAX_COLUMNS = 3;
const MAX_TRAILS = 6;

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
  private readonly slashPool: PooledRing[] = [];
  private readonly projectilePool: PooledProjectile[] = [];
  private readonly flashPool: ImpactFlash[] = [];

  // Pooled combat overlays & beams (zero runtime allocations / shader recompiles)
  private readonly beams: ArcaneBeam[] = [];
  private readonly circlePool: MagicCircle[] = [];
  private readonly pillarPool: LightPillar[] = [];
  private readonly vortexPool: CelestialVortex[] = [];
  private readonly columnPool: CelestialColumn[] = [];
  private readonly trailPool: SwordTrail[] = [];

  // Shared unit geometries (never recreated or disposed mid-match)
  private readonly chunkGeo = new THREE.DodecahedronGeometry(0.105, 0);
  private readonly dustGeo = new THREE.SphereGeometry(0.12, 7, 7);
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.048, 0);
  private readonly projectileGeo = new THREE.OctahedronGeometry(0.14, 1);
  private readonly shockwaveGeo = new THREE.RingGeometry(0.18, 0.36, 32).rotateX(-Math.PI / 2);
  private readonly slashGeo = new THREE.RingGeometry(0.5, 0.96, 24, 1, -Math.PI * 0.48, Math.PI * 0.96).rotateX(-Math.PI / 2);
  private readonly circleOuterGeo = new THREE.RingGeometry(0.86, 1.0, 32).rotateX(-Math.PI / 2);
  private readonly circleInnerGeo = new THREE.RingGeometry(0.52, 0.62, 6).rotateX(-Math.PI / 2);
  private readonly circleCoreGeo = new THREE.CircleGeometry(0.3, 16).rotateX(-Math.PI / 2);
  private readonly pillarGeo = new THREE.CylinderGeometry(0.55, 1.0, 1.0, 16, 1, true);
  private readonly vortexOuterGeo = new THREE.RingGeometry(0.78, 1.0, 36).rotateX(-Math.PI / 2);
  private readonly vortexInnerGeo = new THREE.RingGeometry(0.36, 0.56, 6).rotateX(-Math.PI / 2);
  private readonly vortexCoreGeo = new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2);
  private readonly columnShellGeo = new THREE.CylinderGeometry(0.75, 1.0, 1.0, 20, 1, true).translate(0, -0.5, 0);
  private readonly columnCoreGeo = new THREE.CylinderGeometry(0.26, 0.38, 1.0, 14, 1, true).translate(0, -0.5, 0);
  private readonly trailOuterGeo = new THREE.RingGeometry(0.42, 0.86, 24, 1, -Math.PI * 0.55, Math.PI * 1.1).rotateX(-Math.PI / 2);
  private readonly trailCoreGeo = new THREE.RingGeometry(0.68, 0.84, 24, 1, -Math.PI * 0.52, Math.PI * 1.04).rotateX(-Math.PI / 2);

  // Reusable scratch objects (zero per-frame allocations)
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor(mats: WizardMaterials) {
    // 1. Debris InstancedMesh buckets (0: wStone, 1: wTrim, 2: bStone, 3: bTrim)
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

    // 2. Sparks & Celestial Motes single InstancedMesh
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
        orbitCenter: null,
        orbitAngle: 0,
        orbitSpeed: 0,
        orbitRadius: 0,
        color: new THREE.Color(0xffffff),
        age: 0,
        life: 1,
        startScale: 1,
        endScale: 0.1,
      });
    }

    // 3. Pooled Dust Puffs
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

    // 4. Pooled Shockwaves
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

    // 5. Pooled Slash Arcs
    for (let i = 0; i < MAX_SLASHES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.slashGeo, mat);
      mesh.visible = false;
      mesh.raycast = NOOP_RAYCAST;
      this.group.add(mesh);
      this.slashPool.push({ active: false, mesh, mat, age: 0, duration: 0.34, maxScale: 1.7 });
    }

    // 6. Pooled Projectiles
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
      });
      const mesh = new THREE.Mesh(this.projectileGeo, mat);
      mesh.visible = false;
      mesh.raycast = NOOP_RAYCAST;
      this.group.add(mesh);
      this.projectilePool.push({
        active: false,
        mesh,
        mat,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        age: 0,
        duration: 0.28,
        arcHeight: 0.55,
        colorHex: 0xffffff,
      });
    }

    // 7. Pre-allocated PointLights (never added/removed dynamically -> 0 mid-combat shader recompiles)
    for (let i = 0; i < MAX_FLASH_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 10, 1.5);
      light.castShadow = false;
      this.group.add(light);
      this.flashPool.push({ active: false, light, age: 0, duration: 0.35, peakIntensity: 12 });
    }

    // 8. Pooled Magic Circles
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

    // 9. Pooled Light Pillars
    for (let i = 0; i < MAX_PILLARS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(this.pillarGeo, mat);
      mesh.visible = false;
      mesh.raycast = NOOP_RAYCAST;
      this.group.add(mesh);
      this.pillarPool.push({ active: false, mesh, mat, age: 0, duration: 0.52, baseRadius: 0.55, baseHeight: 4.2 });
    }

    // 10. Pooled Celestial Vortices
    for (let i = 0; i < MAX_VORTICES; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const outerMat = new THREE.MeshBasicMaterial({ color: 0x2cb8ff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
      const innerMat = new THREE.MeshBasicMaterial({ color: 0xa6ebff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false });
      const ringOuter = new THREE.Mesh(this.vortexOuterGeo, outerMat);
      const ringInner = new THREE.Mesh(this.vortexInnerGeo, innerMat);
      const core = new THREE.Mesh(this.vortexCoreGeo, coreMat);
      ringOuter.raycast = NOOP_RAYCAST;
      ringInner.raycast = NOOP_RAYCAST;
      core.raycast = NOOP_RAYCAST;
      g.add(ringOuter, ringInner, core);
      this.group.add(g);
      this.vortexPool.push({ active: false, group: g, ringOuter, ringInner, outerMat, innerMat, coreMat, age: 0, duration: 1.25, baseRadius: 1.45 });
    }

    // 11. Pooled Celestial Columns
    for (let i = 0; i < MAX_COLUMNS; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const shellMat = new THREE.MeshBasicMaterial({ color: 0x2cb8ff, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.98, side: THREE.DoubleSide, depthWrite: false });
      const shell = new THREE.Mesh(this.columnShellGeo, shellMat);
      const core = new THREE.Mesh(this.columnCoreGeo, coreMat);
      shell.raycast = NOOP_RAYCAST;
      core.raycast = NOOP_RAYCAST;
      g.add(shell, core);
      this.group.add(g);
      this.columnPool.push({ active: false, group: g, core, shell, shellMat, coreMat, age: 0, duration: 0.72, baseRadius: 0.56, baseHeight: 4.5 });
    }

    // 12. Pooled Sword Trails
    for (let i = 0; i < MAX_TRAILS; i++) {
      const g = new THREE.Group();
      g.visible = false;
      const outerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false });
      const m1 = new THREE.Mesh(this.trailOuterGeo, outerMat);
      const m2 = new THREE.Mesh(this.trailCoreGeo, coreMat);
      m1.raycast = NOOP_RAYCAST;
      m2.raycast = NOOP_RAYCAST;
      g.add(m1, m2);
      this.group.add(g);
      this.trailPool.push({ active: false, group: g, outerMat, coreMat, age: 0, duration: 0.26 });
    }
  }

  public setParticleScale(scale: number): void {
    this.particleScale = THREE.MathUtils.clamp(scale, 0.35, 1.0);
  }

  public spawnProjectile(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number,
    duration = 0.28,
    arcHeight = 0.55
  ): void {
    const slot = this.projectilePool.find((p) => !p.active) ?? this.projectilePool[0];
    slot.active = true;
    slot.mat.color.setHex(colorHex);
    slot.mesh.position.copy(from);
    slot.mesh.visible = true;
    slot.from.copy(from);
    slot.to.copy(to);
    slot.age = 0;
    slot.duration = duration;
    slot.arcHeight = arcHeight;
    slot.colorHex = colorHex;
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.5, Math.max(this.shakeIntensity, amount));
  }

  public spawnImpactFlash(pos: THREE.Vector3, colorHex: number, peakIntensity = 12, duration = 0.35): void {
    const slot = this.flashPool.find((f) => !f.active) ?? this.flashPool[0];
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

  public spawnLightPillar(pos: THREE.Vector3, colorHex: number, height = 4.2, maxRadius = 0.55, duration = 0.52): void {
    const p = this.pillarPool.find((item) => !item.active) ?? this.pillarPool[0];
    p.active = true;
    p.mat.color.setHex(colorHex);
    p.mat.opacity = 0.75;
    p.mesh.position.set(pos.x, height / 2, pos.z);
    p.mesh.scale.set(maxRadius, height, maxRadius);
    p.mesh.visible = true;
    p.age = 0;
    p.duration = duration;
    p.baseRadius = maxRadius;
    p.baseHeight = height;
  }

  public spawnDebrisExplosion(
    origin: THREE.Vector3,
    victimColor: PieceColor,
    count = 36,
    power = 1.0
  ): void {
    const scaledCount = Math.min(MAX_DEBRIS_PER_BUCKET, Math.max(8, Math.round(count * this.particleScale)));
    const stoneBucket: 0 | 2 = victimColor === 'w' ? 0 : 2;
    const trimBucket: 1 | 3 = victimColor === 'w' ? 1 : 3;

    let spawned = 0;
    for (let i = 0; i < this.debrisSlots.length && spawned < scaledCount; i++) {
      const d = this.debrisSlots[i];
      if (d.active) continue;
      d.active = true;
      d.bucket = spawned % 5 === 0 ? trimBucket : stoneBucket;

      const baseScale = 0.5 + Math.random() * 1.15;
      d.baseScale = baseScale;
      d.scale.set(
        baseScale * (0.65 + Math.random() * 0.65),
        baseScale * (0.55 + Math.random() * 0.75),
        baseScale * (0.65 + Math.random() * 0.65)
      );
      d.pos.set(
        origin.x + (Math.random() - 0.5) * 0.36,
        origin.y + 0.18 + Math.random() * 1.0,
        origin.z + (Math.random() - 0.5) * 0.36
      );
      d.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

      const angle = Math.random() * Math.PI * 2;
      const speed = (1.8 + Math.random() * 4.5) * power;
      d.vel.set(Math.cos(angle) * speed, (2.4 + Math.random() * 4.8) * power, Math.sin(angle) * speed);
      d.angVel.set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
      d.age = 0;
      d.life = 2.2 + Math.random() * 1.0;
      spawned++;
    }

    this.spawnDustPuff(new THREE.Vector3(origin.x, 0.3, origin.z), 16, 1.9);
    this.spawnSparks(
      new THREE.Vector3(origin.x, 0.6, origin.z),
      victimColor === 'w' ? 0x8be4ff : 0xff623b,
      26,
      5.0 * power
    );
  }

  public spawnDustPuff(pos: THREE.Vector3, count = 6, scale = 1.0): void {
    const scaledCount = Math.max(2, Math.round(count * this.particleScale));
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
    const scaledCount = Math.max(3, Math.round(count * this.particleScale));
    let spawned = 0;
    for (let i = 0; i < this.sparkSlots.length && spawned < scaledCount; i++) {
      const s = this.sparkSlots[i];
      if (s.active) continue;
      s.active = true;
      s.orbitCenter = null;
      s.color.setHex(colorHex);
      s.pos.copy(pos);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.75;
      const spd = speed * (0.5 + Math.random() * 0.85);
      s.vel.set(Math.cos(theta) * Math.sin(phi) * spd, Math.cos(phi) * spd + 1.4, Math.sin(theta) * Math.sin(phi) * spd);
      s.age = 0;
      s.life = 0.42 + Math.random() * 0.38;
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

  public spawnArcaneBeam(from: THREE.Vector3, to: THREE.Vector3, colorHex: number, duration = 0.22): void {
    const beamGroup = new THREE.Group();

    const addBoltChain = (aPos: THREE.Vector3, bPos: THREE.Vector3, segments: number, jitter: number, radius: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = new THREE.Vector3().lerpVectors(aPos, bPos, t);
        if (i > 0 && i < segments) {
          p.x += (Math.random() - 0.5) * jitter;
          p.y += (Math.random() - 0.5) * jitter;
          p.z += (Math.random() - 0.5) * jitter;
        }
        pts.push(p);
      }

      const curve = new THREE.CatmullRomCurve3(pts);
      const outerGeo = new THREE.TubeGeometry(curve, segments * 2, radius * 1.9, 6, false);
      const outerMat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 });
      const coreGeo = new THREE.TubeGeometry(curve, segments * 2, radius * 0.75, 5, false);
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
      const m1 = new THREE.Mesh(outerGeo, outerMat);
      const m2 = new THREE.Mesh(coreGeo, coreMat);
      m1.raycast = NOOP_RAYCAST;
      m2.raycast = NOOP_RAYCAST;
      beamGroup.add(m1, m2);
      return pts;
    };

    const mainPts = addBoltChain(from, to, 8, 0.34, 0.032);
    for (let f = 0; f < 2; f++) {
      const idx = 2 + f * 2;
      if (mainPts[idx]) {
        const branchEnd = mainPts[idx]
          .clone()
          .add(new THREE.Vector3((Math.random() - 0.5) * 0.8, -0.35 + Math.random() * 0.5, (Math.random() - 0.5) * 0.8));
        addBoltChain(mainPts[idx], branchEnd, 4, 0.18, 0.016);
      }
    }

    this.group.add(beamGroup);
    this.beams.push({ group: beamGroup, age: 0, duration });
  }

  public spawnSlashArc(pos: THREE.Vector3, yaw: number, colorHex: number, tilt = 0.35): void {
    const s = this.slashPool.find((item) => !item.active) ?? this.slashPool[0];
    s.active = true;
    s.mat.color.setHex(colorHex);
    s.mat.opacity = 1;
    s.mesh.position.set(pos.x, 0.78, pos.z);
    s.mesh.rotation.set(0, yaw, tilt);
    s.mesh.scale.setScalar(1);
    s.mesh.visible = true;
    s.age = 0;
    s.duration = 0.34;
    s.maxScale = 1.7;
  }

  public spawnSwordTrail(
    center: THREE.Vector3,
    yaw: number,
    tiltZ: number,
    colorHex: number,
    duration = 0.26
  ): void {
    const tr = this.trailPool.find((item) => !item.active) ?? this.trailPool[0];
    tr.active = true;
    tr.group.position.copy(center);
    tr.group.rotation.set(0, yaw, tiltZ);
    tr.outerMat.color.setHex(colorHex);
    tr.outerMat.opacity = 0.95;
    tr.coreMat.opacity = 1;
    tr.group.visible = true;
    tr.age = 0;
    tr.duration = duration;
  }

  public spawnCelestialVortex(
    pos: THREE.Vector3,
    colorHex = 0x2cb8ff,
    radius = 1.45,
    duration = 1.25,
    brightHex = 0xa6ebff
  ): void {
    const v = this.vortexPool.find((item) => !item.active) ?? this.vortexPool[0];
    v.active = true;
    v.group.position.set(pos.x, 4.4, pos.z);
    v.group.scale.setScalar(radius * 0.01);
    v.outerMat.color.setHex(colorHex);
    v.outerMat.opacity = 0.95;
    v.innerMat.color.setHex(brightHex);
    v.innerMat.opacity = 0.95;
    v.coreMat.opacity = 0.88;
    v.group.visible = true;
    v.age = 0;
    v.duration = duration;
    v.baseRadius = radius;
  }

  public spawnCelestialColumn(
    pos: THREE.Vector3,
    colorHex = 0x2cb8ff,
    height = 4.5,
    maxRadius = 0.56,
    duration = 0.72,
    coreHex = 0xe6f8ff
  ): void {
    const col = this.columnPool.find((item) => !item.active) ?? this.columnPool[0];
    col.active = true;
    col.group.position.set(pos.x, height, pos.z);
    col.group.scale.set(maxRadius, height * 0.01, maxRadius);
    col.shellMat.color.setHex(colorHex);
    col.shellMat.opacity = 0.82;
    col.coreMat.color.setHex(coreHex);
    col.coreMat.opacity = 0.98;
    col.group.visible = true;
    col.age = 0;
    col.duration = duration;
    col.baseRadius = maxRadius;
    col.baseHeight = height;
  }

  public spawnCelestialMotes(
    center: THREE.Vector3,
    colorHex = 0x52d4ff,
    count = 16,
    radius = 0.75,
    orbit = true
  ): void {
    const scaled = Math.max(4, Math.round(count * this.particleScale));
    let spawned = 0;
    for (let i = 0; i < this.sparkSlots.length && spawned < scaled; i++) {
      const s = this.sparkSlots[i];
      if (s.active) continue;
      s.active = true;
      s.color.setHex(spawned % 3 === 0 ? 0xffffff : colorHex);
      const ang = (spawned / scaled) * Math.PI * 2 + Math.random() * 0.5;
      const r = radius * (0.45 + Math.random() * 0.65);
      s.pos.set(center.x + Math.cos(ang) * r, center.y + 0.25 + Math.random() * 1.45, center.z + Math.sin(ang) * r);
      s.vel.set(0, 0.55 + Math.random() * 0.9, 0);
      s.orbitCenter = orbit ? center.clone() : null;
      s.orbitAngle = ang;
      s.orbitSpeed = (orbit ? 2.6 : 0.4) * (Math.random() > 0.3 ? 1 : -1);
      s.orbitRadius = r;
      s.age = 0;
      s.life = 0.75 + Math.random() * 0.55;
      s.startScale = 0.95;
      s.endScale = 0.25;
      spawned++;
    }
  }

  public spawnGlowingCracks(pos: THREE.Vector3, colorHex = 0x6ce4ff, count = 10): void {
    const scaled = Math.max(4, Math.round(count * this.particleScale));
    for (let i = 0; i < scaled; i++) {
      const a = (i / scaled) * Math.PI * 2 + Math.random() * 0.3;
      const h = 0.2 + Math.random() * 1.05;
      const from = new THREE.Vector3(pos.x, h, pos.z);
      const to = new THREE.Vector3(
        pos.x + Math.cos(a) * (0.45 + Math.random() * 0.35),
        h + (Math.random() - 0.35) * 0.55,
        pos.z + Math.sin(a) * (0.45 + Math.random() * 0.35)
      );
      this.spawnArcaneBeam(from, to, colorHex, 0.32);
    }
  }

  public update(dt: number): void {
    const gravity = -15.5;

    // 1. Update Instanced Debris
    const bucketCounts = [0, 0, 0, 0];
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

    // 2. Update Instanced Sparks & Motes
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
      if (s.orbitCenter) {
        s.orbitAngle += s.orbitSpeed * dt;
        const r = s.orbitRadius * (1 - t * 0.25);
        s.pos.x = s.orbitCenter.x + Math.cos(s.orbitAngle) * r;
        s.pos.z = s.orbitCenter.z + Math.sin(s.orbitAngle) * r;
        s.pos.y += s.vel.y * dt;
      } else {
        s.vel.y += gravity * 0.65 * dt;
        s.pos.addScaledVector(s.vel, dt);
      }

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

    // 3. Update Pooled Dust Puffs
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

    // 4. Update Pooled Shockwaves & Slashes
    const updateRingPool = (pool: PooledRing[]) => {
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
        s.mat.opacity = (1 - t) * 0.95;
      }
    };
    updateRingPool(this.shockwavePool);
    updateRingPool(this.slashPool);

    // 5. Update Pooled Projectiles
    for (let i = 0; i < this.projectilePool.length; i++) {
      const pr = this.projectilePool[i];
      if (!pr.active) continue;
      pr.age += dt;
      if (pr.age >= pr.duration) {
        pr.active = false;
        pr.mesh.visible = false;
        continue;
      }
      const t = pr.age / pr.duration;
      pr.mesh.position.lerpVectors(pr.from, pr.to, t);
      pr.mesh.position.y += Math.sin(t * Math.PI) * pr.arcHeight;
      pr.mesh.rotation.y += dt * 12;
      pr.mesh.rotation.x += dt * 9;
      if (Math.random() < 0.55 * this.particleScale) {
        this.spawnSparks(pr.mesh.position, pr.colorHex, 2, 1.4);
      }
    }

    // 6. Update Pooled PointLights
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

    // 7. Ephemeral beams (dispose TubeGeometries created per bolt) & trails (shared geo)
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dt;
      if (b.age >= b.duration) {
        this.group.remove(b.group);
        b.group.traverse((c) => {
          const m = c as THREE.Mesh;
          if (m.isMesh) {
            if (m.geometry !== this.trailOuterGeo && m.geometry !== this.trailCoreGeo) {
              m.geometry.dispose();
            }
            (m.material as THREE.Material).dispose();
          }
        });
        this.beams.splice(i, 1);
        continue;
      }
      const t = b.age / b.duration;
      b.group.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - t;
        }
      });
    }

    // 8. Pooled Magic Circles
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

    // 9. Pooled Light Pillars
    for (let i = 0; i < this.pillarPool.length; i++) {
      const p = this.pillarPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.duration) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.duration;
      const wScale = p.baseRadius * (1 - t * 0.45);
      p.mesh.scale.set(wScale, p.baseHeight * (1 + t * 0.35), wScale);
      p.mat.opacity = (1 - t) * 0.8;
    }

    // 10. Pooled Celestial Vortices
    for (let i = 0; i < this.vortexPool.length; i++) {
      const v = this.vortexPool[i];
      if (!v.active) continue;
      v.age += dt;
      if (v.age >= v.duration) {
        v.active = false;
        v.group.visible = false;
        continue;
      }
      const t = v.age / v.duration;
      const pop = t < 0.2 ? t / 0.2 : 1;
      const op = (t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1) * 0.92;
      v.group.scale.setScalar(pop * (1 + t * 0.14) * v.baseRadius);
      v.ringOuter.rotation.y += dt * 4.5;
      v.ringInner.rotation.y -= dt * 7.2;
      v.outerMat.opacity = op;
      v.innerMat.opacity = op;
      v.coreMat.opacity = op;
    }

    // 11. Pooled Celestial Columns
    for (let i = 0; i < this.columnPool.length; i++) {
      const col = this.columnPool[i];
      if (!col.active) continue;
      col.age += dt;
      if (col.age >= col.duration) {
        col.active = false;
        col.group.visible = false;
        continue;
      }
      const t = col.age / col.duration;
      const strikeY = Math.min(1, t / 0.18);
      const fade = t > 0.45 ? 1 - (t - 0.45) / 0.55 : 1;
      const widthScale = t < 0.18 ? 0.8 + strikeY * 0.25 : 1.05 - (t - 0.18) * 0.45;
      col.group.scale.set(
        Math.max(0.15, widthScale) * col.baseRadius,
        strikeY * col.baseHeight,
        Math.max(0.15, widthScale) * col.baseRadius
      );
      col.shellMat.opacity = fade * 0.84;
      col.coreMat.opacity = fade * 0.98;
    }

    // 12. Pooled Sword Trails
    for (let i = 0; i < this.trailPool.length; i++) {
      const tr = this.trailPool[i];
      if (!tr.active) continue;
      tr.age += dt;
      if (tr.age >= tr.duration) {
        tr.active = false;
        tr.group.visible = false;
        continue;
      }
      const op = 1 - tr.age / tr.duration;
      tr.outerMat.opacity = op * 0.95;
      tr.coreMat.opacity = op;
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.35);
  }
}
