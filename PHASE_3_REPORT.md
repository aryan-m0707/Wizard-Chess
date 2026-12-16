# Wizard’s Chess 3D — Phase 3 Report: Sculta MCP Integration & 3D Asset Prototyping

**Date:** 17 December 2026  
**Branch:** `experiment/phase-3-sculta` (branched from `47ae0f9`)  
**Protected Checkpoints:** `master` (`7e9cd75`), `perf/phase-2a` (`890f9a3`), `perf/phase-2b` (`47ae0f9`)

---

## 1. Installation & Configuration Status

- **Tool & Version:** `sculta-3d@0.4.7` (pure-Rust WASM npm package, Node.js `v25.8.1`, Windows compatible without Rust/Cargo or admin privileges).
- **Licensing:** Upstream `sculta-3d` is `GPL-3.0-or-later`. Treated strictly as a development-time asset generator; no Sculta code or WASM is bundled into `src/` or `dist/`.
- **Agent Skill:** Installed official `SKILL.md` at `.agents/skills/sculta/SKILL.md`.
- **Antigravity MCP:** Backed up `C:\Users\Palash\.gemini\antigravity\mcp_config.json` to `mcp_config.json.bak-pre-sculta` and merged `sculta` (`npx.cmd -y -p sculta-3d@0.4.7 sculta-mcp`) without altering existing servers.
- **CLI Fallback:** Verified `npx -y sculta-3d@0.4.7 --version` and stdio JSON-RPC (`initialize`, `tools/list`, `eval`, `inspect`, `tx`, `export`).

## 2. Verified MCP Capabilities

Tested directly against `sculta-mcp` `0.4.7`:
- `eval` (`strict: true`): primitives (`box`, `cyl`, `cone`, `torus`, `pipe`, `revolve`, `extrude2d`), booleans (`add`, `cut`, `union`), `bevel`, `rot`/`move`, list comprehensions, macros (`def`), named materials (`mat`), `decimate(ratio=...)`, and automatic rollback on syntax/strict errors.
- `inspect`: scene invariants (`WT=ok NM=0 B=0`), bounding boxes, volumes, and `lint: true` contact/shell diagnostics.
- `tx`: `checkpoint`, `rollback`, `reset` verified with 0.00 ms state restoration.
- `export`: multi-part `scene: true` `.glb`, `512×512` `quad` `.png` previews, and `.svg` engineering blueprints.

## 3. Prototype Geometry & Three.js Validation

All 4 assets were generated in `prototype/sculta/scripts/`, exported to `prototype/sculta/exports/`, and verified in Three.js (`prototype/sculta/showcase.html`) with `OK (all present)` normals and 0 console/page errors:

| Asset | High Tris / GLB | Opt Tris / GLB | Bounds (m, Y-up) | Eval + Export (ms) | Preview |
|---|---:|---:|---|---:|---|
| `gothic_arch` | 652 / 24.7 KB | 330 / 16.4 KB | 4.72 × 5.75 × 0.92 | 155.2 ms | `prototype/sculta/exports/gothic_arch_preview.png` |
| `cathedral_pillar` | 2,572 / 87.5 KB | 1,196 / 62.7 KB | 1.81 × 7.14 × 1.81 | 106.9 ms | `prototype/sculta/exports/cathedral_pillar_preview.png` |
| `royal_brazier` | 1,476 / 53.7 KB | 738 / 36.9 KB | 1.24 × 1.52 × 1.24 | 74.7 ms | `prototype/sculta/exports/royal_brazier_preview.png` |
| `rose_window` | 3,488 / 108.0 KB | 1,712 / 72.0 KB | 4.20 × 4.20 × 0.34 | 126.1 ms | `prototype/sculta/exports/rose_window_preview.png` |

## 4. Isolated Showcase & Instancing Stress Test (Intel Iris Xe, Edge, 1920×1080)

- **Showcase URL (dev-only):** `http://127.0.0.1:5173/prototype/sculta/showcase.html`
- **16× Repeated Asset Stress Test:**
  - `cathedral_pillar` (16×, High): Individual = **33 draw calls** (41,154 tris, 60 FPS) → Instanced = **3 draw calls** (41,154 tris, 60 FPS).
  - `rose_window` (16×, High): Individual = **33 draw calls** (55,810 tris, 60 FPS) → Instanced = **3 draw calls** (55,810 tris, 60 FPS).

## 5. Production Preservation & Verification

- `npx tsc && vite build`: Passed (0 errors; `prototype/sculta/` excluded from `tsconfig.json` and `dist/`).
- `node --test scripts/test-match-clock.mjs`: **10/10 passed**.
- Production gameplay (`src/`, `public/`) untouched.

## 6. Suitability Assessment & Limitations

- **Suitability:** High. Sculta produces clean, watertight, lightweight GLBs in <160 ms per asset with built-in QEM `decimate()` LODs and zero GPU dependency.
- **Limitations:** Sculta outputs flat PBR material attributes (no procedural textures/bump maps); Three.js should continue supplying procedural stone textures, volumetric flames, fog, and bloom. Antigravity IDE requires a reload to expose the newly added `sculta` MCP entry natively.
