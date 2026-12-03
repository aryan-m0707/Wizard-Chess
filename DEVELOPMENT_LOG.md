# DEVELOPMENT_LOG.md — Wizard's Chess 3D

## Project Summary
- **Repository**: `https://github.com/aryan-m0707/Wizard-Chess.git` (Private)
- **Default Branch**: `master`
- **Total Commits**: 5 (4 historical checkpoints + current optimization & Git integration milestone)

---

## Milestone History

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
