import * as T from 'three';

// A batch keeps each distinct indexed shape once. Transforms remain independent,
// including for articulated surfaces driven by different bones.
export function createRenderBatch(material: T.Material, sources: T.BufferGeometry[], capacity: number) {
  const shapes = [...new Set(sources)];
  const vertices = shapes.reduce((n, g) => n + g.attributes.position.count, 0);
  const indices = shapes.reduce((n, g) => n + (g.index?.count ?? g.attributes.position.count), 0);
  const mesh = new T.BatchedMesh(capacity, vertices, indices, material);
  mesh.frustumCulled = false;
  mesh.perObjectFrustumCulled = false;
  mesh.sortObjects = false;
  mesh.raycast = () => {};
  const ids = new Map<T.BufferGeometry, number>();
  const useUv = shapes.some(g => g.attributes.uv);
  for (const source of shapes) {
    // Non-owning view: never modify the originals shared with portraits.
    const view = new T.BufferGeometry();
    const { position, normal, uv } = source.attributes;
    view.setAttribute('position', position);
    if (source.index) view.setIndex(source.index);
    else view.setIndex(Array.from({ length: position.count }, (_, i) => i));
    if (normal) view.setAttribute('normal', normal);
    else view.computeVertexNormals();
    if (useUv) view.setAttribute('uv', uv ?? new T.BufferAttribute(new Float32Array(position.count * 2), 2));
    ids.set(source, mesh.addGeometry(view));
  }
  return { mesh, ids };
}
