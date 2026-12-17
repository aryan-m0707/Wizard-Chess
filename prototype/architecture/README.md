# Forbidden Cathedral · Phase 4A

These three interior studies await manual review on `experiment/phase-4a-architecture`. The implementation checkpoint is `7dbf2e8`, based on `ab7c3f7`.

## Review the spaces

Open [the local showcase](http://127.0.0.1:5174/prototype/architecture/). To relaunch from the repository root, run `npm run dev -- --host 127.0.0.1 --port 5174` and open `/prototype/architecture/` on the port Vite reports.

Switch halls along the top. Use the Camera selector to compare the same angle, drag to orbit, right-drag to pan, and scroll or pinch to zoom. Double-click or double-tap a surface for material properties and triangle counts. **Isolate element** centers the selected instance and any matching parts that share its placement. **Return to hall** restores the wide view. Use **H** to hide or show controls and **Esc** to close the inspector.

White, Diagonal, Overhead and Black use the production camera positions, targets and portrait distance scaling. The ceiling cuts away for gameplay views. **Fit gameplay board** widens the field of view when the controls or viewport would crop a back rank. Turn it off to reproduce the game's exact field of view. The board and all 32 pieces use the existing game assets in their opening poses. This viewer has no match simulation.

## Design comparison

All images are live WebGL captures at 1440 × 900 on High with post-processing off. The same eight-point star on the glass, cloth and raised pavement connects three different accounts of who built the board.

| Study | Composition | Views |
| --- | --- | --- |
| A · The Royal Forbidden Cathedral | Five high intersecting vaults draw the eye down a 43 m nave. Paired standards and suspended lamps lead past the chess court to a reliquary under a sixteen-petal rose. Deep aisles give the strongest view of successive layers of stone. | [Hall](views/A-hall.jpg) · [Aisle](views/A-aisle.jpg) · [Apse](views/A-altar.jpg) · [Vault](views/A-ceiling.jpg) · [White](views/A-white.jpg) |
| B · The Celestial Sanctum | Four bridges cross a void to a circular court. Twelve open bays carry ribs up to a crown ring. A suspended eclipse sits inside three intersecting brass meridians. The division marks repeat the circle around the board. | [Hall](views/B-hall.jpg) · [Aisle](views/B-aisle.jpg) · [Armillary](views/B-altar.jpg) · [Oculus](views/B-ceiling.jpg) · [White](views/B-white.jpg) |
| C · The Forgotten Wizard’s Chamber | A low library vault compresses the space around the board. Sealed chests guard the shelves. Candle rows ascend to a circular lock whose spokes turn a small rose into the eye of the door. | [Hall](views/C-hall.jpg) · [Aisle](views/C-aisle.jpg) · [Seal](views/C-altar.jpg) · [Vault](views/C-ceiling.jpg) · [White](views/C-white.jpg) |

**Recommendation — B.** The open silhouette and eclipse identify the chamber from across the room. The calibrated rings stay above the far rank in Hall view, and the blue void gives the dark statues a readable outline. B also had the fewest submitted calls and the lowest High architecture triangle count. A is the strongest choice if the priority is a traditional enclosed cathedral. C places the most visual detail alongside the board.

## Performance

Measured in headless Microsoft Edge on Windows with hardware WebGL2 via ANGLE D3D11 on Intel Iris Xe. Each Hall view warmed up for 1.9 seconds before a three-second requestAnimationFrame sample. Scene lighting was on, post-processing off, DPR 1. High rendered at 1440 × 900 and Low at 1224 × 765 in the same viewport. P95 measures frame intervals including scheduling. Counts are steady-state renderer submissions including the board and pieces. Hall totals count all architecture instances before frustum culling, excluding sky and sprite effects.

| Hall | Tier | Mean FPS | P95 ms | Calls | Submitted triangles | Hall triangles | Resident geometries / textures |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | High | 53.0 | 33.3 | 247 | 451,280 | 159,038 | 196 / 20 |
| B | High | 60.0 | 17.2 | 223 | 423,472 | 131,240 | 187 / 20 |
| C | High | 59.3 | 16.8 | 235 | 446,482 | 154,266 | 201 / 20 |
| A | Low | 60.0 | 16.8 | 247 | 401,936 | 109,694 | 200 / 19 |
| B | Low | 60.0 | 16.9 | 223 | 390,256 | 97,544 | 187 / 19 |
| C | Low | 60.0 | 16.9 | 235 | 370,426 | 78,210 | 201 / 19 |

Architecture batches share geometry and materials. Geometry counts include cached GLBs loaded across switches. High uses the full pier, arch and brazier meshes and a cached 2048 shadow map. Medium uses reduced meshes and 1024 shadows. Low also shortens rib tessellation, simplifies the library, disables shadows and point lights, and scales resolution to 85%. A projected 512² light map carries warm pools and reflected glass color. Post-processing allocates a floating-point target only when enabled and supported.

## Modeling and licensing

The four original [Sculta source files and GLBs](models/) were authored with the existing development-only `sculta-3d@0.4.7` MCP server. Each source runs independently in an empty scene with strict evaluation and scene export. All returned `WT=ok NM=0 B=0`. Separate decorative shells and intersecting inlays are intentional. The thin division marks are for rendering.

| Module | Geometry | GLB bytes | Triangles |
| --- | --- | ---: | ---: |
| vesper | Pierced double lancet, oculus and hood | 52,532 | 1,640 |
| spur | Stepped flying brace and pinnacle | 22,240 | 416 |
| meridian | Revolved rim with eight bores and 48 divisions | 117,240 | 3,424 |
| shrine | Sloped lid, recessed panels and lock | 25,160 | 642 |

The existing GPL-3.0-or-later Sculta tool runs during authoring. Its executable and WASM stay outside the application. Glass, standards, sigils, sky, fire and vaults are original procedural work. The browser reuses project models, existing CC0 stone maps, Three.js (MIT) and chess.js (BSD-2-Clause). See [project attributions](../../THIRD_PARTY_LICENSES.md). No new runtime package, asset download service or backend is required.

## Verification and limits

- Passed `npx tsc -p prototype/architecture`, `npm run build` and all 10 tests in `node --test scripts/test-match-clock.mjs`. Vite reported its production chunk-size warning. The production entry and output exclude the showcase and its models.
- Checked 1440 × 900, 1280 × 720, 820 × 720 and 390 × 844 in Edge. Tested camera and concept switching, board fit, orbit, zoom, lighting, wireframe, isolation, quality changes, post-processing and diagnostics. Touch emulation selected the brass meridian. These checks recorded zero page errors, console errors, failed HTTP responses or horizontal overflow.
- Physical Android, iPhone and tablet performance, sustained thermal behavior and combat load remain unmeasured. The desktop samples are short. Recheck A's slower frames during a longer run before choosing a quality default.
- These are interior studies. Free orbit can pass through walls or reveal the cutaway edges. The baked lighting approximation and static piece shadows suit the inspection scene. A production pass would need camera occlusion handling, animated shadow updates and device-specific testing.
- Manual approval is pending. Production integration is outside Phase 4A.
