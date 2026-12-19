# Phase 6 interface review

[Open the local production build](http://127.0.0.1:4185/). The review branch is `feature/phase-6-ui-ux`. Baseline commit `4ce2092` records the interface before changes on the existing Phase 5B game with Phase 5C.1 preparation retained.

## Before and after

| Previous interface | Phase 6 |
| --- | --- |
| ![Original menu](before/menu.jpg) | ![Current menu](after/menu.jpg) |
| ![Original setup](before/setup.jpg) | ![Current setup](after/setup.jpg) |
| ![Original board](before/board.jpg) | ![Current board](after/board.jpg) |

The menu uses the current WebGL hall. Four static WebP previews come from the live game camera. New Match collects every choice on one screen and commits difficulty on confirmation. Local play hides AI controls. The start button stays outside the scroll area. Chronicle starts folded and opens for battle review.

## What to inspect

- Compare [graphics](after/graphics.jpg), [audio](after/audio.jpg), [camera and accessibility](after/controls.jpg) and [Attack Showcase](after/showcase.jpg). Reopen Showcase after a preview to replay the last piece with the selected faction.
- Review [checkmate victory](after/victory.jpg), [defeat](after/defeat.jpg), [draw](after/draw.jpg), [timeout](after/result.jpg) and [phone results with battle review](after/phone-review-result.jpg).
- Compare [phone menu](after/phone-menu.jpg), [setup](after/phone-setup.jpg), [graphics](after/phone-graphics.jpg), [showcase](after/phone-showcase.jpg) and [board](after/phone-board.jpg) with [landscape setup](after/landscape-setup.jpg), [landscape board](after/landscape-board.jpg) and [tablet board](after/tablet-board.jpg).

## Camera and performance

High preset, 1280 × 720, headless Microsoft Edge 159 on Intel Iris Xe via Direct3D 11. Each hall had a 1.5 second idle sample after loading. Frame times are in milliseconds. Camera elevations are world-space Y values before input, after dragging down 60 pixels and after reversing the drag.

| Hall | FPS before → after | p95 before → after | Draw calls before → after | Y start → down → up |
| --- | ---: | ---: | ---: | ---: |
| Celestial Sanctum | 60.0 → 60.0 | 16.9 → 16.8 | 280 → 279 | 10.60 → 3.85 → 10.59 |
| Royal Forbidden Cathedral | 60.0 → 60.0 | 16.9 → 16.9 | 266 → 267 | 12.19 → 4.42 → 12.18 |
| Forgotten Wizard’s Chamber | 60.0 → 60.0 | 17.3 → 17.0 | 269 → 268 | 12.19 → 4.42 → 12.18 |
| Legacy Cathedral | 60.0 → 60.0 | 17.0 → 16.9 | 294 → 294 | 10.60 → 3.85 → 10.59 |

[Baseline samples](before/benchmark.json) and [final samples](after/benchmark.json) include GPU timing and geometry counts. These short samples describe idle play on this computer. They do not establish combat frame rates or physical phone performance.

Default vertical input already worked in all four halls. The optional inversion setting persisted across reload. In portrait touch emulation the camera moved from 18.23 to 7.58 on a downward swipe and back to 18.21 on the upward swipe. With inversion enabled, a separate downward drag raised the camera.

## Validation

- TypeScript and Vite production build passed. The JavaScript bundle is 969.81 kB minified and 265.23 kB gzip. CSS is 10.00 kB gzip. Vite flags the JavaScript chunk above 500 kB. No additional runtime packages or render loops were introduced.
- All 25 Node tests passed. Browser checks covered legal and illegal drags, undo, captures, special moves, checkmate, Stockfish, zoom picking, context restoration, settings, quality presets and the performance overlay.
- Touch taps selected all four environments, including cancellation, replacement, reload and fallback on simulated asset failure. Checks covered 390 × 844, 844 × 390, 820 × 1024, 1280 × 720 and 1366 × 768. Device input and dimensions were emulated in Edge.
- All 12 production previews restored the game and clocks. Tests also covered cinematic skip, interrupted playback, king defeat, reduced effects, replay, keyboard tab changes, Escape, AI strength presets, increment selection and result actions. Result fixtures use legal chess sequences and forced clock expiry in an isolated test page.
- Phone result labels originally overlapped. The revised grid passed clipping checks and visual inspection. No sound assets, combat timing, chess rules, environment geometry or 3D assets changed.

## Reproduce

Run `npm run build` and `npm run preview -- --host 127.0.0.1 --port 4185`. In a second terminal with Python Playwright and Edge available, run the following checks separately to keep benchmarks isolated.

```powershell
node --test scripts/test-*.mjs
python scripts/phase6.py after
python scripts/test-phase6.py
python scripts/test-environment-menu.py 4185
python scripts/test-phase5.py
python scripts/test-phase5b.py phase-6/after/regression
```

Manual approval is pending. No merge or deployment was performed.
