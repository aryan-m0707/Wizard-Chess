---
name: threejs-game-graphics
description: Three.js PBR rendering, gothic cathedral atmosphere, environment lighting, selective bloom, tone mapping, board rune aesthetics, and material differentiation for Wizard's Chess 3D.
---

# Three.js Game Graphics

## Visual Direction
- Combine:
  1. Gothic Wizard's Chess cathedral polish: warm torchlit stone hall, crisp ivory marble vs. deep obsidian black pieces with bright architectural antique gold accents, dark-marble board border with glowing gold arcane runes, strong board readability.
  2. Enchanted living-statue silhouettes from the downloaded Wizard's Chess asset pack.
  3. Existing spell/combat/drag-and-drop gameplay.

## Lighting & Material Standards
- Renderer: `ACESFilmicToneMapping`, calibrated exposure (`~1.05–1.18`), `SRGBColorSpace`.
- Lighting rig:
  - `PMREMGenerator` + procedural `RoomEnvironment` or custom gothic hall IBL (`scene.environment`) so metallic gold trims and obsidian edges catch crisp reflections!
  - Cool moonlight key `DirectionalLight` with soft shadows (`PCFSoftShadowMap`, bias tuned to prevent shadow acne).
  - Warm rim `DirectionalLight` + corner brazier `PointLight`s (only 2 diagonal braziers cast shadows on High; 0 torch shadows on Low/Medium).
- Faction Readability:
  - White: warm ivory marble (`#ebe3d2`) with fine stone grain/veining, antique gold (`#ddb04e`) detailing, soft cyan/blue arcane emissive (`#5be2ff`).
  - Black: dark obsidian/basalt (`#1a1d26`–`#242834`, never pure `#000000`) with specular sheen + warm bronze-gold (`#c9973e`) detailing + crimson/amber emissive (`#ff4b2b`) and strong IBL/rim catchlights so dark pieces never vanish against dark squares.
- Selective Bloom:
  - Keep `UnrealBloomPass` threshold high (`~0.85–0.92`) and strength restrained (`~0.35–0.52`) so emissives, spells, and highlights glow without blowing out white marble pieces.
