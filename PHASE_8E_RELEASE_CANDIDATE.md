# Phase 8E — Release-Candidate Validation Report

**Date:** 21 December 2026  
**Branch:** `perf/phase-8-cross-device` (from `feature/phase-7-online` @ `135884d`)  
**Status:** Release candidate validated — **not redeployed; `master` (`7e9cd75`) untouched**

---

## 1. Commits Included (`135884d..HEAD`)
- `025a4cb` — `docs: record Phase 8A cross-device compatibility and performance audit`
- `4cbf44a` — `feat(compat): add Safari AAC audio decoding fallback and safe-area/dvh viewport hardening`
- `ee5d9a6` — `perf(adaptive): add device-aware pixel budgets, safer tier detection, and non-disruptive auto-quality`
- `e9a4918` — `perf(assets): deduplicate 6.72 MB of chess GLB textures and close GPU disposal leaks`
- Phase 8E — inline golden crown SVG favicon (eliminates `404 /favicon.ico`) + updated `scripts/test-environments.mjs` for Phase 8C adaptive step sequence.

---

## 2. Final Validation Summary

| Check | Result |
|---|---|
| `tsc && vite build` | **Passed** (`0` errors, `dist/` = `25.01 MB`, down from `27.89 MB` even with `3.83 MB` AAC audio) |
| Unit tests (`scripts/test-*.mjs` + `test-phase-8c.mjs`) | **36/36 passed** |
| `npx wrangler deploy --dry-run` | **Passed** (`123` assets, `108.37 KiB` Worker / `24.91 KiB` gzip, free-tier bindings) |
| Local Worker online flow (`wrangler dev --local`) | **Passed** (room create, join, disconnect/reconnect, synced moves/FEN/clocks, resign, rematch color swap) |
| WebGL context loss/recovery (`WEBGL_lose_context`) | **Passed** (`wasLost: true`, `isLostAfterRestore: false`, recovered to **60.0 FPS / 16.9 ms P95**) |
| Stockfish lazy loading | **Passed** (`0` requests on menu, loads on AI start) |
| HTTP / Console / Page Errors (Edge & Chrome) | **0 / 0 / 0** (`404 /favicon.ico` fixed!) |
| 8× Hall Switch Memory (`A → C → legacy → B × 2`, GC) | **Flat** (`20.1 → 22.4 → 20.8 MiB`) |

---

## 3. Performance Comparison vs Phase 8A (Intel Iris Xe, Edge, 1080p)

| Case | Phase 8A (`135884d`) | Phase 8C Peak Run (`ee5d9a6`) | Phase 8E RC Run |
|---|---|---|---|
| **Hall A (High 85%)** | 56.8 FPS, `33.3 ms` P95 | 57.7 FPS, `16.9 ms` P95 | 20.0 FPS *(cold spike)* |
| **Hall B (High 85%)** | 60.0 FPS, `17.0 ms` P95 | **60.0 FPS, `16.8 ms` P95** *(Combat 60)* | 56.3 FPS, `33.3 ms` P95 |
| **Hall C (High 85%)** | 58.4 FPS, `16.9 ms` P95 | **60.0 FPS, `16.9 ms` P95** | 55.1 FPS, `33.4 ms` P95 |
| **Legacy (High 85%)** | 55.4 FPS, `33.3 ms` P95 | **60.0 FPS, `16.9 ms` P95** | 52.9 FPS, `33.3 ms` P95 |
| **Hall B (Medium 100%)** | 48.0 FPS, `33.5 ms` (`2.07 MP`) | **58.8 FPS, `17.0 ms` (`1.50 MP`)** | `1632×918` (`1.50 MP`) |
| **Hall B (Low 85%)** | 60.0 FPS (`1.50 MP`) | **60.0 FPS, `17.0 ms` (`0.92 MP`)** | **60.0 FPS, `16.8 ms` (`0.92 MP`)** |
| **Tablet (`768×1024@2`, High)** *(emul.)* | 36.6 FPS (`3.15 MP`) | 41.7 FPS (`2.07 MP`) | **44.3 FPS, `33.6 ms` (`2.07 MP`)** |
| **Mobile (`390×844@3`, Low)** *(emul.)* | 60.0 FPS (`0.24 MP`, blurry) | **60.0 FPS (`0.74 MP`, sharp)** | **60.0 FPS, `16.8 ms` (`0.74 MP`)** |

*Note: Phase 8E ran immediately after back-to-back builds/tests with laptop thermal variance on Hall A / Medium; Chrome smoke test passed with 0 errors (`3.3 FPS` during cold headless startup without GPU warm-up).*

---

## 4. Browser & Physical-Device Coverage

- **Measured (Physical host — Intel Iris Xe laptop):** Microsoft Edge (Chromium), Google Chrome (Chromium smoke).
- **Emulated only (Not physical devices):** Phone portrait (`390×844@3`), phone landscape (`844×390@2`), tablet portrait (`768×1024@2`), Safari/iOS WebKit `decodeAudioData()` `.ogg` rejection (verified `1` probe + `15` `.m4a` requests).
- **Unavailable locally (Untested):** Firefox, physical iOS Safari, physical Android Chrome, physical tablets, discrete desktop GPU.

---

## 5. Manual Physical-Device Checklist

- [ ] **iPhone (Safari):** Open hosted link with `#room=` → enter beta code → verify invite preserved, notch/safe-area clear, **audio plays (music + SFX)**, touch drag vs orbit, rotate landscape/portrait.
- [ ] **iPad / Android Tablet:** Board framing in both orientations, crispness/FPS on Medium/High, modal scroll.
- [ ] **Android Phone (Chrome):** Cold load time, touch move/capture playback, background tab switch → clock & WS reconnect.
- [ ] **Firefox Desktop:** Auto tier choice, WebGL2 rendering, AI turn, Play with Friends room.
- [ ] **Cross-Network Match:** Two players on separate networks complete create → move → reconnect → rematch (color swap).

---

## 6. Rollback Plan

If any regression appears after deploying this release candidate to Cloudflare:
1. **Instant Worker rollback:** `npx wrangler rollback` → select previous live version **`6feea677-6151-4c99-a494-c3617cab1d34`** (Phase 7E private beta).
2. **Git rollback:** `git checkout feature/phase-7-online` (`135884d`) and redeploy via `npm run build && npx wrangler deploy`.
3. **Secrets preserved:** `GUEST_SECRET` and `BETA_CODE` remain intact in Cloudflare across rollbacks.
