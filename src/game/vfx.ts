import * as THREE from 'three';
import { WizardMaterials } from './materials';
import { PieceColor } from './types';

interface DebrisChunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  age: number;
  life: number;
  baseScale: number;
}

interface DustParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  age: number;
  duration: number;
  maxScale: number;
}

interface ArcaneBeam {
  group: THREE.Group;
  age: number;
  duration: number;
}

interface MagicCircle {
  group: THREE.Group;
  age: number;
  duration: number;
  spinSpeed: number;
}

interface ImpactFlash {
  light: THREE.PointLight;
  age: number;
  duration: number;
  peakIntensity: number;
}

interface LightPillar {
  mesh: THREE.Mesh;
  age: number;
  duration: number;
  maxRadius: number;
}

interface ArcaneProjectile {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  duration: number;
  arcHeight: number;
  colorHex: number;
}

export class WizardVFX {
  public readonly group = new THREE.Group();
  public shakeIntensity = 0;
  public particleScale = 1.0;

  private readonly debris: DebrisChunk[] = [];
  private readonly dust: DustParticle[] = [];
  private readonly shockwaves: ShockwaveRing[] = [];
  private readonly beams: ArcaneBeam[] = [];
  private readonly circles: MagicCircle[] = [];
  private readonly flashes: ImpactFlash[] = [];
  private readonly pillars: LightPillar[] = [];
  private readonly projectiles: ArcaneProjectile[] = [];

  private readonly chunkGeoA = new THREE.DodecahedronGeometry(0.11, 0);
  private readonly chunkGeoB = new THREE.IcosahedronGeometry(0.085, 0);
  private readonly dustGeo = new THREE.SphereGeometry(0.12, 7, 7);
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.048, 0);
  private readonly projectileGeo = new THREE.OctahedronGeometry(0.14, 1);

  constructor(private readonly mats: WizardMaterials) {}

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
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.96,
    });
    const mesh = new THREE.Mesh(this.projectileGeo, mat);
    mesh.position.copy(from);
    this.group.add(mesh);
    this.projectiles.push({ mesh, from: from.clone(), to: to.clone(), age: 0, duration, arcHeight, colorHex });
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.5, Math.max(this.shakeIntensity, amount));
  }

  public spawnImpactFlash(pos: THREE.Vector3, colorHex: number, peakIntensity = 12, duration = 0.35): void {
    const light = new THREE.PointLight(colorHex, peakIntensity, 10, 1.5);
    light.position.copy(pos);
    this.group.add(light);
    this.flashes.push({ light, age: 0, duration, peakIntensity });
  }

  public spawnMagicCircle(pos: THREE.Vector3, colorHex: number, radius = 0.72, duration = 0.75): void {
    const g = new THREE.Group();
    g.position.set(pos.x, 0.04, pos.z);

    const outer = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.86, radius, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })
    );
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.52, radius * 0.62, 6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(radius * 0.3, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
    );
    g.add(outer, inner, core);
    this.group.add(g);
    this.circles.push({ group: g, age: 0, duration, spinSpeed: 3.4 });
  }

  public spawnLightPillar(pos: THREE.Vector3, colorHex: number, height = 4.2, maxRadius = 0.55, duration = 0.52): void {
    const geo = new THREE.CylinderGeometry(maxRadius * 0.55, maxRadius, height, 18, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, height / 2, pos.z);
    this.group.add(mesh);
    this.pillars.push({ mesh, age: 0, duration, maxRadius });
  }

  public spawnDebrisExplosion(
    origin: THREE.Vector3,
    victimColor: PieceColor,
    count = 36,
    power = 1.0
  ): void {
    const scaledCount = Math.max(8, Math.round(count * this.particleScale));
    const stoneMat = victimColor === 'w' ? this.mats.whiteStone : this.mats.blackStone;
    const trimMat = victimColor === 'w' ? this.mats.whiteTrim : this.mats.blackTrim;

    for (let i = 0; i < scaledCount; i++) {
      const geo = i % 2 === 0 ? this.chunkGeoA : this.chunkGeoB;
      const mat = i % 5 === 0 ? trimMat : stoneMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const baseScale = 0.5 + Math.random() * 1.15;
      mesh.scale.set(
        baseScale * (0.65 + Math.random() * 0.65),
        baseScale * (0.55 + Math.random() * 0.75),
        baseScale * (0.65 + Math.random() * 0.65)
      );

      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.36,
        origin.y + 0.18 + Math.random() * 1.0,
        origin.z + (Math.random() - 0.5) * 0.36
      );
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

      const angle = Math.random() * Math.PI * 2;
      const speed = (1.8 + Math.random() * 4.5) * power;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        (2.4 + Math.random() * 4.8) * power,
        Math.sin(angle) * speed
      );

      const angVel = new THREE.Vector3(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 20
      );

      this.group.add(mesh);
      this.debris.push({
        mesh,
        vel,
        angVel,
        age: 0,
        life: 2.2 + Math.random() * 1.0,
        baseScale,
      });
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
    for (let i = 0; i < scaledCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xaab0ba,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.3,
        pos.y + 0.08 + Math.random() * 0.14,
        pos.z + (Math.random() - 0.5) * 0.3
      );
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.35 + Math.random() * 0.95;
      this.group.add(mesh);
      this.dust.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 0.4 + Math.random() * 0.75, Math.sin(angle) * spd),
        age: 0,
        life: 0.55 + Math.random() * 0.35,
        startScale: 0.45 * scale,
        endScale: 1.5 * scale,
      });
    }
  }

  public spawnSparks(pos: THREE.Vector3, colorHex: number, count = 16, speed = 3.8): void {
    const scaledCount = Math.max(3, Math.round(count * this.particleScale));
    for (let i = 0; i < scaledCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.75;
      const s = speed * (0.5 + Math.random() * 0.85);
      this.group.add(mesh);
      this.dust.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(theta) * Math.sin(phi) * s,
          Math.cos(phi) * s + 1.4,
          Math.sin(theta) * Math.sin(phi) * s
        ),
        age: 0,
        life: 0.42 + Math.random() * 0.38,
        startScale: 1.15,
        endScale: 0.08,
      });
    }
  }

  public spawnShockwave(pos: THREE.Vector3, colorHex: number, maxScale = 2.6, duration = 0.55): void {
    const geo = new THREE.RingGeometry(0.18, 0.36, 36);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.035, pos.z);
    this.group.add(mesh);
    this.shockwaves.push({ mesh, age: 0, duration, maxScale });
  }

  /**
   * Multi-layered forked 3D lightning bolt with white-hot core + outer electric glow + branches.
   */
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
      const outerMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.85,
      });
      const coreGeo = new THREE.TubeGeometry(curve, segments * 2, radius * 0.75, 5, false);
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
      });
      beamGroup.add(new THREE.Mesh(outerGeo, outerMat), new THREE.Mesh(coreGeo, coreMat));
      return pts;
    };

    const mainPts = addBoltChain(from, to, 8, 0.34, 0.032);

    // Add 2 electric branch forks off midpoints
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
    const geo = new THREE.RingGeometry(0.5, 0.96, 28, 1, -Math.PI * 0.48, Math.PI * 0.96);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.78, pos.z);
    mesh.rotation.y = yaw;
    mesh.rotation.z = tilt;
    this.group.add(mesh);
    this.shockwaves.push({ mesh, age: 0, duration: 0.34, maxScale: 1.7 });
  }

  public update(dt: number): void {
    const gravity = -15.5;

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.group.remove(d.mesh);
        this.debris.splice(i, 1);
        continue;
      }

      d.vel.y += gravity * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.angVel.x * dt;
      d.mesh.rotation.y += d.angVel.y * dt;
      d.mesh.rotation.z += d.angVel.z * dt;

      if (d.mesh.position.y < 0.06) {
        d.mesh.position.y = 0.06;
        d.vel.y = Math.abs(d.vel.y) > 0.6 ? -d.vel.y * 0.42 : 0;
        d.vel.x *= 0.78;
        d.vel.z *= 0.78;
        d.angVel.multiplyScalar(0.7);
      }

      const t = d.age / d.life;
      if (t > 0.7) {
        const s = 1 - (t - 0.7) / 0.3;
        d.mesh.scale.setScalar(Math.max(0.001, d.baseScale * s));
      }
    }

    for (let i = this.dust.length - 1; i >= 0; i--) {
      const p = this.dust[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.dust.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.95);
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, t));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      if (s.age >= s.duration) {
        this.group.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = s.age / s.duration;
      const ease = 1 - Math.pow(1 - t, 3);
      s.mesh.scale.setScalar(1 + ease * (s.maxScale - 1));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.95;
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dt;
      if (b.age >= b.duration) {
        this.group.remove(b.group);
        b.group.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            (c as THREE.Mesh).geometry.dispose();
            ((c as THREE.Mesh).material as THREE.Material).dispose();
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

    for (let i = this.circles.length - 1; i >= 0; i--) {
      const c = this.circles[i];
      c.age += dt;
      if (c.age >= c.duration) {
        this.group.remove(c.group);
        c.group.traverse((m) => {
          if ((m as THREE.Mesh).isMesh) {
            (m as THREE.Mesh).geometry.dispose();
            ((m as THREE.Mesh).material as THREE.Material).dispose();
          }
        });
        this.circles.splice(i, 1);
        continue;
      }
      const t = c.age / c.duration;
      c.group.rotation.y += c.spinSpeed * dt;
      const pop = t < 0.18 ? t / 0.18 : 1;
      c.group.scale.setScalar(pop * (1 + t * 0.18));
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
      c.group.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) {
          ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = fade * 0.85;
        }
      });
    }

    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      p.age += dt;
      if (p.age >= p.duration) {
        this.group.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      const t = p.age / p.duration;
      const wScale = 1 - t * 0.45;
      p.mesh.scale.set(wScale, 1 + t * 0.35, wScale);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.8;
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;
      if (pr.age >= pr.duration) {
        this.group.remove(pr.mesh);
        (pr.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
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

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      if (f.age >= f.duration) {
        this.group.remove(f.light);
        this.flashes.splice(i, 1);
        continue;
      }
      const t = f.age / f.duration;
      f.light.intensity = f.peakIntensity * Math.pow(1 - t, 2);
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.35);
  }
}
