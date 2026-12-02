---
name: blender-asset-pipeline
description: Blender 5.3 Python (bpy) automation pipeline for parsing Collada/OBJ/FBX assets, separating combined meshes, decimating geometry, baking/assigning PBR materials and gold architectural regions, rigging/articulating statues, and exporting optimized GLB files.
---

# Blender Asset Pipeline (`bpy` 5.3)

## Key Constraints for This Project
- Installed Blender: `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (Blender 5.3.0).
- Blender 5.x removed the legacy Collada importer (`bpy.ops.wm.collada_import` raises `AttributeError`). Parse `.dae` XML geometry (`positions`, `normals`, `tex0`, `polylist`) directly in Python and construct Blender meshes via `bpy.data.meshes.new` + `from_pydata` + `uv_layers` + `normals_split_custom_set`.
- Never modify `assets-source/`. Save editable `.blend` files in `assets-edited/` and export runtime `.glb` files to `public/assets/models/chess/`.

## Standard Piece Processing Workflow
1. **Extract & Normalize**:
   - Separate combined faction mesh by board square bounds (each square in `model.dae` is `2.0 x 2.0` units; rank 1/2 are White at `+Z`, rank 7/8 are Black at `-Z`).
   - Re-center XZ to `(0, 0)` and ground `min_z` (Blender Z-up) at `0.0`.
   - Apply transforms (`bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)`).
2. **Optimize Topology**:
   - Use `DECIMATE` (`COLLAPSE`, target ratio or face budget ~4k–9k tris per unique piece) while preserving silhouette, crowns, weapons, shields, and pedestal steps.
   - Smooth normals with `shade_smooth()` + weighted normals / sharp edge crease preservation (`angle_limit`).
3. **Architectural Material Regions**:
   - Partition faces into clear semantic material slots (`stone_body`, `gold_trim`, `magic_emissive`, optional `weapon_steel`):
     - Pedestal step rings, armor borders, shoulder pauldrons, crown bands, weapon crossguards/hilts, robe belts/trims, shield rims/crosses.
     - Avoid sloppy whole-mesh outlines.
   - Use Principled BSDF with realistic metallic/roughness values compatible with glTF 2.0 export (`metallic` ~0.88–0.94, `roughness` ~0.24–0.32 for antique gold; subtle marble/obsidian roughness variation).
4. **Articulation & Rigging**:
   - Where clean sub-mesh separation or vertex-group bone weighting is possible (head, torso, left/right arms/weapons, knight steed/neck/legs), build a clean `Armature` with rigid-friendly bone weights (or named articulated child nodes `body`, `head`, `leftArm`, `rightArm`, `steed`, `effectOrigin`) and bake/export NLA / Action clips (`Idle`, `Attack`, `Cast`, `Hit`) if armature-driven, OR expose clean named pivot nodes for Three.js procedural animation without rubbery whole-mesh scaling.
5. **Export & Verify**:
   - Export with `bpy.ops.export_scene.gltf(..., export_format='GLB', export_apply=True, export_yup=True, export_materials='EXPORT', export_animations=True)`.
   - Re-import / inspect bounding box, triangle count, node names, material slots, and render a verification turntable/portrait PNG in Blender before integrating into Three.js.
