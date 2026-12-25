# Phase 13A | geometry and device validation

The feature branch includes its own derived assets and scripts. No pilot ZIP or model copying is required.

## Measured scope

Counts from the tracked 62d1d63 masters, both colors and the standard 32-piece position, excluding board, environment and additional passes. All original GLBs match the audited source checksums.

| Pieces | Original | Balanced | Lightweight |
| --- | ---: | ---: | ---: |
| Triangles | 291,356 | 196,827 | 131,703 |
| Vertices | 252,151 | 205,545 | 171,178 |
| Unique accessor bytes | 3,863,572 | 3,052,600 | 2,457,692 |
| 12 GLBs in bytes | 4,156,436 | 3,345,364 | 2,750,424 |

The two extra sets add 6,095,788 bytes to a built distribution. Startup fetches one level. Accessor sizes exclude texture memory, staging buffers and batch allocations. They are not VRAM readings. The pawn accounts for 129,304 original triangles and saves 69,872 at L2. See [audit.json](../scripts/geometry/audit.json) for all per-piece and environment model counts. The minimum of 216 silhouette mask overlaps was 97.62%. This check cannot assess material detail or animation.

High starts at L0, Medium at L1 and Low at L2. Use the existing Performance Overlay for the active level. The visible piece pool switches as a unit to preserve material batching. Projected piece height, sustained frame rate, the effective quality tier and a cooldown control the selection. Low can promote to L1 for a large board with headroom. The live rigs, including non-instanced cinematic and portrait clones, keep the level loaded at startup. The initial rig geometry stays available when an alternate pool is active. No model changes during moves. The AR pool uses tabletop scale, viewer distance and its own quality controller.

The original hit cylinders, material sharing and GPU batching remain in place. Smaller meshes also reduce geometry processed when shadows update. No extra shadow pass or texture maps were added. Lower tiers reduce subdivisions on the repeated silk banners, the Medium vault and the eight small armillary spheres. The High arena is unchanged. The static environment inventory alone does not establish a runtime bottleneck.

## Validation

In this workspace Chromium 133 used software WebGL. With a 390×844 viewport, Hall A, Classic, Low, idle starting board and microphone off, the median over 18 samples fell from 326,187 to 166,534 submitted triangles. Median renderer calls stayed at 49. This short software run averaged 0.52 versus 0.50 FPS (1,920 versus 1,982 ms per frame). The slowest frames took 6,543 and 5,791 ms. The sample is too short for a useful 1% low. No demonstrated FPS gain. Initial ready times were 11.26 and 8.43 seconds in single runs, including scene preparation. External Google Fonts could not load in this environment. Device FPS, thermal behavior, GPU timing, physical AR, voice contention and isolated decode time remain unverified.

## Reproduce the assets

Use Blender 4.3.2 and Python with NumPy and Pillow. Run from the repository root with new output paths. The generator refuses changed source hashes. Keep all original GLBs and JPGs in place. The loader resolves sibling texture names against the original chess directory. An unavailable derived model falls back to the original during startup. Later failed switches retain the visible pool.

```powershell
blender -b -t 3 --factory-startup --python-exit-code 1 -P scripts/geometry/generate.py -- public/assets/models/chess rebuilt
python scripts/geometry/audit.py public/assets/models/chess rebuilt measured.json
node --test scripts/test-geometry.mjs
npm run build
```

## Wireless comparison

On Windows use a clean working tree. Stop any old Vite preview on port 5173. Build each version once. For the baseline use a separate worktree with a separate dependency install, or run these steps from an existing 62d1d63 checkout before switching.

```powershell
Set-Location 'C:\Users\Palash\Downloads\Chess'
git fetch origin
git switch perf/phase-13a-geometry
git pull --ff-only origin perf/phase-13a-geometry
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
```

Leave that window open. Connect your paired Redmi and laptop to the same trusted Wi-Fi. Turn on Wireless debugging. Use its current main IP address and port, which can change on reconnect. In a second PowerShell window run

```powershell
Set-Location 'C:\Users\Palash\Downloads\platform-tools-latest-windows\platform-tools'
$phone = Read-Host 'Current phone IP:port'
.\adb.exe connect $phone
.\adb.exe -s $phone get-state
.\adb.exe -s $phone reverse tcp:5173 tcp:5173
.\adb.exe -s $phone reverse --list
```

Confirm device and the 5173 mapping. Open http://localhost:5173 in Chrome and enable the Developer Performance Overlay in Graphics. Reload after setting the initial tier. Compare Low first, then Auto. Warm up for 30 seconds. Repeat the same opening position, orbit and e4, d5, exd5 capture three times. Match camera, resolution, battery state, display settings and starting temperature. Run separate mic-off, listening and speaking trials on both the arena and the locked AR board. Record at least 60 seconds per condition and repeat at five minutes. Inspect frame intervals in a separate profiling run to calculate the slowest 1% mean in milliseconds and convert to FPS with 1000 / mean. Keep throttling and profiler overhead consistent. Check voice transcriptions, both styles, close-ups, touch targets and AR tracking. Static preview does not run a rooms backend.

Stop the server with Ctrl+C. Remove the mapping with `.\adb.exe -s $phone reverse --remove tcp:5173`, then use `.\adb.exe disconnect $phone` and turn off Wireless debugging. No tunnel or browser flags are needed.
