# Asset Licensing & Provenance Record

## Source 3D Asset Pack (`assets-source/wizards-chess/`)
- **Origin**: User-provided archive `C:\Users\Palash\Downloads\wizards-chess` (copied untouched to `assets-source/wizards-chess/`).
- **Contents**:
  - `source/model.zip` -> `model/model.dae` (COLLADA 1.4.1, authored/converted via Assimp Exporter, timestamp `2020-12-06T00:54:33`, scene name `wizardchess_scene02.obj`).
  - `textures/` -> 24 texture files (`blinn3SG_*`, `initialShadingGroup_*`, `lambert2SG_*`, `lambert3SG_*`).
- **Bundled License File**: None included in `wizards-chess` or `model.zip`.
- **Handling Policy**:
  - Original files are preserved untouched in `assets-source/wizards-chess/` (outside `public/`).
  - Derived/edited `.blend` files are stored in `assets-edited/`.
  - Optimized runtime `.glb` models are exported to `public/assets/models/chess/`.
  - Users distributing this project publicly should verify the upstream marketplace license terms (e.g., Sketchfab / CC-BY or royalty-free model page from which `wizards-chess` was downloaded) and include any required creator attribution.

## Reference Benchmark (`kushalkumarj2006/wizard-chess-3d`)
- Used strictly as a visual quality benchmark (lighting, gothic atmosphere, material contrast, gold architectural accents, board rune aesthetic) via user-supplied reference recording. No third-party source code or binary assets were copied.

## Audio
- All sound effects (`src/game/audio.ts`) are procedurally synthesized in-browser via the Web Audio API (zero external copyrighted audio files).
