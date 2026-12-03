---
name: pbr-materials-lighting
description: PBR material calibration, shadow quality tiers, bloom intensity scaling, and render-resolution control compatible with threejs-game-graphics.
---

# PBR Materials & Lighting Controls

## Working Graphics Knobs
All graphics settings exposed in UI must map directly to live Three.js state without breaking piece material differentiation (`threejs-game-graphics`):
- **Quality Presets (`low` | `medium` | `high`)**: Master presets that configure sensible defaults for pixel ratio, shadow quality, bloom, and particle scale.
- **Shadow Quality (`off` | `low` | `medium` | `high`)**:
  - `off`: `renderer.shadowMap.enabled = false`
  - `low`: `512x512` directional shadow map
  - `medium`: `1024x1024` directional shadow map
  - `high`: `2048x2048` directional shadow map
- **Particle Effects (`low` | `medium` | `high`)**: Controls `vfx.setParticleScale(0.35 | 0.7 | 1.0)`.
- **Bloom Intensity (`0` to `0.65`)**: Controls `bloomPass.strength` and bypasses `EffectComposer` entirely when `bloomIntensity <= 0.01` for maximum FPS!
- **Render Resolution (`0.65` | `0.85` | `1.0` | `native`)**: Scales `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * scale)` and resizes composer/bloom targets cleanly.
