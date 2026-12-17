# Forbidden Cathedral · Phase 4A

These three interior studies await manual review on `experiment/phase-4a-architecture`. The refinement checkpoint is `1c88215`, based on the original studies at `1e9dddd`.

## Review the spaces

Open [the local showcase](http://127.0.0.1:5174/prototype/architecture/). To relaunch from the repository root, run `npm run dev -- --host 127.0.0.1 --port 5174` and open `/prototype/architecture/` on the port Vite reports.

Switch halls along the top. Use the Camera selector to compare the same angle, drag to orbit, right-drag to pan where the camera permits, and scroll or pinch to zoom. Double-click or double-tap a surface for material properties and triangle counts. **Isolate element** centers the selected instance and any matching parts that share its placement. **Return to hall** restores the wide view. Use **H** to hide or show controls and **Esc** to close the inspector.

White, Diagonal, Overhead and Black use the production camera positions, targets and portrait distance scaling. The ceiling cuts away for gameplay views. **Fit gameplay board** widens the field of view to keep the back rank and clocks in frame. Turn it off to reproduce the game's exact field of view. The board and all 32 pieces use the existing game assets in their opening poses. This viewer has no match simulation.

## Gameplay and zoom review

| Hall | White | Black | Diagonal | Overhead | Interior | Maximum gameplay zoom-out |
| --- | --- | --- | --- | --- | --- | --- |
| A | [White](views/A-white.jpg) | [Black](views/A-black.jpg) | [Diagonal](views/A-angle.jpg) | [Overhead](views/A-top.jpg) | [Wide](views/A-wide.jpg) | [White at limit](views/A-out.jpg) |
| B | [White](views/B-white.jpg) | [Black](views/B-black.jpg) | [Diagonal](views/B-angle.jpg) | [Overhead](views/B-top.jpg) | [Wide](views/B-wide.jpg) | [White at limit](views/B-out.jpg) |
| C | [White](views/C-white.jpg) | [Black](views/C-black.jpg) | [Diagonal](views/C-angle.jpg) | [Overhead](views/C-top.jpg) | [Wide](views/C-wide.jpg) | [White at limit](views/C-out.jpg) |

**Wide** frames the architecture. **White at limit** shows the result of scrolling out from the White gameplay preset. A caps orbit distance at 21.8 units inside the nave and 19.5 in gameplay. C caps it at 18.5 and 17.8 respectively. Gameplay limits in A and C follow the game's portrait distance scaling. The viewer also constrains the camera under the vaults and removes foreground obstructions while retaining the pavement. B keeps its 49-unit range and open backdrop.

**Clock preview** starts with both dials at 10:00. Choose **White runs** or **Black runs** to restart a sample countdown, or **Hidden** to compare the board alone. The brass dials face the camera on pierced pedestals. They move to the far steps in [portrait gameplay](views/C-portrait.jpg) and the nearer pedestal can disappear during side-on orbit to keep pieces visible. [View a running clock](views/clock-running.jpg). The timer is local to the showcase.

## Design comparison

Desktop captures show live WebGL at 1440 × 900 on High with post-processing off. The portrait sample uses Low at 390 × 844. The same eight-point star on the glass, cloth and raised pavement connects three different accounts of who built the board.

| Study | Composition | Views |
| --- | --- | --- |
| A · The Royal Forbidden Cathedral | Five high intersecting vaults draw the eye down a 43 m nave. Paired standards and suspended lamps lead past the chess court to a reliquary under a sixteen-petal rose. Warm cores glow through open lantern cages. A second arcade and high glazing extend the view beyond the main court. | [Hall](views/A-hall.jpg) · [Aisle](views/A-aisle.jpg) · [Apse](views/A-altar.jpg) · [Vault](views/A-ceiling.jpg) · [White](views/A-white.jpg) |
| B · The Celestial Sanctum | Four bridges cross a void to a circular court. Twelve open bays carry ribs up to a crown ring. A suspended eclipse sits inside three intersecting brass meridians. The division marks repeat the circle around the board. | [Hall](views/B-hall.jpg) · [Aisle](views/B-aisle.jpg) · [Armillary](views/B-altar.jpg) · [Oculus](views/B-ceiling.jpg) · [White](views/B-white.jpg) |
| C · The Forgotten Wizard’s Chamber | Six recessed chapels replace the shelves. Nested arches frame violet relics suspended in brass rings above pierced stone stands. Candle rows ascend to a circular lock whose spokes turn a small rose into the eye of the door. | [Hall](views/C-hall.jpg) · [Aisle](views/C-aisle.jpg) · [Seal](views/C-altar.jpg) · [Vault](views/C-ceiling.jpg) · [White](views/C-white.jpg) |

**Recommendation — B.** The open silhouette and eclipse identify the chamber from across the room. The calibrated rings stay above the far rank in Hall view, and the blue void gives the dark statues a readable outline. B also had the fewest submitted calls and the lowest High architecture triangle count. A is the strongest choice if the priority is a traditional enclosed cathedral. C places the most visual detail alongside the board.

## Performance

Measured in headless Microsoft Edge on Windows with hardware WebGL2 via ANGLE D3D11 on Intel Iris Xe. Each Hall view warmed up for 1.6 seconds before a three-second requestAnimationFrame sample at 1440 × 900 on High with scene lighting on, post-processing off and DPR 1. P95 includes scheduling. Calls and submitted triangles include clocks, pieces and board. Architecture triangles count instances before culling and exclude the clocks, board, sky and sprites.

| Hall | Mean FPS | P95 ms | Calls | Submitted triangles | Architecture triangles | Resident geometries / textures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 60.0 | 16.9 | 289 | 585,538 | 288,692 | 213 / 22 |
| B | 60.0 | 16.9 | 235 | 428,040 | 131,240 | 196 / 22 |
| C | 60.0 | 16.8 | 281 | 528,248 | 231,430 | 216 / 22 |

Architecture batches share geometry and materials. Geometry counts include cached GLBs loaded across switches. High uses the full pier, arch and brazier meshes and a cached 2048 shadow map. Medium uses reduced meshes and 1024 shadows. Low also shortens rib tessellation, disables shadows and point lights, and scales resolution to 85%. A projected 512² light map carries warm pools and reflected glass color. Post-processing allocates a floating-point target only when enabled and supported.

## Modeling and licensing

The five original [Sculta source files and GLBs](models/) were authored with the existing development-only `sculta-3d@0.4.7` MCP server. Each source runs independently in an empty scene with strict evaluation and scene export. All returned `WT=ok NM=0 B=0`. Separate decorative shells and intersecting inlays are intentional. The thin division marks are for rendering.

| Module | Geometry | GLB bytes | Triangles |
| --- | --- | ---: | ---: |
| vesper | Pierced double lancet, oculus and hood | 52,532 | 1,640 |
| spur | Stepped flying brace and pinnacle | 22,240 | 416 |
| meridian | Revolved rim with eight bores and 48 divisions | 117,240 | 3,424 |
| shrine | Sloped lid, recessed panels and lock | 25,160 | 642 |
| hourglass | Pierced pedestal with four finials and gold trim | 39,116 | 1,036 |

The existing GPL-3.0-or-later Sculta tool runs during authoring. Its executable and WASM stay outside the application. Glass, standards, sigils, sky, fire and vaults are original procedural work. The browser reuses project models, existing CC0 stone maps, Three.js (MIT) and chess.js (BSD-2-Clause). See [project attributions](../../THIRD_PARTY_LICENSES.md). No new runtime package, asset download service or backend is required.

## Verification and limits

- Passed `npx tsc -p prototype/architecture`, `npm run build` and all 10 tests in `node --test scripts/test-match-clock.mjs`. Vite reported its production chunk-size warning. The production entry and output exclude the showcase and its models.
- Checked 1440 × 900, 1280 × 720, 820 × 720 and 390 × 844 in Edge. Tested camera and concept switching, board fit, orbit, zoom, lighting, wireframe, isolation, quality changes, post-processing and diagnostics. Touch emulation selected the brass meridian. These checks recorded zero page errors, console errors, failed HTTP responses or horizontal overflow.
- Physical Android, iPhone and tablet performance, sustained thermal behavior and combat load remain unmeasured. The desktop samples are short. Phone and tablet checks used emulated viewport sizes.
- Free inspection of isolated elements can expose cut edges. The baked lighting approximation and static piece shadows suit the inspection scene. A production pass would need live match timing, animated shadow updates and device-specific testing.
- Manual approval is pending. Production integration is outside Phase 4A.
