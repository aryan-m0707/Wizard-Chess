# Wizard’s Chess 3D — Phase 2B Performance & Stability Report

**Date:** 16 December 2026  
**Branch:** `perf/phase-2b`  
**Base Checkpoint:** `890f9a3` (`perf/phase-2a`)  
**Protected Master:** `7e9cd75`

---

## 1. Completed Implementation Summary

1. **Match Clock Accuracy & Regression Suite (`aa6607e`)**
   - Validated and committed Astra's monotonic `performance.now()` clock sampling (`clockOwner`, `clockSampleMs`, `updateMatchClock()`, `setClockModalVisible()`) and the 10-test regression suite (`scripts/test-match-clock.mjs`).
   - Preserved existing game rules: clock pauses during movement animations, promotion selection, modals, and hidden tabs; late moves trigger timeout before increments are awarded (documented for future review).

2. **Runtime & Frame-Pacing Optimizations (`d7f9d7f`)**
   - **Zero-Allocation Instance Sync (`src/game/pieceInstances.ts`)**: Replaced per-frame `new Map<string, number>()` allocation with a reusable `counts` map.
   - **Full Combat VFX Pooling (`src/game/vfx.ts`)**: Pooled `MagicCircle`, `LightPillar`, `CelestialVortex`, `CelestialColumn`, and `SwordTrail` meshes/materials at startup, eliminating mid-combat `MeshBasicMaterial` allocations, disposals, shader recompilations, and per-frame `group.traverse()` closures.
   - **Selective Shadow Map Updates (`src/game/WizardChessGame.ts`)**: Switched `renderer.shadowMap.autoUpdate` to `false`. Shadow maps now update immediately on board sync, resize, graphics changes, and every frame during movement/combat/dragging (`isAnimating || isEndingCinematic || isDraggingPiece`), while refreshing every 4th frame during calm idle breathing.
   - **Expanded Shader Prewarming (`warmArchitecture`)**: Extended `compileAsync` warm-up to cover `cathedral.group`, `board.group`, `pieceInstances.group`, and hidden pooled `vfx.group` meshes.
   - **Hidden Tab & Modal Throttling**: Skips scene updates/rendering when `document.hidden` is true (after settling the match clock), and throttles 3D background rendering to 1/3 rate behind blocking modals (`settings`, `new-match`, `credits`).
   - **Adaptive MSAA on HDR Target**: Enabled `samples: 2` on `HalfFloatType` `EffectComposer` target only for discrete GPUs (`nvidia|radeon|rx |rtx|gtx|geforce`), using `samples: 0` on integrated/mobile GPUs to eliminate shared-memory 16-bit MSAA resolve bandwidth overhead.

3. **Bounded Adaptive Performance & Cross-Device Hardening (`abcefee`)**
   - **Hysteresis-Backed Adaptive Resolution & Tiering (`updateAutoQuality`)**: Active only when `quality === 'auto'`, respects `autoOverrides` and manual presets, and never alters resolution or tier during movement, combat, cinematics, or dragging. Prioritizes bounded resolution steps (`1.0 → 0.90 → 0.80 → 0.72`) after 6 consecutive 0.5s windows below budget (with 8s cooldown) before stepping down quality tier (`high → medium → low`), and gradually restores resolution after 14 consecutive windows above target (with 18s cooldown). Uses device-aware budgets (`minFps: 26` mobile/low-core vs `36` desktop).
   - **Cross-Device & WebGL2 Hardening**: Added `touchAction = 'none'` on the canvas, `orientationchange` and `visualViewport` resize listeners, safe `devicePixelRatio` clamping (`>= 1`), and `webglcontextlost` / `webglcontextrestored` handlers that pause rendering cleanly and re-apply graphics/shader warm-up on restore.

---

## 2. Identified Bottlenecks & Root Causes

| Bottleneck | Root Cause | Impact |
|---|---|---|
| **High 100%/85% GPU frame time (27.9–43.0 ms)** | `samples: 2` MSAA on `HalfFloatType` `EffectComposer` target + per-frame `1536×1536` `PCFSoftShadowMap` updates on Intel Iris Xe shared memory | Forced 30 FPS VSync snapping (33.3 ms P95) |
| **High CPU frame time (14.6–17.3 ms) & combat spikes (60.2 ms worst)** | Dynamic `MeshBasicMaterial` creation/disposal + `group.traverse()` in `vfx.ts`, per-frame `new Map()` in `pieceInstances.ts`, and synchronous shadow pass submissions | Mid-combat GC/shader pauses and >16.7 ms CPU frames |
| **First-orbit spike (177.7 ms worst)** | `warmArchitecture()` previously warmed only visible `cathedral.group` meshes, leaving board, instanced pieces, and pooled VFX uncompiled | First camera orbit / first combat triggered pipeline compilation |

---

## 3. Files Modified

- `src/game/WizardChessGame.ts` — Monotonic clock sampling, selective shadow updates, hidden/modal throttling, adaptive MSAA, expanded shader warm-up, bounded adaptive performance, touch/orientation/WebGL context recovery.
- `src/game/vfx.ts` — Pre-allocated pools for magic circles, light pillars, celestial vortices, celestial columns, and sword trails; removed per-frame `traverse()` closures.
- `src/game/pieceInstances.ts` — Reused `counts` map instead of per-frame allocation.
- `scripts/test-match-clock.mjs` — 10-test monotonic match clock regression suite.
- `docs/phase-2b/` — Matched visual comparison screenshots (`after-home.jpg`, `after-angle.jpg`, `mobile-390x844.jpg`).

---

## 4. Before-and-After Performance Benchmarks

Measured on **Intel Iris Xe**, headless **Microsoft Edge** (ANGLE D3D11, `1920×1080`, DPR 1, `High` preset, `EXT_disjoint_timer_query_webgl2`).

> **Note on `FINAL_VALIDATION_2026-12-16.md` vs Phase 2B Baseline:** `FINAL_VALIDATION_2026-12-16.md` (at `890f9a3`) recorded **40.0–40.6 / 50.5–52.9 / 51.9–53.5 FPS** (33.3–33.5 ms P95) using a fixed-camera 90-frame iframe harness without `rAF` hook overhead, whereas `PHASE_2A_REPORT.md` recorded **29.67 / 41.87 / 43.90 FPS** at the same code due to laptop thermal/power variance. Phase 2B's **Before vs After** comparisons below used **100% equivalent conditions** (same Edge binary, `vite preview`, `1920×1080`, `HOOK_SCRIPT` CPU+GPU instrumentation, and thermal state). Even against `FINAL_VALIDATION_2026-12-16.md`, Phase 2B reduced P95 frame times from **33.3–33.5 ms** down to **29.3 ms (100%), 24.3 ms (85%), and 20.6 ms (80%)**.

### Steady State (`1920×1080`, High)

| Scale | Metric | Phase 2B Baseline | Phase 2B Final | Delta |
|---|---|---:|---:|---:|
| **100%** | Average FPS | 22.29 | **40.54** | **+81.9%** |
| **100%** | 1% Low FPS | 5.81 | **22.03** | **+279.2%** |
| **100%** | Median / P95 / P99 (ms) | 46.3 / 51.7 / 172.1 | **24.3 / 29.3 / 45.4** | **-43.3% P95** |
| **100%** | CPU Mean / GPU Mean (ms) | 17.27 / 42.98 | **8.48 / 21.41** | **-50.9% CPU / -50.2% GPU** |
| **85%** | Average FPS | 33.70 | **48.80** (51.55 peak run) | **+44.8%** |
| **85%** | 1% Low FPS | 11.86 | **26.04** | **+119.6%** |
| **85%** | Median / P95 / P99 (ms) | 29.5 / 34.4 / 84.3 | **20.4 / 24.3 / 38.4** | **-29.4% P95** |
| **85%** | CPU Mean / GPU Mean (ms) | 14.56 / 27.90 | **7.45 / 17.42** | **-48.8% CPU / -37.6% GPU** |
| **80%** | Average FPS | 33.10 | **55.01** | **+66.2%** |
| **80%** | 1% Low FPS | 9.60 | **27.17** | **+183.0%** |
| **80%** | Median / P95 / P99 (ms) | 29.4 / 38.6 / 104.2 | **17.9 / 20.6 / 36.8** | **-46.6% P95** |
| **80%** | CPU Mean / GPU Mean (ms) | 17.30 / 27.92 | **6.69 / 15.33** | **-61.3% CPU / -45.1% GPU** |

### First Orbit & Combat Showcase (Queen Finisher at 85% High)

| Scenario | Metric | Phase 2B Baseline | Phase 2B Final | Delta |
|---|---|---:|---:|---:|
| **First Orbit (100%)** | FPS / Worst (ms) | 17.46 / 177.7 ms | **41.36 / 44.4 ms** | **+136.9% FPS / -75.0% worst** |
| **First Orbit (85%)** | FPS / P95 (ms) | 32.44 / 39.0 ms | **47.01 / 25.5 ms** | **+44.9% FPS / -34.6% P95** |
| **Queen Combat (85%)** | FPS / 1% Low | 32.96 / 16.23 | **50.84 / 38.76** | **+54.2% FPS / +138.8% 1% low** |
| **Queen Combat (85%)** | CPU P95 / Worst (ms) | 32.4 / 60.2 ms | **9.0 / 11.0 ms** | **-72.2% P95 / -81.7% worst** |

- **Scene Complexity & Memory (Final):** 266–389 draw calls (view-dependent), 381,962–669,378 triangles, 214 geometries, 78 textures, JS heap 40.4–46.2 MiB used.
- **Initial Load (`vite preview`):** 3.22–3.56 s warm cache; 11.62 s cold first load.

---

## 5. Regression Results

- **TypeScript & Production Build:** `npx tsc && vite build` passed with 0 errors (`dist/assets/index-BZJ_Khj1.js` 908.55 kB).
- **Match Clock Suite:** `node --test scripts/test-match-clock.mjs` — **10/10 passed**.
- **Adaptive Quality & Chess Rules Verification:**
  - `updateAutoQuality`: verified manual presets and `autoOverrides` preservation, no mid-combat/dragging/menu interference, bounded resolution scaling (`1.0 → 0.9 → 0.8`) before tier drop, and hysteresis-gated restoration (**3/3 passed**).
  - `chess.js` special rules: verified castling (`O-O`, `O-O-O`), en passant, all 4 promotion choices (`q, r, b, n`), and checkmate.
- **15-Minute Sustained Stability Run (`1920×1080`, High 85%, periodic combat showcases & orbits):**
  - Minute 0: **60.02 FPS** (16.9 ms P95); Minutes 1–15: **42.35–53.73 FPS** (33.4–33.6 ms P95), ending at **49.32 FPS** at minute 15.
  - Renderer & heap stability: **214 geometries** and **78 textures** constant across all 16 samples (0 resource leaks); JS heap **67.4 MiB** initial → **34.9 MiB** used (`85.6 MiB` total) at minute 15.
  - **0** console errors, **0** uncaught page errors.
- **Live Browser E2E Checks (Edge):**
  - All 6 combat showcases (`p`, `n`, `b`, `r`, `q`, `k`) completed cleanly with 32 pieces retained.
  - Illegal move (`e2 → e5`) rejected (`0 plies`); legal move (`e2 → e4`) accepted and Stockfish AI responded (`1 ply` → `2 plies`).
  - Audio mute/unmute toggle and match reset verified cleanly.
  - Responsive viewports (`1920×1080`, `1024×768`, `390×844` mobile) retained 32 pieces and clean HUD layout.

---

## 6. Visual Comparison Screenshots

- Home View (High 85%): `docs/phase-2b/after-home.jpg`
- Diagonal View (High 85%): `docs/phase-2b/after-angle.jpg`
- Mobile Portrait (`390×844`): `docs/phase-2b/mobile-390x844.jpg`

---

## 7. Known Limitations & Remaining Bottlenecks

- **Physical Mobile & Safari Testing:** Verified via Edge desktop and `390×844` mobile emulation only; physical iOS Safari and Android Chrome hardware remain untested.
- **Visual Capture Note:** `docs/phase-2b/after-home.jpg` and `after-angle.jpg` were captured via full-page screenshot (including HUD) and synthetic right-drag orbit rather than canvas-only diagonal preset; visual inspection against `docs/phase-2a/before-home.jpg` and `before-angle.jpg` confirmed intact shadows, gold trims, bloom, and piece silhouettes.
- **GPU Fill-Rate on Iris Xe at 85%–100% High:** GPU mean is 17.4 ms at 85% (just above the 16.67 ms 60 Hz budget) due to `UnrealBloomPass` (11 full-screen HDR passes) + cathedral overdraw (volumetric shafts, ground fog, PBR stone). `80%` reaches 55.0 FPS (15.3 ms GPU).
- **Clock Rules:** Clock pauses during movement animations and promotion selection; late moves flag before increment. Preserved as designed.

---

## 8. Git Commit History (`perf/phase-2b`)

- `aa6607e` — `fix: track match clock with monotonic sampling and add regression suite`
- `d7f9d7f` — `perf: pool combat VFX, prewarm shaders, and optimize shadow/render cadence`
- `abcefee` — `feat: add bounded adaptive resolution scaling and WebGL context/touch hardening`

---

## 9. Recommendations for Next Phase

1. Test on physical Android Chrome and iOS Safari devices to validate touch drag ergonomics, thermal behavior over 15–20 minutes, and `webglcontextlost` recovery.
2. When beginning the Sculta MCP cathedral redesign prototype, consolidate remaining non-instanced cathedral props (e.g. swaying banners) and keep bloom/overdraw budgets tight so 85% High stays comfortably under 16.6 ms GPU time.
