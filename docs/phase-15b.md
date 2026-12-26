# Phase 15B · Tabletop rendering and voice

Branch `perf/phase-15b-ar-voice` starts at `624a9fc`. Checkpoint `ed33c6b` precedes implementation. Speech changes are in c836082 and rendering changes in 0513a8a. The reported Redmi 11T rates of 25–28 FPS scanning, 18–22 placed and 10–13 with voice are the player's observations. No Android device was attached. Sustained 35 FPS, thermal behavior and under 10% voice overhead on the phone remain open.

## Where the frame time goes

Edge 159 on Intel Iris Xe, production builds, synthetic single-view WebXR poses at 390 × 700, real Three.js renderer and GLBs. Auto starts from Low. The paired desktop samples below show median CPU submission time and WebGL elapsed GPU time in milliseconds. CPU excludes game updates. GPU excludes real tracking and camera composition. Frame rate is the mean over the sample, including stalls. Counts are p95. The board-only probe hides piece batches and retains animation. Small timing differences are noisy.

| Workload | FPS before → after | CPU submit | GPU | Final draws / triangles |
|---|---:|---:|---:|---:|
| Scan, including first warm-up | 59 → 52.5 | 0.3 → 0.2 | 0.10 → 0.10 | 1 / 96 |
| Board only | 60 → 60 | 0.5 → 0.4 | 0.36 → 0.36 | 6 / 702 |
| Full opening | 60 → 60 | 1.6 → 1.7 | 2.36 → 2.44 | 30 / 132,405 |
| First move | 59.3 → 60 | 1.8 → 1.7 | 1.90 → 2.52 | 33 / 132,657 |
| Classic capture | 60 → 60 | 1.7 → 1.8 | 2.49 → 2.22 | 33 / 132,559 |
| Stockfish seat, mic off | 60 → 60 | 1.4 → 1.4 | 1.53 → 2.40 | 30 / 132,405 |
| Same seat, silent mic | 60 → 60 | 1.5 → 1.4 | 2.36 → 2.38 | 30 / 132,405 |
| Same seat, E4 audio | 60 → 60 | 1.7 → 1.5 | 2.32 → 2.47 | 34 / 132,741 |
| Manhwa puzzle, mic off | 60 → 60 | 1.6 → 1.8 | 1.66 → 1.36 | 30 / 37,650 |
| Puzzle, silent mic | 60 → 60 | 1.7 → 2.7 | 1.26 → 1.59 | 30 / 37,650 |
| Puzzle, E4 audio | 60 → 60 | 1.8 → 3.1 | 1.57 → 1.43 | 30 / 37,650 |

The first stable hit queues board and instanced effect shader variants if parallel compilation is available. This moves one-time work into scanning. The average for the initial scan fell to 52.5 FPS while the second scan averaged 59.5. Without preparing the detached effect batches, the first move fell to 50.3 FPS in an intermediate build. Prewarming them restored 60 in the final sample. Refresh-rate requests were tested with mocked supported and rejected modes.

The desktop run was largely callback-limited. Steady p95 intervals were about 17 ms. Update work was typically 0.1 ms idle and 0.5–0.7 ms during movement. The offline game accepted E4 after the change, so that window also includes movement. The puzzle correctly rejected E4, then accepted a touch move and played its reply. The fixture runs Vosk against a generated MediaStream. A steady 60 Hz ceiling can hide CPU contention. The timing samples cannot establish an underlying GPU speedup or a reliable mobile overhead percentage.

* The suspended arena produced zero observed XR draws. The host already cancels its RAF and releases the shadow map and postprocessing targets. The new reticle scene removed 124 hidden root updates in the first baseline scan sample, leaving zero in the new sample. The game keeps the shared meshes, textures and scene for restoration. Only the reticle is drawn before placement. A persistent sub-30 scan warrants measuring the XR session rate, browser delivery and camera pipeline before cutting geometry.
* Stationary play parks empty effect batches, retaining the flash light to stabilize shader variants. Material changes at renderBufferDirect fell from 35 to 30 idle and 34 to 29 in the puzzle. Actual opening draws stayed at 30. Fully offscreen idle boards skip rendering and pose uploads. Attacks, lingering effects and stereo views retain conservative culling. The normal match now passes through the selected Classic or Manhwa style as puzzle training already did.
* At High, a wide view previously held 292,058 triangles. After settling it draws 132,405, down 54.7% including the board. The existing L2, L1 and L0 assets follow projected size with hysteresis and cooldown, switching only at idle boundaries. High can restore L0 at close range. The closer camera also crops pieces. Low already used L2 in the reference pose. The High test retained 93 geometries and 107 textures while displaying the alternate batches versus 69 and 71 before. This is a memory tradeoff. No L3, extra resolution cut, changed GLB, or unverified visual fidelity score.
* Ten return cycles stabilized at 84 geometries, 84 textures and 87 programs, one worker and 275 listeners after warm-up. Post-GC heap ranged from 14.23 to 14.56 MiB. Short runs cannot rule out slow growth. The browser recovered from forced context loss and re-entered XR. Developer CSV includes reported and supported Hz, foveation and program count. A session reporting below 35 Hz gets one optional request for the lowest supported 35–60 Hz mode. Unknown, fixed or rejected rates leave the session usable.

## Speech evidence

The offline replay used locally synthesized Indian English WAVs through Web Audio, AudioWorklet, Vosk WASM, the voice panel and legal move matching. No labelled human recordings were available. Opening and holdout are separate 30-command sets with five negative controls each. The holdout exposed a B/D error during development and informed the final confidence guard, so it is no longer blind.

| First attempts | Correct legal meaning before confidence checks | Correct destination, excluding castling | Correct automatic moves |
|---|---:|---:|---:|
| Opening baseline | 29/30 | 29/29 | 1/30 |
| Opening revised | 29/30 | 29/29 | 28/30 |
| Holdout revised | 24/30 | 24/29 | 19/30 |
| Revised total | 53/60 (88.3%) | 53/58 (91.4%) | 47/60 (78.3%) |

The large opening gain came from reducing false rejection. The transcript already contained most commands. Quiet margins inflated the speech duration beyond the decoded word span. Bounded compensation applies only around sustained loud speech. All pre-roll remains available, pauses replay in order, and an incomplete phrase can continue across endpoints. Live pawn captures require the entire destination. Alternative legal destinations veto execution. Genuine ambiguity asks for a source square or promotion piece, with ordinal replies still supported. Puzzle answers never enter the recognizer.

Across the two revised sets there were no wrong automatic executions or unnecessary choices, including the 10 negative controls. Thirteen positive commands did not play. Median estimated end-of-speech to move was 723 ms, p95 886 ms on successful trials. Short A, B, E and H files, dropped pieces and uncertain captures remain problematic. An earlier build accepted D3 for B3 at 0.787 file confidence. Bare squares now require at least 0.90 when reported. A high confidence score can still be wrong. Neither 95% target was met.

On seven matched opening clips in separate runs, median worklet messages fell from 15 to 13, submitted audio from 1,736 to 1,496 ms, worker decode wall time from 375 to 269 ms and endpoint-to-final from 105 to 61 ms. Worker wall time includes scheduling and excludes model preparation. The existing transferable buffers and silence gate remain. WASM now reuses an allocation large enough for the next block. A supplemental replay with padded clips passed 12/12 including seven inserted pauses of 360–970 ms. The independent text suite passed 351 labelled cases and 1,538 notation round trips. These do not measure speech accuracy.

## Reproduction and phone check

1. Build with `npm run build` and run `node scripts/preview-ar.mjs`. For USB debugging run `adb reverse tcp:4185 tcp:4185` and open `http://localhost:4185` in phone Chrome. Enable Developer Performance Overlay and choose On-device voice. No external speech service is required.
2. Compare Auto and Performance under the same lighting and board size. Run at least 15 minutes per preset. Record the scan, placed idle, mic silent, speaking, moves, captures, Stockfish turns and puzzles in both styles. Look away and return, disable the mic and play by touch, then re-enter. Test B/D and E/G, natural pauses, explicit knight sources, cancellation and underpromotion. Record expected and actual moves separately. The CSV excludes speech and transcripts.
3. Tap **Save stats** before leaving. Compare first and last minutes, CPU, GPU, p95, long tasks, audio chunks, worker time and reported XR Hz. A blank GPU value means unavailable. Pose reads exclude camera tracking and compositor work. Heap drops are indirect GC indicators. Check Android thermal status separately. Compare matched intervals using `100 × (off FPS − on FPS) / off FPS`. Look for 35+ FPS with frame times under 28.57 ms and 30+ during attacks.
4. Desktop reproduction uses Python Playwright and `CHROMIUM_PATH`. Run `python scripts/profile-ar.py` with an optional E4 WAV path, or set `AR_HIGH=1` for wide and close views. Run `scripts/test-ar-browser.py` normally and with `AR_TRANSITIONS=1`. For local labelled audio, use `python scripts/bench-voice.py DIRECTORY http://127.0.0.1:5187 --once` with a Vite dev server on that port. The script documents WAV and label layout.

**Native Android decision.** Measure the phone first. If the session exposes only 30 Hz and application work is well below budget, test a minimal native camera and tracking prototype to check the device's actual supported delivery rates. If decode time or browser scheduling dominates, compare a native offline decoder against the same recordings. Native code cannot guarantee a higher camera rate or remove GPU and thermal limits. The present evidence does not justify a full rewrite.
