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
- **Procedural Combat & UI SFX (`src/game/audio.ts`)**: Synthesized in-browser via the Web Audio API.
- **Forbidden Cathedral Environmental Audio (`public/assets/audio/`, OpenGameArt — CC0 1.0 Public Domain)**:
  - `cathedral_ambience.ogg` — Derived from *Cathedral* by `dgrannum22` (`https://opengameart.org/content/cathedral-0`, CC0 1.0).
  - `cathedral_wind.ogg` — Derived from *windy ambient noise* (`https://opengameart.org/content/windy-ambient-noise`, CC0 1.0).
  - `hearth_crackle.ogg` — Derived from *Fire Crackling* by `Stoner Games` (`https://opengameart.org/content/fire-crackling`, CC0 1.0).
  - `arcane_hum.ogg` — Derived from *Loopable Dungeon Ambience* by `IgnasD` (`https://opengameart.org/content/loopable-dungeon-ambience`, CC0 1.0).

## Forbidden Cathedral 3D Props, PBR Textures & HDRI (CC0 1.0 Public Domain)
All raw external source downloads are preserved untouched inside `assets-source/forbidden-cathedral/` (excluded from Git via `.gitignore`), processed via Blender 5.3 (`scripts/blender/process_external_assets.py`) and Python (`scripts/blender/prepare_environment_media.py`) into `public/assets/`:

### Poly Haven 3D Models (CC0 1.0 — `https://polyhaven.com/models`)
- `guardian_statue.glb` — Derived from `gothic_statue` by Kirill / Benny Weimer (`https://polyhaven.com/a/gothic_statue`), decimated to 3,710 tris and mounted atop a Gothic stone plinth.
- `forbidden_gate.glb` — Derived from `large_iron_gate` by Josh Dean (`https://polyhaven.com/a/large_iron_gate`), decimated to 3,599 tris.
- `chandelier_ornate.glb` — Derived from `Chandelier_03` by Kirill Sannikov (`https://polyhaven.com/a/Chandelier_03`), glass shades removed, candle emitters restored, chain added (3,676 tris).
- `chandelier_lantern.glb` — Derived from `lantern_chandelier_01` by Kirill Sannikov (`https://polyhaven.com/a/lantern_chandelier_01`), ember core & suspension chain added (2,364 tris).
- `altar_candelabra.glb` — Derived from `brass_candleholders` (`brass_candleholder_03`) by Tina (`https://polyhaven.com/a/brass_candleholders`), decimated to 2,200 tris.
- `altar_chalice.glb` — Derived from `brass_goblets` (`brass_goblet_01`) (`https://polyhaven.com/a/brass_goblets`), decimated to 700 tris.
- `lion_medallion.glb` — Derived from `lion_head` by Tina (`https://polyhaven.com/a/lion_head`), decimated to 1,888 tris.

### Poly Haven PBR Textures & HDRI (CC0 1.0 — `https://polyhaven.com/textures`, `https://polyhaven.com/hdris`)
- `monastery_floor_*` — Derived from `monastery_stone_floor` by Amal Kumar.
- `slate_tiles_*` — Derived from `patterned_slate_tiles` by Dimitrios Savva / Poly Haven.
- `cathedral_ashlar_*` — Derived from `stone_wall_04` by Rob Tuytel / Poly Haven.
- `castle_masonry_*` — Derived from `castle_wall_slates` by Rob Tuytel.
- `wrought_iron_*` — Derived from `rusty_metal_04` by Amal Kumar.
- `banner_velvet_*` — Derived from `velour_velvet` by colormass & Rico Cilliers.
- `rostock_arches_512.hdr` — Derived from `rostock_arches` by Greg Zaal (`https://polyhaven.com/a/rostock_arches`), downsampled to 512×256 HDR for PMREM environment lighting.

### ambientCG PBR Textures (CC0 1.0 — `https://ambientcg.com`)
- `dark_marble_*` — Derived from `Marble016` (`1K-JPG`, CC0 1.0).
- `pale_marble_*` — Derived from `Marble012` (`1K-JPG`, CC0 1.0).

### Custom Project-Authored Assets (Blender `bmesh` & Python PIL)
- Modular Gothic architecture GLBs (`cathedral_floor.glb`, `sanctuary_dais.glb`, `pier_compound.glb`, `cathedral_bay.glb`, `vault_bay.glb`, `forbidden_apse.glb`, `south_choir.glb`, `gothic_brazier.glb`, `hanging_banner.glb`, `rune_stele.glb`) generated by `scripts/blender/build_cathedral_architecture.py`.
- Procedural stained-glass (`stained_glass_*.jpg`), runic tablet (`rune_tablet_*.jpg`), and baked floor lightmap (`cathedral_floor_lightmap.jpg`) generated by `scripts/blender/prepare_environment_media.py`.
