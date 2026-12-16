# Sculta Asset Authoring & Optimization Guide

## 1. Authoring Conventions for Wizard's Chess 3D

- **Units & Pivot:** Model in **metres** (`Z-up` in Sculta → `Y-up` in Three.js `.glb`), resting the base cleanly at `z0 = 0` (so `box.min.y === 0` in Three.js).
- **Strict Watertightness:** Always evaluate with `strict: true` (`--strict`). Ensure `WT=ok NM=0 B=0`.
- **Clean Multi-Part Exports:** Use named parts (`arch_stone`, `keystone_gold`) and export with `scene: true` (`--scene`). Prefix helper cutters with `_` (`_hole`, `_tmp`) so they stay local.
- **Material Naming:** Assign shared semantic PBR names (`cathedral_stone`, `royal_gold`, `dark_iron`, `stained_glass`) so Three.js can deduplicate or swap with `WizardMaterials` at load time.

## 2. Reusable Prototype Scripts

- `prototype/sculta/scripts/gothic_arch.sculta` — Pointed lancet arch (`span=3.6`, `pier_h=3.0`, `rise=2.2`), hood-mold, imposts, beveled gold keystone.
- `prototype/sculta/scripts/cathedral_pillar.sculta` — 8-shaft clustered gothic column (`height=7.2`), octagonal plinth, mid-band, flaring capital, gold rings.
- `prototype/sculta/scripts/royal_brazier.sculta` — Dark iron octagonal pedestal + 4 buttress fins + hollow fire bowl (`z=1.06..1.32 m` open cavity for Three.js flame/light at `y ≈ 1.18 m`) + gold crown & 8 finials.
- `prototype/sculta/scripts/rose_window.sculta` — 12-spoke radial rose window (`outer_r=2.10 m`), 12 oculus rings, recessed `stained_glass` disc.

## 3. LOD & Provisional Scene Budgets (Intel Iris Xe Target)

Use `decimate(ratio=0.45..0.55)` on high-poly stone parts to generate optimized variants while preserving `WT=ok`.

| Asset | High Tris | Opt Tris | Target Instances | Total Budgeted Tris |
|---|---:|---:|---:|---:|
| `gothic_arch` | 652 | 330 | 10–12 (Instanced) | ~4,000–7,800 |
| `cathedral_pillar` | 2,572 | 1,196 | 12–14 (Instanced) | ~16,700–36,000 |
| `royal_brazier` | 1,476 | 738 | 6 (Instanced) | ~4,400–8,800 |
| `rose_window` | 3,488 | 1,712 | 1–2 (Instanced/Single) | ~3,400–7,000 |

- **Rule:** Always render repeated architectural assets (`>= 2` copies) via `THREE.InstancedMesh` (verified: 16x pillars = **3 draw calls** instanced vs **33 draw calls** individual).
