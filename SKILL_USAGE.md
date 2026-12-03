# SKILL_USAGE.md — Wizard's Chess 3D Skill Registry & Application Log

## Global Skills Applied
| Skill | Source | Concrete Design & Engineering Decisions Derived |
|---|---|---|
| `frontend-design` | Global (`C:\Users\Palash\.gemini\config\skills\frontend-design`) | Removed generic rounded SaaS pills, middle-dot (`·`) footer metadata strings, and subtitle noise; paired `Cinzel` display headers with `Inter` UI copy and `tabular-nums`. |
| `ui-ux-pro-max` | Global (`C:\Users\Palash\.gemini\config\skills\ui-ux-pro-max`) | Triaged 8 cluttered topbar actions into 6 primary controls + 4-tab Chamber Settings; replaced Unicode glyphs with crisp inline SVGs; ensured `>= 4.5:1` parchment-on-slate contrast and keyboard/ARIA accessibility. |
| `impeccable` | Global (`C:\Users\Palash\.gemini\config\skills\impeccable`) | Eliminated one-sided `border-left` feed cards, removed `backdrop-filter` blur stacks, removed empty Fallen trays at match start, and enforced `scale(0.97)` modal entrance instead of `scale(0)`. |
| `taste-skill` | Global (`C:\Users\Palash\.gemini\config\skills\taste-skill`) | Opened directly into the live 3D chessboard instead of blocking entry behind a startup form modal; kept > 85% of the desktop viewport unobstructed. |
| `emil-design-eng` | Global (`C:\Users\Palash\.gemini\config\skills\emil-design-eng`) | Applied `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `scale(0.97)` active press feedback, `@media (hover: hover) and (pointer: fine)` hover gating, zero `transition: all`, and instantaneous keyboard shortcuts (`U`, `V`, `M`, `F`, `,`, `Esc`). |

## Project-Specific Skills (`.agents/skills/`)
### Existing Core Skills
- `blender-asset-pipeline`: Kept all 12 Blender-exported `.glb` models untouched on disk while optimizing runtime scene-graph draw calls in `assetLoader.ts`.
- `character-animation`: Preserved all articulated statue nodes (`Pedestal`, `Body`, `Head`, `LeftArm`, `RightArm`, `Steed`, `SteedNeck`, `SwordL/R`, `KingGreatsword`, `QueenCrystal`, etc.) and added `speedMultiplier` (`1.0x` vs `1.75x`) without mutating `chess.js` state.
- `cinematic-combat-vfx`: Preserved all 6 piece finishers and integrated `vfx.setParticleScale` cleanly with the Graphics -> Particle Effects control.
- `threejs-game-graphics`: Preserved ACES Filmic tone mapping, RoomEnvironment IBL, faction material contrast, and selective bloom threshold (`1.06`) while adding live Bloom Intensity & Shadow Quality controls.
- `webgl-performance`: Implemented bottom-up articulated static geometry merging (`BufferGeometryUtils.mergeGeometries`), `InstancedMesh` batching for board tiles/pillars/braziers, shared hitbox geometry/material, O(1) board plane raycasting, `samples: 2` composer target, and composer bypass when bloom is disabled.
- `chess-game-testing`: Ran `npm run build` (`tsc && vite build`) and verified live browser load, 0 console/network errors, `e2 -> e4` + AI response, Undo, View cycle, Mute, Attack Showcase, New Match, and multi-viewport responsiveness.

### Newly Initialized Domain Skills
- `game-art-direction`: Established dark-iron/obsidian slate (`#0b0d12` / `rgba(14,16,22,0.9)`) and restrained antique brass (`#c59b49` / `#e4c37b`) tokens in `DESIGN.md` and `src/style.css`.
- `game-hud-design`: Redesigned HUD into top rail + collapsible left/right wings + 4-tab Settings modal + Attack Showcase secondary placement + `[data-cinematic-hud="true"]` auto-minimize during captures/spells.
- `3d-environment-design`: Preserved cathedral hall, columns, braziers, and lighting sightlines untouched visually while batching static repeats into `InstancedMesh`.
- `game-level-design`: Tuned safe zones at `1440x900`, `1280x720`, `820x720`, and `390x844`, plus portrait camera FOV & distance adaptation so all 8 files (`a–h`) and corner rooks remain visible on mobile.
- `pbr-materials-lighting`: Wired working Graphics controls (Preset, Shadow Quality `Off/512/1024/2048`, Particle Scale, Render Scale `65%/85%/100%`, Bloom Intensity slider, and hidden-by-default Performance Overlay).
- `game-feel-polish`: Added throttled `0.5s` perf DOM updates (only when enabled), pre-allocated `_shakeOffset`, Reduced Motion switch, and smooth drawer toggles on tablet/mobile.
- `game-audio-design`: Refactored `WizardAudio` to use `masterGain`, `musicGain`, `sfxGain`, and `ambientGain` buses with synthesized dark-fantasy drone & chamber ambience plus `localStorage` persistence.
- `visual-quality-audit`: Audited baseline vs. final renders across 4 viewports, verified interactive controls, and recorded measured FPS/draw-call deltas below.

## Measured Benchmark Summary (1440x900)
- **Baseline (Before, High Quality)**: `24–29 FPS`, `2,212` draw calls (`#perf-readout` always visible in footer).
- **Optimized (After, High Quality)**: `1,046–1,048` draw calls (**~52.7% reduction**), `586.8k` triangles, `172` geometries, `46` textures; measured `34–54 FPS` on High (`18.4–29.6 ms` depending on browser GPU load), `59 FPS` on Medium (`1046` calls), and `53 FPS` on Low (`537` calls, `295.1k` triangles).
- **Developer Performance Overlay**: Hidden by default; toggled via *Chamber Settings → Graphics → Developer Performance Overlay*.
