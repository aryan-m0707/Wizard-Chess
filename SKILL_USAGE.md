# SKILL_USAGE.md — Wizard's Chess 3D Skill Registry & Application Log

## Global Skills Applied
| Skill | Source | Concrete Design & Engineering Decisions Derived |
|---|---|---|
| `frontend-design` | Global (`C:\Users\Palash\.gemini\config\skills\frontend-design`) | Removed generic rounded SaaS pills, middle-dot (`·`) footer metadata strings, and subtitle noise; paired `Cinzel` display headers with `Inter` UI copy and `tabular-nums`. |
| `ui-ux-pro-max` | Global (`C:\Users\Palash\.gemini\config\skills\ui-ux-pro-max`) | Triaged 8 cluttered topbar actions into 6 primary controls + 4-tab Chamber Settings; replaced Unicode glyphs with crisp inline SVGs; ensured `>= 4.5:1` parchment-on-slate contrast and keyboard/ARIA accessibility. |
| `impeccable` | Global (`C:\Users\Palash\.gemini\config\skills\impeccable`) | Eliminated one-sided `border-left` feed cards, removed `backdrop-filter` blur stacks, removed empty Fallen trays at match start, and enforced `scale(0.97)` modal entrance instead of `scale(0)`. |
| `taste-skill` | Global (`C:\Users\Palash\.gemini\config\skills\taste-skill`) | Opened directly into the live 3D chessboard instead of blocking entry behind a startup form modal; kept > 85% of the desktop viewport unobstructed. |
| `emil-design-eng` | Global (`C:\Users\Palash\.gemini\config\skills\emil-design-eng`) | Applied `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `scale(0.97)` active press feedback, `@media (hover: hover) and (pointer: fine)` hover gating, zero `transition: all`, and instantaneous keyboard shortcuts (`U`, `V`, `M`, `F`, `,`, `Esc`). |

## Project-Specific Skills (`.agents/skills/`)
### Core 3D, Performance & Testing Skills Actively Applied
- **`webgl-performance`**:
  - Deduplicated materials by canonical name across all 12 GLBs in `assetLoader.ts` (cutting GPU textures `46 -> 28`).
  - Merged static scabbard parts (`ScabbardL`/`ScabbardR`) into Pawn `Body` and duplicate stone material slots (`Rook`/`King`) per articulated node.
  - Built bone-driven GPU instancing (`src/game/pieceInstances.ts`) for repeated pieces (`p`, `r`, `n`, `b` across both factions) so all 28 repeated pieces share `InstancedMesh` draw calls while maintaining independent articulated animations.
  - Replaced dynamic `PointLight`, particle, debris, shockwave, slash, and projectile allocations in `src/game/vfx.ts` with pre-allocated object pools & `InstancedMesh` batches (`0` mid-combat shader recompiles).
  - Shared 5 reusable highlight materials in `src/game/board.ts` (down from 64) and bypassed `EffectComposer` on Low & Medium presets.
- **`threejs-game-graphics`**: Preserved `ACESFilmicToneMapping`, `RoomEnvironment` IBL, antique gold & obsidian material differentiation, and selective bloom threshold (`1.06`) on High while disabling shadow casting only on tiny emissive glow slits (`MagicGlow`, `CelestialBlue`, `WeaponGlow`).
- **`blender-asset-pipeline`**: Preserved all 12 Blender-exported `.glb` assets and articulated node naming intact without altering silhouettes.
- **`character-animation`**: Kept all 32 pieces' independent staggered idle breathing, Pawn sword sheathing/unsheathing, Rook melee approach & Fortress Slam, Queen telekinetic cracks (`setPieceInstancedMode(victim, false)`), and King checkmate defeat intact.
- **`cinematic-combat-vfx`**: Preserved all 6 signature attack VFX sequences while pooling debris (`4` `InstancedMesh` buckets), sparks/motes (`1` `InstancedMesh`), dust (`56` pooled meshes), shockwaves (`12`), slashes (`6`), projectiles (`4`), and impact flash `PointLight`s (`2`).
- **`chess-game-testing`**: Verified `npm run build`, 0 console/network errors, identical pre/post benchmarks across High/Medium/Low, Queen & Rook Attack Showcases, and live `1. e4 d5 2. exd5` pawn capture gameplay.

### Additional Domain Skills (`.agents/skills/`)
- `game-art-direction`, `game-hud-design`, `3d-environment-design`, `game-level-design`, `pbr-materials-lighting`, `game-feel-polish`, `game-audio-design`, `visual-quality-audit`.

## Measured Before-and-After Performance Report (1440x900 Viewport)
*(Note: Measured inside the sandboxed headless/webview browser (`canvasBox: 862x746`), where host compositing caps/throttles raw FPS relative to native desktop GPU hardware. Draw calls, triangle counts, and GPU memory counts are exact renderer telemetry.)*

| Scenario | Original Baseline | Pre-Pass Checkpoint (`98a426c`) | Post-Optimization | Delta (vs. Original / Checkpoint) |
|---|---|---|---|---|
| **High Preset (Idle)** | 24–29 FPS · 2,212 calls | 29 FPS (34.6 ms) · 1,046 calls · 586.8k tris · `172g / 46t` | **328 calls · 581.2k tris · `162g / 28t`** (25–54 FPS sandboxed) | **-85.2% calls** vs. 2,212 (**-68.6%** vs. 1,046) · **-39.1% textures** |
| **Medium Preset (Idle)** | — | 20 FPS (49.4 ms) · 1,046 calls · 586.8k tris · `172g / 46t` | **312 calls · 581.1k tris · `162g / 28t`** (bloom bypassed) | **-70.2% calls** vs. checkpoint |
| **Low Preset (Idle)** | — | 29 FPS (34.3 ms) · 537 calls · 295.1k tris · `172g / 46t` | **195 calls · 295.1k tris · `162g / 28t`** | **-63.7% calls** vs. checkpoint |
| **Queen Showcase (Mid-Combat)** | — | 27 FPS · 233 calls · 51.2k tris · `257g / 46t` (+85g spike) | **101 calls · 41.5k tris · `165g / 28t`** (+3g only) | **-56.7% calls** · **-96.5% mid-combat geometry spike** |
| **Pawn Capture (`1. e4 d5 2. exd5`)** | — | — | **358 calls mid-explosion → 329 calls settled** (`44 FPS`, `22.5 ms`) | Zero lingering draw-call inflation or shader hitches |
