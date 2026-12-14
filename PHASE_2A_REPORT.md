# Wizard’s Chess 3D — Phase 2A rendering report

15 December 2026 · perf/phase-2a · base 7e9cd75 · final implementation cb94efb

## Review decision

**High at 85%** is the best tested compromise on this Iris Xe configuration. The game presents at 1920×1080 and renders the 3D scene at 1632×918. The final run averaged 41.87 FPS with 22.71 ms median GPU work. At 100%, High still misses a stable 30 FPS. Keep the existing manual choices. No global resolution reduction was applied.

## Before and after

Actual headless Edge measurements on Intel Iris Xe, ANGLE Direct3D 11. The original controller was replayed from Git immediately before the last implementation run. Each pair shows original → final. The rest of the game source was unchanged.

| Mode at 1080p display | FPS | Median GPU ms | P95 frame ms | Worst ms | Draw calls | Triangles |
|---|---|---|---|---|---:|---:|
| Low | 60.00 → 60.00 | 13.02 → 12.15 | 16.8 → 16.8 | 16.9 → 17.1 | 223 → 223 | 338,860 → 338,860 |
| Medium | 34.95 → 33.64 | 23.66 → 23.41 | 33.6 → 33.8 | 50.0 → 50.0 | 365 → 365 | 668,472 → 668,472 |
| High 100% | 28.88 → 29.67 | 33.08 → 32.36 | 50.2 → 50.0 | 66.7 → 66.5 | 389 → 389 | 669,378 → 669,378 |
| High 85% | 35.30 → 41.87 | 27.37 → 22.71 | 33.6 → 33.6 | 66.5 → 50.6 | 389 → 389 | 669,378 → 669,378 |
| High 80% diagnostic | 29.51 → 43.90 | 32.67 → 21.54 | 50.0 → 33.5 | 66.9 → 33.6 | 389 → 389 | 669,378 → 669,378 |

85% gained 18.6% in average FPS, with unchanged P95. Medium missed the 45 FPS goal and its average fell 3.7% in this comparison despite similar GPU time. Native High gains are too small to distinguish confidently from run variation. This phase addressed pixel and buffer cost. It did not reduce geometry submissions. Phase 1 recorded 29 FPS, 32.8 ms GPU and 50.2 ms P95 at High.

### Method and uncertainty

The temporary in-memory esbuild harness used the game class, same 32-piece local start, default camera and DPR 1 in a 1920×1080 iframe scaled for presentation. Each code checkpoint also passed npm run build. The benchmark measured independent browser animation frame intervals after 18 settling frames. High 100% and 85% used 90 frames, Low, Medium and diagnostic 80% used 60. FPS is frames divided by elapsed seconds. P95 used sorted index floor(0.95 × count). GPU medians use available EXT_disjoint_timer_query_webgl2 queries, typically 86 of 90 or 56 of 60. No power or thermal controls. The benchmark excludes stockfish and simultaneous audio stress. The in-game telemetry reports a separate rolling half-second window.

### Checkpoints

| Revision and change | High FPS | GPU ms | P95 ms | First orbit maximum ms | 80% FPS |
|---|---:|---:|---:|---:|---:|
| Original initial run | 40.91 | 23.22 | 33.5 | 50.1 | 43.90 |
| a921fe2 timing, Auto and resolution | 33.46 | 28.78 | 36.5 | 1061.9 | 34.96 |
| c643739 shadow bands | 27.84 | 33.30 | 50.1 | 650.0 | 41.38 |
| b9da5f2 experimental smaller bloom | 30.17 | 31.31 | 50.0 | 1016.7 | 40.91 |
| 790f407 native bloom restored through 1080p | 29.35 | 32.06 | 50.1 | 666.6 | 46.15 |
| 49cdc0d shader preparation | 29.83 | 32.04 | 49.8 | 116.7 | 45.00 |
| Original replay | 28.88 | 33.08 | 50.2 | 50.1 | 29.51 |
| cb94efb Auto override persistence | 29.67 | 32.36 | 50.0 | 99.9 | 43.90 |

All rows recorded 389 calls and 669,378 triangles. First orbit covers 25 frame intervals and includes resource preparation and scheduling. The large variation between original runs makes individual checkpoint deltas unreliable. The first original run also measured 54.55 FPS Medium and 59.99 Low.

### Controlled isolation

A separate run alternated settings within one browser session in forward and reverse order. Original shadow bounds, buffer dimensions and bloom sizing were reproduced in memory on the modified build. This isolates rendering choices more closely than separate processes.

| High settings | Two FPS averages | Two GPU medians, ms | Two P95 values, ms |
|---|---|---|---|
| 2048 shadow and 960 bloom width | 32.34 / 32.53 | 29.79 / 29.53 | 33.7 / 33.9 |
| 1536 shadow and 960 bloom width | 31.77 / 33.96 | 29.98 / 28.40 | 34.0 / 33.5 |
| 1536 shadow and 720 bloom width, rejected | 30.68 / 31.58 | 31.06 / 30.33 | 49.9 / 50.0 |
| 80% with 1920-wide composer | 31.58 / 32.15 | 30.52 / 30.39 | 49.9 / 49.9 |
| 80% with 1536-wide composer | 43.90 / 42.35 | 21.70 / 22.87 | 33.5 / 33.6 |

The 80% comparison fixed shadow settings at the original values. Matching the composer reduced scene pixels by 36% and GPU time by approximately 27% across these windows. The UI offers 65%, 85% and 100%. The 80% diagnostic reproduces Phase 1.

## Changes and trade-offs

All runtime edits are in src/game/WizardChessGame.ts.

- Raw frame intervals drive FPS, P95 and Auto. Visibility transitions reset the window. The developer overlay stays optional. The 50 ms simulation clamp and chess clock behavior remain unchanged.
- Auto now starts Medium on this adapter with 1024 shadows and bloom disabled. The old startup mixed Medium with High shadows and bloom. Individual edits now survive automatic changes and reloads. Explicit preset selection clears them. Legacy Auto records lack override markers and initialize using the detected tier.
- Composer size follows physical canvas dimensions, including fractional DPR. Inactive HDR targets shrink to 1×1. Unsupported float color attachments fall back to direct rendering. No exact VRAM measurement was available.
- Dynamic PCF soft shadows remain. High picks 1280, 1536 or 2048 by drawing-buffer area. Moon bounds tightened from ±10.2 to ±8.9. At 1080p the map has 43.75% fewer texels. Disabling shadows releases the map. Small distant details or extreme camera angles may show softer shadows.
- The experimental 75% bloom size worsened P95 and was rolled back at normal resolutions. Five mip levels and two-sample HDR remain. Bloom processing is capped above a 1080p pixel area. At 2560×1440, the cap test verified a 960-wide bright buffer and 2048 shadows, 22.88 FPS, 41.63 ms GPU and 66.7 ms P95. This is a pixel budget, not a VRAM claim.
- KHR_parallel_shader_compile devices prepare the active cathedral materials, including off-camera geometry, with the correct target and lighting. Unsupported devices retain normal compilation. Programs stayed at 104 across the final orbit versus 68 on original replay. The corrected Auto path exercises an extra direct-render configuration. Warm-up can add startup cost. The first orbit improved against the intermediate build but remained worse than original. Compiler time was not isolated. Stutter remains an open issue.

## Visual review

Matched 1080p High camera presets captured from the real canvas and reduced to 960×540 JPEG for comparison. The HTML HUD is outside these captures. Breathing, flames, particles and timer text are live, so frames differ slightly. Board framing, silhouettes, architectural gold, rune visibility and character grounding appeared consistent at this review size. Fine shadow differences and extreme zoom still merit physical-device review.

| Camera | Original | Optimized |
|---|---|---|
| Home | ![Original home](docs/phase-2a/before-home.jpg) | ![Optimized home](docs/phase-2a/after-home.jpg) |
| Diagonal | ![Original diagonal](docs/phase-2a/before-angle.jpg) | ![Optimized diagonal](docs/phase-2a/after-angle.jpg) |

## Functional checks and device coverage

- Repeated production builds passed with Vite's existing large-chunk warning. Each rendering checkpoint exercised all three presets, first orbit, e2–e4, undo, and portrait resizing. Final 390×844 and 1024×768 desktop viewports retained 32 pieces and matched target widths.
- Synthetic pointer input through the actual canvas handlers rejected e2–e5 and accepted e2–e4, handing the turn to Black. The paired session also verified e4×d5 left 31 rigs, reset restored 32, and each of six attack showcases retained the starting FEN and 32 rigs. The Auto test reloaded an explicit 85% choice and verified a manual preset returned to 100%.
- No physical phones, tablets, dedicated GPUs, Safari, Firefox or Android Chrome were tested. No claim of sustained mobile FPS. No complete chess rules, audio, Stockfish or long-session memory regression suite. No changes to assets, UI, game rules, combat or animation source.
- Existing Auto tier changes and manual resolution remain. Continuous dynamic resolution was evaluated through scale experiments only. A future Auto-only experiment could drop from 100 to 85% after sustained missed frame budgets and restore it after a longer recovery window. Avoid rapid reallocations and respect manual choices. Validate with 20–30 minute cold/warm runs on iOS Safari, Android Chrome, tablets and desktop GPUs. Record rolling P95, memory pressure, context loss, touch response, orientation changes and combat spikes.
- WebGL 2 remains the production backend. A future WebGPU trial should isolate custom GLSL flames, shafts and post-processing. Three.js documents that ShaderMaterial and EffectComposer require alternative implementations. Compare equivalent TSL materials and node post-processing in a separate prototype with WebGL fallback, HTTPS and real device timing. No speedup is assumed. See [Three.js WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer) and [MDN WebGPU](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API).
- Vite still emits a static dist directory suitable for Netlify. No hosting service, dependency, external art tool or second renderer was added. No deployment was performed.

## Delivery

The original checkout's Git metadata was read-only. A separate clone was created from the original Git history with checkpoint/phase-2a-start at 7e9cd75 and perf/phase-2a for review. GitHub DNS failed. The supplied Git bundle contains the local branch and checkpoint. Master remains unchanged. Phase 2B has not started.
