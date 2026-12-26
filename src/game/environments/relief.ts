import * as T from 'three';
import { MeshoptSimplifier as simplify } from 'meshoptimizer';

// Start in parallel with the first GLB fetch. A blocked Wasm compiler must
// never prevent playing with the original assets.
export const reliefReady = simplify.supported
  ? simplify.ready.then(() => true, () => false) : Promise.resolve(false);

export interface Relief {
  shapes: T.BufferGeometry[];
  // Diameter in physical pixels at which the full shape is restored.
  restore: number;
}

// One index-only view per repeated asset, built before the arena is shown.
// Keep seams, UVs, baked normals and all material assignments. Reject a
// reduction if the error bound leaves almost the entire mesh intact.
export function reliefView(source: T.BufferGeometry, tolerance: number) {
  const index = source.index?.array, position = source.attributes.position;
  if (!(index instanceof Uint16Array || index instanceof Uint32Array) ||
      !(position instanceof T.BufferAttribute) || !(position.array instanceof Float32Array) ||
      position.itemSize !== 3 || source.groups.length || index.length < 900) return;
  const [result] = simplify.simplify(new Uint32Array(index), position.array, 3, Math.floor(index.length / 10) * 3, tolerance);
  if (!result.length || result.length > index.length * .82) return;
  const view = new T.BufferGeometry();
  for (const key in source.attributes) view.setAttribute(key, source.attributes[key]);
  view.setIndex(new T.BufferAttribute(index instanceof Uint16Array ? new Uint16Array(result) : result, 1));
  return view;
}

// Approximate maximum error at the transition is one physical pixel.
// These are detail surfaces only. Chains, plinths, glazing and lights stay intact.
export function legacyRelief(mesh: T.InstancedMesh) {
  if (mesh.castShadow || Array.isArray(mesh.material)) return;
  const tolerance = legacyErrors.get(mesh.material.name);
  if (!tolerance) return;
  const far = reliefView(mesh.geometry, tolerance);
  if (far) return { shapes: [mesh.geometry, far, far], restore: 1.15 / tolerance };
}

const legacyErrors = new Map([
  ['gothic_statue', .005], ['lion_head', .007], ['lantern_chandelier_01', .006],
  ['Chandelier_03', .007], ['brass_candleholders_03', .011],
  ['Cathedral_Ashlar', .0015], ['Cathedral_Masonry', .0015],
]);
