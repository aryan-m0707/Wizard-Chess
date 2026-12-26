# Phase 15A environment measurements

Local Edge 159, ANGLE D3D11, Intel Iris Xe, i7-1185G7. Compared production builds from 9f34690 and Phase 15A a2b0ad6. Both used 1920×1080 High at 85% (1632×918), with the same existing piece LOD policy. The second run used a 390×844 touch-enabled desktop viewport on Medium. It does not measure phone hardware or thermals.

| Metric | High before | High after | Simulated before | Simulated after |
|---|---:|---:|---:|---:|
| FPS | 54.14 | 55.03 | 59.92 | 59.99 |
| Mean of scenario 1% lows | 27.48 | 33.76 | 56.20 | 57.78 |
| Mean of scenario p95 intervals, ms | 29.77 | 24.22 | 16.88 | 16.88 |
| CPU callback, ms | 6.36 | 5.74 | 3.90 | 3.66 |
| Sampled GPU, ms | 15.47 | 14.82 | 6.88 | 6.27 |
| Draw calls | 90.96 | 85.24 | 81.01 | 76.73 |
| Total triangles | 503,207 | 456,411 | 267,897 | 235,613 |
| Arena triangles | 88,850 | 62,730 | 78,885 | 54,984 |
| Transparent arena triangles | 541 | 461 | 337 | 252 |
| Shadow triangles | 126,876 | 106,110 | 57,552 | 49,154 |
| Peak geometry / texture counts | 173 / 122 | 163 / 115 | 171 / 110 | 170 / 110 |
| Median match setup including arena swap, ms | 1,071 | 827 | 697 | 763 |
| Frames over 50 ms | 18 | 20 | 1 | 0 |

| High FPS | Before | After |
|---|---:|---:|
| Royal Forbidden Cathedral | 53.98 | 53.68 |
| Celestial Sanctum | 55.92 | 58.51 |
| Forgotten Wizard’s Chamber | 55.07 | 57.11 |
| Legacy Cathedral | 51.59 | 51.06 |
| Idle | 57.25 | 58.64 |
| Full orbit | 52.67 | 54.43 |
| Moves | 54.59 | 54.25 |
| Capture | 49.84 | 48.19 |
| Mock browser listening with moves | 53.70 | 55.51 |

The largest geometry saving was Legacy, where average arena submissions fell from 130,160 to 35,377 triangles. Idle shadow passes went from 25% to 14.7% of frames. Capture windows stayed at 91% with immediate refresh during action. This run did not establish a stable 60 FPS or uniform improvements.

The first Classic Legacy capture included a stall of roughly 1.1 seconds and averaged 30.95 FPS. Four alternating repeats per build peaked at 66.6 ms on both. The three warmed comparisons with matching piece LOD averaged 53.48 FPS before and 51.33 after. The stall did not repeat and its cause is unresolved.

Separate High first-view probes tracked live vertex/index buffer stores and immutable 2D texture allocations by handle. Legacy used 5.47 → 5.11 MiB of buffers and 141.33 → 128.00 MiB of 2D textures. This reflects deferred uploads and can change with the view. After a wide view, A and B used about 36 and 16 KiB more buffer storage for detail variants. C was unchanged. Texture bytes matched in A/B/C after wide views. This excludes driver padding, renderbuffers and cube maps. Medium geometry, texture and program counts matched room by room across the last two of three complete arena cycles.

## Reproduction and limits

Use the same [probe](../scripts/phase15a.py) against each Vite production preview with `python scripts/phase15a.py PORT OUTPUT.json`, then repeat with `touch` appended. Requires Python Playwright and Edge. One browser session per build and configuration covered all four halls in Classic and Manhwa, about 140 seconds of sampled frames per session plus warm-up and transitions. Hands-free used a synthetic browser provider, excluding speech recognition and decoder cost.

The [160 samples](phase-15a.csv) include each setup time repeated across its five scenarios. FPS uses total frames divided by total sampled time. Each low is 1000 divided by the mean of the slowest 1% of intervals rounded up to whole frames. Other frame averages weight samples by frame count. CPU includes submission and possible driver waits. GPU uses asynchronous elapsed queries. Shadow and alpha submissions are workload proxies, not isolated GPU durations. Resource counts are Three.js allocations, not VRAM. Short windows, compilation, scheduling and shared GPU load can affect the measurements.
