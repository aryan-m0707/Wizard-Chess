# Phase 4B · Playable environments

The game is ready for manual gameplay review on `feature/phase-4b-environment-integration`. Open [the local production preview](http://127.0.0.1:4174/). To relaunch, use `npm run build` and `npm run preview -- --host 127.0.0.1 --port 4174 --strictPort`.

## Expanded interiors · December 18

The current implementation at `2331921` adds one bay at each end of both halls. The Royal Cathedral has seven vaulted bays and the Forgotten Chamber has five. Both have a wider stepped court and longer lamp-lined approaches. Measurements use world units from the board center to the inner wall faces and from the pavement to the nominal vault crown.

| Hall | Distance to each end | Distance to each side | Vault height | Maximum gameplay zoom |
| --- | ---: | ---: | ---: | ---: |
| A | 33.4 → 51.9 | 31.3 → 42.4 | 31.0 → 45.5 | 27 → 41 |
| C | 28.4 → 48.0 | 28.4 → 38.3 | 30.7 → 43.2 | 25 → 38 |

Past 21 units, zoom gradually lowers the viewing angle. Wide landscape shots include more of the upper galleries. The overhead preset keeps its angle. The four enclosing walls stay present through the orbit while foreground architecture still clears the board. The gameplay cutaway keeps the roof out of the sightline.

| Hall | Gameplay after 1. e4 d5 | At the zoom limit |
| --- | --- | --- |
| A | [White](phase-4b/expanded/A-white.jpg) · [Black](phase-4b/expanded/A-black.jpg) · [Diagonal](phase-4b/expanded/A-angle.jpg) | [White](phase-4b/expanded/A-white-wide.jpg) · [Black](phase-4b/expanded/A-black-wide.jpg) · [Diagonal](phase-4b/expanded/A-angle-wide.jpg) · [Portrait](phase-4b/expanded/A-mobile-wide.jpg) |
| C | [White](phase-4b/expanded/C-white.jpg) · [Black](phase-4b/expanded/C-black.jpg) · [Diagonal](phase-4b/expanded/C-angle.jpg) | [White](phase-4b/expanded/C-white-wide.jpg) · [Black](phase-4b/expanded/C-black-wide.jpg) · [Diagonal](phase-4b/expanded/C-angle-wide.jpg) · [Portrait](phase-4b/expanded/C-mobile-wide.jpg) |

Edge on Intel Iris Xe at High, 1440 × 900, recorded approximately 56 FPS in A and 55 FPS in C during six-second full orbits at maximum distance. Each retained all four wall instances. The production build, prototype type check and 16 tests passed. Live checks covered mouse drag, emulated touch moves, wheel zoom and selecting the g1 knight at maximum distance. Portrait used a 390 × 844 emulated viewport. The following sections document earlier checkpoints.

## Gameplay refinement

The December 18 revision at `0a9b73a` leaves the court, clocks and statues at their original size. A’s surrounding architecture grew by 55%. C’s grew by 48%, with the vault spring lifted to the upper gallery. Both gained longer paths and perimeter inlays. The portrait lens now fits the board while leaving room to zoom within the same limits as landscape.

| Hall | Current limit | Gameplay captures |
| --- | ---: | --- |
| Royal Forbidden Cathedral | 27 | [Wide](phase-4b/refAwide.jpg) · [Portrait](phase-4b/refAmobilewide.jpg) |
| Celestial Sanctum | 49 | [Wide](phase-4b/newB.jpg) · [Diagonal](phase-4b/newBangle.jpg) |
| Forgotten Wizard’s Chamber | 25 | [Wide](phase-4b/refCwide.jpg) · [Portrait](phase-4b/refCmobilewide.jpg) |

The old cutaway removed whole Sanctum bays by camera bearing. All twelve bays and the canopy now stay assembled. The shader clears foreground surfaces along the board sightline, so an opening is still visible directly in front of the court at extreme zoom. Combat Log and its feed are gone. Fallen appears after captures and Chronicle remains available throughout.

The production High orbit in B held 309 architecture instances throughout a ten-second turn. At 1280 × 720 on Intel Iris Xe it averaged 60.0 FPS, 16.9 ms P95, 308 calls and 501,457 triangles. The opening view held 199 geometries and 37 textures, versus 196 and 37 in the earlier opening sample. A and C used 206/39 and 205/38 during wide orbits. Texture counts stayed at 39/38/37 when switching A → C → B after a capture. Five additional geometries were resident after interaction in each room. These are short checks, not a long-term leak test.

Build, prototype types and all 15 automated tests passed. Browser checks covered wheel zoom, orbit, camera cycling, desktop drags, touch moves in all halls, capture, undo and mobile drawers. Portrait checks used emulation.

## Original integration review

The remaining screenshots, limits, benchmarks and build sizes below document the December 17 baseline.

Select **Play → Environment** or **New Match → Environment** and choose a hall. Celestial Sanctum is the default for new profiles. The choice stays in the setup form until you start or replace a match. Cancelling leaves the previous hall, position and saved preference intact. The live clocks pause while the form is open.

[Environment picker](phase-4b/selection.jpg) · [Phone view](phase-4b/play-phone.jpg) · [Black view](phase-4b/black-A.jpg)

| Environment | Gameplay after 1. e4 d5 | Maximum distance |
| --- | --- | --- |
| A · Royal Forbidden Cathedral | [White](phase-4b/play-A.jpg) · [Diagonal](phase-4b/diag-A.jpg) | 19.5 × portrait scale |
| B · Celestial Sanctum | [White](phase-4b/play-B.jpg) · [Diagonal](phase-4b/diag-B.jpg) | 49 |
| C · Forgotten Wizard’s Chamber | [White](phase-4b/play-C.jpg) · [Diagonal](phase-4b/diag-C.jpg) | 17.8 × portrait scale |
| Legacy Cathedral | Original production scene and fire clocks | 21 landscape, 28.5 portrait |

The screenshots use 3+2, High and bloom. White views are zoomed out within the gameplay limits. **V** cycles through the four presets. Orbit uses a ceiling cutaway and hides near-side architecture. Preset transitions follow an arc around the board. In portrait, pedestal clocks move beyond the back rank. A near-side dial can disappear during orbit. The HUD keeps both times available. The dials and HUD consume the same monotonic match state and only repaint changed values. Unlimited matches display infinity.

## Implementation and verification

- Started from approved `1c88215`. Verified ancestry of `1e9dddd`, Phase 2A `890f9a3` and Phase 2B `47ae0f9`. Replayed the review-only changes of `11318e9` as `7d630cc`. The existing untracked recovery directory stayed untouched.
- [Shared environment modules](src/game/environments/) reuse the approved hall builders and artwork. The inspector retains its simulated timer and standalone renderer. Production uses the existing board, piece instancing, animation, VFX pools, adaptive scaling, shadow refresh, HDR pipeline and shader warm-up. The new meshes ignore raycasts. Selection still targets pieces and tiles.
- Each new room fetches seven GLBs at the selected detail level. A startup trace for B showed only its seven plus the twelve existing piece GLBs. Swaps release the previous room’s instanced buffers, models, maps, materials and dial textures. A failed model load shows a notice and opens Legacy. Failed live detail changes keep the current room.
- `npm run build` and `node_modules/.bin/tsc -p prototype/architecture` passed. `node --test scripts/test-match-clock.mjs scripts/test-environments.mjs` passed 15/15, including the original ten clock regressions. The optional [browser test](scripts/test-environment-menu.py) uses the local preview, Python Playwright and Edge.
- Real input checks covered selection, legal and illegal drops, touch moves, keyboard view switching, undo, restart, cancelling setup, persistence and clock increments. Special positions exercised castling, en passant and promotion with a paused clock. Fool’s mate ran the king defeat sequence. Timeout, rematch, all six attack previews, queen spells, idle breathing and a Stockfish reply passed. The Web Audio context ran and mute toggled. Speaker output was not independently recorded.
- Layout checks used Edge at 1440 × 900, 1280 × 720, 820 × 720, 390 × 844 and 844 × 390. All 64 projected square centers cleared the HUD in the sampled four-preset checks. Wheel zoom reached the limits. Phone and tablet checks used viewport and touch emulation on Windows. The intentional missing-model test blocked the meridian request and verified a playable Legacy match.

## Sustained gameplay

Headless Edge, Windows, Intel Iris Xe via ANGLE D3D11, WebGL2, 1280 × 720, DPR 1. Each sample followed 1.8 seconds of warm-up and ran for about 23 seconds. The same sequence included eight seconds at the opening position, e4 and d5, exd5, a queen spell showcase and a five-second camera sweep with changing distance. The browser harness sampled frame intervals and the game renderer’s submission counters. GPU means come from valid WebGL disjoint timer queries. Calls and triangles are per-frame averages including shadow refreshes and post-processing. Load time is listed separately.

The [per-phase CSV](phase-4b/gameplay.csv) breaks out idle, moves, combat and orbit. The initial matrix covered 16 runs totaling 373.64 seconds. It preceded the embedded-map cleanup fix, revised camera interpolation and final clock display changes. High at native resolution was repeated on the final build. Reduced resolution is 1088 × 612. Different runs can vary with shader caches, laptop power and background activity.

| Pass | Preset | Scale | Bloom | Hall | FPS | P95 ms | GPU ms | Calls | Triangles | Worst ms |
| --- | --- | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Final | high | 100% | On | legacy | 58.3 | 19.9 | 11.86 | 300 | 442,693 | 289.9 |
| Final | high | 100% | On | A | 59.9 | 17.1 | 10.82 | 319 | 507,896 | 38.0 |
| Final | high | 100% | On | B | 59.9 | 17.3 | 10.69 | 282 | 431,777 | 47.0 |
| Final | high | 100% | On | C | 57.8 | 22.1 | 12.07 | 316 | 476,358 | 60.6 |
| Initial | high | 100% | On | legacy | 57.5 | 19.3 | 11.67 | 299 | 440,571 | 394.6 |
| Initial | high | 100% | On | A | 58.6 | 19.8 | 12.36 | 318 | 505,898 | 41.9 |
| Initial | high | 100% | On | B | 59.6 | 17.6 | 10.86 | 282 | 431,595 | 38.8 |
| Initial | high | 100% | On | C | 60.0 | 17.1 | 11.36 | 317 | 479,872 | 28.4 |
| Initial | low | 85% | Off | C | 60.0 | 16.8 | 8.46 | 256 | 330,671 | 18.1 |
| Initial | low | 85% | Off | B | 60.0 | 16.8 | 7.74 | 221 | 304,528 | 18.5 |
| Initial | low | 85% | Off | A | 60.0 | 16.9 | 6.69 | 257 | 350,778 | 17.6 |
| Initial | low | 85% | Off | legacy | 60.0 | 16.9 | 7.36 | 200 | 290,191 | 17.5 |
| Initial | medium | 100% | Off | legacy | 58.6 | 19.6 | 11.42 | 274 | 438,719 | 72.4 |
| Initial | medium | 100% | Off | B | 60.0 | 16.9 | 9.75 | 267 | 413,667 | 18.5 |
| Initial | medium | 100% | Off | C | 59.7 | 17.0 | 10.52 | 302 | 449,418 | 37.3 |
| Initial | medium | 100% | Off | A | 58.4 | 20.3 | 10.53 | 302 | 463,012 | 43.7 |
| Initial | high | 85% | Off | A | 58.0 | 20.7 | 11.41 | 302 | 502,238 | 46.5 |
| Initial | high | 85% | Off | C | 59.6 | 17.7 | 10.84 | 303 | 480,152 | 43.2 |
| Initial | high | 85% | Off | B | 60.0 | 16.9 | 9.06 | 268 | 431,186 | 27.3 |
| Initial | high | 85% | Off | legacy | 57.8 | 20.3 | 11.03 | 285 | 440,365 | 83.0 |

The largest stutter occurred in the first Legacy combat sequence, 394.6 ms in the initial run and 289.9 ms on the final build. Legacy ran first in each fresh session. The comparison cannot separate cold-start costs from the environment. C had one 60.6 ms frame in its final run. A and B had no frames above 50 ms in the final run. These measurements describe this machine and workload only.

## Loading and resource lifetime

An independent High run cycled B → A → C → Legacy three times, with a 1.2-second settling interval after each start. These are renderer counts at the opening position. The test included an initial same-room B restart. Timings measure local match setup through release of the loading screen. They exclude initial navigation and user selection time. Other browser checks ran during this loading test.

| Room | Geometry counts | Texture counts | Shader program counts | Setup times in ms |
| --- | --- | --- | --- | --- |
| B | 196 / 194 / 194 | 37 / 37 / 37 | 56 / 63 / 63 | 38 / 589 / 762 |
| A | 204 / 204 / 204 | 39 / 39 / 39 | 54 / 61 / 61 | 770 / 629 / 731 |
| C | 203 / 203 / 203 | 38 / 38 / 38 | 54 / 61 / 61 | 551 / 937 / 757 |
| Legacy | 201 / 201 / 201 | 66 / 66 / 66 | 74 / 74 / 74 | 3170 / 1180 / 1125 |

The first run exposed 21 retained maps from seven Legacy GLBs. Explicit map disposal and ImageBitmap cleanup removed the increase. Counts stabilized by the second rotation. These counters do not measure total VRAM or JS heap. A cold transition can still take several seconds on this laptop. The loading screen covers the swap and neither clock runs during setup.

## Static build

| Output | Approved baseline | Phase 4B |
| --- | ---: | ---: |
| Files | 80 | 95 |
| Total bytes | 28,423,897 | 29,158,947 |
| Main JS bytes | 908,549 | 946,265 |
| CSS bytes | 37,809 | 41,452 |
| Additional exported GLBs | 0 | 538,068 bytes |
| Four WebP previews | 0 | 153,096 bytes |

The build grew by 735,050 bytes (2.59%). Vite reports 254.33 kB gzip for JavaScript and retains the existing chunk-size warning. The output includes eleven hashed hall GLBs and four illustrations captured from the game and showcase. No Sculta executable, authoring source, viewer, benchmark harness or development telemetry global ships. The existing optional performance overlay remains off by default. Static hosting still uses `dist`. No deployment or merge was made.

## Approval boundary

Test sustained combat, heat, touch drags and pinch gestures on physical Android, iPhone and tablet hardware and a second GPU before broader performance claims. Inspect the camera transitions, clock placement and visual balance in actual play. Phase 5 remains pending manual approval.
