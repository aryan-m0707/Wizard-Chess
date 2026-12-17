# Phase 5A lighting review

Open the [production game](http://127.0.0.1:4185/) or open the [local comparison viewer](phase-5a/index.html) in a browser. The viewer uses the adjacent JPEG folders. Choose a hall and view, then move the divider or switch between the two full frames. The lighting is easiest to see when zoomed out. Screenshots match cameras and settings, with small timing differences in clocks, flame motion and idle poses.

| Hall | Approved view | New view | What to inspect |
| --- | --- | --- | --- |
| Royal Forbidden Cathedral | [Aisle](phase-5a/before/A-aisle.jpg) | [Aisle](phase-5a/after/A-aisle.jpg) | The rose and lancets project their own leadwork onto stone. Dust follows the diagonal shafts. Lanterns, flame pools and shadowed footings separate the columns from the pavement. |
| Celestial Sanctum | [Gallery](phase-5a/before/B-gallery.jpg) | [Gallery](phase-5a/after/B-gallery.jpg) | Two stellar distances, changing nebulae and a cool eclipse rim with a warm highlight. The two inner meridians turn in opposite directions over roughly three and two minutes. The outer frame and all twelve bays remain in place. |
| Forgotten Wizard’s Chamber | [Aisle](phase-5a/before/C-aisle.jpg) | [Aisle](phase-5a/after/C-aisle.jpg) | Slow amethyst pulses, motes and a sweep over the raised inscriptions. [The gate](phase-5a/after/C-apse.jpg) has pools of candlelight. The mist spans radii 14–45 at y = −1.06, below and outside the playing area. |

## Rendering and settings

Each hall owns its effects. The existing frame loop advances a clamped local time, stops rendering when hidden and freezes environmental motion with Reduced Motion. The existing raycast exclusion covers the new effects. Glows share one instanced batch. The existing 512² irradiance map now also stores contact shadows in its alpha channel. Dust uses fixed point buffers. Mist uses one 64² single-channel texture. Shafts use depth-tested ribbons. These are approximations, so grazing views may reveal flatness. Existing HDR reflections, ACES exposure 1.12, soft moon shadows, bloom threshold 1.06 and default High intensity 0.36 remain in place. No additional shadow casters, full-screen passes, runtime dependencies or downloaded assets were needed.

| Preset | Rendering defaults | Local effects |
| --- | --- | --- |
| Low | 85% at DPR 1, shadows and bloom off | Baked lighting and animated cores, no shaft, mist or mote batches. The Sanctum retains its sky and rotating rings. |
| Medium | 100%, DPR capped at 1.5, 1024 shadow, bloom off | Eight shafts in A, lighter mist in C, up to 140 / 44 / 104 motes in A / B / C. |
| High | 100%, DPR capped at 2, 1280–2048 shadow by pixel count, bloom on when supported | Twelve shafts in A, denser mist in C, up to 420 / 112 / 320 motes. |

Auto uses a hardware hint at start, then half-second FPS and P95 samples. Six poor windows with an eight-second cooldown reduce scale toward 72% before dropping a tier. Fourteen strong windows with an 18-second cooldown restore scale before raising a tier. Downgrades now retain the reduced scale. Manual tiers and explicit Auto overrides are protected. The particle control changes active draw ranges. The measured device was already close to the refresh ceiling on Low. There is insufficient evidence to set new Lite or Ultra budgets.

The warm-up now checks live WebGL programs and exits on a hall or context change. This addresses a Three.js r174 polling error seen during rapid graphics switches and simulated context loss. GPU resources remain owned by the existing arena disposal path.

## Checkpoint and reproduction

Branch `feature/phase-5a-cinematic-atmosphere` starts at `8d0eccb`, verified against the remote Phase 4B branch. That commit documents the expanded halls at `2331921`. No pending tracked edits were present. Preserve master, the previous branches, the camera and all game assets. Stop for visual approval before merging, deploying or starting Phase 5B.

Run `npm run build` then `npm run preview -- --host 127.0.0.1 --port 4185 --strictPort`. With Edge and Python Playwright already installed, run `python scripts/phase5.py path/to/new-run`. The script retains a controller reference in the automated page only. It adds WebGL elapsed-time queries around each complete direct or composer render. Run on one GPU without concurrent graphics jobs. The first test uses a new browser profile. Local match setup times run from starting the selected match to loading-screen release, excluding initial navigation, screenshots, and the subsequent 1.1 second settle. Playwright routing disables HTTP caching. Timing varies with compilation and machine load.

- Headless Edge 159, Windows, Intel Iris Xe D3D11, DPR 1. The [before data](phase-5a/before/results.json) use the unmodified production build. 95 files, 29,159,152 bytes, main JS 948,845 bytes, 255.36 kB gzip.
- Opening images at 1280 × 720. Gameplay covers e4 d5 exd5 Qxd5 and the bishop showcase, at least 9 seconds and until animations finish. High uses bloom 0.36, Medium and Low use zero. Low renders at 85%, the others at 100%. Direct repeats High with bloom disabled. Sustained runs include the same moves and all six showcase attacks, at least 24 seconds per hall.
- Orbit covers a full turn at maximum zoom over eight seconds at 1440 × 900. Switch tests repeat A → B → C three times. Additional viewport captures at 820 × 720, 390 × 844 and 844 × 390 are desktop emulation.
- FPS is total frames divided by elapsed animation-frame time. P95, maximum interval, peak action, frames above 50 ms, average GPU time, mean submitted draws and triangles, final renderer geometry, texture and program counts are in the JSON. These counts do not measure VRAM. Opening gallery captures precede the first High run. Frame and GPU times are milliseconds.

## Production measurements

Each cell reads Phase 4B → Phase 5A. Full [before](phase-5a/before/results.json) and [after](phase-5a/after/results.json) data include resource counts, setup time and peak action for every row.

| Mode | Hall | FPS | P95 ms | GPU ms | Draws | Triangles | Setup ms | Max frame ms |
|---|---|---|---|---|---|---|---|---|
| high | A | 59.93 → 59.24 | 16.9 → 16.9 | 10 → 11.56 | 329 → 320 | 594245 → 594849 | 468 → 885 | 33.4 → 50.1 |
| high | B | 60 → 59.85 | 16.8 → 16.9 | 9.93 → 11.08 | 301 → 292 | 512310 → 514116 | 214 → 295 | 17.5 → 49.8 |
| high | C | 59.62 → 59.85 | 16.9 → 16.9 | 11.8 → 10.21 | 333 → 326 | 581629 → 582412 | 349 → 645 | 33.4 → 33.3 |
| medium | A | 56.96 → 58.85 | 17.4 → 16.9 | 10.98 → 10.71 | 311 → 304 | 534640 → 537381 | 544 → 457 | 66.7 → 33.7 |
| medium | B | 58.21 → 57.62 | 16.9 → 17 | 11.29 → 11.59 | 283 → 273 | 480690 → 480096 | 514 → 494 | 49.9 → 50.1 |
| medium | C | 59.3 → 59 | 16.9 → 16.9 | 10.74 → 10.55 | 317 → 309 | 533605 → 532914 | 280 → 282 | 50 → 67.4 |
| low | A | 60 → 59.38 | 16.9 → 16.8 | 6.66 → 7.14 | 228 → 217 | 337245 → 337781 | 372 → 744 | 17.3 → 98.9 |
| low | B | 60 → 59.85 | 16.9 → 16.8 | 7.81 → 11.06 | 200 → 190 | 287949 → 289222 | 532 → 896 | 17.4 → 33.4 |
| low | C | 60 → 59.69 | 16.9 → 16.8 | 5.99 → 9.34 | 232 → 223 | 324846 → 325820 | 211 → 378 | 17.7 → 66.7 |
| direct | A | 59.31 → 48.09 | 16.8 → 33.4 | 10.79 → 14.97 | 315 → 291 | 594400 → 563180 | 372 → 568 | 49.8 → 83.3 |
| direct | B | 58.61 → 50.3 | 16.9 → 33.4 | 11.44 → 13.5 | 285 → 264 | 509484 → 486473 | 269 → 412 | 49.9 → 83.3 |
| direct | C | 59.15 → 47.23 | 16.9 → 33.4 | 11.01 → 15.74 | 319 → 296 | 580063 → 548039 | 380 → 580 | 33.6 → 66.5 |
| orbit | A | 57.38 → 40.42 | 17.1 → 33.5 | 14.84 → 21.18 | 340 → 306 | 563181 → 563236 | 365 → 660 | 50 → 50.1 |
| orbit | B | 60 → 46.78 | 16.9 → 33.4 | 12.38 → 18.65 | 303 → 285 | 500144 → 500481 | 462 → 592 | 17.3 → 66.7 |
| orbit | C | 55.01 → 40.42 | 33.3 → 33.5 | 15.65 → 21.49 | 333 → 312 | 549219 → 549654 | 316 → 776 | 50.3 → 50 |
| sustain | A | 60 → 56.25 | 16.9 → 33.3 | 8.55 → 12.03 | 239 → 225 | 401633 → 385460 | 366 → 668 | 17.4 → 66.6 |
| sustain | B | 60 → 56.74 | 16.9 → 33 | 8.16 → 11.38 | 211 → 194 | 311523 → 296428 | 477 → 663 | 17.6 → 66.7 |
| sustain | C | 59.91 → 56.86 | 16.9 → 33.2 | 8.58 → 12.07 | 245 → 232 | 388138 → 374340 | 304 → 534 | 33.4 → 50.4 |

The nine High switches used the same three-hall cycle. Counts are geometries / textures / programs, taken after camera settling.

| Hall | 4B counts | 5A counts | 4B setup ms | 5A setup ms |
|---|---|---|---|---|
| A | 223 / 39 / 114 | 225 / 39 / 116 | 299, 401, 422 | 549, 442, 583 |
| B | 212 / 37 / 118 | 213 / 37 / 119 | 362, 416, 394 | 674, 605, 566 |
| C | 222 / 38 / 114 | 224 / 39 / 117 | 447, 436, 413 | 662, 633, 729 |

## Size and timing

The final static output has 95 files and 29,171,905 bytes, up 12,753 bytes (0.044%). Main JS grew to 961,598 bytes, 259.41 kB gzip (+4.05 kB gzip). Vite still warns about the large main chunk. Review screenshots and test instrumentation stay outside `dist`. The additional code covers shaders, light batching, animation, graphics controls and cancellable warm-up. Neither Sculta nor the review viewer ships.

The first High pass was within 1.2% of baseline FPS across halls, though A and B used more GPU time. Later during the same session GPU times rose across all tiers. The direct and orbit passes missed the 10% target in this comparison. Sustained High averaged 56.25–56.86 FPS with P95 near 33 ms. Median setup in nine switches rose from 413 to 605 ms. Initial page-to-ready samples were 7.60 and 9.30 seconds in instrumented sessions. These single runs cannot separate system load, shader compilation, asset decoding and the effects themselves.

### Frame spikes

The main run recorded a 98.9 ms Low frame on A during d5. [Two repeats per Low hall and two on Medium C](phase-5a/after/recheck.json) used the same move sequence with a browser long-animation-frame observer. Low averaged 59.23–59.93 FPS. A peaked at 50.0 and 33.3 ms. B still had a 66.9 ms capture frame. C Medium varied from 48.08 to 51.98 FPS with 33.4 ms P95. A long frame in the first A repeat included audio decoding. Other long frames contained animation-frame callbacks of 40–79 ms. GPU queries in the repeats peaked below 36 ms. The observer and frame intervals use different boundaries. These data show real intermittent stalls but do not establish a unique cause.

### Alternating production runs

To investigate the slowdown, I rebuilt `8d0eccb` from its Git archive and confirmed the same original Vite output name and size (`index-DGF_fbPf.js`, 948,845 bytes). [Paired measurements](phase-5a/paired.json) alternate that JS and the new production JS on identical HTML, assets, viewports and settings. Only one test page renders at a time. Each uses the same workload as above. The inactive page uses the game's hidden-page guard. Start order alternates by hall and mode. Reproduce with `python scripts/phase5-paired.py path/to/index-DGF_fbPf.js phase-5a/paired-repeat.json` against the Phase 5A preview.

| Mode | Hall | FPS, 4B → 5A | P95 ms | GPU ms | Maximum ms |
|---|---|---|---|---|---|
| Direct | A | 47.71 → 51.26 | 33.4 → 33.4 | 14.90 → 13.61 | 149.9 → 116.6 |
| Direct | B | 52.40 → 51.34 | 33.4 → 33.4 | 13.91 → 13.75 | 66.8 → 66.7 |
| Direct | C | 47.41 → 52.53 | 33.4 → 33.4 | 15.28 → 13.84 | 83.4 → 83.3 |
| Orbit | A | 43.88 → 44.04 | 33.4 → 33.4 | 20.13 → 19.66 | 50.0 → 50.1 |
| Orbit | B | 56.01 → 54.39 | 33.3 → 33.3 | 16.01 → 16.08 | 50.0 → 66.5 |
| Orbit | C | 46.53 → 44.16 | 33.5 → 33.5 | 18.51 → 19.57 | 66.8 → 50.1 |

The original bundle also slowed substantially. In this closer comparison the largest mean FPS loss was 5.1% in C’s orbit. The worst direct frames in A both occurred on d5. This supports the relative performance target on this device under the paired workload. There is still visible stutter and no guarantee of sustained 60 FPS. No machine temperature, GPU clock or other application workload was controlled.

## Regression coverage and boundaries

- Production TypeScript and Vite build, prototype type check and all 17 Node tests passed. Run `node --test scripts/test-*.mjs` and `node_modules/.bin/tsc -p prototype/architecture`.
- `python scripts/test-phase5.py` passed invalid and valid drags, click movement, capture, HUD restore, undo, camera presets, settings, diagnostics, showcase, maximum-distance selection and forced WebGL context loss and restoration. Special positions exercised castling, en passant and promotion. Fool’s mate and a live Stockfish reply passed. The maximum-distance test uses an exposed knight. At shallow views a nearer piece can intercept clicks on a pawn behind it, as picking tests pieces before tiles.
- The existing `scripts/test-environment-menu.py` passed on port 4174 with emulated touch, persistence, cancellation, Legacy and failed-asset fallback. Screenshots and interactions were checked on desktop Edge. Physical Android, iPhone, tablet, sustained heat and a second GPU remain pending.
- Review captures can be recreated with `python scripts/phase5-views.py path/to/new-run ABC` in addition to the main harness. All 39 comparison choices loaded and aligned at desktop and phone widths. The viewer requires no server or network connection.
- Checkpoints on the review branch are `027b641` baseline, `7dc036a` shared lighting, `c7dd8d4` A, `98c8cf7` B, `0d99e3c` C, `59a7e5e` shader lifetime and `2a86cf8` scaling. Manual approval remains pending. Master is untouched. No deployment or Phase 5B work.
