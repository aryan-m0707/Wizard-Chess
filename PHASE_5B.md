# Phase 5B · Combat review

**Current review** · [Phase 5B refinement, new spell reel, event timing and architectural views](PHASE_5B_REFINEMENT.md). The following report documents the earlier checkpoint.

[Local production preview](http://127.0.0.1:4185/) · [All six attacks](phase-5b/review/showcase.webm) · [Royal defeat](phase-5b/review/checkmate.webm) · [Live capture](phase-5b/review/match.jpg) · [Desktop showcase](phase-5b/review/showcase.jpg) · [Phone layout](phase-5b/review/showcase-phone.jpg)

**Waiting for manual review.** The branch `feature/phase-5b-cinematic-combat` starts at verified Phase 5A commit `3f90ae5`. No merge, deployment or Phase 5C work.

Open **Attack Showcase** from the menu or settings. Choose Marble or Obsidian. All twelve previews use the same combat code as a legal move. **Skip Cinematic**, Escape or Space finishes the presentation without changing the move. Full-board camera suppresses the push and shake. Reduced Motion also thins trails, reduces particles and removes impact lighting. The [portrait capture](phase-5b/review/king-phone.jpg) uses a 390 × 844 browser viewport.

## What to look for

| Piece | Signature |
|---|---|
| Pawn · Crosscut | Both swords pass from scabbards to hands. Staggered cuts leave separate ribbons. A glancing reaction leads into the second hit. |
| Knight · Skyfall | The steed rears and tucks its legs. A short red or cyan mace arc descends through the leap into a landing ring. |
| Rook · Fault Line | A braced shield leads a heavy charge. Jagged lines spread across the tile, followed by a low shockwave and stone chips. |
| Bishop · Sacred Bolt | The crook rises over a six-point seal. Forked light travels to the opposite seal and strikes down through it. |
| Queen · Astral Helix | The staff rings spin into a cast. Violet or rose strands spiral around a moving star and close into a shrinking seal. |
| King · Crown’s Decree | The crown and orb gather light. The greatsword falls into a gold seal. At checkmate the crown fades, the sword drops and bounces, then the king collapses. |

All 12 GLBs use rigid node transforms with no skins or embedded clips. No mesh, trim, breathing, drag, rule, environment or soundtrack edits. The authoritative move still comes from chess.js, including the distinct en passant victim square. The presentation owns a single timeline, the temporary socket transfers and the camera weight. Recovery finishes before input returns. Previews isolate the two rigs, preserve selection and clocks, then resume pending AI play.

One prewarmed indexed mesh handles ribbons, lines, glyphs and flashes. Weapon history and geometry buffers are reused. The existing pools supply fragments, sparks and dust. A single short-range light without shadows handles cast and contact in sequence. Medium reduces secondary strokes, flash intensity and particles. Low retains contact and trajectory with shorter trails and no light pulses. Auto uses the active tier and keeps the existing hold during animation.

## Performance

Each pair runs from the approved build to the final build. Each interaction has equal weight. P95 is the mean of the individual sample percentiles. Worst frame, particles and effects are maxima. GPU is the average of available GPU timer readings per sample. The last column counts frames above 50 ms across samples of unequal length. See the raw logs for each camera move and hall.

| Workload | FPS | P95 ms | Worst ms | GPU ms | Draws | Particles | Effects | >50 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| High captures | 52.67 → 59.85 | 34.2 → 16.9 | 83.5 → 33.4 | 14.62 → 12.76 | 394 → 387 | 177 → 37 | 17 → 3 | 5 → 0 |
| Medium captures | 47.77 → 58.10 | 33.4 → 20.5 | 66.7 → 83.3 | 15.00 → 13.35 | 378 → 373 | 138 → 25 | 14 → 3 | 7 → 1 |
| Low captures | 58.50 → 60.00 | 20.5 → 16.8 | 49.9 → 17.4 | 12.06 → 8.46 | 259 → 256 | 86 → 13 | 10 → 2 | 0 → 0 |
| A High | 51.16 → 60.00 | 38.8 → 16.9 | 83.5 → 17.2 | 14.62 → 11.90 | 401 → 395 | 165 → 37 | 17 → 3 | 4 → 0 |
| B High | 55.76 → 59.87 | 30.6 → 16.9 | 50.1 → 33.4 | 13.63 → 12.64 | 374 → 366 | 177 → 37 | 17 → 3 | 1 → 0 |
| C High | 51.10 → 59.66 | 33.4 → 17.0 | 50.0 → 33.4 | 15.62 → 13.74 | 407 → 401 | 164 → 37 | 17 → 3 | 0 → 0 |
| Idle High | 55.36 → 60.00 | 27.9 → 16.9 | 66.8 → 17.1 | 15.26 → 11.24 | 302 → 302 | 0 → 0 | 0 → 0 | 2 → 0 |
| Move High | 52.07 → 60.00 | 33.4 → 16.9 | 50.1 → 17.2 | 16.22 → 12.16 | 391 → 391 | 9 → 9 | 0 → 0 | 1 → 0 |
| Mate High | 56.49 → 60.00 | 33.3 → 16.9 | 34.2 → 18.1 | 12.96 → 12.39 | 364 → 364 | 48 → 35 | 2 → 2 | 0 → 0 |
| Bishop + queen High | 52.91 → 59.66 | 33.4 → 17.0 | 50.1 → 33.4 | 14.31 → 12.89 | 406 → 388 | 177 → 22 | 17 → 2 | 1 → 0 |
| 18 previews | 59.67 → 60.01 | 16.9 → 16.9 | 50.1 → 17.2 | 10.23 → 7.72 | 124 → 124 | 188 → 34 | 17 → 3 | 1 → 0 |
| Four plies | 58.98 → 60.00 | 20.9 → 16.9 | 33.7 → 17.5 | 14.61 → 12.00 | 369 → 362 | 123 → 22 | 17 → 2 | 0 → 0 |

## Input and attack timing

Normal pace with camera enabled. Timings in seconds cover the complete move through the input unlock. Contact is the authored moment for these lanes. Recovery includes moving onto the destination and returning the camera. A longer lane can extend the advance.

| Piece | Contact | Timeline | Mean before | Mean final | Final range | FPS before → final |
|---|---:|---:|---:|---:|---:|---:|
| [Pawn](phase-5b/review/p.jpg) | 0.65 | 1.31 | 2.96 | 1.35 | 1.34–1.35 | 52.42 → 60.00 |
| [Knight](phase-5b/review/n.jpg) | 0.74 | 1.28 | 1.38 | 1.31 | 1.31–1.31 | 50.46 → 59.74 |
| [Bishop](phase-5b/review/b.jpg) | 0.94 | 1.89 | 3.22 | 1.92 | 1.91–1.93 | 51.74 → 59.47 |
| [Rook](phase-5b/review/r.jpg) | 0.94 | 1.75 | 4.06 | 1.78 | 1.77–1.78 | 54.81 → 60.00 |
| [Queen](phase-5b/review/q.jpg) | 1.09 | 2.19 | 3.62 | 2.21 | 2.21–2.21 | 54.09 → 59.85 |
| [King](phase-5b/review/k.jpg) | 0.91 | 1.75 | 2.61 | 1.78 | 1.77–1.78 | 52.53 → 60.00 |

Across the 18 High captures, frame rate changed by +13.6%. Mean time to input changed from 2.97 to 1.72 seconds (-42.1%).

The High four-ply line took 8.76 → 5.79 seconds. The full High mate including the queen move and result overlay took 7.41 → 7.22 seconds. The first measured High pawn capture peaked at 50.0 → 16.9 ms. A single Hall B queen frame at Medium took 83.3 ms. No final High capture exceeded 33.4 ms.

After each of three six-piece showcase cycles, the renderer reported 206 geometries, 37 textures and 122 programs, unchanged through the subsequent move sequence. The approved run reported 215, 37 and 119. The new code uses three more shader programs overall. Stable WebGL counters over these cycles cannot rule out every long-session memory issue.

## Reproduction and limits

Build with `npm run build` and serve with `npm run preview -- --host 127.0.0.1 --port 4185 --strictPort`. Run `python scripts/phase5b.py path/to/new-results` using local Edge and Python Playwright. The harness exposes the controller only inside the automated page. To reproduce the baseline, build the approved parent separately and pass the saved main JS bundle as the second argument.

[Approved production samples](phase-5b/before/combat.json) · [Final production samples](phase-5b/final/combat.json) · [Intermediate run affected by power saving](phase-5b/after/combat.json)

Each production run contains 97 interactions in headless Edge 159 using Intel Iris Xe and Direct3D 11. Matched settings use 1280 × 720, DPR 1, normal pace, cinematic camera and preset defaults. Low renders at 1088 × 612 and High uses bloom at 0.36. Three halls per preset each cover idle, e4 and six legal captures with most pieces present. Hall B also covers Fool’s mate through the result overlay. The last 22 samples cover three High showcase cycles and e4 d5 exd5 Qxd5. GPU timings use disjoint timer queries. Peak particles include lingering debris, dust and sparks. Active effects count pooled effects, beam groups and the combined stroke batch as one when visible. The preview setup now uses legal distances for pawn and king. Gameplay capture fixtures are identical.

The intermediate run averaged 47.76 FPS for High captures. The machine began limiting the browser to about 30 FPS during Medium, including idle scenes. The final run followed reconnection to external power and the one-light change. These are single runs under varying system loads. They do not isolate the effect of the light change or establish sustained performance on other devices.

The WebM clips are silent, normal-speed canvas recordings. The screenshot pass slows playback to catch the weapon and spell poses. The recordings and benchmarks live outside the production build. Physical mobile performance and hidden-tab throttling on real devices remain pending.

## Checks and files

The production build and all checks below passed. The existing Vite chunk warning remains.

- The production build contains 95 files and 29,166,720 bytes, down from 29,171,905. Main JS changed from 961,598 to 954,353 bytes. Gzip changed from 259.41 to 259.66 kB.
- `node --test scripts/test-*.mjs` covers 17 clock and environment tests. `python scripts/test-phase5.py` covers real drag, capture, undo, preferences, picking, special moves, mate, Stockfish and WebGL restoration. `python scripts/test-environment-menu.py` targets port 4174 by default. The same checks were run against 4185 for emulated touch, persistence, cancellation and fallback.
- `python scripts/test-phase5b.py` checks all 12 choices against the original match objects and FEN. It covers early and late skips, rapid input, camera recovery, accelerated playback, a forced presentation error, en passant strike location, capture promotion with check, undo, restart, a forced Stockfish capture after preview, paused clocks, timeout, Auto, reduced effects, match changes and skipped checkmate. The page visibility flag was simulated because a headless lifecycle freeze did not reliably emit a hidden state.
- `python scripts/record-phase5b.py` regenerates the review clips and stills. The clips last 11.55 and 7.38 seconds. The gallery shows both teams across all three halls.

## Checkpoints

| Commit | Purpose |
|---|---|
| `3f90ae5` | Approved Phase 5A parent |
| `cbe1e6c` | Pre-edit checkpoint and measurement harness |
| `2eab7d3` | Baseline evidence |
| `89b2e17` | Shared combat, effects and royal ending |
| `1d7a34e` | Both showcase factions and isolated preview state |
| `78df529` | Final runtime, one impact light and strike timing |
| `e4581a4` | Recordings and review stills |
| `a090e28` | Full measurements and combat regressions |
