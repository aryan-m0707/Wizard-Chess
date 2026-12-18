# Phase 5B final review

[Open the interactive review](phase-5b/final-pass/review.html) locally for the two spells, four halls and obstruction slider.

Built on `a8f1597`. Review branch `codex/phase-5b-final`, checkpoint `c494431`. Use [the local preview](http://127.0.0.1:4185/) and Settings → Attack Showcase. Both teams use the game’s capture path. The [silent recording](phase-5b/final-pass/review/spells.webm) shows White and Black Bishops followed by White and Black Queens at normal speed. The 1280 × 720 VP8 recording decoded to 262 frames. The stills use a stepped animation clock for exact poses.

| Hall | Roof | Side | Wide | Touch |
|---|---|---|---|---|
| Royal Forbidden Cathedral | [roof](phase-5b/final-pass/review/A-roof.jpg) | [aisle](phase-5b/final-pass/review/A-aisle.jpg) | [wide](phase-5b/final-pass/review/A-wide.jpg) | [touch](phase-5b/final-pass/review/A-touch.jpg) |
| Celestial Sanctum | [roof](phase-5b/final-pass/review/B-roof.jpg) | [aisle](phase-5b/final-pass/review/B-aisle.jpg) | [wide](phase-5b/final-pass/review/B-wide.jpg) | [touch](phase-5b/final-pass/review/B-touch.jpg) |
| Forgotten Wizard’s Chamber | [roof](phase-5b/final-pass/review/C-roof.jpg) | [aisle](phase-5b/final-pass/review/C-aisle.jpg) | [wide](phase-5b/final-pass/review/C-wide.jpg) | [touch](phase-5b/final-pass/review/C-touch.jpg) |
| Legacy Cathedral | [roof](phase-5b/final-pass/review/legacy-roof.jpg) | [aisle](phase-5b/final-pass/review/legacy-aisle.jpg) | [wide](phase-5b/final-pass/review/legacy-wide.jpg) | [touch](phase-5b/final-pass/review/legacy-touch.jpg) |

Drag down to lower the eye, continue to look up and drag up to rise. Use View to return to a board preset. The four upper pitch limits are 2.42, 2.55, 2.42 and 2.40 radians, respectively. Celestial retains its full sky. The enclosed halls keep the eye under the lower side roofs. Legacy pan has limits at the outer galleries.

[Approach](phase-5b/final-pass/review/column-0.jpg) · [Partial fade](phase-5b/final-pass/review/column-2.jpg) · [Across the board](phase-5b/final-pass/review/column-3.jpg) · [Restored](phase-5b/final-pass/review/column-6.jpg)

The old bearing test rewrote instance lists. A separate switch removed entire vaults. The production halls now keep the original transforms. Conservative frustum tests omit offscreen instances from the draw buffer. A near-eye sphere with a damped trailing volume and a tapered line of sight to the board control local coverage after the instance transform. Separate entry and exit thresholds stabilize changes in viewing direction. The opaque passes retain depth writes and use fixed screen-space dithering. Fine stippling can be visible during a partial fade. The floor remains solid. There is no extra scene render or raycast.

The Legacy nave has nine 7.2-unit vault modules and 18 side bays. The end structures moved 14.4 units away on each side, the pier rows moved from ±16.8 to ±25.2 and the crown rose from about 28 to 41 units. Only the surrounding modules changed scale. The original court, fire clocks, pieces and chess distances remain intact. An inner lining, emergency floor and instanced supports keep the court playable with missing core models.

## Spell review

| Spell | White | Black | One diagonal step | Four steps |
|---|---|---|---|---|
| Arcane Stormbolt | [Strike](phase-5b/final-pass/review/bw-2.jpg) | [Strike](phase-5b/final-pass/review/bb-2.jpg) | [b3–c4](phase-5b/final-pass/review/b-b3c4.jpg) | [b3–f7](phase-5b/final-pass/review/b-b3f7.jpg) |
| Celestial Cataclysm | [Invocation](phase-5b/final-pass/review/qw-1.jpg) · [Impact](phase-5b/final-pass/review/qw-3.jpg) | [Descent](phase-5b/final-pass/review/qb-2.jpg) · [Impact](phase-5b/final-pass/review/qb-3.jpg) | [b3–c4](phase-5b/final-pass/review/q-b3c4.jpg) | [b3–f7](phase-5b/final-pass/review/q-b3f7.jpg) |

Both Bishop exports place EffectOrigin at the crook orb on RightArm. The cast uses that shoulder, the body and the head. It follows the live orb through recoil. The Queen’s staff crystal and rings lead into the former Bishop’s celestial seals. The beam descends from 4.20, 4.55, 3.95 or 4.25 units in the four respective halls. Its front meets the captured piece at its actual height. Only that piece reacts. The two spells share the existing one-draw dynamic batch and light pool. Detail controls the number of branches, spiral segments, sparks and rune marks. Auto follows the effective tier.

## Animation events in milliseconds

[Recorded Showcase events for both sides](phase-5b/final-pass/review/events.json) · [Source](src/game/attackTiming.ts)

One step means b3–c4. Four steps means b3–f7, the same distance as b2–f6 or b7–f3 in Showcase. Values are rounded here to 0.001 ms. Runtime events retain full precision.

| Event | Bishop 1 | Bishop 4 | Queen 1 | Queen 4 |
|---|---:|---:|---:|---:|
| Anticipation | 0 | 0 | 0 | 0 |
| Charge | 80 | 80 | 60 | 60 |
| Buildup | 230 | 230 | 210 | 210 |
| Celestial invocation | — | — | 460 | 460 |
| Peak | 550 | 550 | 720 | 720 |
| Casting gesture | 560 | 560 | 740 | 740 |
| Release | 740 | 740 | 900 | 900 |
| Lightning travel begins | 740 | 740 | — | — |
| Primary impact and recoil | 840.365 | 901.459 | 1090 | 1090 |
| Secondary shockwave | 915.365 | 976.459 | 1185 | 1185 |
| Captured piece removed | 1080.365 | 1141.459 | 1330 | 1330 |
| Residual energy | 1120.365 | 1181.459 | 1370 | 1370 |
| Recovery complete | 1600.365 | 1964.246 | 1890 | 2192.788 |

Let `D = 1.2 × hypot(file change, rank change)` and `L = max(0, D − 2.4)`. The Bishop travels for `80 + 12D` ms after release. Impact is `820 + 12D` ms. Queen impact is fixed. Add 75 or 95 ms respectively for the shockwave, 240 ms for defeat, 280 ms for residual energy and `760 + 69L` or `800 + 69L` ms for full recovery. These are animation-clock times. Divide by pace for uninterrupted playback at a constant speed. Subscribers receive crossed events in order and a cancellation marker on interruption. The audio assets, playback code and cue selection remain unchanged pending approval.

## Production measurements

[Before](phase-5b/final-pass/control/results.json) · [After](phase-5b/final-pass/final/results.json)

Headless Microsoft Edge 159 on Intel Iris Xe with WebGL2 over ANGLE D3D11. These are arithmetic means of 38 matched workloads per build, grouped by workload. Each cell reads before → after. GPU time uses WebGL timer queries. The last column averages each run’s 95th-percentile frame time. FPS includes browser scheduling and display pacing. Short samples are sensitive to other activity.

| Workload | FPS | GPU ms | Draw calls | Triangles | p95 ms |
|---|---:|---:|---:|---:|---:|
| Idle | 56.47 → 55.93 | 14.91 → 13.39 | 300.3 → 277.5 | 517,920 → 428,740 | 25.07 → 28.35 |
| Orbit | 49.41 → 57.66 | 16.86 → 14.25 | 305.8 → 295.8 | 517,068 → 471,273 | 33.38 → 20.98 |
| High | 48.38 → 46.09 | 17.84 → 19.61 | 386.5 → 366.1 | 716,199 → 637,384 | 35.39 → 126.90 |
| Medium | 43.63 → 38.22 | 18.60 → 22.61 | 370.0 → 349.4 | 683,216 → 625,652 | 35.51 → 37.60 |
| Low | 60.00 → 59.00 | 9.64 → 11.80 | 244.5 → 226.0 | 385,552 → 333,042 | 16.90 → 18.90 |
| Preview | 60.00 → 59.15 | 8.27 → 8.52 | 119.5 → 116.0 | 156,532 → 96,710 | 16.83 → 16.85 |

Idle and orbit cover four High halls at a 1280 × 720 viewport. The orbit completes a turn at radius 20. Each tier row covers eight legal captures across four halls. Preview covers three consecutive Bishop and Queen pairs in Celestial on High. The preset controls internal resolution and bloom. The raw files include peak frame times, particle and effect activity and renderer resource counts. Geometry, texture and shader program counts indicate resource usage. WebGL does not report total GPU memory in bytes.

Across the 32 in-game workloads, calls averaged 326.0 → 307.0. Triangles averaged 575,615 → 511,521. Mean GPU time was 15.49 → 16.96 ms. The final four previews used 203 geometries, 37 textures and 129 programs. The combat pool size is unchanged. The expanded hall and visibility system use additional CPU-side instance bounds, with no extra render targets.

The table uses the rebuilt `a8f1597` bundle and the final build measured back-to-back on AC power. [Initial baseline](phase-5b/final-pass/before/results.json) and [first complete AC pass](phase-5b/final-pass/after/results.json) are retained for context. [An interrupted run](phase-5b/final-pass/interrupted.json) included 30 FPS battery throttling and a 920,797 ms gap. It is excluded from the table. The last shader change skips work on distant surfaces and computes the dither threshold only inside the obstruction field.

**Outlier retained.** The High Bishop capture in the Forgotten Wizard’s Chamber had a 33,842.6 ms gap between animation frames. The move completed and input returned. The cause is unresolved. [Three new repetitions](phase-5b/final-pass/repeats.json) of the same legal b3–e6 capture ran at 45.41, 46.08, 47.68 FPS. The longest repeat frame took 66.6 ms. As a sensitivity check only, substituting the middle repeat by FPS for that one interaction gives 51.62 FPS, 17.02 ms GPU time and 28.4 ms mean p95 for High combat. The table above retains the original run.

The lower geometry and draw counts were consistent. Frame timings varied with hardware load, and some interactions ran slower. These measurements apply to this machine and test session.

## Regression results

- `npm run build` passed. Vite still reports its large JavaScript chunk warning. The production entry is 968.97 kB before gzip and 264.77 kB compressed.
- `node --test scripts/test-*.mjs` passed all 25 tests. Both sides and all three effect tiers were checked on adjacent and seven-step diagonals. The four normal-speed Showcase casts peaked at 955 of 1,024 pooled quads.
- `node scripts/compare-approved.mjs` matched all 84 traces of 91 frames against `a8f1597`. This compares poses, effects, cue calls, removal and duration for King, Knight, Pawn and Rook across both sides, two speeds and three detail levels, including en passant.
- `scripts/phase5b-final.py` exercised 144 orbital positions per hall, both drag directions, pinch zoom and return to the Black preset. The enclosed halls passed high diagonal orbits, all four preset returns and the Royal column check. Replacing Legacy’s pier, floor, vault and bay responses with invalid data still allowed e2–e4. Review modes are `views`, `touch`, `bounds` and `spells`. The older `review-refinement.py` describes the previous checkpoint’s cutaways and spells.
- `test-phase5b.py`, `test-phase5.py` and `test-environment-menu.py` passed. Coverage includes all 12 Showcase buttons, board and clock restoration, skips, interrupted captures, undo, promotion, checkmate, AI response, timeout, reduced motion, Auto, hidden-tab recovery, environment changes, asset failure, picking, piece drag and WebGL context restoration. The free-orbit fixture now dispatches the normal control-start event to interrupt a restart preset before positioning the camera. The original position tolerance is unchanged.
- The review gallery passed video playback and image decoding for every selection. Layout was checked at 1366 × 800 and 390 × 844. Touch and portrait tests used Edge emulation on Windows. Physical mobile GPU and touch behavior still need device review.

The local preview uses port 4185. To restart it, use `npm run preview -- --host 127.0.0.1 --port 4185` after building. Manual approval is pending. No merge, deployment or Phase 5C work.
