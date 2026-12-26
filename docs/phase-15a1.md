# Phase 15A.1 rendering refinement

Checkpoint before rendering changes: `e45965cb022d64a00fad80a2c595a4f84f6ac916`.
Keep the [Phase 15A measurements](phase-15a.md) separate from software-renderer results. Compare matching camera paths, modes, buffer sizes and piece detail. Preserve the authored models and the Phase 15A visibility and shadow policies.

## Results on 26 December 2026

Compared the checkpoint with rendering commit `b6df6b2`. The desktop replay averaged **45,487 arena triangles**, down 12.7%. A typical fixed board view averaged **32,749**. The replay misses the 30,000–40,000 target because wide orbits expose much more architecture. The biggest reduction in total work comes from using the existing L1 pieces in both the color and shadow passes.

The test host exposed Chromium 133 with ANGLE SwiftShader on Linux. It had no Intel GPU. The historical Iris Xe figures of 55.03 FPS, 33.76 FPS mean 1% low, 14.82 ms GPU time and 62,730 environment triangles used a different workload. **60 FPS, 50 FPS lows and GPU time below 13 ms remain unverified.** Neither triangle counts nor isolated software renders predict those numbers.

### Environment triangles per frame

Each entry shows before → after. Each scenario has equal weight within its arena and style.

| Arena | High Classic | High Manhwa | Touch Medium Classic | Touch Medium Manhwa |
|---|---:|---:|---:|---:|
| A · Royal Forbidden Cathedral | 59,204 → 52,072 | 59,723 → 51,758 | 43,645 → 40,833 | 43,489 → 40,641 |
| B · Celestial Sanctum | 61,790 → 53,898 | 61,601 → 53,730 | 62,513 → 54,222 | 63,080 → 54,826 |
| C · Forgotten Wizard’s Chamber | 58,285 → 46,377 | 54,718 → 45,661 | 44,149 → 40,629 | 44,140 → 40,515 |
| Legacy Cathedral | 30,999 → 30,759 | 30,573 → 29,638 | 42,868 → 38,793 | 42,873 → 38,839 |

[All 160 scenario records](phase-15a1-submissions.csv) cover High at 1920×1080 with an 85% buffer and a 390×844 touch viewport at Medium. The browser ran production code with WebGL draw calls suppressed for this replay. Three.js counted submitted primitives and calls, including extra passes. No raster timings were taken from this replay. The five scenarios used 30 idle samples, a 72-sample orbit at maximum radius, 40 zoom samples, e2–e4 and d7–d5, then e4×d5. Animation length, shadow refresh and asynchronous level changes vary with browser scheduling. Move and capture samples can inherit the previous zoom level. The early replay ran muted with incomplete local audio assets. Use the fixed views below for a controlled comparison.

| Mean per scenario | High before → after | Medium before → after |
|---|---:|---:|
| Arena triangles | 52,112 → 45,487 | 48,345 → 43,662 |
| All triangles | 479,034 → 279,732 | 239,916 → 239,486 |
| Shadow triangles | 154,424 → 83,231 | 63,485 → 65,120 |
| Draw calls | 84.6 → 84.7 | 76.5 → 76.8 |
| Tracked geometries | 93.4 → 99.6 | 102.1 → 102.5 |
| Tracked textures | 95.5 → 94.5 | 85.8 → 85.9 |
| Sampled JS heap, MiB | 32.6 → 51.7 | 41.2 → 36.2 |

The High heap increase warrants a longer hardware session. Samples include the harness, caches and uncollected objects. They do not measure VRAM or establish a leak. Medium saved 9.7% of arena geometry but its total submissions barely changed. The wide desktop orbit still averaged 112,136 arena triangles, down from 135,626. Legacy has few eligible visible surfaces in the starting view.

### Raster checks

[Desktop rendered frames](phase-15a1-swiftshader.csv) cover one synchronized board and one wide frame for every build, arena and style. A wide frame moves the camera 45° at maximum distance while retaining the board piece level. Shadow refresh was forced in both views. Counts were identical across styles for these synchronized desktop frames.

| Desktop view | Arena triangles | Total triangles including shadows | Draw calls |
|---|---:|---:|---:|
| Board | 34,344 → 32,749 | 612,174 → 423,121 | 88 → 88 |
| Wide | 127,026 → 108,550 | 704,856 → 498,922 | 109 → 109 |

[Touch viewport rendered frames](phase-15a1-mobile.csv) repeat the 32 checks at 390×844 Medium. Board arena triangles averaged 44,586 → 40,083 and total triangles averaged 305,456 → 300,954. Wide views averaged 84,220 → 76,089 for the arena and 345,091 → 336,959 overall. Both builds used L2 at this framing. Draw calls stayed at 84.75 and 85.5 respectively. These were concurrent software runs on the same host, so timing is particularly sensitive to contention.

The CPU column measures time inside the render call. GPU records the WebGL elapsed query on software, and duration includes a blocking pixel readback. All are milliseconds. The desktop board averages were 8,532 → 8,257 ms CPU and 21,112 → 18,558 ms software query time. Cold shaders, transfer stalls and shared CPU contention dominate. Each condition has one frame, insufficient for throughput or percentile claims.

Images show A, B, C and Legacy from left to right. Rows show original Classic, original Manhwa, revised Classic and revised Manhwa. The reviewed frames retain visible trims, piece outlines, shadow placement and lighting. Still frames cannot exclude all transition artifacts.

![Board comparison](phase-15a1-boards.webp)
![Wide comparison](phase-15a1-wide.webp)

### Motion and clarity

A fixed animation in the Royal hall isolates camera motion. The camera advanced one quarter pixel horizontally for 12 steps, producing 13 frames per style per build. A 416×240 piece crop used the same 1632×918 projection. The comparison video enlarges and repeats the frames for inspection. Measurements use source frames, excluding eight pixels at the sides and top and twelve at the bottom.

| Metric | Classic before → after | Manhwa before → after |
|---|---:|---:|
| Pixels changing by more than 60 luma units per step | 1.127% → 0.738% | 1.844% → 1.451% |
| 99th percentile absolute luma change | 64.96 → 49.37 | 96.03 → 77.84 |
| Mean absolute horizontal gradient | 6.54 → 5.88 | 11.31 → 10.53 |

Large jumps fell 34.5% and 21.3%. This proxy includes genuine edge motion and the change from L0 to L1. It cannot attribute improvement to any single shader or guarantee the same effect during combat. Luma uses 0.2126 R + 0.7152 G + 0.0722 B on 8-bit values. Fine edges soften slightly, consistent with the gradient change.

The 85% buffer has fewer samples than the display. The single-sample HDR route leaves narrow bright edges especially exposed. Three.js already adjusts roughness for geometric normal variation. The new piece shader also bounds the response to changes in the final mapped normal on reflective or normal-mapped materials. Manhwa uses derivative width for small specular flecks. The existing High output pass blends four neighbours only at strong contrast before ink. It skips the extra taps on MSAA and Medium. No extra full-screen pass or history buffer was added. Existing mipmapping, texture filtering, depth outlines and shadow filtering remain in place. These tests did not isolate a texture or shadow defect. The four additional texture reads still need measurement on integrated graphics.

## Implementation decisions

- The renderer projects the near side of visible bounding spheres in physical pixels. Each repeated asset has its own restoration size. Existing load and motion budgets influence selection with hysteresis. Multi-draw batches switch individual geometry IDs. A conventional instance batch uses the closest visible requirement. Moving a distant arch to the edge of the screen must restore its silhouette. A tighter clipping heuristic failed that test and was removed.
- High reuses the optimized pillar, arch and brazier exports as optional alternatives. This adds three small model fetches. Meshoptimizer builds alternate indices at setup for selected detail surfaces, including eligible Legacy masonry, statuary and chandeliers. It retains UVs and normals and rejects reductions smaller than 18%. Procedural rings and ribs use fewer segments at distance. Legacy shadow casters and light sources retain their geometry. Existing light fields and stone maps avoid a new bake, additional texture downloads and seams. No GLB edits.
- The Phase 13 board levels remain L0 (291,356 triangles), L1 (196,827) and L2 (131,703). High had stayed at L0 regardless of flat-board framing. At the measured 106–122 px starting size it now settles at L1. It enters L2 below 55 px and returns at 73 px. Close views enter L0 above 218 px and leave at 176 px. Changes require a stable candidate and a 4.5 s cooldown between commits. A tier change or active movement can postpone a switch. WebXR keeps its prior policy.
- With L0 masters resident and multi-draw available, a High camera capture can select the original opaque geometry for its two participants in the existing batch. The rest of the board stays at its current level. Transparent parts and fallback instances keep their current geometry. There is no capture-time batch rebuild. This trades some resident buffer space for predictable switching.

## Reproduce hardware measurements

Use two separate worktrees at `e45965c` and this branch. In both, run `npm ci` and `npm run build`. Start the two production previews with `npm run preview -- --host 127.0.0.1 --port 4190` on the checkpoint and port 4191 on this branch. From this branch, with Python Playwright and Microsoft Edge installed, run

```sh
python scripts/phase15a1.py 4190 4191 results --seconds 30
```

Add `--channel chrome` for installed Chrome. Check the renderer in each output JSON before using the values. Use the same driver and power profile for both builds. Repeat with reversed port order in a separate output directory to check for warm-up or thermal bias. Reverse the output labels when interpreting that run.

The script measures idle, orbit, zoom, two moves, capture and a sustained six-ply continuation in every arena and style, on desktop and a touch-enabled narrow viewport. It records callback time, elapsed GPU query samples where supported, draw counts, triangles, heap and tracked resources. The 1% low is 1000 divided by the mean slowest 1% of frame intervals in milliseconds, rounded up to at least one interval. Missing GPU samples remain null. It checks the High buffer size, final move count and whole-board level stability during combat. The harness passed a shortened nine-ply control-flow check in Classic A with draws suppressed. A full sustained hardware run is outstanding.

Validation used a production build and all 116 Node tests. The tested checkout omitted the optional speech model binaries. Voice, real mobile thermals and physical XR were outside this measurement. The existing Vite large-chunk warning remains.
