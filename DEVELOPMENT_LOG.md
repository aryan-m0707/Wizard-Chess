# DEVELOPMENT_LOG.md — Wizard's Chess 3D

## Project Summary
- **Repository**: `https://github.com/aryan-m0707/Wizard-Chess.git` (Private)
- **Default Branch**: `master`
- **Total Commits**: 5 (4 historical checkpoints + current optimization & Git integration milestone)

---

## Milestone History

### 2026-12-04 — Ceremonial Brazier Clocks, Volumetric Fire & Zoom Refinement
- **Blender Ceremonial Braziers & Flanking Dais (`scripts/blender/build_cathedral_architecture.py`)**:
  - Replaced the 4 empty corner plinths on `sanctuary_dais.glb` with two octagonal side platforms at `(±6.85, 0.0)` and rebuilt `gothic_brazier.glb` with a stepped stone/marble plinth, 4 Gothic buttress fins, fluted column, gilded rim with ornate spires, outer wrought-iron basin ribs, and recessed ember bed.
- **Procedural GLSL Fire & Floating Diegetic Chess Clocks (`src/game/cathedral.ts`, `board.ts`)**:
  - Hid legacy primitive corner board flames via `setCornerBraziersReplaced(true)` once cathedral braziers mount.
  - Added multi-layered procedural FBM GLSL animated flames (`makeFirePlumeMaterial`), additive radial glow halos, dynamic point-light flicker, and rising embers scaled cleanly across quality tiers.
  - Added high-DPI opaque obsidian & antique-gold floating timer plaques (`THREE.Sprite`, `renderOrder = 18` at `y = 2.95`) above Left (Black) and Right (White) braziers with active-turn flame surge and gentle glow/bob feedback.
- **Synchronized Match Clocks, Time Controls & Camera Zoom (`src/game/WizardChessGame.ts`, `index.html`)**:
  - Added `3 min`, `5 min`, `10 min`, and `Unlimited` time control options in Match Settings (`5 min` default), synchronized turn countdown, pause during combat animations/modals/`document.hidden`, `clockSnapshots` undo restoration, `New Match` reset, and `Time Expired` Game Over handling.
  - Widened zoom range (`minDistance = 3.2`, responsive `maxDistance = 21.0` desktop / `28.5` portrait mobile) and portrait distance scaling (`distScale <= 1.72`, `fovY <= 78`) with collision-safe chamber clamping (`z ∈ [-16.6, 22.8]`).
- **Verification**:
  - Verified `npm run build` (`tsc && vite build`), 0 console errors, desktop `1440x900` (zoom-in, zoom-out, Preset 2 top-down, `1. e4 d5 2. exd5` capture, Undo, New Match) and mobile `390x844` (full side brazier + clock visibility) with saved screenshots in `docs/screenshots/brazier-clocks-*.png`.
- **Cinematic Attack Framing Fix (`src/game/WizardChessGame.ts`)**:
  - Extracted `computeCinematicCapturePose()` used by both `performMove()` and `previewAttack()` to center on the attacker-target midpoint, orient laterally across the attack trajectory, and compute frustum-aware zoom distance (`6.2`–`15.5`) so long-range Queen and Bishop spells fit both attacker and target cleanly in frame (`docs/screenshots/queen-attack-framing.png`, `docs/screenshots/bishop-attack-framing.png`).
- **New Match Setup Modal & Fischer Increments (`index.html`, `src/style.css`, `src/game/WizardChessGame.ts`)**:
  - Clicking `New Match` (`#btn-new-game`) or `Play Again` (`#btn-play-again`) now opens `#new-match-modal` (`Prepare New Match`) to pick Opponent, AI Strength, Play As (`Marble (White)` / `Obsidian (Black)`), and Time Control (`3+0`, `3+2`, `5+0`, `5+5`, `10+0`, `10+5`, `15+10`, `Unlimited`) with live Fischer increment support (`timeIncrementSec`) and verified screenshots (`docs/screenshots/new-match-modal.png`).
- **Synchronized Combat SFX & Background Theme (`public/assets/audio/*.ogg`, `src/game/audio.ts`, `src/game/animations.ts`)**:
  - Trimmed, split, and encoded all 7 uploaded audio tracks via `ffmpeg` into 10 compact OGG Vorbis assets (`pawn_draw.ogg`, `pawn_slash.ogg`, `knight_leap.ogg`, `rook_slam.ogg`, `bishop_charge.ogg`, `bishop_strike.ogg`, `queen_cast.ogg`, `queen_beam.ogg`, `king_cleave.ogg`, `cathedral_theme.ogg`).
  - Integrated `WizardAudio.playCombatCue()` with `playbackRate` scaling (`cueRate()`), `60ms` duplicate-trigger cooldown + voice choking, and `musicDuckGain` (`beginCombatDuck()` / `endCombatDuck()`) to smoothly duck background music during combat while preserving user volume/mute settings.
  - Bound each cue directly to its exact animation phase/keyframe in `PieceAnimator` (`pawnFinisher`, `sheathePawnSwords`, `knightCaptureFinisher`, `rookFinisher`, `bishopFinisher`, `queenFinisher`, `kingFinisher`).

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


### 2026-12-05 — Stockfish 17.1 WASM, Premium UI Overhaul & Match-Ending Cinematics
- **Stockfish 17.1 Lite WASM & Elo System (`src/game/ai.ts`, `src/game/elo.ts`, `public/engine/`)**:
  - Integrated `stockfish@17.1.0` (`stockfish-17.1-lite-single-03e3232.js` + `.wasm`) in a lazy-loaded Web Worker with `Hash=16`, `Threads=1`, request-ID cancellation on Undo/Restart/Timeout, and `THIRD_PARTY_LICENSES.md` + `public/engine/COPYING.txt` (GPL-3.0).
  - Replaced the 3-button difficulty selector with a custom dark-fantasy horizontal Elo slider (`400–3000`, step `100`, default `1200`) across 9 rank tiers (`Newbie` to `Archmage`), using `UCI_LimitStrength` + `UCI_Elo` for `1320–3000` and calibrated `MultiPV` tactical-mistake selection for `400–1300`.
- **Premium UI Overhaul (`index.html`, `src/style.css`, `src/ui/fantasySlider.ts`, `src/game/audio.ts`)**:
  - Added Cinematic Main Menu over the live Forbidden Cathedral 3D scene (`Play`, conditional `Continue Match`, `Chamber Settings`, `Attack Showcase`, `Credits`).
  - Redesigned **Prepare New Match** and **Chamber Settings** with shared Elo state, custom fantasy horizontal Volume/Bloom sliders, active-match confirmation guard, collapsible Combat Log, and subtle Web Audio UI cues.
- **Unified Match-Ending Cinematics (`src/game/WizardChessGame.ts`, `src/game/animations.ts`, `src/game/cathedral.ts`)**:
  - Implemented single-trigger `runUnifiedMatchEnding()` with `Full` / `Short` / `Disabled` modes, **Skip Cinematic** (`Space`/`Esc`/button), Checkmate Fallen King -> Sword Drop -> Collapse -> Victorious Kingdom Aura, peaceful Draw reveal (*"A Kingdom Undivided."*), Timeout brazier extinguishing, and read-only **Review Battle** Chronicle ply stepping.

### 2026-12-15 · Phase 2A
Verified build, Edge 1080p presets, 80% scale, portrait resize, move and undo. Raw frame intervals now drive FPS and p95 while simulation timing stays unchanged.

### 2026-12-15 · Phase 2A
Validated 1536px High shadows at 1080p, Low map disposal, portrait resize, move and undo in Edge. Kept dynamic PCF soft shadows.

### 2026-12-15 · Phase 2A
Edge verified 720px bloom extraction at 1080p and inactive 1px targets on Medium and Low. Verified move and undo, resize and production build.

### 2026-12-15 · Phase 2A
Rolled back the 75% bloom reduction on regular screens after p95 worsened. Confirmed 2560x1440 scene with 960px bloom, 1080p native bloom and move/undo.

### 2026-12-15 · Phase 2A
Edge first orbit held at 104 programs. Verified build, 85% High, portrait and tablet dimensions, move and undo.

### 2026-12-15 · Phase 2A preferences
Verified Auto render scale override at 85%, preset reset, production build, move and undo, phone and tablet viewport sizes.
Recorded benchmark results and matched camera captures in PHASE_2A_REPORT.md. Synthetic drag rejected e2-e5 and accepted e2-e4.

## 2026-12-17 — Phase 3B Codex and Sculta verification

- Confirmed checkpoint `6bfcdd0` on `experiment/phase-3-sculta` and reused the existing Windows Codex stdio configuration, repo-scoped Sculta skill, and cached `sculta-3d@0.4.7` package.
- Verified Codex MCP `tx`, `eval`, `inspect`, and `export` with a watertight box and rollback. Verified the offline CLI fallback and both GLB 2.0 exports outside the repository.
- Recorded the Windows configuration and GPT-6.3 Astra session setup in the Sculta docs.

## 2026-12-17 — Phase 4A architecture studies

- Branched from `ab7c3f7` and committed the isolated Three.js inspector and three halls at `7dbf2e8`. Authored four new Sculta modules with strict MCP evaluation and GLB export.
- Captured 15 views and compared High and Low in Edge on Intel Iris Xe. High averaged 53.0 FPS for the royal nave, 60.0 for the observatory and 59.3 for the archive at 1440 × 900. See the [review and measurements](prototype/architecture/README.md).
- Passed isolated TypeScript, production build, 10 clock tests and four viewport checks. Awaiting manual concept approval on `experiment/phase-4a-architecture`.

## 2026-12-17 — Phase 4A refinement

- Refined the isolated showcase at `1c88215`. Added illuminated lanterns and a deeper arcade in A, replaced shelving with six relic chapels in C and limited zoom in both. Preserved B's architecture and camera range.
- Modeled a pierced pedestal in Sculta and added camera-facing clock previews for both players. No production changes.
- Verified the build, prototype types, 10 clock tests and four Edge viewport sizes. All three Hall views averaged 60 FPS over short desktop samples. Added the [gameplay and maximum-zoom comparison](prototype/architecture/README.md#gameplay-and-zoom-review) for manual approval.

## 2026-12-17 — Phase 4B playable environments

- Created `feature/phase-4b-environment-integration` from approved `1c88215` with the Phase 4A review, Phase 2A and Phase 2B checkpoints preserved. Integrated three halls, a Legacy fallback, New Match previews, camera profiles and authoritative clocks at `5fc0501`.
- Added five environment regressions at `25e3480`. All 15 Node tests, production build, prototype type check, touch menu checks and the missing-asset fallback passed. Released 21 embedded Legacy textures found during the switch tests.
- Recorded 20 gameplay samples and three environment rotations. Final High at 1280 × 720 averaged 59.9 FPS in A and B, 57.8 in C and 58.3 in Legacy. See [Phase 4B results](PHASE_4B_REPORT.md) for timings, stutters, screenshots and device limits.
- Awaiting manual gameplay approval. No merge, deployment or Phase 5 changes.

## 2026-12-18 — Phase 4B gameplay refinement

- Enlarged the architecture around the fixed court in A and C. Extended paving, lifted C’s vault spring and allowed 27 and 25 units of zoom respectively.
- Restored all twelve Sanctum bays and the canopy. A ten-second High orbit at 1280 × 720 held 309 architectural instances, averaging 60.0 FPS with 16.9 ms P95.
- Removed the Combat Log and made the Fallen drawer conditional on captures. Verified moves, capture, undo, Chronicle, emulated touch, production build, prototype types and 15 automated tests. See the [review captures](PHASE_4B_REPORT.md#gameplay-refinement).

## 2026-12-18 — Expanded playable interiors

- Added a bay at each player end in A and C, widened both aisles and the central court, raised arches and vaults, and extended the light map. Gameplay zoom now reaches 41 and 38 units with a gradually lower viewing angle. Hall B retains its existing layout and camera settings.
- Verified the production build, prototype types, all 16 tests, drag and touch moves, full orbits and maximum-zoom selection. Saved [matched gameplay captures and measurements](PHASE_4B_REPORT.md) for manual review of `2331921`.

## 2026-12-18 — Phase 5A reference

- Started from verified Phase 4B tip `8d0eccb` on the dedicated Phase 5A branch. Captured matched production views, three tiers, bloom bypass, orbit, combat, GPU timing and nine room changes. [Method and data](PHASE_5A.md).
- Shared lighting passed build, prototype type checks and portrait, reverse and orbit checks. Four-second 900p orbits averaged 304 draws in A and 310 in C with stone rendered after occluders.
- Royal Cathedral gained stained glass projections, directional shafts and illuminated dust. Checked portrait, reverse and gallery views and measured a 56 FPS short 900p orbit.
- Sanctum added layered drifting stars, nebulae, slow inner ring precession, a brighter eclipse limb and motes. Checked all three directions, reverse, portrait and a 60 FPS short orbit.
- Chamber gained a low veil outside the court, pulsing amethysts, raised inscriptions, candlelight and motes. Reduced mist density after reviewing gallery and portrait captures. Short orbit measured 58.5 FPS.
- Fixed stale shader polling observed during rapid tier changes. Repeated the production UI test with simulated context loss and recovery, and inspected desktop and emulated mobile renders.
- Bound mote counts to the particle control and prevented Auto tier drops from raising resolution. Passed 17 tests and measured all presets, bloom bypass, sustained combat, orbits and swaps. Investigating a mid-run drop in throughput using matched binaries.
- Final checks passed for Stockfish, special moves, checkmate, emulated touch selection, recovery and all 39 comparison choices. Paired direct and orbit runs showed up to 5.1% lower FPS. [Results and limitations](PHASE_5A.md) are ready for manual review.

## 2026-12-18 — Phase 5B combat

- Verified the approved parent 3f90ae5 and the rigid pivots on all 12 GLBs. Built the unchanged game and started the [combat benchmark](PHASE_5B.md) against that production bundle on the dedicated feature branch.
- Completed all 97 baseline samples in Edge at 720p with no browser errors. The 18 High capture samples averaged 52.67 FPS. The third High showcase cycle held at 215 geometries, 37 textures and 119 programs.
- Added socket-driven weapons and spells, tiered pooled strokes, contact reactions, skip cleanup and camera recovery. Verified a production build, all 17 Node tests and all six Hall B captures and previews in Edge including portrait framing. No GLB, rule, drag or idle edits.
- Validated all twelve Attack Showcase choices on the production build, including menu skip, clock restoration and preservation of the original pieces. Isolated preview groups hide match indicators and resume AI turns.
- Measured the existing cue transients, aligned strikes at normal and fast pace, increased clearance on the mounted leap and capped capture time loss on slow frames. Reused one short-range pulse light. Production build and all six real High captures in A and B passed on Iris Xe after reconnecting power.
- Recorded the 11.55 second canvas reel and 7.38 second checkmate in Edge. Reviewed live captures from A, B and C plus the desktop and phone-size showcase, and decoded both 720p clips to inspect the action. Review assets stay outside dist.
- All 17 Node tests and the existing gameplay and environment suites passed. The new browser suite passed skip, interruption, both teams, free orbit, special captures, forced Stockfish capture, simulated visibility, timeout, graphics and ending checks. Kept all 97 samples from each run, including the power-limited intermediate run.
- [Phase 5B review](PHASE_5B.md) records a High capture mean of 59.85 FPS versus 52.67 and a mean lock time of 1.72 seconds versus 2.97. One Medium queen frame reached 83.3 ms. Physical mobile testing remains pending. Stopped before merge, deployment or Phase 5C.

## 2026-12-18 — Phase 5B refinement

- Verified origin at 82ff46c and isolated this pass on codex/phase-5b-refinement. Started fresh production measurements before edits. Compared the prior pillar, vortex and double sword trails against the current shared stroke batch. Found both enclosed halls hide every vault permanently and cap orbit below the horizon. Scope is the three magical captures, timing events and interior views. Keep the three approved physical attacks and existing audio assets.
- Restored the complete vaulted ceiling and lifted the target on downward drag in A and C. Verified preset return and four viewport sizes in Edge, with 56.9 and 57.7 FPS in the 720p High upward views on Iris Xe. Build and 17 Node tests passed. Retained the 97-interaction production baseline.
- Added Sovereign’s Wrath, Arcane Cataclysm and Celestial Retribution to live captures and both Showcase sides. Reused one stroke batch and the existing non-shadow light. Added per-game timing events with lane-dependent Queen arrival. Paused pending preset motion during spell previews after a reduced-motion regression. The production build, 22 Node tests, gameplay, Showcase, Stockfish, clock, WebGL restoration and touch suites passed. No audio assets or physical attack choreography changed.
- Recorded six spells at normal speed and checked frames from both factions. The 13.11-second WebM decoded to 353 frames. Tested touch drags and 96 low-angle positions in each enclosed hall. Compared 60 deterministic capture traces to 82ff46c for Pawn, Knight and Rook, including en passant and two Rook distances. All matched across both sides, both speeds and all three detail tiers.
- [Refinement review](PHASE_5B_REFINEMENT.md) includes millisecond scores, fresh paired 97-sample measurements and nine repeat checks. High spells averaged 59.51 FPS versus 59.89 before. The three preview cycles held at 206 geometries, 37 textures and 122 programs. Retained a 59.3-second frame gap on a Low Hall B move and recorded three successful repeats at 1.24–1.30 seconds. Verified the final bundle on port 4185. Stopped for manual approval.

## 2026-12-18 — Phase 5B final pass

- Verified a8f1597 on the private origin. Set up matched four-hall measurements before changing the runtime. Found the vertical input sign depended on the room’s polar limit. The A/C visibility code rewrote instance lists by bearing and hid all vaults at once. Both Bishop exports attach the crook and its effect socket to RightArm without a wrist joint. The King joins the three approved physical captures in the preservation set.
- Opened all four roof views and extended the Legacy nave to nine vault sections. Replaced production cutaways with local depth-tested coverage. Preserved static transforms and added conservative per-instance frustum culling after profiling full batches. The build and nine environment tests passed, along with all four halls in desktop and touch runs, including pinch zoom and return to Black’s preset.
- Replaced the Bishop’s sky strike with Arcane Stormbolt and moved the descending seals and central shaft to the Queen’s Celestial Cataclysm. Recorded both factions in Showcase and stepped through legal one- and four-square captures. The effects peaked at 955 of 1,024 pooled quads in the four previews. Production build, 24 automated tests and all 84 comparisons with a8f1597 passed. No changes to the audio engine, samples or exported models.
- Bounded high diagonal orbits under the lower galleries. Verified the four presets, a seven-position pass across a retained Royal pillar and a legal move with four invalid Legacy model responses. The full gameplay and environment menu suites passed. A fast-capture browser assertion raced the restart preset. The instrumented repeat passed and showed a pending tween. Updated the fixture to send the same orbit-start event as player input before checking the original camera tolerance.
- Verified 25 Node tests including full-length spell lanes. The corrected free-orbit test, both Showcase selectors, Auto hold, AI, skips, timeout and portrait runs passed. Added a local review gallery with a seven-frame obstruction slider. Edge decoded the 262-frame video and all image choices. Reviewed the gallery at 1366 × 800 and 390 × 844.
- Skipped obstruction calculations on distant surfaces and restricted dither work to affected pixels. The final build and all 25 tests passed. Rechecked the pillar sequence, Legacy fallback and portrait Celestial view. [Final Phase 5B review](PHASE_5B_FINAL.md) includes the animation markers and 38 matched workloads. Orbit averaged 57.66 FPS versus 49.41 at a8f1597. Mean in-game calls fell from 326 to 307 while mean GPU time rose from 15.49 to 16.96 ms. A 33.84-second frame gap during C High Bishop remains unexplained. Three repeats finished in 1.88 seconds each. Verified the local production preview on 4185. Stopped at manual approval.

## 2026-12-19 — Phase 5C.1 audio pre-production

- Captured all twelve White and Black Showcase event traces from the `f60e744` production build and verified the exact animation-clock timing. Reviewed the rendered contact frames, validated reference moves in chess.js and checked six existing combat tests. Wrote the four Suno directions, six complete ElevenLabs concepts, synchronized stem and gameplay cues, plus a JSON timing manifest. The layered plan has 39 unique sources and reuses spell and board sounds across teams and events. [Audio master plan](AUDIO_MASTER_PLAN.md) is ready for manual generation approval.

## 2026-12-20 - Phase 6 baseline
Captured the production menu, match setup and board on the Phase 5B game with audio preparation retained. Measured camera elevation in four halls with real pointer drags before UI changes.

### Phase 6 interface

- Updated the live menu and introduced a single New Match form with four WebP previews captured from the approved halls. Cancelling a draft now preserves AI strength.
- Refined the HUD, settings, keyboard focus, battle review, result actions and showcase replay. Added persistent optional vertical inversion while retaining the measured default direction.
- Verified the production build, 25 Node checks, gameplay and touch regressions and 12 attack variants. High quality idle samples averaged 60 FPS in all four halls on Iris Xe at 1280 × 720. Physical mobile hardware remains untested. Held for manual approval on the feature branch.

## 2026-12-20 - Phase 7 architecture checkpoint

Starting at 7608968 on feature/phase-7-online. The existing controller owns chess.js, an offline clock that pauses for animation and presentation, and a single move renderer. There is no room transport. Keep offline play local. Route online commands through one SQLite-backed Cloudflare Durable Object per private room with hibernating sockets and deadline alarms. Netlify serves the static build. Supabase anonymous auth is a fit for accounts but would still require authoritative move execution and clock scheduling. A self-managed WebSocket process requires an always-on host and recovery storage. Keep signed guest credentials separate from seat names and keep effects local.

### 7A - Guest and room authority
Added a local Worker with signed anonymous identities, two private seats per room, presence, lobby expiry and reconnectable seat ownership. Production build, room unit checks and the three-context Edge handshake test passed.

### 7B - Server match state
Added authoritative chess.js moves, presentation allowances, server clock deadlines, ending adjudication, round and ply guards, and two-party rematches. All 31 tests and the production build passed. Verified matching FEN and clock anchors across two local Edge sessions.

### 7C - Online integration and release checks

- Added Play with Friends, invitations, lobby readiness, automatic guest and position recovery, two-party draw and rematch controls, and server clock projection. Kept the local move presentation path and disabled offline-only actions in rooms. Limited upgrades and message bursts. No signing key is tracked.
- All 31 Node tests, production build, Worker dry run, local two-profile Edge play and offline regression checks passed. Verified a capture, full reload, disconnect, swapped rematch, and live special moves. Checked desktop and emulated phone layouts in both orientations. Short idle samples with two concurrent game renderers on one Iris Xe varied from 32.5 to 51.8 FPS. These are local measurements only.
- [Hosting guide](docs/ONLINE.md). Cloudflare and Netlify publication and real-device testing remain outstanding. No services were deployed.

### Phase 7D - Legacy baseline
Recorded 60 FPS, 16.9 ms p95, 295 draws and 475,506 triangles at 1280 x 720 High. The enlarged nave moved guardians beyond the original focal range. Added a repeatable production view and timing check for this hall.

### Phase 7D - Legacy court restored

Restaged the six guardian GLBs across all quality tiers, mapped the plinths, and added brass inlays, portal tracery, firelight and batched heraldry. Reused the responsive 3D clock pair and checked both rendered dials against online HUD values in two Edge profiles. Desktop, tablet and phone viewport checks, capture, undo, reconnect, rematch, 32 Node tests and the production build passed. Final High idle sample at 1280 x 720 measured 59.5 FPS, 17.0 ms p95 and 300 draws on Iris Xe.

### Camera controls checkpoint
At 024ab97 mouse and touch down lower the eye, and OrbitControls applies the full wheel delta inside the input event. The four halls share one controller.

Shared mouse and touch vertical rotation now raises the eye on downward drag. Wheel input damps to a bounded target and reverses immediately. Tested all four halls with Edge mouse and emulated touch, horizontal yaw, pinch, repeated scrolling and reversal. Equal elapsed time at 30, 60 and 120 FPS produced equal radii. Production build, 32 Node tests, piece dragging, offline rules, captures, AI and picking passed.

### 2026-12-22 — Phase 9A checkpoint

Verified the Phase 8 release candidate at 73b6fc9 on origin and locally. The game reads verbose legal moves from chess.js and routes coordinates and optional promotion through performMove. Keep the transcript interpreter read-only and separate from rendering, submission and clock ownership.

### Phase 9A — Position-aware text commands

Added an isolated English lexicon, grammar, chess.js legal-move matcher and clarification session. Capture positionKey at input start and pass a monotonically increasing event sequence, live position, revision and canMove at delivery. Clarifications expire after 15 seconds. The module returns candidates only and has no gameplay import, microphone or submission path.

On Node 25.8.1, node --test scripts/test-voice.mjs matched all 315 labelled text cases (170 direct, 10 clarifications, 135 rejections, zero wrong acceptances). Standalone median was 0.675 ms and p95 was 3.005 ms including legal generation. All 1,472 SAN and coordinate checks passed across 32 positions. These measurements cover text only. All 39 Node tests, TypeScript, production build, offline Edge, local Worker and two-player browser regressions passed. Phase 9B awaits manual approval.

### 2026-12-23 — Phase 9B checkpoint

Verified 7313b25 locally and on the feature branch. Voice input will feed the existing text session and offline performMove boundary. Online voice remains scheduled for 9E. No deployment or live speaker study.

### Phase 9B — Speech provider selection

| Option | Recognition and latency considerations | Compatibility and cost |
| --- | --- | --- |
| [Browser speech](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) | Request en-IN by default, up to three alternatives and chess hints where available. Remote processing adds network variability. | Selected for supported secure origins. No hosted model or application speech server. |
| [Device only](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API) | Local decoding avoids a network round trip. Accuracy and speed depend on the installed pack and device. | Opt-in, no automatic downloads or cloud fallback. Headless Chrome 159 reported en-IN, en-US and en-GB as downloadable. Edge 159 reported all three unavailable. |
| [Vosk browser worker](https://github.com/ccoreilly/vosk-browser) | A constrained vocabulary could help with chess commands. Model startup and local CPU work need measurement. The published NPTEL score does not measure chess commands. | Deferred. The [small Indian English model](https://alphacephei.com/vosk/models) is 36 MB against the [25 MiB Workers asset limit](https://developers.cloudflare.com/workers/platform/limits/). Vosk estimates about 300 MB runtime memory for typical small models. |

Provider selection is based on capability probes and resource constraints. No speaker accuracy or end-to-end recognition latency measurements were made. The speech module loads on opening the microphone panel. Each move requires a separate confirmation. Hands-free input requires “Wizard” before each phrase. The game silences its output while listening and continues charging the active clock. No audio or transcript is stored or sent to the room service.

Passed type checking, production build, 43 Node tests and local browser regressions for voice input, AI, special moves, multiplayer and mouse/touch camera controls. The two-browser multiplayer test passed on rerun after a timeout. Synthetic recognition events covered duplicate finals, cancellation, clarification, permission errors, language-pack availability and clock expiry. Inspected six viewport sizes. With the voice panel open and microphone idle, the 1280 × 720 Medium sample measured 60 FPS and 16.8 ms p95 on Iris Xe. The lazy voice chunk was 6.97 kB gzip.

Updated the Windows launcher to open the browser through Vite after startup. Tested run.bat --no-open with both ports free. The game and local room server responded on 5173 and 8787, and the game page reported a secure context. No speech server or additional dependency is needed.

### Voice recovery checkpoint

At 9ff5779 the reported Brave capture reaches Listening and then a network error. A clean Brave profile reported all three English packs unavailable. Chrome reported them downloadable.
Added explicit device-pack installation, hold feedback and a Chrome voice launcher. Verified build, 43 Node tests, simulated voice and pack installation, six viewport renders and 60 FPS idle on Medium. No live audio or actual pack installation.
Voice fallback checkpoint at bcbb57b. Brave has no usable native recognition in the tested configuration. Keep the new model opt-in and self-hosted.

### Indian English offline fallback

The opt-in Vosk worker runs on the player device. The model archive uses two static parts (20,000,000 and 17,561,705 bytes) joined after beta authorization. The decoder is a separate lazy chunk. No player-side launcher, cloud speech account or external model host is required.

Verified a synthetic WAV through Brave fake microphone input, real WASM decoding, preview and confirmed e4. Cached model reload with the model request blocked and explicit stop also produced a final transcript. Production build, Node regressions, Edge voice controls across six viewports, room wire tests, local Worker archive extraction and Wrangler dry run passed. Medium idle at 1280 × 720 measured 60 FPS. Live speaker accuracy remains unmeasured.
Voice input checkpoint at b80eded. Vosk already caches extracted files in IndexedDB. Keep the model URL stable for returning players.

### 2026-12-23 — Offline voice by default

Added hold-Space input, explicit browser fallback and byte progress from the pinned Vosk worker. Brave completed a synthetic hands-free move, then produced a Space-held preview after reload with model requests blocked. Development progress reached 100%. A separate synthetic transcription misheard “to” as “three”. Retained explicit confirmation. Production build, 43 Node tests and Edge keyboard, touch, AI and clock checks passed. Medium idle measured 60 FPS at 1280 × 720.
Voice preferences checkpoint at c2d2637. Confirmation and the hands-free prefix were mandatory.

### 2026-12-23 — Direct voice moves

Confirm voice moves and Require Wizard are independent saved Camera & Controls switches, both off by default. Ambiguous routes still require clarification. Replaced disconnected Vosk word lists with chess phrases and adjusted microphone sampling. A synthetic Knight to F three played Nf3 through Brave hands-free and Space with the model cached. A separate bishop clip dropped the rank in direct buffer testing but decoded correctly through the simulated microphone. Passed the production build, 43 Node tests including 322 labelled text cases, and Edge voice UI tests with the optional safeguards enabled. Live speakers and background noise remain unmeasured.
Checkpoint at 5dcd761 before voice clarification, UI lock and Celestial changes.

### 2026-12-23 — Celestial Sanctum

Expanded the outer radius from 15.8 to 17.4 and lifted the canopy by 1.5. Extended the bridges, adjusted the spans and moved the armillary outward without changing the playable board or adding geometry. Verified the production build and viewed the locked board in Edge.

### 2026-12-23 — Voice choices and camera lock

The panel shows numbered legal alternatives and reopens listening for up to 15 seconds. Spoken files, squares, ordinals and disambiguated moves select only offered routes. Lock hides the HUD and holds the camera while retaining voice controls and the unlock button. Verified a two-rook voice choice, drag, wheel, camera shortcut, capture, unlock, six viewports, AI response, clocks and cached voice controls in Edge. The final Medium idle sample measured 30 FPS, 33.4 ms p95 and 251 draws at adaptive 998 × 561. All 44 Node tests passed including 330 text cases. Brave decoded synthetic Knight to F three. Live speaker accuracy remains unmeasured.

### 2026-12-23 — Hands-free reliability checkpoint

Baseline 59eb0b4 cuts off listening after four silent attempts and closes voice on camera input. Reproduce knight and capture commands against the bundled decoder before tuning.

### 2026-12-23 — Hands-free listening and knight captures

Offline hands-free now retains the microphone through silence and retries. Camera movement leaves voice open. Piece input pauses recognition and Space release drains the last audio block. Expanded capture phrases and added feedback for rejected transcripts. Verified the production build, 44 tests, 348 transcript cases and 1,538 notation round trips. Edge passed six viewport checks and five consecutive empty browser sessions with simulated speech. The Medium idle sample measured 46.8 FPS, 33.5 ms p95 and 253 draws. Brave played Nf3 via Space and hands-free, then in a separate position sustained one stream through 46 seconds of silence and a rejection before Nxe5. Synthetic speech still sometimes lost a rank or confused E with C or G in isolation. “Takes on E five” decoded reliably in these samples. Live speaker accuracy remains unmeasured.

### 2026-12-23 — Split speech checkpoint

At 05c6a27 each offline endpoint is interpreted independently. A pause after a file can leave the destination isolated.

### 2026-12-23 — Split captures and castling

Offline speech retains incomplete prefixes for 3.2 seconds. Low-confidence B/D/E/Q and inferred captures request confirmation. Added castling variants. Production build and 45 tests passed including 351 transcript cases. Brave decoded synthetic D4, B4, e2 to e4, both castle orders and split gxf2. Verified the dropped verb preview and confirmation in game. Live accent accuracy remains unmeasured.

### 2026-12-23 — Pawn capture checkpoint

At 0ebd2e4 the parser rejects captures when the destination file drops out. Preserve explicit squares and verify unique and competing captures.

### 2026-12-23 — Missing destination files

Match pawn file plus explicit capture and rank against legal moves. Both knight formats and capture ambiguity passed in 46 tests. Production build passed. Edge with simulated finals requested a destination for two captures and played bxa3 after A three.

### 2026-12-23 — Confirmation checkpoint

At e74aa52 uncertain transcripts can force a preview even with confirmation disabled. Preserve distinct legal choices.

### 2026-12-23 — Optional confirmation and king escapes

Only the confirmation preference triggers previews. Single-reading B/D speech can recover a same-rank king escape in check. Ambiguous readings retain numbered choices. Production build and 47 tests passed. Edge simulated three Kd8 paths including both settings and competing escapes. Brave played gxf2 directly from synthetic split audio.

### 2026-12-23 — Phase 9C checkpoint

Baseline 245c1ce uses static speech hints, a B/D exception and independent browser sessions. Preserve the prior voice controls and position guards.

### 2026-12-23 — Phase 9C speech accuracy

Position-scoped phrases supplement offline grammar and browser hints. Phonetic candidates keep legal constraints. Uncertain readings request review and ambiguous routes require a choice. Added overlap handling, hands-free duplicate suppression, a short release drain and local development diagnostics via ?voiceDebug=1.

Production build, 48 tests and Edge browser regression passed. The 351 text cases matched expected outcomes with median 4.2 ms and p95 15.9 ms. Simulated Brave Indian English Vosk decoded 5/5 clean commands both with and without test hints. With hints the median first partial to final was 1.69 s. Speed, reduced volume and pink noise yielded 4/5 with processing on or off. Hazel and Zira samples yielded 9/10 including all four NATO targets. D four became G four at low confidence. Edge lacked local packs and returned no speech on the en-IN retry without hints. One synthetic Nf3 run measured 247 ms to ready, 3633 ms from click to board including recorded silence and 4777 ms through animation. Space replay passed. These small synthetic samples cannot estimate live speaker accuracy.

### 2026-12-23 — Smart Auto-Move checkpoint

Baseline f8fb119 already uses Indian English Vosk WASM and position phrases. Measure the effect of changing confidence decisions and vocabulary before selecting defaults.

### 2026-12-23 — Smart Auto-Move

Restricted the existing offline Vosk grammar to favor current position phrases. Weighted single-file errors use word confidence, duration, capture constraints and the gap to the next legal route. Retained strict review as a preference. Extended pause handling and hands-free recovery, delayed the listening indicator until input frames arrive and held Space results until release. The production build, 50 Node tests, Edge controls and six viewports passed. Brave replayed Nf3 by Space and hands-free and kept one stream through 46 seconds of silence, a rejection and Nxe5. Medium idle measured 59.3 FPS, 16.8 ms p95 and 252 draws in Edge.

### 2026-12-23 — Local speech benchmark

Replayed two 30-command sets and 10 negative controls through Edge, Vosk, VoicePanel and chess.js. Used synthetic navgurukul-ai-labs/text-to-speech-en-IN-piper audio only. Restricted vocabulary played 51/60 on the first attempt versus 49/60 for the broader version. The selected run had 5 clarifications, 4 repeats, zero confirmation prompts and no wrong automatic moves. Median start to move was 2305 ms including speech, with 839 ms median after audio ended. The 95% goal remains unmet. An earlier experiment misplayed B3 as D3. Very short coordinates remain difficult. No models or recordings were added to the project.

### 2026-12-23 — Phase 9E voice recognition & multiplayer integration

Verified existing Lock Mode without rebuilding it. Diagnosed recurring failures via real Vosk WASM (`india04`) decoding across 37 targeted phrases × 2 local Windows SAPI voices (`Microsoft Hazel Desktop` en-GB, `Microsoft Zira Desktop` en-US; synthetic audio only, no physical microphone speech tested):
- **Grammar & fragments**: Fixed `"knight on f3"` / `"knight on f six"` / `"bishop on c4"` rejection (`unsupported`). Added `destinationFile` support for rank-omitted pawn captures (`"d takes e"`, `"d takes on e"`, `"e captures d"`, `"d pawn takes e"`, `"d4 takes e"`, `"delta takes echo"`, `"d takes e file"`) and stopped `Fragments.read()` from swallowing adjacent rank-omitted pawn captures. Incomplete `"three"` remains safely rejected (`insufficient`).
- **Position hints & confidence**: Prioritized captures, `"<piece> on <sq>"`, rank-omitted pawn captures, and NATO pawn captures in `hints()` (cap raised 128 → 256). Extracted minimum `fileConfidence` across all file tokens in `vosk.ts`, recalibrated `short` bare-square check (`<= 540 ms`, or `<= 600 ms` with `fileConfidence < 0.90`) and bare-square penalty (`0.15` floor when `fileConfidence < 0.86`), and added weak-confidence coordinate capture source-file recovery (confirmation only, never auto-executed).
- **Measured Vosk WASM before → after** (64 commands + 10 non-commands, synthetic audio):
  - Hazel (`en-GB`): **18/32 (56.3%) → 30/32 (93.8%)** 1st-attempt, 2 → **0** spurious clarifications, 12 → **2** repeats, **0** wrong auto moves, 5/5 non-commands rejected, median audio-end → move **322 ms**.
  - Zira (`en-US`): **9/32 (28.1%) → 20/32 (62.5%)** 1st-attempt, 3 → **1** wrong auto move (`d3→g3` at conf 1.00), 14 → **3** repeats, 6 → 8 safe clarifications (incl. `d4xe5` source recovery), 5/5 non-commands rejected, median audio-end → move **364 ms**.
  - Note: `vosk-browser@0.0.8` exposes only `SetWords` (no `SetMaxAlternatives` / dynamic `SetGrammar`).
- **Multiplayer voice integration**: Enabled `#btn-voice` and Space push-to-talk in online mode for both White and Black (`src/voice.css`, `src/game/WizardChessGame.ts`, `src/online.ts`, `src/voice/panel.ts`). Routed moves through the authoritative server (`{ type: 'move', round, ply, uci }`), bound `positionKey` to `online:<code>:<round>` and `ply`, handled async `play()` return status, duplicate/out-of-turn guards, reconnect/rematch resets, and ensured speaking/clarification never pauses server clocks.
- **Validation**: `node --test scripts/test-voice.mjs scripts/test-speech.mjs scripts/test-match-clock.mjs scripts/test-rooms.mjs` **31/31** passed (`351/351` corpus, `1538` SAN/LAN round trips, `0` wrong acceptances); `tsc --noEmit` and `npm run build` (`5.28s`, lazy voice chunk `11.87 kB` gzip) passed; dual-player online voice verification against local Cloudflare Worker (`:8787`) + Vite preview (`:4185`) passed with **0 console errors** (`Nf3`, `e5`, mouse `d4`, rank-omitted `exd4`, duplicate-guarded `Nxd4`, Black reconnect `Nc6`, rematch round 2 `d4`, Lock Mode, ticking server clocks). Pre-existing note: 2 tests in `scripts/test-environments.mjs` failed before edits (unrelated to voice/online). No Cloudflare redeploy, `master` unchanged.

### 2026-12-23 — Phase 9F.1 starting point

Branched from the verified Phase 9E remote tip `13547f5`. The video cuts from angled portraits to a short color reversal and a radial burst near 3.3 and 9.6 seconds. The prototype will use the existing Knight leap and 0.74-second contact cue in both local play and the showcase. Lock Mode keeps the player camera fixed. Only Hall A is in scope for environmental styling.

### 2026-12-23 — Illustrated materials and Hall A

Added a locally saved Visual Style in Graphics, with Classic 3D as the default. Manhwa uses shaded stone, pearl and obsidian ramps, metallic glints, printed shadows, tile inlays and burgundy cathedral lighting. Medium and High reuse scene depth in the output shader on compatible devices. Low uses material contours. The renderer retains the existing pixel budgets. Verified the production build, style round trips across all three tiers and Edge layouts at 1440×900, 1280×720, 820×720 and 390×844. Fixed stale faction colors when returning from Classic by including palette constants in the program key.

### 2026-12-23 — Knight Phantom Charge

Hooked the cut-in, speed lines, color reversal, impact lettering and ink burst into the existing Knight capture clock. Portraits are cached stills of the loaded GLBs. The board scene continues running through the brief impact hold. Low omits the second panel and frame hold. Reduced motion keeps the lettering. Verified a locked Knight capture with zero camera drift, skip cleanup and both armies in Attack Showcase. No new chess or server state. TypeScript and the production build passed with the Vite chunk-size warning.

### 2026-12-23 — Prototype verification

Added `python scripts/test-manhwa.py` for the local Vite production preview on port 4185. Passed saved style restoration, drag rejection and acceptance, capture, undo, lock, camera return, reduced motion, skip and all six showcases with no browser errors. Three repeated Knight previews held at 226 geometries and 28 textures. All 41 targeted combat, speech, voice, clock, room and online tests passed.

In headless Edge on Intel Iris Xe with a 1280×720 viewport in Hall A, Medium rendered at 1280×720 and measured 60.0 FPS idle (16.67 ms), 54.63 FPS during Nxd5 (18.31 ms). Classic on Medium measured 60.0 and 54.62 FPS. The existing High and Low presets both used 1088×612. Manhwa High measured 59.34 and 53.08 FPS (16.85 and 18.84 ms), Low 55.67 and 59.23 FPS (17.96 and 16.88 ms). Each sample covered three seconds idle or one capture. Physical mobile devices and a live two-client session remain untested. Stopped at Phase 9F.1 for visual review.

### 2026-12-23 — Knight panel timing checkpoint

At 6aedd4d the victim panel was disabled on Low and entered 120 ms late elsewhere. The next pass pairs both fighters and animates their poses, with a one-second hold for the local face-off.

Paired the two cut-ins on every tier and animated cloned GLB joints. Local play and Showcase hold the full composition for 1.11 seconds before sliding out. Online overlays run alongside the original capture to preserve server timing, so fast online play can cut them short. Reduced Motion skips the panels. Production Edge measurements including screenshot sampling recorded 1.065 seconds together at 44.5 FPS on Medium desktop and 1.097 seconds at 52.2 FPS on Low phone layout. A skipped locked Nxd5 preserved the camera and cleared the overlay. Build and 16 combat and clock tests passed.

### 2026-12-23 — Manhwa combat expansion checkpoint

Verified the shared branch at bf2b603 with the paired animated Knight portraits intact. Extend this compositor to the other five attackers, movement marks and king warnings. Keep the Classic capture and walk paths isolated and leave room state and clock ownership unchanged.

### 2026-12-23 — Manhwa motion, duels and check

Extended the paired Knight portraits to all six attackers using separate posed copies of the existing character models. Added Twin Fang, Bastion Break, Prism Lance, Eclipse Waltz and Crownfall alongside Phantom Charge. The illustrated attacks use their own poses, strokes, fragments, impact lettering and camera recoil. The Classic walk and capture paths retain their original effects. Normal Manhwa moves take 0.29–0.46 seconds at regular pace and vary the lettering and streaks on travel and landing.

The local Knight face-off still holds both portraits for over one second. Online panels run inside the existing attack timing so they can be shorter. Reduced motion skips the face-off and moving effects. A check shows the threatened king in blue and gold or crimson for up to 840 ms while input and the clock remain active. Reviewed both warnings, moves and all six attacks in Edge. The production build passed with the existing Vite chunk warning.

### 2026-12-23 — Manhwa regression checks

All 42 targeted combat, speech, voice, clock, room and online tests passed. The combat fixture exercised both colors and reduced motion for every attacker with no Classic effects, one contact event and one victim removal per capture. The Edge suite covered saved settings, drag, skip, lock, undo, reduced motion, all six showcases and both check warnings at desktop and phone viewport sizes. Three more Knight previews held at 226 geometries and 31 textures. With the local room worker, `python scripts/test-manhwa.py --rooms` verified a locked Manhwa host and Classic guest through 1. e4 d5 2. exd5 Qxd5 3. Bb5+, including the server position and clock balances after every move.

Headless Edge on Intel Iris Xe at a 1280×720 viewport measured three seconds idle and one Nxd5 per style and preset. First-run Medium at native resolution had variable performance in both styles. Manhwa measured 22.11 FPS idle and 30.56 FPS during capture, Classic 30.00 and 24.15 FPS. High and Low at 1088×612 measured 58.15–60.01 FPS. On a full rerun all six combinations measured 60.00–60.01 FPS, with Manhwa capture p95 frame times of 16.80 ms. No physical mobile hardware was tested.

### 2026-12-23 — Phase 9F.2 Cinematic Evolution (Checkmate, Promotions, 18 Attacks, All Arenas & Showcase)

Checkpoint before Phase 9F.2: `3749a23` (`main_theme`, `match_victory`/`defeat`/`draw`, initial Manhwa SFX). Branch: `feature/manhwa-edition` (no merge to `master`, no Cloudflare deploy).

- **9F.2A — Cinematic Checkmate & Royal Defeat (`src/game/inkScenes.ts`, `src/game/WizardChessGame.ts`)**:
  - 5-stage Manhwa checkmate sequence: environmental darkening + pressure lines (Stage A), defeated King portrait realization with opposite-faction rim light and fractured border (Stage B), split-panel final composition displaying the actual checking piece(s) from `chess.attackers()` including discovered checkmates and double checks (Stage C), staggered animated `CHECKMATE!` hand-cut vector wordmark with extrusion/shake (Stage D), and temporary board-level radial ink cracks + drifting shards around the fallen King (Stage E).
  - Respects standard (`3.8s`), short (`2.1s`), reduced-motion (`1.2s` stable panel), Camera Lock, and Skip controls.
- **9F.2B — Animated Pawn Promotion & Endgame Artwork (`src/game/inkScenes.ts`)**:
  - Unique panel compositions and custom illustrated titles for all four promotions: **Queen — Sovereign Ascension**, **Rook — Fortress Awakening**, **Bishop — Divine Ascension**, **Knight — Phantom Rebirth** (non-blocking, preserves manual selection and server authority).
  - Dedicated illustrated endgame overlays for **Victory** (heroic winning King + flanking Queen/Knight silhouettes), **Defeat** (shadowed King + fractured frame), and **Draw** (balanced dual-King split panel), covering checkmate, resignation, timeout, stalemate, repetition, and insufficient material without triggering checkmate animation on non-checkmate endings.
- **9F.2C — Expanded Combat Variations (`src/game/inkStrikes.ts`, `src/game/phantomCharge.ts`)**:
  - Expanded all 6 pieces to 3 distinct vector attack compositions each (**18 total**): Pawn (`Twin Fang`, `Crosscut Rush`, `Silent Execution`), Knight (`Phantom Charge`, `Skybreaker`, `Midnight Cavalry`), Rook (`Bastion Break`, `Iron Avalanche`, `Fortress Collapse`), Bishop (`Prism Lance`, `Sacred Severance`, `Judgment Line`), Queen (`Eclipse Waltz`, `Crimson Dominion`, `Sovereign Tempest`), King (`Crownfall`, `Royal Execution`, `Last Sovereign`), with non-repeating cycling in gameplay while preserving the full `>= 1.0s` Knight face-off.
- **9F.2D — Movement & Double Check (`src/game/inkMotion.ts`)**:
  - Piece-specific movement word banks (`TAK!`, `SHHK!`, `KLIK!`, `WHOOSH!`, `FSSHT!`, `SWISH!`, `THUD!`), movement weights, subtle trailing ink afterimage echoes, and a distinct **`DOUBLE CHECK!`** warning with dual diagonal threat slashes.
- **9F.2E — All-Arena Manhwa Art Direction (`src/game/manhwa.ts`, `src/game/WizardChessGame.ts`)**:
  - Extended stylized shadow banding, halftone glazing, glass tinting, and atmosphere tuning to all 4 arenas (`A` Royal Cathedral, `B` Celestial Sanctum, `C` Forgotten Wizard's Chamber, and `legacy` Cathedral) while keeping Classic 3D isolated.
- **9F.2F — Full Vector Typography, Audio & Showcase (`src/game/inkBrush.ts`, `src/game/audio.ts`, `src/game/WizardChessGame.ts`)**:
  - Completed `A–Z`, `!`, `-` custom vector glyph atlas with reusable `titleBanner()`, `cracks()`, and shared cached `halftone()` pattern.
  - Added lightweight procedural Manhwa audio helpers (`playManhwaMove`, `playManhwaPromotion`, `playManhwaCheckmate`) leaving Classic 3D sound behavior untouched.
  - Added Manhwa-only Attack Showcase controls: Variant selector (`I` / `II` / `III`) and direct preview triggers for `Check`, `Double Check`, `Checkmate`, `Promo Q/R/B/N`, `Victory`, `Defeat`, and `Draw`.
- **Verification**:
  - `npm run build` (`tsc && vite build`): exit `0` in `3.61s`; `index-*.js` grew only `285.86 kB → 294.18 kB` gzip (`+8.32 kB`, `+2.9%`), zero new GLBs/videos/fonts.
  - `node --test` (combat-score, match-clock, online, rooms, speech, voice): **42/42 passed** (`351/351` transcript corpus, `1538` SAN/LAN round trips, `0` failures).
  - Note: automated live browser visual screenshot pass (`scripts/test-manhwa.py`), multi-viewport visual capture, and physical mobile device testing were not executed in this turn and remain recommended before merging to `master`.

### 2026-12-23 — Board input and royal finish checkpoint

Phase 9F.2 is recorded at 0d20361. Preserve the installed audio and existing Manhwa sequences while updating the held-piece camera, adding a legal premove queue, and refining the Kings with their existing rigs.

### 2026-12-23 — Premove, held-piece camera and Manhwa Kings

Added a saved Premove switch in Camera & Controls for AI and online play. Click or drag to queue one move, with purple square rings and Escape or right-click cancellation. The game validates the move after the opponent's reply and preserves underpromotion choices. A held piece pauses the camera tween, damping, lens adjustment, cinematic movement and shake.

The White King has a sapphire mantle, pale armor, bright gilding and cyan crown jewels in Manhwa. The Black King has a wine-colored mantle, basalt armor, bronze-gold metal and rose crown jewels. Both use their original meshes and articulated poses, with shared material slots across board and portrait renders.

Production build and 23 targeted Node tests passed. Edge verified preference persistence, camera freeze, cancellation, an illegal premove after check, and Knight underpromotion. Two clients played 1. e4 d5 2. exd5 Nf6 with Black holding the Knight through the capture. The camera position, orientation and projection held and the clients agreed on the server's position and clocks.

Reviewed both King portraits and the board at 1440×900, 820×720 and 390×844 in headless Edge. Short Manhwa idle samples at 1280×720 on Intel Iris Xe ranged from 50.72–56.69 FPS before and 52.05–59.67 FPS after. Draw calls were 222/254/267 before and 222/254/266 after on Low/Medium/High. Geometry and texture counts matched on every tier. These single samples do not establish an FPS improvement.

### 2026-12-23 — Sculta asset checkpoint

The branch at 556830a includes the latest combat audio. Stage new art as a separate asset for a one-unit tile, with the existing GLBs and live game bindings preserved. Verify the exported topology and inspect the shape from gameplay and attack cameras.

### 2026-12-23 — Night Regent, standalone King study

Built a separate obsidian King for one-unit tiles in Sculta MCP. The 41 named components include swept pauldrons, a pierced crown, a greatsword and a fluted surcoat. After inspecting the first gameplay and attack views, tapered the shoulder fins, lifted the cross, and cleared the rear mantle rune. The source and packing script live in prototype/sculta/scripts. Strict Sculta evaluation checks the parts, then the packer fuses the exterior and assigns 58 recessed faces to Mat_ManaGlow. The GLB in prototype/sculta/exports is a static Y-up mesh with a centered ground pivot and three material slots. The existing animated King is still the game default.

Validated the 402,612-byte export in Blender 5.3 and Three.js. It measures 0.932 × 1.745 × 0.877 units (XYZ), with a 0.877-wide plinth, 7,334 triangles, 3,641 welded vertices, one connected shell and zero non-manifold vertices or edges. Saved an editable Blender version and four preview angles. In headless Edge, the isolated asset used three draws at 60 FPS over 150 measured frames per viewport at 1440×900, 1280×720, 820×720 and 390×844. Those samples exclude the arena and shadow pass. Production build passed with the existing Vite chunk-size warning.

### 2026-12-24 — Experimental WebXR tabletop

Branched from 12a2a92. Play in AR loads a separate local two-player match with the existing board, cached GLBs, instance batching and chess.js. A horizontal hit test sets the initial pose. Physical movement changes the view. Size, rotation and repositioning keep the position in play. Returning to the menu restores the previous game and its visual style. No production changes.

The TypeScript and Vite build passed with the existing chunk warning. All 63 Node tests passed, including eight AR checks. Chromium with software WebGL and synthetic XR poses exercised the unsupported and denied states, placement, a rotated and resized capture, repositioning, both exit paths and both menu styles. The simulated AR capture scene used 30 draws. Local HTTPS and USB preview helpers are documented in docs/phase-12a.md. Real-device tracking, phone performance, interruption handling and sustained play still require physical testing.

## Phase 12B • Combat
- Run Classic capture and defeat choreography on XR frames with board-local pooled effects and listener-relative attack audio. TypeScript and 25 targeted tests passed. Phone validation pending.

## Phase 12B • Input
- Lock board protects transforms. Opt-in browser speech feeds CommandSession with per-position revisions. Abort on pause or session release. 27 targeted AR, speech and voice tests passed, including 351 transcripts. Production build passed.

## Phase 12B • Matches
- Added local clock options, Stockfish levels, undo, capture/turn display and live room entry. Reuse room authorization, clocks, reconnect and snapshot recovery. TypeScript and 27 targeted rules, clock, AR and room tests passed with simulated engine cancellation and room transport.

## Phase 12B • Performance and validation
- Adapt stroke detail, pooled particles and idle uploads outside combat, independently of arena preferences. Restore VFX parent, audio routing, shadows and renderer state at exit.
- Production build and 68 Node tests passed, including all six Classic captures on synthetic XR frames, king defeat, pose-relative audio and cancellation. Headless Chromium with simulated poses and SwiftShader exercised Classic/Manhwa menu return, transformed capture, voice via injected transcript, tracking interruption and a Stockfish worker reply. The extended suite sampled draws to limit software rendering cost. No phone FPS or physical sensor/microphone claims.

## Phase 12B • Phone preview
- Kept USB loopback and added wireless ADB instructions/helper. LAN HTTPS requires a trusted certificate and randomly generated per-run login. Verified 401 challenges, authenticated HTML and JS, blocked source paths, and HTTP loopback. No production change.
- Local Wrangler ran with a loopback-only fallback for unavailable interface enumeration in this runner. Two-seat browser wire checks passed for reconnect, authorization, checkmate, special moves, repetition and rematches.

## Phase 12B • Host recovery
- A forced WebSocket disconnect exposed retries using the host's initial creation path. Retry the assigned room code instead. Added the mixed-seat regression to scripts/test-ar-browser.py. Two local browser runs against the real local Worker passed e4, d5, host reconnect, exd5, AR exit and matching FEN. XR poses simulated and rendering suppressed for this networking test. Build passed, 68/68 Node tests passed.

## Phase 12B • Physical phone feedback hotfix
- Android feedback confirmed all six attacks worked, with lag, browser speech UI and stalled AI. Preserve the attack presentation and game assets.
- Default AR voice uses existing on-device Vosk model. Add opt-in preparation, frame-based mic restart, continuous-result handling, explicit browser speech alternative and session-exit cancellation. Serve the split model from the static preview; the streamed archive hash matched the source and the real compiled recognizer loaded to 100% in headless Chromium. Spoken microphone accuracy still requires phone validation.
- Request XR framebuffer scale 0.65 Auto / 0.50 Low / 0.75 Medium / 1 High, foveation where supported and slower idle matrix updates. Restore native scale on exit. Phone FPS remains unmeasured.
- Prewarm Stockfish when difficulty is selected, recover on XR frames at a bounded deadline and ignore stale worker replies. Label lightweight legal fallback honestly.
- Build and 71/71 automated tests passed. Headless simulated AR fixture with sparse GPU draws passed Classic/Manhwa return, transformed capture, simulated speech, tracking recovery, undo and three consecutive 600 Elo moves with real Stockfish and zero browser errors. No real phone rerun. No deployment.

### 2026-12-24 — Phase 12C integration checkpoint

Verified the Phase 12B hotfix bundle against Phase 11 (12a2a92). Its tip 6e3dee5 includes the host recovery fix 53c0206. Production build passed. Keep the existing XR framebuffer settings, pooled attacks, voice controls and server clock authority. Test session handoff against both colors, including moves received before placement. Work stays on experiment/phase-12c-ar-integration.

### 2026-12-24 — Stockfish handoff

A stopped UCI search can still return a bestmove after a new search starts. Drain the canceled response, ignore callbacks from retired workers and reset cached difficulty options if the worker restarts. The overlapping-search regression, production build and simulated XR test with a Black human seat passed.

### 2026-12-24 — Phase 12C shared viewing modes

Added a keyboard-accessible Classic, Manhwa and AR selector. Local, Stockfish and Friends games use the same chess.js history across the arena and tabletop. Menu AR resumes a saved match when available. AR borrows the engine, clock snapshots and effects pool. Returning restores the arena, highlights, captures and any final result without replaying attacks. Local clocks pause for placement and tracking loss. Server time continues. The arena animation loop stops for the XR session.

TypeScript and the production build passed with the existing Vite chunk warning. All 74 Node tests passed, including six AR attack paths. Three Edge runs on the production preview at 127.0.0.1 port 5173 passed with synthetic XR poses. Checks covered permission failures, voice transcripts, interruption, clock increments, cross-view undo, castling, underpromotion, checkmate, timeout and real Stockfish searches at 600 and 1400 Elo. Two clients against local Wrangler covered Classic vs AR, Manhwa vs AR, AR vs AR, moves during placement and tracking loss, forced reconnect, captures and matching final FEN.

Reviewed 1440×900, 1280×720, 820×720, 390×844 and 844×390. At 1280×720 in High on Iris Xe, baseline and final idle samples both reported 63 draws, 322,882 triangles, 58 geometries and 96 textures. Short frame-rate samples varied from 6.6 FPS at baseline to 58.8 and 60.0 FPS in follow-ups, insufficient to infer a speedup. Four consecutive simulated XR returns in the final Manhwa run stayed at 84 geometries, 85 textures and 89 programs. Physical tracking, microphone, drift, thermal behavior and mobile frame rate still require a phone. See docs/phase-12c.md. No deployment or merge.

### 2026-12-24 — Phase 12D baseline

Verified ffca8f8 against the experiment branch on origin, including 6e3dee5 and 75209de. Preserve the existing adaptive XR buffers, shared chess history, offline model and cancellation guard. ADB reported no device. Establish comparable local measurements with existing synthetic speech fixtures and simulated poses before tuning. Work is isolated to perf/phase-12d-ar-stability.

### 2026-12-24 — 12D.1 voice

Added a 320 ms audio-thread silence hint, final-only decoding, gated hands-free stream reuse, fresh position-specific recognizers, visible feedback and confirmation for weak or repaired transcripts. No raw input is stored. AR no longer waits 450 ms to restart offline listening. Production build, 39 targeted tests, Edge voice panel and actual Vosk stream reuse/stop checks passed. Vite, preview and local Worker returned identical 37,561,705-byte archives.

Existing synthetic Indian English opening fixtures, 30 commands and 5 noncommands. Before and after median clip-end to move was 811 and 411 ms, P95 1020 and 443 ms. The new estimated speech-end metric measured 411 ms median and 457 ms P95. Cold model startup took 1409 ms, median input readiness 33 ms, decoder final after the endpoint 70 ms. Immediate correct moves changed from 29 to 28, clarifications from 1 to 2 and wrong actions stayed at zero. Separate parser corpus 351/351, 1.65 ms median, 6.09 ms P95. No physical mic claim.

### 12D.1 follow-up — clipped file names

The independent synthetic set exposed B three decoded as D three with confidence 1.0. Both routes were legal. Short B/D pushes now enter rival-file clarification, while explicit NATO answers still resolve directly. Verified the exact 570 ms case, synthetic replay at 630 ms and all existing parser tests.

### 12D.2 — XR workload

Added a repeatable Edge profile with GL timer queries, phase-specific JS and submission timings, draw statistics, DOM mutations and heap samples. Park empty pools and panner updates, reuse hit vectors, avoid recursive picking updates, retain fine culling near the board and use spike-aware Auto hysteresis. The original framebuffer scales and six attacks remain. Dropped an experimental compilation pass that added 14 programs and a placement spike.

Build and 19 AR tests passed, including transformed impact positions on all six attacks. Desktop synthetic XR before/after idle median 16.7/16.7 ms, GPU 3.07/2.54 ms, CPU render submission 1.4/1.8 ms, 30 draws and 292,058 triangles. Capture GPU 3.20/1.74 ms, P95 frame 16.9/16.8 ms. Afterward movement, checkmate, open mic and AI reply with hands-free enabled all sampled 16.8 ms frame P95. Timing varies with GPU load. No phone or sustained thermal inference.

### 12D.3 — Stockfish reliability

Reproduced a missing reply when canceling and immediately issuing a new 1400 Elo search. The prior guard discarded stale replies but sent the next go before the engine finished stopping. Defer one replacement search, bound drain and stop waits, resolve aborted startups and expose Retry Stockfish with the existing deterministic fallback. Invalidate hidden arena turns. AR keeps the independent XR deadline.

Production build and 29 targeted Node tests passed. Real Edge worker tests completed 20 plies each at 600, 1400 and 2200 Elo with 9 captures in that run. Median search times 4.5, 253 and 577 ms. Also tested a forced promotion, interrupted searches, a deliberately suppressed go command and worker recreation. The fallback is uncalibrated and explicitly identified.

### 12D.4 — Tracking and continuity

Rejected stale and malformed hits, gated selection on recent tracking, and required deliberate replacement after reference-space reset. Kept placement fixed in local space and deferred experimental anchors pending hardware results. Preserved pending promotion across interrupted sessions and queued view changes during movement. Production build, 75 Node regressions and the expanded 20-test AR suite passed. Simulated Edge transitions covered en passant, repetition, promotion in both directions, checkmate, castling, timeout, Black AI seat and four stable GPU returns.

### 12D.5 — Interface and resource lifecycle

Separated clocks, losses and check feedback, respected safe areas, and tied XR diagnostics to the existing opt-in performance setting. Guarded ending sessions against late frames. The fixture now waits for a rendered board and uses locators to avoid retaining detached overlays in the test driver.

Build, 76 Node tests and Edge simulations passed. Inspected portrait and landscape overlays and verified 44 px controls and XR input suppression. Across ten returns the last nine had 85 geometries, 85 textures and 89 programs. One worker and 272 listeners throughout, post-GC JS heap 14.0–14.6 MiB. Forced WebGL loss, restoration and re-entry preserved the position. The 600 Elo match completed 20 live plies across AR and arena. Actual Vosk also played a synthetic Nf3 via hands-free and push-to-talk.

### 12D.6 — Validation and device preparation

76/76 Node tests, TypeScript and the production build passed. Edge passed simulated AR sessions, mixed Classic and Manhwa rooms, two AR views, reconnect, room protocol, mobile arena selection and fallback, Stockfish and voice checks. Inspected mobile and desktop renders. High arena idle sampled 60 FPS on Iris Xe. The preview, Vite and local Worker served matching Vosk, Stockfish JS and WASM assets. The existing Vite large chunk warning remains.

Final synthetic Vosk runs had 25 and 17 immediate correct commands out of 30 per set, five and nine clarifications, zero and four misses, and zero incorrect executions. Ten noncommands produced no moves. Median/P95 estimated end-to-move was 442/484 and 471/685 ms. See docs/phase-12d.md for the distinction between parser and simulated input, hardware limits, and a ten-minute wireless checklist. ADB listed no phone. Hold Phase 13 for physical validation. No merge or deployment.

### 2026-12-25 | Phase 13A geometry

Added two derived mesh sets, reproducible generation, adaptive board-level batches, XR integration and selective arena tessellation reductions. Original models retained. Production build and 82 Node tests passed. Software WebGL showed 326,187 to 166,534 median submitted triangles in Hall A Low with 49 median calls. Device performance approval remains pending. See docs/phase-13a.md.

### 2026-12-25 | Phase 13B Manhwa portrait memory

Reuse at most two idle readback arrays per size, keep pending reads independent and cache model joint lookups. Production build and 83 tests passed. In Chromium software WebGL with the arena loop paused, 14 nonblank portrait pixel hashes matched Phase 13A (all six attackers and king in check, low and standard sizes). After this sequence retained readback arrays fell from 10,616,832 to 3,063,808 bytes. This excludes canvas, texture and render target memory. No physical FPS claim.

### 2026-12-25 | Phase 13D voice performance

Profiled the untouched Phase 13B voice pipeline and eliminated three measured bottlenecks without modifying `node_modules/` or Phase 12F command parsing:
- Added a pre-roll circular buffer (~384 ms) and adaptive RMS silence gate in `public/voice/input.js`, plus a 16 kHz fast path, pre-endpoint tail flushing, post-endpoint cooldown, and `ready` notification on first frame so silence sends 0 chunks/sec without clipping soft consonants.
- Moved `Float32Array` int16-range scaling (`* 32768`) into the AudioWorklet and transferred chunks directly to the Vosk worker in `src/voice/vosk.ts` (bypassing `vosk-browser`'s main-thread `buffer.map()` allocation and copy, with safe fallback), cached serialized grammar JSON, used `Set` lookups for files/ranks, and short-circuited unchanged `partialresult` callbacks.
- Cached `hints()` and `positionKey()` by board revision in `src/ar/voice.ts`, and added optional `chunkSamples` / `performanceTier` batching (`1024` High, `2048` Medium/Low/AR) in `src/voice/speech.ts`, `src/voice/panel.ts`, and `src/game/WizardChessGame.ts`.

Validation: `npm run build`, 83/83 Node tests (including 351 transcript cases at 100.00% / 0 wrong moves and 1,538 SAN/LAN round trips), and bundled `test-ar-voice-model.py` passed. In Edge on Iris Xe: silence and ambient-noise IPC dropped from 15.6–15.8 chunks/sec and 15.6 `partialresult`/sec (64 KB/s) to 0.0/sec (-100%), concurrent Stockfish silence IPC dropped from 39 chunks / 38 partials to 0, 5s-silence wake chunks dropped from 109–111 to 16–17 (-85%), and active-speech chunks across the 35-clip opening set fell from 1,241 to 606 (-51.2%) with identical 25/30 direct, 5 clarifications, 0 missed, 0 wrong. Under desktop Chromium 6× CPU throttling (NOT physical Redmi 11T testing): continuous 1024-sample streaming lost 3.36% FPS (P95 66.8→83.3 ms), while Phase 13D showed 0% FPS loss (P95 66.7→66.8 ms) and 0 chunks/sec during silence. Pushed to `perf/phase-13d-voice-performance`; no merge or deploy.

### 2026-12-25 | Phase 14A intelligent chess puzzle system

Added a lazy-loaded chess puzzle platform built on the Lichess CC0 1.0 Public Domain puzzle database (`scripts/build-puzzle-packs.mjs`, `public/puzzles/manifest.json`, `LICENSE.txt`, 44 shards):
- **Dataset**: 19,800 `chess.js`-validated puzzles (1,800 per category across 11 concrete categories × 4 rating tiers, ratings 399–3049), 2.53 MB raw / 909.6 KB gzipped (~20.7 KB average shard). Includes multi-move tactics, promotion, underpromotion, castling, and en passant.
- **Engine & Progression (`src/puzzles/`)**: Headless `PuzzleSession` (exact match, immediate checkmate alternative, bounded Stockfish alternative check via `StockfishEngineController.isWinningAlternative`, automatic opponent replies, 3-stage hints, retry/restart/solution playback, voice-compatible `getVoicePosition()`), `PuzzleStore` (lazy LRU pack cache + Cache API offline storage), `buildGroundedExplanation()` (chess.js-verified explanations), and `progression.ts` (persistent local rating distinct from match Elo, provisional K-factor, streaks, accuracy, per-category stats, cloud-sync merge hook).
- **UI & Integration**: Dedicated `Puzzles` main menu entry, dark-fantasy `Tactical Archive` dashboard (12 categories, 5 difficulty bands, presets, visual mode & arena selectors, stats, recent activity), minimal in-puzzle HUD, grounded completion card, Manhwa breakthrough banner, and full Classic/Manhwa/Mobile Lite compatibility reusing existing 3D board, pieces, and materials. Main `index` bundle grew only ~1.4 KB gzipped; puzzle controller chunk is 11.9 KB gzipped lazy-loaded on demand.

Validation: `npm run build` passed, 88/88 Node tests passed (including all 19,800 puzzles validated via `chess.js`), and Edge Playwright verified desktop (1280×720) and mobile (390×844) flows with 0 eager requests, 1 lazy shard fetched on Quick Puzzle, 0 overflow, and 0 console errors. Pushed to `feature/phase-14a-puzzles`; no merge or deploy.




### 2026-12-26 | Phase 13E AR performance and voice reliability

Based on `cc0273a` on `fix/phase-13e-ar-voice-performance`. Auto remains the default. Performance uses the Low framebuffer request and lighter textured shading. No mesh reductions. With Developer Performance Overlay enabled, Save stats exports up to 1,800 sampling windows to `wizard-ar.csv` without speech or transcripts. Empty GPU cells mean timing was unavailable. Pose read time excludes camera compositing. Heap drops and sustained frame degradation are clues, not direct GC or temperature measurements.

- Removed approximate move substitution and guessed choices. Keep clarification for genuine legal ambiguity. Reject weak, stale and incomplete input, preserve speech across pauses, flush the tail and collect internal Kaldi segments until the worklet endpoint. Kept the offline Vosk engine.
- With a 10-second stationary test signal at 16 kHz, worklet transfers fell from 78 to 10 chunks (638,976 to 72,704 bytes). Silence stayed at zero. The old gate kept streaming noise and could miss quiet speech. The worker no longer sends per-chunk partial results.
- Browser replay through the bundled Indian English model used 12 synthetic spoken commands and 2 negative controls. First-pass success stayed at 6/12. With one repeat, success rose from 7/12 to 9/12. Unnecessary choices fell from 2 to 0. No incorrect executions. Median time from the end of speech to a first-pass move increased from 796 to 1,042 ms. Paused “knight … C three”, “knight to F six” and “knight takes E five” still failed after a repeat. Human speech remains unverified.
- Chromium with mocked WebXR and SwiftShader at 390×700 recorded median full-board frame intervals of 365.5 ms on baseline Auto and 299.3 ms on Performance (30 draws, 132,405 triangles in both). Submission medians were 2.6 and 2.0 ms. Software timings varied widely even for empty frames. These runs cannot identify the limiting subsystem on a Redmi or establish a mobile FPS gain.
- TypeScript and Vite production build passed. All 96 Node tests passed, including 351 transcript cases, 1,538 notation round trips and validation of 19,800 puzzles. Checked the AR controls across portrait and landscape sizes and downloaded a CSV in Chromium. In a mocked XR match the game recognized e4, Stockfish at 600 replied g6, and listening resumed.

**Redmi 11T verification still required.** Run `npm run dev`, forward the port with `adb reverse tcp:5173 tcp:5173`, then open `http://localhost:5173` in Chrome. Enable Developer Performance Overlay in Settings. For the development-only isolation runs use an untimed local match with `?arProbe=camera` and then `?arProbe=board`. Place the board before sampling. Use the plain URL for gameplay.

Compare normal 3D with voice off and on. Run matched AR sessions on Auto and Performance for at least 15 minutes each, with the same lighting, board size, position and engine settings. Use On-device voice. Record the times of mic-off, silent listening, spoken commands, captures and Stockfish replies. Try soft speech, normal pauses, explicit sources, promotion and a genuinely ambiguous move. Tap Save stats before Exit AR in each run. Compare FPS and p95 frame times by workload and between the first and last minutes. Check for sustained 30+ FPS, under 10% voice cost, zero wrong moves, correct clarifications and uninterrupted touch and mic recovery.

### 2026-12-25 | Phase 13C mobile and WebXR

Based on Phase 13D 4543995. Sync the piece batches from Three's existing matrix traversal. Limit idle touch shadows to eight updates per second while leaving motion, dragging and dirty refreshes live. Reuse bloom's first vertical target for brightness and remove filter depth buffers. No change to render scale or scene depth.

XR borrows the suspended arena batches at matching startup LOD, returning them before an independent LOD switch or session teardown. Release desktop HDR and shadow targets during XR. Cancel the hit-test source after placement, restart on reset, and use TablePlay's existing game-over gate for voice.

Chromium 133 SwiftShader, synthetic poses. Low initial XR board stayed at 30 calls / 132,405 triangles. Renderer geometry/texture counts fell from 79/119 to 61/83 and returned to 58/82 after each of two exits following a capture. A separate Manhwa round trip restored all 24 batches, HDR and shadows. Injected browser speech, touch, repositioning and lock/reset exercised. A 60 Hz simulation over 3,600 idle ticks requested 900 → 450 shadow passes, then 60/60 while dragging. Median CPU update time across warmed 180-frame blocks (no GPU submission) was 0.481 → 0.404 ms. At 390×844, Classic and Manhwa fixed-pose comparisons each differed at one pixel. Build and 84 Node tests passed. Physical mobile, XR compositing, sustained thermals and Iris Xe remain unmeasured.

All four arenas loaded at 390×844, 820×720, 1280×720 or 1440×900. Classic and Manhwa captures completed. The bundled Vosk model passed its synthetic stream check. At 1080p High 85% (1632×918, L0), the bloom pyramid lost one 374,544-pixel RGBA16F target and 11 depth attachments, with unchanged draw and triangle counts. SwiftShader GPU queries varied substantially. At 320×480 with bloom, the eight warmed frame medians went from 652 to 425 ms Classic and 793 to 597 ms Manhwa. Six desktop High samples during overlapping browser checks went from 9.41 to 10.29 seconds median. These timings do not establish hardware FPS gains.

With mock XR and browser speech enabled, the first 16 intervals averaged 2.13 → 1.83 FPS. Repeating at 320×480 for 50 frames (10 warm-up) yielded 2.60 → 2.79 FPS, median submission intervals 376 → 352 ms and median software GPU query times 465 → 625 ms. Game-over checks dropped from 100 to zero across the 50 unchanged frames. Timing results are mixed. Verify on-device with both voice states.
### 2026-12-26 | Phase 14C persistent AR puzzle training

Started from Phase 13E `b581f78`, descended from `cc0273a` (Phase 14A and 19,800 puzzles). The separate master line had five subsequent puzzle-only changes and a different dataset count; this feature intentionally retains the combined 13E/14A checkpoint. Master and Cloudflare are untouched.

- The Tactical Archive enters XR through the existing placement and permission flow. A single PuzzleSession coordinates legal touch/voice attempts, scripted replies, hints, retry, skip, solution review, rating/streak persistence and lazy alternatives. One next record is prefetched only after completion; the existing pack LRU remains bounded. Board position/scale/lock remain in place; a side change adds 180° to the current yaw. Voice commands and navigation use the existing Phase 13E provider, position fencing and conservative confidence checks.
- Reconcile reusable rigs by square/type, reset animation attachments, retain detached proxies and reuse existing instanced GPU batches. Only changed instance matrices are uploaded. Manhwa has AR-specific lightweight colored materials and named combat feedback; the Performance preset uses Phong-compatible shader lighting terms rather than desktop portrait cut-ins.
- Local Node validation covered the 19,800-puzzle corpus, 351 voice transcript cases, 1,538 SAN/LAN round trips, 100 consecutive session transitions, exactly-once progression, stale speech/fetch/evaluation fencing and special moves. Real GLB stress: 240 transitions, 48 retained rigs across the two passes, median 0.326 ms, p95 2.585 ms, max 7.181 ms (CPU board reconciliation only). TypeScript and Vite build passed. The unchanged audio presence test was checked directly against the remote tree (all 28 required files present, both obsolete files absent), since the local validation checkout did not include the complete audio library.
- Mock WebXR in Chromium/SwiftShader at 390×700, actual GLBs: 224 board transitions, median 0.4 ms and p95 3.8 ms, max 14.8 ms, unchanged root and batch identities, 32 retained rigs at the end of both passes; geometry/texture counts stabilized at 153/10 after warm-up. Post-GC JS heap after each pass was 21.739/21.738 MB. This excludes native/GPU memory. Mock browser speech completed a two-move puzzle and navigated to the next puzzle with placement locked; Classic and Manhwa sessions exited cleanly without browser errors.
- Same sparse starting FEN and Performance preset, separate software XR runs: Phase 13E normal board 73 draws / 37,394 triangles; Phase 14C puzzle 77 / 37,650 (four highlight draws). Phase 13E mean FPS / 1% low were 23.3/3.1 with mic off and 40.0/14.0 with mocked listening. Phase 14C puzzle samples were 8.6/1.5 and 30.2/8.3, respectively; the initial mic-off sample overlapped local tests and software/shader warm-up. Later Phase 14C normal AR recorded 31.5/8.5 and 43.9/12.6. These short, highly variable software samples do not demonstrate physical FPS parity or quantify Vosk cost. No hardware or real spoken-audio results claimed.

Physical acceptance: on Redmi 11T use the existing local HTTPS/ADB workflow, open Tactical Archive, choose category/difficulty and Play in AR, select Performance and On-device voice, place and lock once. Turn on Developer Performance Overlay beforehand. Solve or skip 100 puzzles, retry and reveal a solution, test both sides, promotions, captures and the five navigation commands. Compare saved CSVs with equivalent normal AR under the same board scale, preset, mic state and lighting. Run 15+ minutes to assess thermals. Verify placement, touch response, microphone recovery, rating persistence and sustained FPS before merging.

Additional validation: the actual Tactical Archive controller selected a beginner checkmate, opened the mocked XR session as Black, placed and locked the board, displayed a hint, retried and skipped without losing the lock, recorded exactly one attempt, and returned to the live dashboard with no browser errors. A warmed, sequential mock-XR comparison (7-second samples, no concurrent regression jobs) gave Phase 13E normal 20.9 FPS / 7.2 1% low off, 25.5 / 8.9 mock listening; Phase 14C puzzle 30.0 / 13.9 off, 10.9 / 2.1 mock listening. CPU render-submission medians were 1.4/1.3 ms and 1.4/2.0 ms, respectively. Draw/triangle counts were unchanged from the earlier comparison. The reversal across runs underscores unstable software-renderer timing; the voice-on target and sustained mobile FPS remain unverified.

Final full local regression rerun: 104/104 tests passed (the separate audio presence check was verified against the repository tree as described above).

### 2026-12-26 | Phase 15A environment checkpoint

Verified origin/feature/phase-14c-ar-puzzles at 9f34690 includes Phase 13E b581f78. Kept its intentional puzzle baseline and created perf/phase-15a-dynamic-environment. The production build passed. Profiled all four rooms in Edge on Iris Xe at 1920×1080, High, 85% scale. Legacy submitted all 21,588 guardian triangles and 33,228 ashlar triangles in both initial and wide views. Hall B submitted 28,754 armillary triangles in the wide view. The original idle shadow schedule refreshed every fourth frame. Added a matched preview probe with GPU queries, CPU callback timing and draw attribution. Browser listening uses a mock recognizer.

### 2026-12-26 | Phase 15A regular arena rendering

- Extended the existing static instance culler to Legacy and the color-matched lantern billboards. Kept camera-facing clocks and light-space shadow casters independent. Padded motion bounds gate hidden meridian work. Zero-alpha shafts and motes clip before rasterization.
- Physical projected diameter and hysteresis select shared procedural lantern rings and satellite spheres. Kept authored meshes, gold trims, baked light fields and the two near-court fills. The existing Auto window now budgets ambient motion, optional Auto dust density and idle shadow refresh before global scaling. Dirty frames, moves and combat still refresh shadows immediately.
- A/B/C hand off three common stone maps and release them with the last owner. Static construction lists are discarded after batching. GPU timing is nonblocking with a single pending query, released on suspension and replaced on context recovery.
- Edge on Intel Iris Xe at 1920×1080 High, 85% scale, across 40 samples per build, averaged 54.14 → 55.03 FPS. CPU callback 6.36 → 5.74 ms, sampled GPU 15.47 → 14.82 ms, rendered triangles 503,207 → 456,411 and draws 90.96 → 85.24 per frame. Captures averaged 49.84 → 48.19 FPS, including an outlier in Classic Legacy. No claim of a sustained 60 FPS lock.

Validation for a2b0ad6 passed the production build and 110 Node tests. Edge checks covered all four rooms and viewports, mouse and touch camera controls, drag and undo, both styles, all graphics tiers, six showcases, manual Auto overrides, overlay visibility, repeated arena swaps, context recovery and mock-XR returns. The timing-sensitive Manhwa introduction check passed in isolation after concurrent test runs missed its sampling window. The Legacy capture stall did not recur across four alternating repeats per build. See [Phase 15A measurements](docs/phase-15a.md) and [raw samples](docs/phase-15a.csv) for the results, mobile simulation and limitations. No physical mobile, real microphone or thermal results. No master merge or deployment.

## 2026-12-26 · Phase 15A.1 rendering refinement

Isolated `perf/phase-15a-rendering-refinement` at `e45965c` with checkpoint `26dc961`. No merge or deployment.

- `f1d3e9a` selects shared architecture detail by projected size and visibility in all four arenas. Rejected a more aggressive screen-edge reduction after it delayed arch restoration.
- `bd29889` reuses Phase 13 board levels, keeps whole-board swaps out of combat and selects resident close geometry for eligible capture participants.
- `b6df6b2` filters specular variation and high-contrast edges in the existing High output path. The Royal camera crop showed fewer large luma changes, with slight softening.
- The production build and 116 Node tests passed. High replay arena triangles fell from 52,112 to 45,487. The fixed High board averaged 32,749 arena triangles and 88 calls. Tracked High heap increased, and mobile total submissions changed little. No Iris Xe timing claim. See [measurements and limitations](docs/phase-15a1.md) and [the paired benchmark](scripts/phase15a1.py).

## 2026-12-27 · Phase 15B checkpoint

Started perf/phase-15b-ar-voice from verified 624a9fc. The baseline build passed. With synthetic WebXR poses on Edge / Iris Xe the scan submitted one ring (96 triangles) and zero arena renders but still traversed the hidden table every frame. Full opening play submitted 30 draws / 132,405 triangles versus 6 / 702 with the pieces hidden. Median GPU samples were 0.10 ms scanning and 2.77 ms playing. The desktop callback ceiling masks phone costs. No Android device was attached. Baseline offline replay also rejected high-confidence complete commands when generated background noise extended the estimated speech span. Preserve destination safeguards while investigating.

### Phase 15B · Offline speech and live move safety

A 35-clip opening replay exposed overly long noise margins in the speech coverage check. Bound the margin adjustment around strong speech without removing onset or trailing audio. Retain the longer pause for brief sounds, defer silent blocks, flush the final active block earlier and reuse the WASM input allocation. Preserve compatible prefixes across browser alternatives and offline endpoints, ask for actual source squares, and require an explicit live destination. Typed pawn shorthand remains available.

One development replay auto-played d3 for b3 at 0.787 file confidence. Bare-square speech now requires at least 0.90 when the decoder supplies that score. The next two first-pass synthetic runs scored 28/30 opening and 19/30 holdout with no wrong execution or unnecessary clarification across 60 commands and 10 controls. This misses the 95% target. Production build, bundled Vosk load and release, browser voice checks across six viewport sizes and the focused 50-test suite passed. Real microphones remain unverified.

### Phase 15B · Tabletop rendering and diagnostics

Isolated reticle rendering and parked empty VFX batches with the flash light retained. Queue parallel shader compilation after a stable hit where available. Preparing the detached instanced variants too restored the first move from 50.3 to 60 FPS in the desktop probe, at the cost of more work during initial scanning. Skip fully offscreen idle boards. High uses the original three detail levels by estimated nearest projected size, reducing wide-view submissions from 292,058 to 132,405 triangles after settling. This can retain additional GPU resources. Low already used L2. No GLB edits, L3, shadow or resolution cuts. Regular AR now respects Manhwa selection. Added guarded session rate negotiation and opt-in CSV fields for reported Hz, supported modes, shader programs and foveation.

Production build passed with the existing bundle warning. All 120 Node tests passed, with 31 AR and geometry tests repeated after the final shader adjustment. Browser checks covered normal play, drag, touch, voice, Classic and Manhwa, local and 20 plies of Stockfish, puzzle play, offscreen return, CSV export, tracking, special moves, context restoration and ten repeated exits. Post-exit GPU resource counts stabilized. No physical 35 FPS, thermal or real-speaker result is inferred.

[Phase 15B measurements and phone procedure](docs/phase-15b.md) record the scan warm-up tradeoff, timing comparisons, speech misses, diagnostic fields and native Android decision. Final desktop samples with the generated microphone stream reached 60 FPS for placed play and the pinned puzzle. Initial scan averaged 52.5 FPS versus 59 previously. No merge or deployment.
## 2026-12-26 · Celestial Arcane UI Redesign

Branched `feat/arcane-ui-redesign` from `perf/phase-15a-rendering-refinement` (`4e451cb`). No `master` merge or deployment.

- Unified all project UIs (`src/interface.css`, `src/online.css`, `src/voice.css`, `src/ar/tabletop.css`, `src/puzzles/puzzles.css`, `index.html`) to deep midnight navy-slate surfaces, double-hairline antique-gold filigree frames with vector scrollwork corners, symmetrical star-finial `Cinzel` headers, subtle cloud etching, tactile cyan-gold pill toggles, cyan-track diamond-thumb sliders, engraved opponent/faction SVG watermarks, and luminous cyan-gold beveled primary CTAs.
- Removed `loading="lazy"` on the 4 compact arena preview WebPs so thumbnails render immediately in New Match on desktop and mobile; aligned equal-height arena cards; fixed `.rpg-nav-btn.active::after` inheriting `left: 8px`; eliminated text overlap on `New Match` / `Chamber Settings → Gameplay` watermarks; tightened Graphics tab row spacing; made `#voice-panel` opaque over collapsed HUD chrome; fixed mobile Tactical Archive close button positioning (`390×844`).
- Preserved all DOM IDs, JS/TS bindings, 3D assets, gameplay rules, and puzzle HUD constraints. Validated via `npm run build` (`2.74s`), `116/116` Node tests, and multi-viewport Edge captures (`1280×720` and `390×844`) with `0` console/page errors and `0` horizontal overflow.
- Follow-up polish: locked `#app .rpg-modal` to a consistent height (`min(680px, 88dvh)` desktop, `min(88dvh, 760px)` mobile) with pinned `.tab-panel .rpg-footer` so switching tabs never resizes the dialog (`1100.0×633.6` across all 5 Settings tabs and New Match at `1280×720`), and restored warm antique champagne-gold primary buttons and button hover/active highlights across all UIs.


## Phase 15B and Arcane UI integration

Combined Phase 15B with the Arcane UI branch through e9c2a2e, including the puzzle re-selection and showcase legality fixes. Production build, all 120 Node tests, and Edge puzzle dashboard checks at 1280×720 and 390×844 passed.
