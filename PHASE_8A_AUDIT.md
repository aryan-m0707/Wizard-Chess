# Phase 8A — Cross-Device Compatibility & Performance Audit

**Date:** 20 December 2026  
**Branch:** `perf/phase-8-cross-device` (baseline: `feature/phase-7-online` @ `135884d`)  
**Status:** Audit checkpoint complete — **no optimizations or redeploys performed**

> **Measurement Note:** All runtime FPS/frame-time/heap measurements below were captured on **Intel Iris Xe** (`ANGLE D3D11`, WebGL2, 8 cores, 32 GB RAM, `maxTex: 16384`, `maxSamples: 8`, `parallelCompile: true`, `colorBufferFloat/HalfFloat: true`) via headless **Microsoft Edge** with viewport/DPR emulation. **No physical Android, iOS, tablet, Firefox, Safari, or discrete-GPU hardware was tested.**

---

## 1. Measured Benchmarks (Intel Iris Xe, Edge, commit `135884d`)

| Hall | Preset | Scale | Viewport @ DPR | Render Target | FPS | Mean ms | P95 ms | JS Heap (MiB) | Overflow |
|---|---|---:|---|---|---:|---:|---:|---:|---|
| A | High | 0.85 | `1920×1080@1` | `1632×918` | **56.8** | 17.6 | 33.3 | 62.2 | None |
| B | High | 0.85 | `1920×1080@1` | `1632×918` | **60.0** | 16.7 | 17.0 | 112.9 | None |
| C | High | 0.85 | `1920×1080@1` | `1632×918` | **58.4** | 17.1 | 16.9 | 107.0 | None |
| Legacy | High | 0.85 | `1920×1080@1` | `1632×918` | **55.4** | 18.1 | 33.3 | 119.7 | None |
| B | Medium | 1.00 | `1920×1080@1` | `1920×1080` | **48.0** | 20.8 | 33.5 | 125.2 | None |
| B | Low | 0.85 | `1920×1080@1` | `1632×918` | **60.0** | 16.7 | 16.8 | 110.6 | None |
| B | High | 1.00 | `768×1024@2` *(emulated)* | `1536×2048` | **36.6** | 27.3 | 33.6 | 59.2 | None |
| B | Low | 0.85 | `390×844@3` *(emulated)* | `331×717` | **60.0** | 16.7 | 16.9 | 39.0 | None |
| B | Medium | 1.00 | `844×390@2` *(emulated)* | `1266×585` | **60.0** | 16.7 | 16.9 | 61.8 | None |

- **Console / Page Errors:** `0` across all 9 runs.
- **Reused Geometry/Draw Reference:** Phase 4B measured Hall B High 720p at **308 draw calls / 501,457 tris** (`199–206` geometries, `37–39` textures); Phase 2B measured Legacy Hall High 1080p at **266–389 calls / 381,962–669,378 tris** (`214` geometries, `78` textures).
- **Bundle Payload (`dist/`):** **27.89 MB** (104 files) — `.glb` **14.71 MB** (40 files), Stockfish `.wasm` **6.94 MB** (1 file), `.ogg` audio **3.10 MB** (15 files), `.jpg` **1.45 MB**, `.js` **0.96 MB**, `.hdr` **0.40 MB**, `.webp` **0.19 MB**.

---

## 2. Prioritized Bottlenecks & Compatibility Issues

| Priority | Issue | Evidence | Impact |
|---|---|---|---|
| **P0** | **Safari / iOS Audio Failure (`.ogg` only)** | All 15 files in `public/assets/audio/` are `.ogg` (`audio.ts` falls back to synthetic oscillators on decode error) | iOS/macOS Safari users waste 3.1 MB downloading undecodable audio and lose orchestral music + combat SFX |
| **P1** | **Unbounded Tablet/HiDPI Pixel Count** | `resizeRenderer()` caps DPR (`2` High / `1.5` Medium) with no total-pixel cap; `768×1024@2` renders **3.15 MP** (`36.6 FPS` even on Iris Xe); iPad Pro (`1024×1366@2`) would hit **5.6 MP** | Heavy thermal throttling, battery drain, and dropped frames on iPads and HiDPI laptops |
| **P1** | **Medium-vs-High Resolution Paradox & Mobile Blur** | Hall B `Medium 100%` (`1920×1080`, 2.07 MP) ran **48.0 FPS** vs `High 85%` (`1632×918`, 1.50 MP) at **60.0 FPS**. `Low 85%` on `390×844@3` drops to **`331×717`** (0.24 MP) | Medium underperforms High-85%; Low looks overly soft on retina phones |
| **P2** | **Auto-Quality Mid-Match Arena Rebuilds** | On halls `A`/`B`/`C`, `updateAutoQuality()` tier changes trigger `installArena(id, true)` in `applyGraphicsSettings()`, and upgrading resets `renderScale = 1.0` | Potential mid-match hitching / oscillation on borderline laptops and phones |
| **P2** | **iOS Safe-Area & `100vh` Gaps** | Zero `viewport-fit=cover` or `env(safe-area-inset-*)` in `index.html`/`src/`; `src/style.css:532,539` still use `100vh` | Dynamic address-bar clipping and notch overlap on iOS/Android |
| **P2** | **Hardware Detection Blind Spots** | `navigator.deviceMemory` is `undefined` on Safari/Firefox (defaults to `4`); Safari masks GPU as `"Apple GPU"` | Older/newer Apple and Firefox devices can be mis-tiered by `detectHardwareTier()` |
| **P3** | **Payload Weight & Uncompressed GLBs** | `dist/` is 27.89 MB (14.71 MB uncompressed `.glb`; `both` `_high` and `_opt` Sculta GLBs included in bundle) | Slower cold loads on mobile cellular networks |
| **P3** | **JS Heap Growth vs Phase 2B** | Desktop heap ranged **62–125 MiB** (vs 35–46 MiB in Phase 2B) across hall loads | Higher memory pressure risk on 3–4 GB Android / older iOS devices |
| **P3** | **Cloudflare Free-Tier Request Efficiency** | `run_worker_first: true` routes all ~50–60 static requests/load through the Worker (~1,600–2,200 cold loads/day on 100k free quota) | Fine for private beta; tighten for public launch |

---

## 3. Device Compatibility Matrix

| Class | Browser / Hardware | Status | Basis | Expected Target |
|---|---|---|---|---|
| **Mid-range Laptop** | Edge / Chrome on Intel Iris Xe (1080p) | **Measured** | 55–60 FPS (High 85%), 60 FPS (Low), 48 FPS (Medium 100%) | **50–60 FPS** @ High 85% / Med 85% |
| **High-end Desktop** | Chrome / Edge / Firefox, RTX / RX GPU | **Estimated** | Same WebGL2 path; `samples: 2` MSAA enabled on discrete GPUs | **60+ FPS** @ High 100% |
| **Low-end Laptop** | Intel UHD / old dual/quad-core, 4–8 GB RAM | **Estimated** | `detectHardwareTier()` maps to Low (no shadows/bloom, `0.85` scale) | **30–60 FPS** @ Low |
| **Android Flagship/Mid** | Chrome Android (Adreno/Mali, 6–12 GB) | **Estimated** *(390×844 & 844×390 emulated)* | Low 60 FPS emulated; needs `.m4a`/thermal checks on device | **30–45 FPS** @ Med/Low, capped MP |
| **iOS (iPhone / iPad)** | Safari / WebKit (Apple GPU, no `deviceMemory`) | **Estimated (Audio & Notch Gaps)** | `.ogg`-only audio & missing `safe-area-inset`/`100dvh` confirmed statically | **30–60 FPS** after Phase 8B–8D |
| **Firefox Desktop** | Gecko WebGL2 | **Estimated** | No `deviceMemory`; `WEBGL_debug_renderer_info` may be limited | **45–60 FPS** (safe Auto default) |
| **Multiplayer (CF Worker)** | Any HTTPS/WSS browser | **Verified (Phase 7E)** | Durable Object sync, reconnect, beta gate & invite links passed live | `< 100 ms` msg RTT; heartbeat 20s |

---

## 4. Recommended Graphics Presets & Targets

| Preset | Shadows | Bloom | Particles | Pixel Cap / Scale | Target Devices |
|---|---|---|---|---|---|
| **Low** | Off | Off | 0.38× | Max **1.0 MP**; DPR ≤ `1.5` (min `~500px` short edge on phones) | Low-end laptops, budget phones, thermal fallback |
| **Medium** | 1024px PCF | Off | 0.72× | Max **1.6 MP**; default `0.85` scale at ≥1080p | Intel Iris Xe / UHD, mid-range tablets & phones |
| **High** | 1280–2048px PCF | On (`0.36`, cap 1080p) | 1.0× | Max **2.1 MP**; default `0.85` on integrated GPUs | Discrete GPUs, Apple Silicon, Iris Xe (85%) |

---

## 5. Actionable Plan for Phase 8B–8E

- **Phase 8B — Cross-Browser Audio & Viewport Hardening:** Per official WebKit docs, `HTMLAudioElement.canPlayType()` tests the media element parser and can disagree with Web Audio `decodeAudioData()`; Ogg Vorbis has no `decodeAudioData()` support in Safari/iOS WebKit, whereas AAC (`.m4a`) is fully supported. Probes `pawn_draw.ogg` (12.6 KB) via `decodeAudioData()` once to select `.ogg` vs `.m4a` with zero duplicate bulk downloads, per-track fallback, iOS gesture unlock (`resume()` + 1-sample silent buffer + `interrupted` recovery), `viewport-fit=cover`, `env(safe-area-inset-*)`, and `100dvh` (+ `100vh` fallback).
- **Phase 8C — Pixel Caps, Preset Calibration & Auto-Quality Safety:** Enforce total pixel-area caps per tier in `resizeRenderer()`, raise `Low` mobile floor for crisp retina readability, default `Medium` at ≥1080p to `0.85` scale, and stop `updateAutoQuality()` from triggering full `installArena()` rebuilds mid-match (scale resolution / toggle particles & shadows first; defer geometry swaps to lobby/reset).
- **Phase 8D — Compression & Lazy Loading Benchmarks:** Benchmark before adopting: **KTX2/Basis** GPU texture compression, **Meshopt vs Draco** decoding speed & size, **lazy-loading Stockfish** (6.94 MB `.wasm`) and hall-specific assets, and heap retention across hall switches. Retain WebGL2 and free-tier Cloudflare hosting.
- **Phase 8E — Validation & Private Beta Redeploy:** Verify cross-browser matrix + sustained mobile-emulated run, run `npm run build` + unit/wire tests, update `docs/ONLINE.md`, and redeploy only after approval.

---

## 6. Physical Device Manual Testing Checklist

- [ ] **iPhone (Safari):** Beta gate login + `#room=` invite hash preservation; notch/home-indicator safe areas; **audio plays (music + SFX)**; touch drag vs orbit; landscape rotation; 10-min heat/battery check.
- [ ] **iPad / Android Tablet:** Full-board framing in portrait & landscape; crispness vs smoothness on Medium/High; modal scroll & dismissal.
- [ ] **Android Phone (Chrome):** Cold load time on cellular/Wi-Fi; touch drag legality & capture playback; background tab switch → clock sync & WebSocket reconnect.
- [ ] **Firefox Desktop:** Hardware tier selection, WebGL2 rendering, shadows/bloom, Stockfish AI turn, and Play with Friends invite link.
- [ ] **Cross-Network Match:** Two players on different networks (e.g., Wi-Fi vs mobile hotspot) create room, complete moves, disconnect/reconnect, and finish a rematch with color swap.
