import * as T from 'three';
import { ForbiddenCathedral, type ClockVisualState } from '../cathedral';
import type { Concept, Quality } from './kit';
import { loadKit } from './kit';
import { ArenaVisibility, SightlineFade } from './visibility';
import type { EnvironmentBudget } from './budget';
import { legacyRelief, reliefReady } from './relief';
import { buildHall } from './halls';
import { createClocks } from './clocks';
import { createAtmosphere } from './atmosphere';

export type Environment = Concept | 'legacy';
export const rooms = {
  A: { name: 'Royal Forbidden Cathedral', distance: 41, polar: 2.42, fog: 0x202b43, density: 0.0105 },
  B: { name: 'Celestial Sanctum', distance: 49, polar: 2.55, fog: 0x101d3a, density: 0.014 },
  C: { name: 'Forgotten Wizard’s Chamber', distance: 38, polar: 2.42, fog: 0x161326, density: 0.012 },
  legacy: { name: 'Legacy Cathedral', distance: 29, polar: 2.4, fog: 0x090d17, density: 0.012 },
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

// The board, corner fires and processional lamps remain fixed. Ease above them without shortening the zoom range.
export function interiorClearance(x: number, z: number, id: Environment) {
  const radius = Math.hypot(x, z);
  if (id === 'B' || id === 'legacy') {
    const lamp = id === 'B' ? Math.hypot(Math.abs(x)-6.47, Math.abs(z)-6.47) : Math.hypot(Math.abs(x)-6.85,z);
    return 0.74 + 2.12*(1-T.MathUtils.smoothstep(Math.min(radius-5.7,lamp),0.75,3.15));
  }
  const aisle = Math.hypot(Math.abs(x) - 6, Math.abs(z) - T.MathUtils.clamp(Math.round(Math.abs(z)/9), 2, 4)*9);
  const corner = Math.hypot(Math.abs(x) - 8.45, Math.abs(z) - 8.45);
  return 0.78 + 2.05 * (1 - T.MathUtils.smoothstep(Math.min(radius - 5.7, corner, aisle), 0.8, 3.2));
}

// The side galleries spring lower than the central ribs. Stay below
// their underside even on a full-zoom diagonal or a preset flight.
export function vaultLimit(id: Environment, x: number) {
  if (id === 'B') return Infinity;
  const legacy = id === 'legacy';
  const crown = id === 'A' ? 41.5 : legacy ? 35 : 38.5;
  const side = legacy ? 24 : 20.5;
  return T.MathUtils.lerp(crown,18.5,T.MathUtils.smoothstep(Math.abs(x),legacy ? 12 : 7,side));
}

export function distanceLimit(id: Environment, aspect: number) {
  if (id === 'legacy') return aspect < 0.85 ? 28.5 : rooms.legacy.distance;
  return rooms[id].distance;
}

export async function prepareArena(id: Environment, tier: Quality, anisotropy: number, multiDraw = false) {
  const visibility = new SightlineFade();
  if (id === 'legacy') {
    let hasBraziers = false;
    const legacy = new ForbiddenCathedral(anisotropy, () => { hasBraziers = true; });
    const [, simplify] = await Promise.all([legacy.loadAll(), reliefReady]);
    legacy.applyQualityTier(tier);
    visibility.install(legacy.group);
    const architecture = new ArenaVisibility();
    // Legacy's static models are direct children of the three untransformed
    // tier groups. Exclude clocks, animated particles and light-space casters.
    for (const tierGroup of legacy.group.children) {
      for (const mesh of tierGroup.children) {
        if (mesh instanceof T.InstancedMesh && mesh.frustumCulled && mesh.count > 1) {
          architecture.trackInstances(mesh, undefined, false, simplify ? legacyRelief(mesh) : undefined);
        }
      }
    }
    return {
      id, tier, group: legacy.group, clocks: legacy.clocks, hasBraziers,
      applyTier(next: Quality) { legacy.applyQualityTier(next); },
      setClockState(state: ClockVisualState) { legacy.setClockState(state); },
      setBrazierExtinguished(side: 'w' | 'b' | null) { legacy.setBrazierExtinguished(side); },
      update(time: number, dt: number, camera: T.Camera, _reducedMotion: boolean, budget: EnvironmentBudget) {
        visibility.update(camera, dt);
        architecture.cullOutsideView(camera, budget.height, budget.detailBias);
        legacy.update(time, dt, camera.position, budget.ambientDelta, budget.density);
        legacy.clocks.update(camera, true);
      },
      dispose() { architecture.restoreInstances(); legacy.dispose(); },
    };
  }

  const kit = await loadKit(id, tier, multiDraw);
  const hall = buildHall(kit, id, tier, true);
  const clocks = createClocks(kit);
  const group = new T.Group();
  group.add(hall.root, clocks.root);
  kit.perimeter.value = id === 'B' ? 0 : 0.46;
  const atmosphere = createAtmosphere(hall, id, group);
  visibility.install(hall.root);
  visibility.install(clocks.root);
  group.traverse(object => { object.raycast = ignoreHit; });
  return {
    id, tier, group, clocks, hasBraziers: true,
    setParticles: atmosphere.setParticles,
    setClockState: clocks.setClockState,
    // A zero balance already extinguishes the active glow on these dials.
    setBrazierExtinguished: () => {},
    update(_time: number, dt: number, camera: T.Camera, reducedMotion: boolean, budget: EnvironmentBudget) {
      visibility.update(camera, dt);
      hall.cullOutsideView(camera, budget.height, budget.detailBias);
      atmosphere.update(reducedMotion ? 0 : dt, budget);
      clocks.update(camera, true);
    },
    dispose() {
      atmosphere.dispose();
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
      const images = new Set<ImageBitmap>();
      group.traverse(node => {
        if (node instanceof T.InstancedMesh) node.dispose();
        if (node instanceof T.Mesh || node instanceof T.Points) {
          assets.add(node.geometry);
          for (const mat of [node.material].flat()) assets.add(mat);
        }
      });
      for (const asset of assets) {
        if (asset instanceof T.Material) {
          for (const value of Object.values(asset)) if (value instanceof T.Texture && !kit.stoneMaps.maps.includes(value)) assets.add(value);
          if (asset instanceof T.ShaderMaterial && asset.uniforms) {
            for (const u of Object.values(asset.uniforms)) {
              if (u?.value instanceof T.Texture) assets.add(u.value);
            }
          }
        }
        if (asset instanceof T.Texture && asset.image?.close) images.add(asset.image);
        asset.dispose();
      }
      kit.stoneMaps.release();
      images.forEach(image => image.close());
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
