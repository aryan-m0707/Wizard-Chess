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

## Forbidden Cathedral Phase — Additional Domain Skills & Telemetry
- **`game-art-direction`**: Calibrated dark-fantasy Gothic palette (`#070a12` nocturnal backdrop, `#aecbff` cold moonlight vs. `#b98d3c` antique gold & `#ff9244` torchlight), keeping all 32 chess pieces visually dominant.
- **`3d-environment-design` & `game-level-design`**: Built true 3D Gothic nave, side aisles, North Sanctum Apse (`forbidden_apse.glb` + `forbidden_gate.glb`), and South Choir closure (`south_choir.glb`) with `OrbitControls` chamber bounds clamping (`maxDistance = 17.2`) and verified clear sightlines across Front, Diagonal, Overhead, Reverse, and `390x844` Mobile views.
- **`blender-asset-pipeline`**: Created `scripts/blender/prepare_environment_media.py`, `scripts/blender/process_external_assets.py`, and `scripts/blender/build_cathedral_architecture.py` in Blender 5.3 (`bpy`) to decimate CC0 Poly Haven props (`700–3,710` tris), bake vertex AO (`COLOR_0`), and export 17 modular GLBs to `public/assets/models/environment/`.
- **`pbr-materials-lighting` & `threejs-game-graphics`**: Packed CC0 Poly Haven & ambientCG maps into shared 512×512 ORM textures (`R=AO, G=Roughness, B=Metalness`), generated a baked floor lightmap (`uv1`), loaded Poly Haven `rostock_arches_512.hdr` PMREM IBL, and added Fresnel additive volumetric moonlight shafts, ground mist, wisps, dust motes, and embers.
- **`webgl-performance`**: Batched repeated architectural modules via `InstancedMesh` (`326 → 376` draw calls on High, `352` on Medium, `214` on Low) and added `Auto` adaptive hardware/FPS scaling.
- **`game-audio-design`**: Integrated 4 seamless CC0 OpenGameArt OGG loops (`cathedral_ambience.ogg`, `cathedral_wind.ogg`, `hearth_crackle.ogg`, `arcane_hum.ogg`) into `WizardAudio`'s `ambientGain` and `musicGain` buses.
- **`visual-quality-audit` & `chess-game-testing`**: Verified `npm run build`, 0 console/network errors across 50 requests, Front/Diagonal/Overhead/Reverse/Low-Angle/Mobile `390x844` views, Queen Attack Showcase, and `1. e4 d5 2. exd5` drag-and-drop capture + Undo gameplay.

| Scenario | Pre-Cathedral (`f10c7ef`) | Forbidden Cathedral (After) | Notes |
|---|---|---|---|
| **High Preset (Idle)** | `43–59 FPS` · `326–328 calls` · `581.2k tris` · `162g / 28t` | **`30–48 FPS` (`20.8–33.3 ms`) · `376 calls` · `665.9k tris` · `197g / 64t`** | Full 3D cathedral, 2048px shadows, shafts, mist, wisps, bloom |
| **Medium Preset (Idle)** | `52–54 FPS` · `312 calls` · `581.1k tris` | **`29–30 FPS` (`34.4 ms`) · `352 calls` · `665.0k tris` · `197g / 64t`** | 1024px shadows, full props, reduced particles, bloom bypassed |
| **Low Preset (Idle)** | `51–60 FPS` · `195 calls` · `295.1k tris` | **`30 FPS` (`33.4 ms`) · `214 calls` · `337.8k tris` · `197g / 64t`** | Baked floor lightmap + vertex AO, shadows/bloom/extra props off |
| **Auto Preset (Idle)** | — | **`30 FPS` (`33.3 ms`) · `352 calls` · `665.0k tris`** | Adaptive hardware + FPS hysteresis (`Medium` selected on host) |
| **Low-Angle Panorama (High)** | — | **`30–54 FPS` (`18.5–33.3 ms`) · `397 calls` · `675.2k tris` · `211g / 76t`** | Full North Sanctum, Guardians, Altar, Gate, Lancets, and Steles |

## Brazier Clocks, Volumetric Fire & Zoom Refinement Pass (2026-12-04)
- **`blender-asset-pipeline`**: Re-authored `sanctuary_dais.glb` (flanking octagonal dais platforms at `±6.85`) and `gothic_brazier.glb` (fluted shaft, Gothic buttresses, gilded spire crown, wrought-iron basin) in Blender 5.3.
- **`cinematic-combat-vfx` & `webgl-performance`**: Replaced basic fire cones with custom procedural FBM GLSL fire plumes (`makeFirePlumeMaterial`) and cached high-DPI canvas `THREE.Sprite` clock plaques (`lastKey` guard prevents per-frame canvas redraws/uploads).
- **`game-level-design` & `game-hud-design`**: Preserved unobstructed board gameplay while placing Left (`BLACK`) and Right (`WHITE`) diegetic clocks in world space above the ceremonial braziers and expanding `OrbitControls` zoom (`3.2`–`21.0` desktop, `28.5` portrait mobile).
- **`visual-quality-audit` & `chess-game-testing`**: Verified `npm run build`, 0 console errors, desktop close zoom-in, cathedral zoom-out, Preset 2 top-down opaque-plaque sharpness, live clock handoff on `1. e4 d5 2. exd5`, Undo/New Match synchronization, and `390x844` mobile framing (`docs/screenshots/brazier-clocks-*.png`).


## Stockfish, UI Overhaul & Match-Ending Cinematics Pass (2026-12-05)
- **`frontend-design`, `ui-ux-pro-max`, `impeccable`, `taste-skill`, `emil-design-eng`**:
  - Built Cinematic Main Menu over the live Forbidden Cathedral 3D scene (`Play`, conditional `Continue Match`, `Chamber Settings`, `Attack Showcase`, `Credits`), custom fantasy horizontal Elo/Volume/Bloom sliders (`src/game/elo.ts`, `src/ui/fantasySlider.ts`), faction-styled Marble/Obsidian cards, and read-only Battle Review controls.
- **`game-audio-design`**: Added subtle non-intrusive UI interaction cues (`playUiHover`, `playUiSelect`, `playUiConfirm`, `playMenuOpen`, `playMenuClose`, `playMatchStart`, `playDrawChime`) routed through `sfxGain`.
- **`webgl-performance` & `chess-game-testing`**:
  - Verified `npm run build` (`tsc && vite build`), Stockfish 17.1 Elo calibration matches in Node (`1600` defeated `500` `2–0` with `+38` net material), and live browser validation of Main Menu, Credits, Prepare New Match, Elo slider (`400–3000`), Chamber Settings sync, `e2 -> e4` AI response, Undo stability, Obsidian mode, and `Continue Match`.

| Scenario (High Preset, 1440×900) | Baseline (`894693f`) | Post-Upgrade (Session A) |
|---|---|---|
| **Idle Gameplay** | `45–47 FPS` (`21.5–22.3 ms`) · `389 calls` · `669.4k tris` · `201g / 66t` | **`20–39 FPS` (`25.8–50.0 ms` sandboxed) · `389 calls` · `669.4k tris` · `218g / 78t`** |
| **AI Thinking (`e2 → e4`)** | `43–52 FPS` (`19.2–23.2 ms`) · `396–401 calls` · `669.9k tris` · `203g / 66t` | **`20 FPS` (`50.0 ms` sandboxed) · `395 calls` · `669.9k tris` · `221g / 78t`** |
