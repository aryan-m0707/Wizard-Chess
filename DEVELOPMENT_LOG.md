# DEVELOPMENT_LOG.md — Wizard's Chess 3D

## Project Summary
- **Repository**: `https://github.com/aryan-m0707/Wizard-Chess.git` (Private)
- **Default Branch**: `master`
- **Total Commits**: 5 (4 historical checkpoints + current optimization & Git integration milestone)

---

## Milestone History

### 2026-12-03 — The Forbidden Cathedral Environment Overhaul
- **Blender 5.3 Modular Architecture & CC0 Asset Pipeline (`scripts/blender/`)**:
  - Added `prepare_environment_media.py` to pack 512×512 CC0 PBR textures (`R=AO, G=Roughness, B=Metalness`), supersampled diamond-leaded stained-glass textures, Elder-Futhark rune inscription maps, a baked cathedral floor lightmap (`uv1`), and 4 seamless crossfaded OpenGameArt CC0 OGG ambient loops.
  - Added `process_external_assets.py` to decimate, ground, clean, and export 7 CC0 Poly Haven props (`guardian_statue.glb`, `forbidden_gate.glb`, `chandelier_ornate.glb`, `chandelier_lantern.glb`, `altar_candelabra.glb`, `altar_chalice.glb`, `lion_medallion.glb`) plus `rostock_arches_512.hdr` IBL.
  - Added `build_cathedral_architecture.py` to generate 10 vertex-AO-shaded Gothic modular GLBs (`cathedral_floor`, `sanctuary_dais`, `pier_compound`, `cathedral_bay`, `vault_bay`, `forbidden_apse`, `south_choir`, `gothic_brazier`, `hanging_banner`, `rune_stele`) with pointed arches, clustered piers, ribbed vaults, sanctuary stairs, altar, and sealed portal.
- **Three.js Environment, Lighting, Audio & Scalability (`src/game/cathedral.ts`, `board.ts`, `audio.ts`, `WizardChessGame.ts`, `index.html`)**:
  - Built `ForbiddenCathedral` using `InstancedMesh` batching (adding only ~50 draw calls on High: `326 -> 376`), volumetric Fresnel moonlight shafts, drifting ground mist, dust motes, brazier embers, swaying banners, arcane wisps, and `NOOP_RAYCAST` isolation.
  - Upgraded nighttime lighting with Poly Haven `rostock_arches_512.hdr` PMREM IBL, cold blue moonlight key (`2048px` shadows), and warm amber candelabra/brazier contrast while preserving all 32 chess pieces' silhouettes and legibility.
  - Added `Auto` adaptive graphics tier (`detectHardwareTier()` + FPS hysteresis) alongside `Low` / `Medium` / `High` scalability tiers, camera chamber bounds clamping, and 4 CC0 environmental audio layers in `WizardAudio`.
  - Verified `npm run build`, 0 console/network errors, Front/Diagonal/Overhead/Reverse/Low-Angle/Mobile `390x844` views, Queen Attack Showcase, and live `1. e4 d5 2. exd5` drag-and-drop capture + Undo gameplay.

### 2026-12-03 — Deep Three.js Performance Optimization & Git Integration
- **Rendering & Draw-Call Optimization**:
  - Added global material deduplication by canonical name in `src/game/assetLoader.ts` (reducing GPU textures from `46` to `28`).
  - Merged static scabbard geometry into Pawn `Body` and deduplicated `Stone` slots on Rooks and Kings.
  - Implemented bone-driven GPU instancing (`src/game/pieceInstances.ts`) for repeated piece types (`p`, `r`, `n`, `b` across both factions), reducing High-preset draw calls from `2,212` (original) / `1,046` (checkpoint) down to **`326–328`** (`-85.2%` vs. original).
  - Implemented object pooling and `InstancedMesh` batching in `src/game/vfx.ts` (4 debris buckets, 1 spark/mote `InstancedMesh`, 56 dust meshes, 12 shockwaves, 6 slashes, 4 projectiles, and 2 pre-allocated `PointLight`s to eliminate mid-combat shader recompilation).
  - Calibrated `Low` (`195` calls, shadows off, bloom bypassed), `Medium` (`312` calls, `1024` shadows, bloom bypassed), and `High` (`328` calls, `2048` shadows, selective bloom) presets.
- **Documentation & Workflow**:
  - Updated `SKILL_USAGE.md` with measured before-and-after benchmark results.
  - Added `DEVELOPMENT_LOG.md` and updated `AGENTS.md` with persistent Git workflow rules.

### 2026-12-03 — Checkpoint `98a426c`: Dark-Fantasy HUD Overhaul & Gameplay Fixes
- **HUD & UX Redesign** (`index.html`, `src/style.css`, `src/game/WizardChessGame.ts`, `src/game/audio.ts`):
  - Replaced generic rounded SaaS pills and glassmorphism with dark-iron/obsidian slate plates, restrained antique brass borders, `Cinzel` + `Inter` (`tabular-nums`), and custom inline SVG iconography.
  - Streamlined top rail to 6 core actions, added collapsible Combat Log & Chronicle wings (with mobile/tablet drawers), and consolidated secondary controls into a 4-tab Chamber Settings modal (`Match`, `Graphics`, `Audio`, `Camera & Showcase` including Attack Showcase).
  - Added multi-bus Web Audio routing (`masterGain`, `musicGain`, `sfxGain`, `ambientGain`) and `[data-cinematic-hud="true"]` auto-minimize during captures/spells.
- **Bug Fixes**:
  - Fixed `walkTo` root-transform glitch in `src/game/animations.ts` where `rig.root` was lerped back to `(0, 0, 0)` during the limb-settle phase.
  - Fixed Cinematic Zoom framing and manual orbit interruption, and updated `rookFinisher` to march close to the victim before delivering its melee slam.
  - Added portrait responsive camera FOV/distance adaptation for `390x844` mobile viewports.

### Historical Checkpoints (Preserved)
- `c85b3aa` — Checkpoint before King/Queen/Knight/Rook & chess notation refinement
- `362f9a9` — Checkpoint before targeted Pawn, Queen, and lighting refinement
- `16b9110` — Checkpoint: original Wizard's Chess 3D before visual overhaul
