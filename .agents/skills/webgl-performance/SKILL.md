---
name: webgl-performance
description: WebGL and Three.js performance optimization for Intel Iris Xe integrated GPUs — GLB asset caching, SkeletonUtils cloning, shared materials, draw call reduction, quality presets (Low/Medium/High), and resource disposal.
---

# WebGL Performance (Target: Intel Core i7 11th Gen + Intel Iris Xe)

## Mandatory Practices
- **Asset Caching & Cloning**:
  - Load each unique piece GLB (`{color}_{type}.glb`, at most 12 models, or 6 geometries shared across material overrides) ONCE via a cached `GLTFLoader` registry.
  - Clone skeletal models with `SkeletonUtils.clone(scene)` (or shallow-clone non-skinned `Group`s sharing `BufferGeometry` and cached `Material` instances!). Never re-fetch or re-parse GLB per piece or per ghost preview.
- **Draw Calls & Textures**:
  - Keep per-piece triangle count around `3,000–8,000` tris (total 32 pieces < `160k` tris).
  - Keep texture maps `512x512`–`1024x1024`, compressed/embedded in GLB, shared across same-faction pieces.
  - Limit shadow-casting lights (`1` key directional light; `0–2` shadow-casting braziers depending on preset).
- **Graphics Quality Presets (`Low`, `Medium`, `High`)**:
  - `Low`: pixelRatio `1.0`, shadows off or `512`, bloom off, reduced VFX particle count, target >= 30–60 FPS.
  - `Medium`: pixelRatio `Math.min(dpr, 1.5)`, directional shadows `1024`, bloom subtle or off, full gameplay smoothness.
  - `High`: pixelRatio `Math.min(dpr, 2)`, directional shadows `2048` + 2 brazier shadows, `UnrealBloomPass`, full IBL reflections and VFX.
- **GPU Disposal**:
  - Dispose transient VFX geometries/materials and unused textures on cleanup/preset change; verify `renderer.info.memory` stays stable across New Match / Undo / Showcase runs.
