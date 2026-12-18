# Phase 5B refinement · Manual approval

[Open the local production preview](http://127.0.0.1:4185/) · [Watch the six casts](phase-5b/refinement/review/spells.webm) · [Desktop Showcase](phase-5b/refinement/review/showcase.jpg) · [Phone Showcase](phase-5b/refinement/review/showcase-phone.jpg)

From **Attack Showcase**, select Marble or Obsidian and press **Preview**. The preview and live captures both call `presentCapture` and `PieceAnimator.executeCapture`. The recording is a silent 13.11-second, 1280 × 720 canvas capture at normal game speed. It plays King, Queen, Bishop for Marble, then repeats for Obsidian. Stills sample the production animation at fixed times in the browser.

| Spell | What to inspect | Marble | Obsidian |
|---|---|---|---|
| King · Sovereign’s Wrath | The planted stance and eight-point seal hold while the crown charges. Currents bridge the orb and blade, then a sweeping golden crescent drives the opponent back. | [Crown](phase-5b/refinement/review/kw-0.jpg) · [Cleave](phase-5b/refinement/review/kw-1.jpg) · [Impact](phase-5b/refinement/review/kw-2.jpg) | [Crown](phase-5b/refinement/review/kb-0.jpg) · [Cleave](phase-5b/refinement/review/kb-1.jpg) · [Impact](phase-5b/refinement/review/kb-2.jpg) |
| Queen · Arcane Cataclysm | The wand’s rings accelerate. Gold and violet or rose strands follow the star into a five-point detonation that lifts and twists the target. | [Wand](phase-5b/refinement/review/qw-0.jpg) · [Flight](phase-5b/refinement/review/qw-1.jpg) · [Nova](phase-5b/refinement/review/qw-2.jpg) | [Wand](phase-5b/refinement/review/qb-0.jpg) · [Flight](phase-5b/refinement/review/qb-1.jpg) · [Nova](phase-5b/refinement/review/qb-2.jpg) |
| Bishop · Celestial Retribution | The staff raises a pair of counter-rotating seals over the victim. Light descends to the top of the statue at contact, then reaches the floor 70 ms later. | [Ritual](phase-5b/refinement/review/bw-0.jpg) · [Strike](phase-5b/refinement/review/bw-1.jpg) | [Ritual](phase-5b/refinement/review/bb-0.jpg) · [Strike](phase-5b/refinement/review/bb-1.jpg) |

The Pawn, Knight and Rook retain their previous choreography, effects, sounds, contact and recovery times. The event stream also reports their existing beats. No changes to GLBs, proportions, trims, shared piece materials, breathing, board rules, clock arithmetic, drag handling or audio assets. The [original Phase 5B report](PHASE_5B.md) covers the approved physical attacks and prior measurements.

## Exploring the halls

Start a match in Hall A or C. Drag **down** on an empty part of the scene by about one quarter of the screen height. Turn horizontally to see the side arches. Zoom out slightly for a wider view down the nave. Drag up to return, or use **View** or **V** to cycle to a board preset. The match clock continues to run during free orbit.

| Hall | Downward drag | Far wall and supporting arches | Upper bays | Emulated touch |
|---|---|---|---|---|
| A · Royal Forbidden Cathedral | [Rose window and ribs](phase-5b/refinement/review/A-drag.jpg) | [Nave](phase-5b/refinement/review/A-nave.jpg) · [Aisle](phase-5b/refinement/review/A-aisle.jpg) | [Vault](phase-5b/refinement/review/A-high.jpg) | [390 × 844](phase-5b/refinement/review/A-touch.jpg) |
| C · Forgotten Wizard’s Chamber | [Upper windows](phase-5b/refinement/review/C-drag.jpg) | [Nave](phase-5b/refinement/review/C-nave.jpg) · [Aisle](phase-5b/refinement/review/C-aisle.jpg) | [Vault](phase-5b/refinement/review/C-high.jpg) | [390 × 844](phase-5b/refinement/review/C-touch.jpg) |

The previous arena setup hid every groin vault at load. The enclosed halls now render all vault batches together from low, upward views. Complete bays, crossing ribs and the arches supporting them are visible from inside. Ordinary high gameplay views retain their cutaway. The maximum elevation of the sightline is about 49° above horizontal. The target rises with the eye near the floor and the field of view widens to at least 72°. A clearance function accounts for the board and fixed lamps. The original room dimensions, preset positions and distance limits remain intact. Hall B retains its 360° environment and prior controls.

The sweep checked 96 low-angle positions per enclosed hall, including both zoom stops. It checked eye height, enclosure limits, roof visibility and return to the Black preset. This samples the camera envelope. It cannot rule out every possible occlusion by an ornament. The mouse and touch direction hook uses the installed Three.js r174 OrbitControls implementation. Recheck that hook on a Three.js upgrade.

## Animation and sound markers

All values are **milliseconds on the animation clock**, rounded for display. The examples use the Showcase lanes. Both sides use the same times. For Fast, divide by 1.75. Browser callbacks occur on the first animation frame crossing each marker. A slow or hidden tab can delay wall-clock playback. Use the events directly for synchronization.

| Piece | Anticipation | Charge | Buildup | Peak | Gesture | Release | Travel interval |
|---|---:|---:|---:|---:|---:|---:|---|
| King | 0 | 80 | 260 | 640 | 680 | 780 | Blade sweep to 960 |
| Queen | 0 | 60 | 210 | 550 | 560 | 700 | 700–1150 |
| Bishop | 0 | 80 | 230 | 720 | 740 | 860 | Vertical descent to 980 |
| Pawn | 0 | 120 | 180 | 350 | 350 | 510 | First cut at 480 |
| Knight | 0 | 40 | 240 | 300 | 470 | 510 | Mounted leap |
| Rook | 0 | 100 | 330 | 360 | 600 | 630 | Shield drive |

| Piece | Primary impact and hit reaction | Shockwave | Defeat and removal | Residual | Recovery complete |
|---|---:|---:|---:|---:|---:|
| King | 960 | 1035 | 1140 | 1170 | 1800 |
| Queen | 1150 | 1245 | 1390 | 1430 | 2253 |
| Bishop | 980 | 1055 | 1220 | 1260 | 2043 |
| Pawn | 650 | — | 830 | 860 | 1310 |
| Knight | 740 | 740 | 920 | 950 | 1280 |
| Rook | 840 | 840 | 1020 | 1050 | 1650 |

Physical charge and gesture markers denote draw, brace or windup. The Pawn’s earlier glancing blow emits `firstCut`. Only the Queen emits `travel` at launch. The King keeps his weapon. The Bishop summons a column at the target, with the source 4.20 units high in A, 4.55 in B, 3.95 in C and 3.65 in Legacy. The narrow shaft stays inside the target tile. The floor seals and shockwaves expand beyond it.

### Distance rules

Let **D** be the Euclidean distance from attacker to victim in world units, with 1.2 per square, and **L** be max(0, D − 2.4).

- Queen arrival = 700 + 260 + 34 × max(0, D − 1.2). The leading star reaches the contact point at this time. Shockwave, removal, residual and recovery follow by 95, 240, 280 and 800 + 69 × L ms respectively.
- Bishop recovery = 1740 + 69 × L. The ritual stays locked to the target regardless of distance.
- Rook gesture, release, impact and all later marks shift by 87 × L.

| Queen lane | Flight | Contact | Shockwave | Defeat | Residual | Recovered |
|---|---:|---:|---:|---:|---:|---:|
| Adjacent straight | 260 | 960 | 1055 | 1200 | 1240 | 1760 |
| b3 × c4 | 277 | 977 | 1072 | 1217 | 1257 | 1777 |
| b3 × f7 or Showcase | 450 | 1150 | 1245 | 1390 | 1430 | 2253 |
| Corner-to-corner diagonal | 623 | 1323 | 1418 | 1563 | 1603 | 2777 |

[Timing source](src/game/attackTiming.ts) · [Capture choreography](src/game/combat.ts) · [Batched spell art](src/game/spellArt.ts)

Subscribe with `const unsubscribe = animator.attackEvents.subscribe(handler)`. Each event includes `piece`, `side`, `from`, `to`, `victim` (the actual captured square), `phase`, `timeMs`, `impactMs` and `pace`. Events crossing on the same frame stay in score order. `cancelled` terminates a skipped or interrupted presentation. Stop any pending sound there. Call `unsubscribe()` at teardown. The current recordings remain in use. Custom sound design awaits visual approval. Phase 5C has not started.

## Production measurements

[Baseline · 82ff46c](phase-5b/refinement/baseline/combat.json) → [Refined · 97cc4a1](phase-5b/refinement/final/combat.json). Each run contains 97 samples from headless Edge 159 on Intel Iris Xe, D3D11, 1280 × 720, DPR 1, normal pace. High uses bloom. Low renders at 1088 × 612. Each spell row covers nine legal captures across three halls. Each interaction has equal weight. P95 is the mean of the frame-time percentiles. Worst is the longest frame, GPU comes from available timer queries, and lock measures the whole interaction. The final column counts frames over 50 ms.

| Workload | FPS | P95 ms | Worst ms | GPU ms | Draws | Triangles | Lock ms | >50 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| High spells | 59.89 → 59.51 | 16.8 → 16.9 | 33.3 → 51.3 | 11.88 → 11.76 | 386 → 385 | 740030 → 737183 | 1974 → 2021 | 0 → 1 |
| Medium spells | 46.76 → 49.55 | 33.4 | 83.4 → 83.1 | 17.73 → 16.44 | 372 → 371 | 695963 → 693833 | 1984 → 2035 | 2 → 3 |
| Low spells | 60.00 → 59.71 | 16.8 | 17.2 → 50.5 | 8.42 → 8.40 | 256 → 255 | 405778 → 403510 | 1970 → 2020 | 0 → 1 |
| All High captures | 59.95 → 59.68 | 16.9 | 33.3 → 51.3 | 11.60 → 11.53 | 387 | 741805 → 740342 | 1727 → 1751 | 0 → 1 |
| High previews | 59.45 → 59.32 | 16.8 | 50.1 → 33.5 | 8.85 → 8.66 | 123 → 124 | 154600 → 154651 | 1728 → 1749 | 1 → 0 |
| High King | 59.82 → 60.00 | 16.8 | 33.3 → 17.3 | 12.40 → 11.94 | 383 → 387 | 741931 → 742705 | 1782 → 1828 | 0 |
| High Queen | 59.85 → 59.56 | 16.9 | 33.3 → 50.0 | 11.73 → 11.11 | 389 → 384 | 728898 → 725748 | 2230 → 2279 | 0 |
| High Bishop | 60.00 → 58.98 | 16.8 → 16.9 | 17.0 → 51.3 | 11.51 → 12.21 | 386 → 384 | 749261 → 743097 | 1911 → 1957 | 0 → 1 |
| High idle | 60.00 | 16.9 → 16.8 | 17.2 → 17.5 | 9.23 → 9.15 | 302 | 540243 → 540439 | — | 0 |

The first High Bishop, Queen and King in A peaked at 17.3, 17.0 and 17.0 ms with 72 programs throughout those samples. In Hall B the Bishop had a 51.3 ms High frame and an 83.1 ms Medium frame. The new choreography adds roughly 47 ms on average to a High spell interaction. The three full High Showcase cycles all ended at 206 geometries, 37 textures and 122 programs. The subsequent four-ply sequence ended at those same counts. This is a short stability check. It cannot establish long-session performance or exclude all shader stalls.

One unrelated Low e2–e4 in Hall B recorded a **59,287.2 ms** frame gap and took **61,267.2 ms** overall. This sample is retained in the raw results. The cause is undetermined. [Three fresh repeats](phase-5b/refinement/final/repeats.json) completed in 1.24–1.30 seconds with no frame longer than 49.9 ms. Three Hall B Bishop repeats per tier peaked at 33.4 ms on High and 66.6 ms on Medium.

The two 1.3-second upward views measured 56.9 FPS in A and 57.7 FPS in C at 720p High. These are single-machine samples under varying load. Mobile checks used viewport and touch emulation on the same PC. Physical mobile performance remains unverified.

### Rendering cost

The dynamic buffer holds 1,024 quads and updates only the active portion. The six-cast reel peaked at 1,007. Glows, ribbons, arcs, fragments and seals share the existing prewarmed stroke draw. Other particles and the single short-range, non-shadow-casting point light use existing pools. Medium reduces bands, spiral density, particles and pulse strength. Low retains the main trajectories and contact marks without the light pulse. Auto follows the effective tier and holds it during attacks. Reduced Motion suppresses shake and light pulses. No extra postprocessing passes.

### Checks and reproduction

- `npm run build` and `node --test scripts/test-*.mjs` passed. All 22 tests passed. The main JS bundle is 963,942 bytes, up from 954,353. The existing Vite chunk warning remains.
- `node scripts/compare-approved.mjs` compared 60 traces with 82ff46c using synthetic articulated rigs. Each trace matched for 91 frames of transforms, active stroke vertices and colors, sound and effect calls, removal and duration. It covers both sides and speeds, three detail levels, en passant and two Rook distances. The separate browser suite exercised actual models.
- `python scripts/test-phase5.py`, `python scripts/test-phase5b.py phase-5b/refinement/review` and `python scripts/test-environment-menu.py 4185` passed on the production preview. Coverage includes all 12 previews, clock pauses, cancellation, reduced motion, Auto, drag, capture, promotion, castling, en passant, undo, Stockfish, checkmate, timeout, WebGL restoration and hall fallback. A pending camera tween is now suspended during reduced-motion spell previews.
- [Desktop](phase-5b/refinement/review/board-1440.jpg), [laptop](phase-5b/refinement/review/showcase.jpg), [tablet](phase-5b/refinement/review/board-820.jpg) and [phone](phase-5b/refinement/review/king-phone.jpg) renders were inspected. The production preview uses `npm run preview -- --host 127.0.0.1 --port 4185 --strictPort`.
- Run `python scripts/review-refinement.py` for camera stills. Add `orbit` for touch sweeps, `spells` for the reel and distance checks, or `repeat` for the Hall B retest. Run `python scripts/phase5b.py path/to/fresh-results` for the full benchmark. These scripts use Edge and Python Playwright. The 13.11-second VP8 recording decoded to 353 frames.

## Approval boundary

The private branch `codex/phase-5b-refinement` starts at 82ff46c. The scoped checkpoint is d964e29, the camera change is 9bcff0b, the spell and marker implementation is 97cc4a1, and the review gallery is 53f31de. The original Phase 5B branch and master remain at 82ff46c and 7e9cd75. No merge, deployment or Phase 5C work.
