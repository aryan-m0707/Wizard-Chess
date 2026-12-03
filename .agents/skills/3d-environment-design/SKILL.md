---
name: 3d-environment-design
description: Architectural framing, gothic cathedral chamber staging, camera sightlines, and atmospheric depth guidelines for Wizard's Chess 3D (for environment phase).
---

# 3D Environment Design

## Scope Note
- Environment geometry (cathedral floor, pillars, outer walls, corner braziers) is **preserved untouched** during the UI/HUD & performance optimization phase unless batching identical static meshes into `InstancedMesh` without changing visual appearance.
- Future environment passes should preserve clear sightlines from all 4 camera presets, keep dark stone backdrops lower-contrast than the chessboard, and avoid placing tall foreground props between the camera and rank 1/8 pieces.
