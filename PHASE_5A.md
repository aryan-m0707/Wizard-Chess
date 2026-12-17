# Phase 5A lighting review

## Checkpoint and reproduction

Branch `feature/phase-5a-cinematic-atmosphere` starts at `8d0eccb`, verified against the remote Phase 4B branch. That commit documents the expanded halls at `2331921`. No pending tracked edits were present. Preserve master, the previous branches, the camera and all game assets. Stop for visual approval before merging, deploying or starting Phase 5B.

Run `npm run build` then `npm run preview -- --host 127.0.0.1 --port 4185 --strictPort`. With Edge and Python Playwright already installed, run `python scripts/phase5.py path/to/new-run`. The script retains a controller reference in the automated page only. It adds WebGL elapsed-time queries around each complete direct or composer render. Run on one GPU without concurrent graphics jobs. The first test uses a new browser profile. Local match setup times run from starting the selected match to loading-screen release, excluding initial navigation, screenshots, and the subsequent 1.1 second settle. Playwright routing disables HTTP caching. Timing varies with compilation and machine load.

- Headless Edge 159, Windows, Intel Iris Xe D3D11, DPR 1. The [before data](phase-5a/before/results.json) use the unmodified production build. 95 files, 29,159,152 bytes, main JS 948,845 bytes, 255.36 kB gzip.
- Opening images at 1280 × 720. Gameplay covers e4 d5 exd5 Qxd5 and the bishop showcase, at least 9 seconds and until animations finish. High uses bloom 0.36, Medium and Low use zero. Low renders at 85%, the others at 100%. Direct repeats High with bloom disabled. Sustained runs include the same moves and all six showcase attacks, at least 24 seconds per hall.
- Orbit covers a full turn at maximum zoom over eight seconds at 1440 × 900. Switch tests repeat A → B → C three times. Additional viewport captures at 820 × 720, 390 × 844 and 844 × 390 are desktop emulation.
- FPS is total frames divided by elapsed animation-frame time. P95, maximum interval, peak action, frames above 50 ms, average GPU time, mean submitted draws and triangles, final renderer geometry, texture and program counts are in the JSON. These counts do not measure VRAM. Opening gallery captures precede the first High run. Frame and GPU times are milliseconds.
