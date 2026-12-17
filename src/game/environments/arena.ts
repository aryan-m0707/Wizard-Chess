import * as T from 'three';
import { ForbiddenCathedral, type ClockVisualState } from '../cathedral';
import type { Concept, Quality } from './kit';
import { loadKit } from './kit';
import { buildHall } from './halls';
import { nightSky } from './sky';
import { createClocks } from './clocks';

export type Environment = Concept | 'legacy';
export const rooms = {
  A: { name: 'Royal Forbidden Cathedral', distance: 41, polar: 1.26, fog: 0x101d3a, density: 0.0105 },
  B: { name: 'Celestial Sanctum', distance: 49, polar: 1.29, fog: 0x101d3a, density: 0.014 },
  C: { name: 'Forgotten Wizard’s Chamber', distance: 38, polar: 1.24, fog: 0x161326, density: 0.012 },
  legacy: { name: 'Legacy Cathedral', distance: 21, polar: Math.PI * 0.46, fog: 0x090d17, density: 0.0155 },
};

export function environmentId(value: unknown): Environment {
  return typeof value === 'string' && Object.hasOwn(rooms, value) ? value as Environment : 'B';
}

export function distanceScale(aspect: number, id: Environment) {
  // Leave zoom travel on phones. framePreset fits the rest with the lens.
  if (id === 'A' || id === 'C') return T.MathUtils.clamp(0.94 / aspect, 1.15, 1.42);
  return T.MathUtils.clamp(0.84 / aspect, 1, 1.72);
}

// Bias long dolly shots toward the distant gallery instead of the pavement.
// Apply only the change in angle, leaving manual orbit and the top view free.
export function galleryAngle(distance: number, limit: number) {
  return 0.39 * T.MathUtils.smoothstep(distance, 21, limit);
}

export function distanceLimit(id: Environment, aspect: number) {
  if (id === 'legacy') return aspect < 0.85 ? 28.5 : rooms.legacy.distance;
  return rooms[id].distance;
}

export async function prepareArena(id: Environment, tier: Quality, anisotropy: number) {
  if (id === 'legacy') {
    let hasBraziers = false;
    const legacy = new ForbiddenCathedral(anisotropy, () => { hasBraziers = true; });
    await legacy.loadAll();
    legacy.applyQualityTier(tier);
    return {
      id, tier, group: legacy.group, hasBraziers,
      applyTier(next: Quality) { legacy.applyQualityTier(next); },
      setClockState(state: ClockVisualState) { legacy.setClockState(state); },
      setBrazierExtinguished(side: 'w' | 'b' | null) { legacy.setBrazierExtinguished(side); },
      update(time: number, dt: number, camera: T.Camera) { legacy.update(time, dt, camera.position); },
      dispose() { legacy.dispose(); },
    };
  }

  const kit = await loadKit(id, tier);
  const hall = buildHall(kit, id, tier, true);
  const clocks = createClocks(kit);
  const group = new T.Group();
  group.add(hall.root, clocks.root);
  if (id === 'B') group.add(nightSky());
  kit.perimeter.value = id === 'B' ? 0 : 0.46;
  for (const part of hall.root.children) {
    if (part.name === 'Groin vault') part.visible = false;
  }
  if (tier !== 'low') {
    for (const sign of [-1, 1]) {
      const fire = new T.PointLight(0xff8336, 20, 10);
      const corner = id === 'B' ? 6.47 : 8.45;
      fire.position.set(sign * corner, 1.34, -corner);
      group.add(fire);
    }
  }
  group.traverse(object => { object.raycast = ignoreHit; });
  return {
    id, tier, group, clocks, hasBraziers: true,
    setClockState: clocks.setClockState,
    // A zero balance already extinguishes the active glow on these dials.
    setBrazierExtinguished: () => {},
    update(time: number, _dt: number, camera: T.Camera) {
      kit.time.value = time;
      if (id === 'B') {
        // Additive glow sprites have no depth-writing surface of their own.
        // Suppress a halo if its source lies directly along the viewing ray.
        const eye = camera.position;
        const distance = eye.length();
        for (const flare of hall.flares.children) {
          const p = flare.position;
          const depth = p.dot(eye) / distance;
          const width = Math.max(2.5, 9.2 * (1 - depth / distance));
          flare.visible = depth < 2 || p.lengthSq() - depth * depth > width * width;
        }
      } else {
        const { x, z } = camera.position;
        const radius = Math.hypot(x, z) || 1;
        hall.cutaway(x / radius, z / radius);
      }
      clocks.update(camera, true);
    },
    dispose() {
      hall.dispose();
      // The hall owns its primitive shapes and instances. The kit owns the
      // imported meshes and the finishes shared by both clock pedestals.
      const assets = new Set<{ dispose(): void }>(Object.values(kit.materials));
      for (const meshes of kit.library.values()) {
        for (const mesh of meshes) {
          assets.add(mesh.geometry);
          assets.add(mesh.material);
        }
      }
      group.remove(hall.root);
      group.traverse(node => {
        if (node instanceof T.Mesh || node instanceof T.Points) {
          assets.add(node.geometry);
          assets.add(node.material);
        }
      });
      for (const asset of assets) {
        if (asset instanceof T.Material) {
          for (const value of Object.values(asset)) if (value instanceof T.Texture) assets.add(value);
        }
        asset.dispose();
      }
    },
  };
}

function ignoreHit() {}
export type Arena = Awaited<ReturnType<typeof prepareArena>>;

// Compute once per preset/resize. User zoom and cinematic close-ups keep their own distance.
export function framePreset(arena: Arena, baseFov: number, aspect: number, height: number,
  pos: T.Vector3, target: T.Vector3, index: number) {
  if (!arena.clocks) return baseFov;
  const eye = new T.PerspectiveCamera(baseFov, aspect);
  eye.position.copy(pos);
  eye.lookAt(target);
  eye.updateMatrixWorld();
  arena.clocks.layout(index === 2 ? 'top' : index === 1 ? 'angle' : pos.z < 0 ? 'black' : 'white',
    aspect, true, pos.z < 0);
  let tangent = Math.max(arena.clocks.fit(eye), Math.tan(T.MathUtils.degToRad(baseFov / 2)));
  const margin = Math.min(0.42, (aspect < 1 ? 228 : 134) / height);
  for (const x of [-4.9, 4.9]) for (const z of [-4.9, 4.9]) for (const y of [0, 2.3]) {
    const p = new T.Vector3(x, y, z).applyMatrix4(eye.matrixWorldInverse);
    tangent = Math.max(tangent, Math.abs(p.y / p.z) / (1 - margin), Math.abs(p.x / p.z) / aspect / 0.95);
  }
  return T.MathUtils.radToDeg(2 * Math.atan(tangent));
}
