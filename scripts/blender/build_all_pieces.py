"""
Unified Blender 5.3 automation pipeline to build, upgrade, optimize, articulate, and export
all 6 chess piece types (p, r, n, b, q, k) for both White ('w') and Black ('b') factions
from the Wizard's Chess Collada asset pack (model.dae).

Outputs:
- assets-edited/{faction}_{type}.blend
- public/assets/models/chess/{faction}_{type}.glb
- scratch/all_previews/{faction}_{type}.png (optional --preview flag)
- docs/ASSET_MANIFEST.json
"""

import os
import sys
import json
import math
import argparse
from collections import deque
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = r"c:\Users\Palash\Downloads\Chess\scripts\blender"
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from dae_loader import parse_collada_meshes, create_blender_object

DAE_PATH = r"C:\Users\Palash\.gemini\antigravity\brain\b49a3bae-554f-48a2-898f-66bd98c9c4dc\scratch\wizards-chess-unpacked\model\model.dae"
TEX_SRC = r"c:\Users\Palash\Downloads\Chess\assets-source\wizards-chess\textures"
EDITED_DIR = r"c:\Users\Palash\Downloads\Chess\assets-edited"
OUT_GLB_DIR = r"c:\Users\Palash\Downloads\Chess\public\assets\models\chess"
PREVIEW_DIR = r"C:\Users\Palash\.gemini\antigravity\brain\b49a3bae-554f-48a2-898f-66bd98c9c4dc\scratch\all_previews"
MANIFEST_PATH = r"c:\Users\Palash\Downloads\Chess\docs\ASSET_MANIFEST.json"

os.makedirs(EDITED_DIR, exist_ok=True)
os.makedirs(OUT_GLB_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)
os.makedirs(os.path.dirname(MANIFEST_PATH), exist_ok=True)

SQUARE_COORDS = {
    ('w', 'p'): (-7, 5),
    ('w', 'r'): (-7, 7),
    ('w', 'n'): (-5, 7),
    ('w', 'b'): (-3, 7),
    ('w', 'q'): (-1, 7),
    ('w', 'k'): (1, 7),
    ('b', 'p'): (-7, -5),
    ('b', 'r'): (-7, -7),
    ('b', 'n'): (5, -7),
    ('b', 'b'): (-3, -7),
    ('b', 'q'): (-1, -7),
    ('b', 'k'): (1, -7),
}


def extract_welded_piece_islands(geom, xc, zc):
    pos = geom['positions']
    uvs = geom['uvs']
    faces = geom['faces']
    uv_faces = geom['uv_faces']

    q = np.round(pos * 2000).astype(np.int64)
    dt = np.dtype([('x', np.int64), ('y', np.int64), ('z', np.int64)])
    qv = q.view(dt).ravel()
    _, unique_idx, inv = np.unique(qv, return_index=True, return_inverse=True)
    w_faces = inv[faces]

    adj = [set() for _ in range(len(unique_idx))]
    for a, b, c in w_faces:
        adj[a].add(b); adj[a].add(c)
        adj[b].add(a); adj[b].add(c)
        adj[c].add(a); adj[c].add(b)

    visited = np.zeros(len(unique_idx), dtype=bool)
    vert_to_comp = np.full(len(unique_idx), -1, dtype=np.int32)
    selected_comps = []
    comp_id = 0

    for start in range(len(unique_idx)):
        if visited[start] or not adj[start]:
            continue
        dq = deque([start])
        visited[start] = True
        nodes = []
        while dq:
            u = dq.popleft()
            nodes.append(u)
            vert_to_comp[u] = comp_id
            for v in adj[u]:
                if not visited[v]:
                    visited[v] = True
                    dq.append(v)
        pts = pos[unique_idx[nodes]]
        mean = pts.mean(axis=0)
        if abs(mean[0] - xc) < 0.98 and abs(mean[2] - zc) < 0.98:
            selected_comps.append((comp_id, len(nodes), pts.min(axis=0), pts.max(axis=0), mean))
        comp_id += 1

    islands = []
    face_comp = vert_to_comp[w_faces[:, 0]]
    for cid, _, _, _, _ in selected_comps:
        mask = (face_comp == cid)
        sel_faces = faces[mask]
        used_v, inv_v = np.unique(sel_faces.ravel(), return_inverse=True)
        sub_pos = pos[used_v]
        bx = sub_pos[:, 0] - xc
        by = -(sub_pos[:, 2] - zc)
        bz = sub_pos[:, 1]
        bpos = np.stack([bx, by, bz], axis=1)
        loop_uvs = uvs[uv_faces[mask].ravel()] if (uvs is not None and uv_faces is not None) else None
        islands.append({
            'positions': bpos,
            'faces': inv_v.reshape(-1, 3),
            'loop_uvs': loop_uvs,
            'normals': None,
        })

    min_z = min(isl['positions'][:, 2].min() for isl in islands)
    for isl in islands:
        isl['positions'][:, 2] -= min_z
    return islands


def create_marble_image(name, base_rgb, vein1_rgb, vein2_rgb, seed=42, size=512):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size] / float(size)
    n1 = np.zeros((size, size), dtype=np.float32)
    for freq, amp in [(2, 1.0), (4, 0.5), (8, 0.25), (16, 0.125)]:
        px = rng.uniform(0, 2 * math.pi)
        py = rng.uniform(0, 2 * math.pi)
        n1 += amp * np.sin(2 * math.pi * (x * freq + np.sin(2 * math.pi * y * freq * 0.5 + py) * 0.4) + px)
    veins = np.abs(np.sin((x * 3.2 + y * 2.1 + n1 * 0.65) * math.pi))
    vein_mask = np.clip(1.0 - np.power(veins, 0.35), 0.0, 1.0)
    speckle = rng.normal(0.0, 0.03, (size, size)).astype(np.float32)

    img_arr = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        col = base_rgb[c] * (1.0 - vein_mask * 0.52) + vein1_rgb[c] * (vein_mask * 0.52)
        col = col + (n1 * 0.03) * (vein2_rgb[c] - base_rgb[c]) + speckle
        img_arr[:, :, c] = np.clip(col, 0.0, 1.0)
    img_arr[:, :, 3] = 1.0

    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    img.pixels.foreach_set(img_arr.ravel().tolist())
    img.pack()
    return img


def load_resized_normal(name, src_path, target_size=512):
    img = bpy.data.images.load(src_path, check_existing=False)
    img.name = name
    if img.size[0] > target_size:
        img.scale(target_size, target_size)
    img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def build_pbr_materials(faction, normal_tex_path):
    prefix = "White" if faction == "w" else "Black"
    norm_img = load_resized_normal(f"{prefix}Normal", normal_tex_path, 512)

    if faction == "w":
        stone_img = create_marble_image(
            f"{prefix}MarbleAlbedo",
            base_rgb=(0.76, 0.70, 0.61),
            vein1_rgb=(0.48, 0.42, 0.35),
            vein2_rgb=(0.88, 0.84, 0.77),
            seed=101,
        )
        stone_rough = 0.46
        stone_metal = 0.02
        gold_col = (0.87, 0.67, 0.24, 1.0)
        gold_rough = 0.25
        steel_col = (0.76, 0.80, 0.86, 1.0)
        glow_col = (0.22, 0.78, 1.0, 1.0)
        glow_strength = 3.2
    else:
        stone_img = create_marble_image(
            f"{prefix}ObsidianAlbedo",
            base_rgb=(0.11, 0.125, 0.165),
            vein1_rgb=(0.24, 0.27, 0.35),
            vein2_rgb=(0.055, 0.065, 0.09),
            seed=202,
        )
        stone_rough = 0.28
        stone_metal = 0.20
        gold_col = (0.86, 0.64, 0.23, 1.0)
        gold_rough = 0.25
        steel_col = (0.44, 0.48, 0.55, 1.0)
        glow_col = (1.0, 0.32, 0.14, 1.0)
        glow_strength = 3.0

    mat_stone = bpy.data.materials.new(f"{prefix}Stone")
    nt = mat_stone.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = stone_rough
    bsdf.inputs["Metallic"].default_value = stone_metal

    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = stone_img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

    norm_tex = nt.nodes.new("ShaderNodeTexImage")
    norm_tex.image = norm_img
    norm_map = nt.nodes.new("ShaderNodeNormalMap")
    norm_map.inputs["Strength"].default_value = 0.62
    nt.links.new(norm_tex.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    mat_gold = bpy.data.materials.new(f"{prefix}GoldTrim")
    bsdf_g = mat_gold.node_tree.nodes.get("Principled BSDF")
    bsdf_g.inputs["Base Color"].default_value = gold_col
    bsdf_g.inputs["Metallic"].default_value = 0.91
    bsdf_g.inputs["Roughness"].default_value = gold_rough

    mat_steel = bpy.data.materials.new(f"{prefix}BladeSteel")
    bsdf_s = mat_steel.node_tree.nodes.get("Principled BSDF")
    bsdf_s.inputs["Base Color"].default_value = steel_col
    bsdf_s.inputs["Metallic"].default_value = 0.88
    bsdf_s.inputs["Roughness"].default_value = 0.24

    mat_glow = bpy.data.materials.new(f"{prefix}MagicGlow")
    bsdf_e = mat_glow.node_tree.nodes.get("Principled BSDF")
    bsdf_e.inputs["Base Color"].default_value = glow_col
    bsdf_e.inputs["Emission Color"].default_value = glow_col
    bsdf_e.inputs["Emission Strength"].default_value = glow_strength
    bsdf_e.inputs["Roughness"].default_value = 0.16

    mat_scabbard = bpy.data.materials.new(f"{prefix}ScabbardDark")
    bsdf_sc = mat_scabbard.node_tree.nodes.get("Principled BSDF")
    bsdf_sc.inputs["Base Color"].default_value = (0.14, 0.12, 0.11, 1.0) if faction == "w" else (0.07, 0.07, 0.09, 1.0)
    bsdf_sc.inputs["Metallic"].default_value = 0.25
    bsdf_sc.inputs["Roughness"].default_value = 0.48

    if faction == "w":
        mat_celestial = bpy.data.materials.new("WhiteCelestialBlue")
        bsdf_c = mat_celestial.node_tree.nodes.get("Principled BSDF")
        bsdf_c.inputs["Base Color"].default_value = (0.28, 0.82, 1.0, 1.0)
        bsdf_c.inputs["Emission Color"].default_value = (0.18, 0.72, 1.0, 1.0)
        bsdf_c.inputs["Emission Strength"].default_value = 3.6
        bsdf_c.inputs["Roughness"].default_value = 0.12
    else:
        mat_celestial = bpy.data.materials.new("BlackCelestialAmber")
        bsdf_c = mat_celestial.node_tree.nodes.get("Principled BSDF")
        bsdf_c.inputs["Base Color"].default_value = (1.0, 0.78, 0.24, 1.0)
        bsdf_c.inputs["Emission Color"].default_value = (1.0, 0.56, 0.08, 1.0)
        bsdf_c.inputs["Emission Strength"].default_value = 3.5
        bsdf_c.inputs["Roughness"].default_value = 0.12

    return mat_stone, mat_gold, mat_steel, mat_glow, mat_scabbard, mat_celestial


def decimate_object(obj, target_faces):
    n_faces = len(obj.data.polygons)
    if n_faces <= target_faces:
        return
    ratio = max(0.06, float(target_faces) / float(n_faces))
    mod = obj.modifiers.new(name="Decimate", type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def split_object_by_face_pred(src_obj, pred_fn, name_a, name_b):
    mesh = src_obj.data
    verts = np.array([v.co[:] for v in mesh.vertices], dtype=np.float32)
    uv_layer = mesh.uv_layers.active.data if mesh.uv_layers.active else None
    faces_a, uvs_a = [], []
    faces_b, uvs_b = [], []
    for poly in mesh.polygons:
        v_ids = [mesh.loops[li].vertex_index for li in poly.loop_indices]
        f_uvs = [uv_layer[li].uv[:] for li in poly.loop_indices] if uv_layer else None
        if pred_fn(poly):
            faces_b.append(v_ids)
            if f_uvs:
                uvs_b.extend(f_uvs)
        else:
            faces_a.append(v_ids)
            if f_uvs:
                uvs_a.extend(f_uvs)

    def make_part(name, f_list, uv_list):
        if not f_list:
            return None
        f_arr = np.array(f_list, dtype=np.int32)
        used, inv = np.unique(f_arr.ravel(), return_inverse=True)
        sub = {
            'positions': verts[used],
            'faces': inv.reshape(-1, 3),
            'loop_uvs': np.array(uv_list, dtype=np.float32) if uv_list else None,
            'normals': None,
        }
        obj = create_blender_object(name, sub)
        for m in src_obj.data.materials:
            obj.data.materials.append(m)
        return obj

    obj_a = make_part(name_a, faces_a, uvs_a)
    obj_b = make_part(name_b, faces_b, uvs_b)
    bpy.data.objects.remove(src_obj, do_unlink=True)
    return obj_a, obj_b


def bisect_clean_gold_bands(obj, z_bands, stone_idx=0, gold_idx=1, max_nz=0.76):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for z0, z1 in z_bands:
        for zcut in (z0, z1):
            geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0.0, 0.0, zcut), plane_no=(0.0, 0.0, 1.0))
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        cz = f.calc_center_median().z
        nz = abs(f.normal.z)
        in_band = any(z0 <= cz <= z1 for z0, z1 in z_bands)
        f.material_index = gold_idx if (in_band and nz < max_nz) else stone_idx
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.update()


def bisect_shield_cross_and_rim(obj, stone_idx=0, gold_idx=1, front_normal_sign=1):
    """Carve crisp flush gold border & cross emblem onto shield's outward face (height-proportional)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    verts_z = [v.co.z for v in bm.verts]
    verts_x = [v.co.x for v in bm.verts]
    zmin, zmax = min(verts_z), max(verts_z)
    sh = max(0.1, zmax - zmin)
    zc = (zmin + zmax) * 0.5 + sh * 0.08
    half_bar = sh * 0.065
    rim_pad = sh * 0.10

    planes = [
        ((-half_bar, 0, 0), (1, 0, 0)),
        ((half_bar, 0, 0), (1, 0, 0)),
        ((0, 0, zc - half_bar), (0, 0, 1)),
        ((0, 0, zc + half_bar), (0, 0, 1)),
        ((0, 0, zmin + rim_pad), (0, 0, 1)),
        ((0, 0, zmax - rim_pad), (0, 0, 1)),
    ]
    for pco, pno in planes:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=pco, plane_no=pno)

    bm.faces.ensure_lookup_table()
    max_ax = max(abs(x) for x in verts_x)
    for f in bm.faces:
        c = f.calc_center_median()
        out_face = (f.normal.y * front_normal_sign) > 0.25
        in_cross_v = abs(c.x) < half_bar and (zmin + rim_pad <= c.z <= zmax - rim_pad)
        in_cross_h = abs(c.z - zc) < half_bar and abs(c.x) < max_ax * 0.72
        in_rim = (c.z >= zmax - rim_pad) or (c.z <= zmin + rim_pad)
        if out_face and (in_cross_v or in_cross_h):
            f.material_index = gold_idx
        elif in_rim and abs(f.normal.y) < 0.72:
            f.material_index = gold_idx
        else:
            f.material_index = stone_idx

    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.update()


def add_primitive_mesh(name, bm_fn, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    bm_fn(bm)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def make_torus_bmesh(bm, major_r, minor_r, major_seg=24, minor_seg=8):
    rings = []
    for i in range(major_seg):
        theta = (i / major_seg) * 2 * math.pi
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_seg):
            phi = (j / minor_seg) * 2 * math.pi
            r = major_r + minor_r * math.cos(phi)
            ring.append(bm.verts.new((r * ct, r * st, minor_r * math.sin(phi))))
        rings.append(ring)
    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))


def set_pivot_bottom_center(obj, target_z=None):
    """Shift object vertices so local (0,0,0) sits at bottom center (or min_z) and adjust obj.location."""
    vs = [v.co for v in obj.data.vertices]
    cx = sum(v.x for v in vs) / len(vs)
    cy = sum(v.y for v in vs) / len(vs)
    cz = min(v.z for v in vs) if target_z is None else target_z
    for v in obj.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= cz
    obj.data.update()
    obj.location = (cx, cy, cz)
    return cx, cy, cz


def import_piece_islands(faction, piece_type, geoms):
    gid = "meshId2" if faction == "w" else "meshId3"
    xc, zc = SQUARE_COORDS[(faction, piece_type)]
    norm_tex = os.path.join(TEX_SRC, "lambert3SG_normal.png" if faction == "w" else "lambert2SG_normal.png")
    mats = build_pbr_materials(faction, norm_tex)
    mat_stone, mat_gold, _mat_steel, mat_glow, _mat_scabbard, _mat_celestial = mats

    islands = extract_welded_piece_islands(geoms[gid], xc, zc)
    islands.sort(key=lambda x: -len(x['positions']))

    objs = []
    for i, isl in enumerate(islands):
        o = create_blender_object(f"isl_{i}", isl)
        o.data.materials.append(mat_stone)
        o.data.materials.append(mat_gold)
        o.data.materials.append(mat_glow)
        objs.append(o)

    # Rotate White 180 deg around Z so BOTH White and Black face -Y in Blender (= +Z in Three.js)
    if faction == "w":
        for o in objs:
            for v in o.data.vertices:
                v.co.x = -v.co.x
                v.co.y = -v.co.y
            o.data.update()

    return objs, mats


def refine_pedestal_proportions(pedestal, xy_scale=0.88, z_scale=0.82):
    """Slim bulky octagonal pedestals slightly while preserving stepped architectural profile."""
    z_top = max(v.co.z for v in pedestal.data.vertices)
    for v in pedestal.data.vertices:
        v.co.x *= xy_scale
        v.co.y *= xy_scale
        v.co.z *= z_scale
    pedestal.data.update()
    return z_top * z_scale - z_top


def join_objects(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    return res


def build_sword_assembly(name_prefix, mat_steel, mat_gold, mat_glow, parent, loc=(0, 0, 0), rot=(0, 0, 0)):
    """Build a bold, brutal dark-fantasy warrior broadsword with spiked quillons, ricasso fangs, and rune fuller."""
    sword_root = bpy.data.objects.new(name_prefix, None)
    sword_root.parent = parent
    sword_root.location = loc
    sword_root.rotation_euler = rot
    bpy.context.scene.collection.objects.link(sword_root)

    # Origin (0,0,0) at grip center: broader, longer, more menacing blade (-Z: 0..-1.22), handle (+Z: 0..+0.26)
    add_primitive_mesh(
        f"{name_prefix}_Blade",
        lambda bm: bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.105, radius2=0.016, depth=1.18
        ),
        mat_steel, parent=sword_root, loc=(0.0, 0.0, -0.68), rot=(math.radians(180), 0, math.radians(45)),
    )
    # Razor serrated ricasso fangs above the guard for a fierce war-blade silhouette
    for sx, yaw in [(-0.085, 0.45), (0.085, -0.45)]:
        add_primitive_mesh(
            f"{name_prefix}_RicassoFang_{'L' if sx < 0 else 'R'}",
            lambda bm: bmesh.ops.create_cone(
                bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.042, radius2=0.008, depth=0.18
            ),
            mat_steel, parent=sword_root, loc=(sx, 0.0, -0.24), rot=(0, yaw, math.radians(45)),
        )
    add_primitive_mesh(
        f"{name_prefix}_Fuller",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.030, 0.036, 0.78, 1.0))),
        mat_glow, parent=sword_root, loc=(0.0, 0.0, -0.58),
    )
    add_primitive_mesh(
        f"{name_prefix}_Guard",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.40, 0.068, 0.060, 1.0))),
        mat_gold, parent=sword_root, loc=(0.0, 0.0, -0.09),
    )
    # Clawed forward-curving spiked guard quillons
    for sx, tilt in [(-0.20, 0.55), (0.20, -0.55)]:
        add_primitive_mesh(
            f"{name_prefix}_GuardHorn_{'L' if sx < 0 else 'R'}",
            lambda bm: bmesh.ops.create_cone(
                bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.042, radius2=0.010, depth=0.18
            ),
            mat_gold, parent=sword_root, loc=(sx, 0.0, -0.15), rot=(math.radians(180), tilt, 0),
        )
    add_primitive_mesh(
        f"{name_prefix}_Grip",
        lambda bm: bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=10, radius1=0.034, radius2=0.036, depth=0.25
        ),
        mat_gold, parent=sword_root, loc=(0.0, 0.0, 0.05),
    )
    add_primitive_mesh(
        f"{name_prefix}_Pommel",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.068),
        mat_gold, parent=sword_root, loc=(0.0, 0.0, 0.20),
    )
    tip = bpy.data.objects.new(f"{name_prefix}_Tip", None)
    tip.parent = sword_root
    tip.location = (0.0, 0.0, -1.26)
    bpy.context.scene.collection.objects.link(tip)
    return sword_root


def build_pawn(faction, geoms):
    objs, (mat_stone, mat_gold, mat_steel, mat_glow, mat_scabbard, _mat_celestial) = import_piece_islands(faction, 'p', geoms)
    pedestal_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) < 0.95]
    upper_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) >= 0.95]

    pedestal = join_objects(pedestal_objs, "Pedestal")
    decimate_object(pedestal, 1600)
    bisect_clean_gold_bands(pedestal, [(0.26, 0.35), (0.46, 0.53), (0.68, 0.76)], 0, 1)
    ped_dz = refine_pedestal_proportions(pedestal, xy_scale=0.88, z_scale=0.80)

    upper_objs.sort(key=lambda o: -len(o.data.vertices))
    soldier_full, shield = upper_objs[0], upper_objs[1]
    shield.name = "Shield"

    body, head = split_object_by_face_pred(soldier_full, lambda p: p.center.z >= 1.66, "Body", "Head")
    decimate_object(body, 2100)
    decimate_object(shield, 850)
    decimate_object(head, 1000)

    bisect_clean_gold_bands(body, [(0.82, 0.87)], 0, 1, max_nz=0.82)
    bisect_shield_cross_and_rim(shield, 0, 1, front_normal_sign=1)
    bisect_clean_gold_bands(head, [(1.88, 1.93), (2.00, 2.04)], 0, 1, max_nz=0.92)

    root = bpy.data.objects.new("PawnRoot", None)
    bpy.context.scene.collection.objects.link(root)
    pedestal.parent = root

    body_z0 = min(v.co.z for v in body.data.vertices)
    for v in body.data.vertices:
        v.co.z -= body_z0
    body.location = (0, 0, body_z0 + ped_dz)
    body.parent = root

    for v in shield.data.vertices:
        v.co.z -= body_z0
    shield.parent = body

    neck_z = min(v.co.z for v in head.data.vertices)
    dome_vs = [v.co for v in head.data.vertices if v.co.z >= neck_z + 0.25]
    head_cx = sum(v.x for v in dome_vs) / len(dome_vs)
    head_cy = sum(v.y for v in dome_vs) / len(dome_vs)
    for v in head.data.vertices:
        v.co.x -= head_cx
        v.co.y -= head_cy
        v.co.z -= neck_z
    head.location = (head_cx, head_cy, neck_z - body_z0)
    head.parent = body

    h_zs = [v.co.z for v in head.data.vertices]
    add_primitive_mesh(
        "HelmFinial",
        lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.055),
        mat_gold, parent=head, loc=(0.0, 0.0, max(h_zs) - 0.015),
    )
    for ex in (-0.052, 0.052):
        add_primitive_mesh(
            "VisorGlow_" + ("L" if ex < 0 else "R"),
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.052, 0.05, 0.02, 1.0))),
            mat_glow, parent=head, loc=(ex, -0.132, 0.195),
        )

    # --- Crossed Scabbards on Back (+Y behind Shield) sized for bigger brutal war-blades ---
    scab_z = 0.72
    scab_y = 0.80
    scab_tilt_x = math.radians(-14)  # hug back slope

    for side, sign, tilt_y in [("L", -1, math.radians(-33)), ("R", 1, math.radians(33))]:
        # Offset y slightly between L and R so crossed scabbards layer cleanly without Z-fighting
        sy = scab_y + (0.028 if sign > 0 else -0.018)
        scab_grp = bpy.data.objects.new(f"Scabbard{side}", None)
        scab_grp.parent = body
        scab_grp.location = (0.0, sy, scab_z)
        scab_grp.rotation_euler = (scab_tilt_x, tilt_y, 0.0)
        bpy.context.scene.collection.objects.link(scab_grp)

        # Heavy wide sheath body housing the broader blades cleanly
        add_primitive_mesh(
            f"Scabbard{side}_Tube",
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.16, 0.078, 1.14, 1.0))),
            mat_scabbard, parent=scab_grp, loc=(0.0, 0.0, -0.04),
        )
        add_primitive_mesh(
            f"Scabbard{side}_Throat",
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.19, 0.095, 0.09, 1.0))),
            mat_gold, parent=scab_grp, loc=(0.0, 0.0, 0.53),
        )
        add_primitive_mesh(
            f"Scabbard{side}_Chape",
            lambda bm: bmesh.ops.create_cone(
                bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.072, radius2=0.018, depth=0.18
            ),
            mat_gold, parent=scab_grp, loc=(0.0, 0.0, -0.67), rot=(math.radians(180), 0, math.radians(45)),
        )

        # SheathSocket sits at top of scabbard so sword handle & quillons rise boldly above shoulders
        sheath_sock = bpy.data.objects.new(f"SheathSocket{side}", None)
        sheath_sock.parent = scab_grp
        sheath_sock.location = (0.0, 0.0, 0.66)
        bpy.context.scene.collection.objects.link(sheath_sock)

        # Build the actual Sword parented to SheathSocket (sheathed by default!)
        build_sword_assembly(
            f"Sword{side}", mat_steel, mat_gold, mat_glow,
            parent=sheath_sock, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0),
        )

    # --- Articulated LeftArm & RightArm (Sleek Gold Shoulder Pauldrons + HandSockets) ---
    # Keeps the Pawn's iconic carved crossed arms clean in idle (no dangling duplicate arms!),
    # while pivoting the shoulders cleanly to draw & dual-slash the back-sheathed swords!
    for side, sign in [("L", -1), ("R", 1)]:
        arm_name = "LeftArm" if side == "L" else "RightArm"
        arm = bpy.data.objects.new(arm_name, None)
        arm.parent = body
        arm.location = (sign * 0.42, -0.10, 0.72)
        bpy.context.scene.collection.objects.link(arm)

        # Sculpted gold shoulder pauldron hugging the Pawn's shoulder
        add_primitive_mesh(
            f"{arm_name}_Pauldron",
            lambda bm: bmesh.ops.create_uvsphere(
                bm, u_segments=12, v_segments=8, radius=0.145, matrix=Matrix.Diagonal((1.0, 1.15, 0.62, 1.0))
            ),
            mat_gold, parent=arm, loc=(sign * 0.02, 0.0, 0.03), rot=(0, math.radians(sign * 18), 0),
        )

        # HandSocket positioned at forward grip reach where sword attaches during draw/slash
        hand_sock = bpy.data.objects.new(f"HandSocket{side}", None)
        hand_sock.parent = arm
        hand_sock.location = (sign * 0.04, -0.34, -0.28)
        hand_sock.rotation_euler = (math.radians(-78), 0.0, 0.0)
        bpy.context.scene.collection.objects.link(hand_sock)

    eff = bpy.data.objects.new("EffectOrigin", None)
    eff.parent = body
    eff.location = (0.0, -0.45, 0.55)
    bpy.context.scene.collection.objects.link(eff)

    # Compact Pawn scale: base ~0.75 wide inside 1.20 square, height ~0.88
    root.scale = (0.43, 0.43, 0.43)
    return root


def build_rook(faction, geoms):
    objs, (mat_stone, mat_gold, mat_steel, mat_glow, _scab, _cel) = import_piece_islands(faction, 'r', geoms)
    # Identify the 4 raw Collada islands accurately:
    # [0]=tower (~8413), [1]=turret guardian (~1320), [2]=front gauntlets/belt (~1238), [3]=kite shield (~303, x:0.42..1.41)
    objs.sort(key=lambda o: -len(o.data.vertices))
    tower_full = objs[0]
    turret_main = objs[1]
    turret_front = objs[2] if len(objs) > 2 else None
    kite_shield = objs[3] if len(objs) > 3 else None

    decimate_object(tower_full, 2800)
    decimate_object(turret_main, 1600)
    if turret_front:
        decimate_object(turret_front, 800)
    if kite_shield:
        decimate_object(kite_shield, 500)

    # Compress tower shaft Z gently (4.11 -> 3.05) while keeping base sturdy
    for v in tower_full.data.vertices:
        if v.co.z > 1.0:
            v.co.z = 1.0 + (v.co.z - 1.0) * 0.66
    tower_full.data.update()

    # Shift upper pieces down by tower compression (-1.06)
    dz = -1.06
    upper_parts = [turret_main] + ([turret_front] if turret_front else []) + ([kite_shield] if kite_shield else [])
    for o in upper_parts:
        for v in o.data.vertices:
            v.co.z += dz
        o.data.update()

    # Gold rings on tower base, mid-corbel, and battlement ring
    bisect_clean_gold_bands(tower_full, [(0.24, 0.34), (0.62, 0.72), (2.40, 2.52), (2.90, 3.06)], 0, 1, max_nz=0.80)

    # Join turret_main + turret_front cleanly (do NOT slice across the shield face so there are zero jagged seams)
    turret_joined = join_objects([turret_main] + ([turret_front] if turret_front else []), "TurretJoined")
    for p in turret_joined.data.polygons:
        p.material_index = 0

    # Separate Head (helmet >= 4.02 after -1.06 shift) vs Body (intact armored torso)
    body, head = split_object_by_face_pred(turret_joined, lambda p: p.center.z >= 4.02, "Body", "Head")
    if head is None:
        head = body
    else:
        for p in head.data.polygons:
            p.material_index = 0
        bisect_clean_gold_bands(head, [(4.35, 4.48)], 0, 1, max_nz=0.90)

    for p in body.data.polygons:
        p.material_index = 0
    bisect_clean_gold_bands(body, [(3.50, 3.64)], 0, 1, max_nz=0.85)

    if kite_shield:
        for p in kite_shield.data.polygons:
            p.material_index = 0  # Clean solid marble/obsidian fortress shield body

    root = bpy.data.objects.new("RookRoot", None)
    bpy.context.scene.collection.objects.link(root)

    # Pedestal = fortress tower with 4 heavy corner buttresses, overhanging cornice & 8 crenellated merlons
    tower_full.name = "Pedestal"
    tower_full.parent = root

    for i in range(4):
        ang = (i / 4) * 2 * math.pi + math.pi / 4
        bx, by = math.cos(ang) * 0.78, math.sin(ang) * 0.78
        add_primitive_mesh(
            f"RookButtress_{i}",
            lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.16, radius2=0.11, depth=1.95),
            mat_stone, parent=tower_full, loc=(bx, by, 1.56),
        )
        add_primitive_mesh(
            f"RookButtressCap_{i}",
            lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.135, radius2=0.05, depth=0.18),
            mat_gold, parent=tower_full, loc=(bx, by, 2.58),
        )

    add_primitive_mesh(
        "RookCornice",
        lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.72, radius2=0.88, depth=0.28),
        mat_stone, parent=tower_full, loc=(0, 0, 2.74),
    )
    add_primitive_mesh(
        "RookCorniceGold",
        lambda bm: make_torus_bmesh(bm, 0.85, 0.038, 28, 8),
        mat_gold, parent=tower_full, loc=(0, 0, 2.86),
    )

    for i in range(8):
        ang = (i / 8) * 2 * math.pi + math.pi / 8
        mx, my = math.cos(ang) * 0.80, math.sin(ang) * 0.80
        add_primitive_mesh(
            f"RookMerlon_{i}",
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.26, 0.22, 0.34, 1.0))),
            mat_stone, parent=tower_full, loc=(mx, my, 3.04), rot=(0, 0, ang),
        )
        add_primitive_mesh(
            f"RookMerlonCap_{i}",
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.29, 0.25, 0.07, 1.0))),
            mat_gold, parent=tower_full, loc=(mx, my, 3.22), rot=(0, 0, ang),
        )

    body.name = "Body"
    body.parent = root
    bx0, by0, bz0 = set_pivot_bottom_center(body)

    # Heavy Fortress Guardian Pauldrons & Gorget seated accurately on Body shoulders
    b_zs = [v.co.z for v in body.data.vertices]
    b_top = max(b_zs) if b_zs else 1.0
    add_primitive_mesh(
        "RookGorget",
        lambda bm: make_torus_bmesh(bm, 0.32, 0.044, 24, 8),
        mat_gold, parent=body, loc=(0.0, -0.02, b_top * 0.92),
    )
    for side_lbl, sx, srot in [("L", -0.46, 0.25), ("R", 0.40, -0.25)]:
        rp = add_primitive_mesh(
            f"RookPauldron{side_lbl}",
            lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.19),
            mat_stone, parent=body, loc=(sx, -0.02, b_top * 0.84),
        )
        rp.scale = (1.1, 0.9, 0.72)
        add_primitive_mesh(
            f"RookPauldronTrim{side_lbl}",
            lambda bm: make_torus_bmesh(bm, 0.18, 0.024, 18, 6),
            mat_gold, parent=body, loc=(sx, -0.02, b_top * 0.80), rot=(math.radians(84), srot, 0),
        )

    if head is not body:
        head.name = "Head"
        head.parent = body
        hx, hy, hz = set_pivot_bottom_center(head)
        head.location = (hx - bx0, hy - by0, hz - bz0)
        h_zs = [v.co.z for v in head.data.vertices]
        h_max = max(h_zs) if h_zs else 0.6
        add_primitive_mesh(
            "RookVisor",
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.18, 0.08, 0.036, 1.0))),
            mat_glow, parent=head, loc=(0.0, -0.22, h_max * 0.48),
        )
        add_primitive_mesh(
            "RookCrest",
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.08, 0.26, 0.14, 1.0))),
            mat_gold, parent=head, loc=(0.0, 0.0, h_max + 0.04),
        )

    # Fortress Kite Shield mounted cleanly on LeftArm with centered gold Fortress Cross & Boss
    left_arm = bpy.data.objects.new("LeftArm", None)
    left_arm.parent = body
    left_arm.location = (0.45, -0.40, b_top * 0.56)
    bpy.context.scene.collection.objects.link(left_arm)

    if kite_shield:
        for v in kite_shield.data.vertices:
            v.co.x -= (bx0 + 0.45)
            v.co.y -= (by0 - 0.40)
            v.co.z -= (bz0 + b_top * 0.56)
        kite_shield.name = "RookShield"
        kite_shield.parent = left_arm
        for p in kite_shield.data.polygons:
            p.material_index = 0
        s_verts = [v.co for v in kite_shield.data.vertices]
        scx = (min(v.x for v in s_verts) + max(v.x for v in s_verts)) * 0.5
        scy = min(v.y for v in s_verts)
        scz = (min(v.z for v in s_verts) + max(v.z for v in s_verts)) * 0.5 + 0.08
    else:
        scx, scy, scz = 0.0, -0.10, 0.0

    add_primitive_mesh(
        "RookShieldBoss",
        lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.14, radius2=0.05, depth=0.10),
        mat_gold, parent=left_arm,
        loc=(scx, scy - 0.02, scz),
        rot=(math.radians(90), 0, 0),
    )
    add_primitive_mesh(
        "RookShieldCrossV",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.08, 0.05, 0.92, 1.0))),
        mat_gold, parent=left_arm, loc=(scx, scy - 0.015, scz - 0.04),
    )
    add_primitive_mesh(
        "RookShieldCrossH",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.72, 0.05, 0.08, 1.0))),
        mat_gold, parent=left_arm, loc=(scx, scy - 0.015, scz + 0.08),
    )

    right_arm = bpy.data.objects.new("RightArm", None)
    right_arm.parent = body
    right_arm.location = (-0.42, -0.15, b_top * 0.62)
    bpy.context.scene.collection.objects.link(right_arm)

    eff = bpy.data.objects.new("EffectOrigin", None)
    eff.parent = left_arm
    eff.location = (scx, scy - 0.12, scz)
    bpy.context.scene.collection.objects.link(eff)

    # Tower scale: sturdy wide fortress silhouette (height ~1.62)
    root.scale = (0.45, 0.45, 0.36)
    return root


def build_knight(faction, geoms):
    objs, (mat_stone, mat_gold, mat_steel, mat_glow, _scab, _cel) = import_piece_islands(faction, 'n', geoms)
    # Knight islands by wverts/Z:
    # pedestal (<0.95): ~2 islands; upper: horse body, rider torso, horse head/neck, mace, saddle, rider head, snout
    pedestal_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) < 0.95]
    upper_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) >= 0.95]

    pedestal = join_objects(pedestal_objs, "Pedestal")
    decimate_object(pedestal, 1400)
    bisect_clean_gold_bands(pedestal, [(0.26, 0.35), (0.46, 0.53), (0.68, 0.76)], 0, 1)
    ped_dz = refine_pedestal_proportions(pedestal, xy_scale=0.88, z_scale=0.82)

    upper_objs.sort(key=lambda o: -len(o.data.vertices))
    # [0]=horse body (14178), [1]=rider torso (6274), [2]=horse neck/head (5484), [3]=mace (4992),
    # [4]=saddle (4290), [5]=rider head (2964), [6]=horse snout/chamfron (1730)
    budgets = [2800, 1500, 1300, 750, 600, 750, 500]
    for idx, o in enumerate(upper_objs):
        decimate_object(o, budgets[idx] if idx < len(budgets) else 450)
        for p in o.data.polygons:
            p.material_index = 0

    root = bpy.data.objects.new("KnightRoot", None)
    bpy.context.scene.collection.objects.link(root)
    pedestal.parent = root

    steed = bpy.data.objects.new("Steed", None)
    steed.parent = root
    steed.location = (0, 0, 0.77 + ped_dz)
    bpy.context.scene.collection.objects.link(steed)

    # Horse body
    horse_body = upper_objs[0]
    horse_body.name = "Body"
    horse_body.parent = steed
    for v in horse_body.data.vertices:
        v.co.z -= 0.77
    bisect_clean_gold_bands(horse_body, [(0.06, 0.16)], 0, 1, max_nz=0.85)  # Gold hooves

    # Saddle (index 4) -> Gold armor!
    if len(upper_objs) > 4:
        saddle = upper_objs[4]
        saddle.name = "SaddleArmor"
        saddle.parent = horse_body
        for v in saddle.data.vertices:
            v.co.z -= 0.77
        for p in saddle.data.polygons:
            p.material_index = 1

    # Horse neck & head (index 2) + snout chamfron (index 6)
    steed_neck = bpy.data.objects.new("SteedNeck", None)
    steed_neck.parent = steed
    steed_neck.location = (0, -0.35, 1.55)
    bpy.context.scene.collection.objects.link(steed_neck)

    # Rider raised flail weapon head (index 2: spiked mace ball near rider's right hand)
    right_arm = bpy.data.objects.new("RightArm", None)
    right_arm.parent = steed
    right_arm.location = (-0.30, 0.30, 2.75)
    bpy.context.scene.collection.objects.link(right_arm)

    prefix = "White" if faction == "w" else "Black"
    mat_knight_glow = bpy.data.materials.new(f"{prefix}KnightWeaponGlow")
    bsdf_k = mat_knight_glow.node_tree.nodes.get("Principled BSDF")
    k_glow = (0.34, 0.84, 1.0, 1.0) if faction == "w" else (1.0, 0.68, 0.18, 1.0)
    bsdf_k.inputs["Base Color"].default_value = k_glow
    bsdf_k.inputs["Emission Color"].default_value = k_glow
    bsdf_k.inputs["Emission Strength"].default_value = 1.45
    bsdf_k.inputs["Roughness"].default_value = 0.22

    flail_loc = (-0.25, 0.36, 0.72)
    if len(upper_objs) > 2:
        flail = upper_objs[2]
        flail.name = "KnightMace"
        flail.parent = right_arm
        for v in flail.data.vertices:
            v.co.x += 0.30
            v.co.y -= 0.30
            v.co.z -= (0.77 + 2.75)
        for p in flail.data.polygons:
            p.material_index = 1  # Gold spiked flail ball!
        fvs = [v.co for v in flail.data.vertices]
        if fvs:
            flail_loc = (
                sum(v.x for v in fvs) / len(fvs),
                sum(v.y for v in fvs) / len(fvs),
                sum(v.z for v in fvs) / len(fvs),
            )

    # Subtle enchanted glow core & delicate rune ring nested inside the spiked flail head
    add_primitive_mesh(
        "KnightMaceGlowCore",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.086),
        mat_knight_glow, parent=right_arm, loc=flail_loc,
    )
    add_primitive_mesh(
        "KnightMaceRuneRing",
        lambda bm: make_torus_bmesh(bm, 0.165, 0.014, 24, 8),
        mat_knight_glow, parent=right_arm, loc=flail_loc, rot=(math.radians(58), math.radians(24), 0),
    )

    if len(upper_objs) > 6:
        snout = upper_objs[6]
        snout.name = "HorseChamfron"
        snout.parent = steed_neck
        for v in snout.data.vertices:
            v.co.y += 0.35
            v.co.z -= (0.77 + 1.55)
        for p in snout.data.polygons:
            p.material_index = 1  # Gold chamfron plate!

    # Rider torso (index 1)
    if len(upper_objs) > 1:
        rider = upper_objs[1]
        rider.name = "RiderTorso"
        rider.parent = steed
        for v in rider.data.vertices:
            v.co.z -= 0.77
        bisect_clean_gold_bands(rider, [(2.15, 2.28), (3.15, 3.26)], 0, 1, max_nz=0.88)

    # Rider head (index 5)
    if len(upper_objs) > 5:
        r_head = upper_objs[5]
        r_head.name = "Head"
        r_head.parent = steed
        for v in r_head.data.vertices:
            v.co.z -= 0.77
        hx, hy, hz = set_pivot_bottom_center(r_head)
        bisect_clean_gold_bands(r_head, [(0.32, 0.42)], 0, 1, max_nz=0.90)
        add_primitive_mesh(
            "RiderVisor",
            lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.15, 0.08, 0.03, 1.0))),
            mat_glow, parent=r_head, loc=(0, -0.16, 0.25),
        )

    # Horse chest reins / harness (index 3) attached cleanly to steed
    if len(upper_objs) > 3:
        reins = upper_objs[3]
        reins.name = "HorseChestReins"
        reins.parent = steed
        for v in reins.data.vertices:
            v.co.z -= 0.77
        for p in reins.data.polygons:
            p.material_index = 1  # Gold bridle & breastplate trim

    eff = bpy.data.objects.new("EffectOrigin", None)
    eff.parent = right_arm
    eff.location = flail_loc
    bpy.context.scene.collection.objects.link(eff)

    # Scale: Pedestal ~0.84 wide, total height ~1.70
    root.scale = (0.43, 0.43, 0.37)
    return root


def build_bishop(faction, geoms):
    objs, (mat_stone, mat_gold, mat_steel, mat_glow, _scab, _cel) = import_piece_islands(faction, 'b', geoms)
    pedestal_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) < 0.95]
    upper_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) >= 0.95]

    pedestal = join_objects(pedestal_objs, "Pedestal")
    decimate_object(pedestal, 1500)
    bisect_clean_gold_bands(pedestal, [(0.26, 0.35), (0.46, 0.53), (0.68, 0.76)], 0, 1)
    ped_dz = refine_pedestal_proportions(pedestal, xy_scale=0.88, z_scale=0.82)

    # Upper islands: cape (1383), mitre head (1090), body (1010), crook staff (896)
    upper_objs.sort(key=lambda o: -len(o.data.vertices))
    # Identify by bounds: mitre has min_z > 4.2; staff has max_z > 6.1 and narrow X or offset X
    mitre = max(upper_objs, key=lambda o: min(v.co.z for v in o.data.vertices))
    staff = max([o for o in upper_objs if o is not mitre], key=lambda o: abs(sum(v.co.x for v in o.data.vertices)/len(o.data.vertices)))
    rest = [o for o in upper_objs if o is not mitre and o is not staff]

    body = join_objects(rest, "Body")
    decimate_object(body, 2200)
    decimate_object(mitre, 1000)
    decimate_object(staff, 1000)

    bisect_clean_gold_bands(body, [(0.86, 0.98)], 0, 1, max_nz=0.86)
    bisect_clean_gold_bands(mitre, [(4.82, 4.96)], 0, 1, max_nz=0.90)
    for p in staff.data.polygons:
        p.material_index = 1  # Polished antique gold Shepherd's Crook!

    root = bpy.data.objects.new("BishopRoot", None)
    bpy.context.scene.collection.objects.link(root)
    pedestal.parent = root

    body_z0 = min(v.co.z for v in body.data.vertices)
    for v in body.data.vertices:
        v.co.z -= body_z0
    body.location = (0, 0, body_z0 + ped_dz)
    body.parent = root

    mitre.name = "Head"
    mitre.parent = body
    hx, hy, hz = set_pivot_bottom_center(mitre)
    mitre.location = (hx, hy, hz - body_z0)
    m_zs = [v.co.z for v in mitre.data.vertices]
    add_primitive_mesh(
        "BishopGem",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.075),
        mat_glow, parent=mitre, loc=(0, -0.22, max(m_zs) * 0.48),
    )

    right_arm = bpy.data.objects.new("RightArm", None)
    right_arm.parent = body
    right_arm.location = (0.42, -0.15, 2.8)
    bpy.context.scene.collection.objects.link(right_arm)
    staff.name = "CrookStaff"
    staff.parent = right_arm
    for v in staff.data.vertices:
        v.co.x -= 0.42
        v.co.y += 0.15
        v.co.z -= (body_z0 + 2.8)

    # Glowing Arcane Orb inside the Shepherd's Crook hook!
    s_zs = [v.co.z for v in staff.data.vertices]
    s_xs = [v.co.x for v in staff.data.vertices]
    s_ys = [v.co.y for v in staff.data.vertices]
    orb_loc = (sum(s_xs)/len(s_xs), sum(s_ys)/len(s_ys), max(s_zs) - 0.38)
    add_primitive_mesh(
        "CrookOrb",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.14),
        mat_glow, parent=right_arm, loc=orb_loc,
    )
    eff = bpy.data.objects.new("EffectOrigin", None)
    eff.parent = right_arm
    eff.location = orb_loc
    bpy.context.scene.collection.objects.link(eff)

    # Scale: Base ~0.85, Height ~1.80
    root.scale = (0.43, 0.43, 0.285)
    return root


def build_queen(faction, geoms):
    objs, (mat_stone, mat_gold, mat_steel, mat_glow, _scab, mat_celestial) = import_piece_islands(faction, 'q', geoms)
    pedestal_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) < 0.95]
    upper_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) >= 0.95]

    pedestal = join_objects(pedestal_objs, "Pedestal")
    decimate_object(pedestal, 1500)
    bisect_clean_gold_bands(pedestal, [(0.26, 0.35), (0.46, 0.53), (0.68, 0.76)], 0, 1)
    ped_dz = refine_pedestal_proportions(pedestal, xy_scale=0.88, z_scale=0.82)

    queen_full = join_objects(upper_objs, "QueenFull")
    decimate_object(queen_full, 4200)

    body, head = split_object_by_face_pred(queen_full, lambda p: p.center.z >= 4.48, "Body", "Head")
    # Clean bottom robe hem only (no jagged mid-robe horizontal stripes!)
    bisect_clean_gold_bands(body, [(0.86, 0.98)], 0, 1, max_nz=0.86)
    for p in head.data.polygons:
        p.material_index = 0

    root = bpy.data.objects.new("QueenRoot", None)
    bpy.context.scene.collection.objects.link(root)
    pedestal.parent = root

    body_z0 = min(v.co.z for v in body.data.vertices)
    for v in body.data.vertices:
        v.co.z -= body_z0
    body.location = (0, 0, body_z0 + ped_dz)
    body.parent = root

    # Fitted Royal Gold Collar Trim tucked neatly around Queen's neck collar
    add_primitive_mesh(
        "QueenCollar",
        lambda bm: make_torus_bmesh(bm, 0.34, 0.038, 28, 10),
        mat_gold, parent=body, loc=(0, -0.04, 3.92),
    )

    head.parent = body
    hx, hy, hz = set_pivot_bottom_center(head)
    head.location = (hx, hy, hz - body_z0)
    h_zs = [v.co.z for v in head.data.vertices]

    # Ornate Gothic 6-point Tiara Crown + sapphire celestial crown jewel
    crown_z = max(h_zs) - 0.12
    add_primitive_mesh(
        "QueenCirclet",
        lambda bm: make_torus_bmesh(bm, 0.26, 0.036, 28, 10),
        mat_gold, parent=head, loc=(0, 0, crown_z),
    )
    for i in range(6):
        a = (i / 6) * 2 * math.pi + math.pi / 6
        add_primitive_mesh(
            f"QueenSpike_{i}",
            lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.058, radius2=0.01, depth=0.26),
            mat_gold, parent=head, loc=(math.cos(a) * 0.25, math.sin(a) * 0.25, crown_z + 0.13),
        )
    add_primitive_mesh(
        "QueenCrownGem",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.072),
        mat_celestial, parent=head, loc=(0, -0.26, crown_z + 0.02),
    )

    # Articulated LeftArm (casting gesture pivot, no floating bracelet ring)
    left_arm = bpy.data.objects.new("LeftArm", None)
    left_arm.parent = body
    left_arm.location = (-0.56, -0.14, 3.20)
    bpy.context.scene.collection.objects.link(left_arm)

    # --- Majestic Celestial Staff (RightArm) ---
    right_arm = bpy.data.objects.new("RightArm", None)
    right_arm.parent = body
    right_arm.location = (0.72, -0.30, 2.70)
    bpy.context.scene.collection.objects.link(right_arm)

    # Tapered fluted antique-gold staff shaft (balanced royal length)
    add_primitive_mesh(
        "StaffShaft",
        lambda bm: bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.034, radius2=0.050, depth=3.45
        ),
        mat_gold, parent=right_arm, loc=(0, 0, -0.45),
    )
    # Ornate gold collar rings along the shaft
    for rz, rr in [(-2.12, 0.065), (-0.80, 0.065), (0.45, 0.070), (1.12, 0.095), (1.32, 0.155)]:
        add_primitive_mesh(
            f"StaffCollar_{int((rz+3)*100)}",
            lambda bm, r=rr: make_torus_bmesh(bm, r, 0.026, 22, 8),
            mat_gold, parent=right_arm, loc=(0, 0, rz),
        )
    # Bottom spear finial
    add_primitive_mesh(
        "StaffButtFinial",
        lambda bm: bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.055, radius2=0.008, depth=0.26
        ),
        mat_gold, parent=right_arm, loc=(0, 0, -2.26), rot=(math.radians(180), 0, 0),
    )
    # 4-Prong Golden Filigree Crown Cradle holding the floating crystal
    for i in range(4):
        a = (i / 4) * 2 * math.pi + math.pi / 4
        add_primitive_mesh(
            f"StaffCradleProng_{i}",
            lambda bm: bmesh.ops.create_cone(
                bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.042, radius2=0.014, depth=0.58
            ),
            mat_gold, parent=right_arm,
            loc=(math.cos(a) * 0.17, math.sin(a) * 0.17, 1.56),
            rot=(math.sin(a) * -0.28, math.cos(a) * 0.28, 0),
        )

    # Large Floating Celestial Blue Crystal (nested above the golden cradle at z=1.82)
    crystal_z = 1.82
    add_primitive_mesh(
        "QueenCrystal",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.22),
        mat_celestial, parent=right_arm, loc=(0, 0, crystal_z),
    )
    # Sharp crystal spire facets inside QueenCrystal (tall octahedron diamond)
    add_primitive_mesh(
        "QueenCrystalSpire",
        lambda bm: bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.19, radius2=0.01, depth=0.52
        ),
        mat_celestial, parent=right_arm, loc=(0, 0, crystal_z + 0.16),
    )
    add_primitive_mesh(
        "QueenCrystalSpireBot",
        lambda bm: bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.19, radius2=0.01, depth=0.38
        ),
        mat_celestial, parent=right_arm, loc=(0, 0, crystal_z - 0.14), rot=(math.radians(180), 0, 0),
    )

    # Two concentric rotating magical rings around the crystal
    add_primitive_mesh(
        "QueenStaffRingA",
        lambda bm: make_torus_bmesh(bm, 0.34, 0.022, 32, 8),
        mat_gold, parent=right_arm, loc=(0, 0, crystal_z), rot=(math.radians(65), math.radians(20), 0),
    )
    add_primitive_mesh(
        "QueenStaffRingB",
        lambda bm: make_torus_bmesh(bm, 0.42, 0.018, 32, 8),
        mat_celestial, parent=right_arm, loc=(0, 0, crystal_z), rot=(math.radians(-55), math.radians(-28), 0),
    )

    eff = bpy.data.objects.new("EffectOrigin", None)
    eff.parent = right_arm
    eff.location = (0, 0, crystal_z)
    bpy.context.scene.collection.objects.link(eff)

    # Scale: Base ~0.78 wide, Height ~2.00
    root.scale = (0.445, 0.445, 0.35)
    return root


def build_king(faction, geoms):
    objs, (mat_stone, mat_gold, mat_steel, mat_glow, _scab, mat_celestial) = import_piece_islands(faction, 'k', geoms)
    pedestal_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) < 0.95]
    upper_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) >= 0.95]

    pedestal = join_objects(pedestal_objs, "Pedestal")
    decimate_object(pedestal, 1500)
    bisect_clean_gold_bands(pedestal, [(0.26, 0.35), (0.46, 0.53), (0.68, 0.76)], 0, 1)
    ped_dz = refine_pedestal_proportions(pedestal, xy_scale=0.88, z_scale=0.82)

    # Identify Head (highest min_z > 4.4), Sword (narrow tall front island z: 0.77..4.41), Hands/Gorget (z:4.12..4.85), Body
    upper_objs.sort(key=lambda o: -len(o.data.vertices))
    head = max(upper_objs, key=lambda o: min(v.co.z for v in o.data.vertices))
    rem = [o for o in upper_objs if o is not head]
    # Sword extends down to ~0.77 and sits in front (-Y); Body is larger/wider
    sword = min(rem, key=lambda o: max(v.co.x for v in o.data.vertices) - min(v.co.x for v in o.data.vertices) if min(v.co.z for v in o.data.vertices) < 1.5 else 999)
    body_parts = [o for o in rem if o is not sword]
    body = join_objects(body_parts, "Body")

    decimate_object(body, 2800)
    decimate_object(head, 1100)
    decimate_object(sword, 900)

    bisect_clean_gold_bands(body, [(0.86, 0.98)], 0, 1, max_nz=0.86)
    for p in head.data.polygons:
        p.material_index = 0
    # Greatsword: steel blade + gold crossguard & hilt (z >= 3.35)
    for p in sword.data.polygons:
        p.material_index = 1 if p.center.z >= 3.35 else 0
    sword.data.materials[0] = mat_steel

    root = bpy.data.objects.new("KingRoot", None)
    bpy.context.scene.collection.objects.link(root)
    pedestal.parent = root

    body_z0 = min(v.co.z for v in body.data.vertices)
    for v in body.data.vertices:
        v.co.z -= body_z0
    body.location = (0, 0, body_z0 + ped_dz)
    body.parent = root

    # Regal Royal Collar & Armored Shoulder Pauldrons + Sovereign Breastplate Crest
    add_primitive_mesh(
        "KingCollar",
        lambda bm: make_torus_bmesh(bm, 0.47, 0.056, 30, 10),
        mat_gold, parent=body, loc=(0, -0.02, 3.68),
    )
    for side_lbl, sx, tilt_y in [("L", -0.60, 0.28), ("R", 0.60, -0.28)]:
        p_cap = add_primitive_mesh(
            f"KingPauldron{side_lbl}",
            lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.24),
            mat_stone, parent=body, loc=(sx, -0.05, 3.55),
        )
        p_cap.scale = (1.15, 0.95, 0.72)
        add_primitive_mesh(
            f"KingPauldronTrim{side_lbl}",
            lambda bm: make_torus_bmesh(bm, 0.23, 0.032, 22, 8),
            mat_gold, parent=body, loc=(sx, -0.05, 3.50), rot=(math.radians(82), tilt_y, 0),
        )
        add_primitive_mesh(
            f"KingPauldronCrest{side_lbl}",
            lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.055, radius2=0.012, depth=0.18),
            mat_gold, parent=body, loc=(sx * 1.05, -0.05, 3.74), rot=(0, tilt_y * 1.2, 0),
        )

    add_primitive_mesh(
        "KingChestCrest",
        lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.22, radius2=0.14, depth=0.09),
        mat_gold, parent=body, loc=(0, -0.42, 3.06), rot=(math.radians(84), 0, 0),
    )
    add_primitive_mesh(
        "KingChestGem",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.068),
        mat_glow, parent=body, loc=(0, -0.47, 3.06),
    )

    head.name = "Head"
    head.parent = body
    hx, hy, hz = set_pivot_bottom_center(head)
    head.location = (hx, hy, hz - body_z0)
    h_zs = [v.co.z for v in head.data.vertices]

    # Ornate Multi-Tiered Gothic Imperial Sovereign Crown + Jewelled Diadem & Monde Cross
    crown_z = max(h_zs) - 0.16
    add_primitive_mesh(
        "KingCrownBase",
        lambda bm: make_torus_bmesh(bm, 0.245, 0.048, 32, 10),
        mat_gold, parent=head, loc=(0, 0.01, crown_z),
    )
    add_primitive_mesh(
        "KingCrownUpperRim",
        lambda bm: make_torus_bmesh(bm, 0.265, 0.025, 32, 8),
        mat_gold, parent=head, loc=(0, 0.01, crown_z + 0.08),
    )
    # 8 alternating sovereign fleur-de-lis / diamond crown peaks
    for i in range(8):
        a = (i / 8) * 2 * math.pi
        is_major = (i % 2 == 0)
        spire_h = 0.30 if is_major else 0.19
        spire_r = 0.064 if is_major else 0.046
        px = math.cos(a) * 0.255
        py = 0.01 + math.sin(a) * 0.255
        add_primitive_mesh(
            f"KingCrownPeak_{i}",
            lambda bm, r=spire_r, d=spire_h: bmesh.ops.create_cone(
                bm, cap_ends=True, cap_tris=False, segments=6, radius1=r, radius2=0.012, depth=d
            ),
            mat_gold, parent=head, loc=(px, py, crown_z + 0.07 + spire_h * 0.5),
            rot=(-math.sin(a) * 0.14, math.cos(a) * 0.14, 0),
        )
        if is_major:
            # Cardinal royal jewel cabochons set flush into crown band
            add_primitive_mesh(
                f"KingCrownJewel_{i}",
                lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.046),
                mat_glow, parent=head, loc=(math.cos(a) * 0.282, 0.01 + math.sin(a) * 0.282, crown_z + 0.03),
            )

    # 4 arched imperial diadem bands converging high above a glowing royal power orb
    for i in range(4):
        arch_ang = (i / 4) * 2 * math.pi
        for step_idx in range(4):
            t_s = (step_idx + 0.5) / 4.0
            phi_s = t_s * (math.pi * 0.48)
            r_arch = 0.258 * math.cos(phi_s)
            z_arch = crown_z + 0.16 + 0.34 * math.sin(phi_s)
            pitch = (math.pi * 0.5 - phi_s) * 0.88
            add_primitive_mesh(
                f"KingArch_{i}_{step_idx}",
                lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.055, 0.042, 0.125, 1.0))),
                mat_gold, parent=head,
                loc=(math.cos(arch_ang) * r_arch, 0.01 + math.sin(arch_ang) * r_arch, z_arch),
                rot=(0, pitch, arch_ang),
            )

    # Radiant Royal Crown Energy Orb & Spinning Arcane Crown Halo (White=Blue/Cyan, Black=Gold/Amber)
    orb_z = crown_z + 0.32
    add_primitive_mesh(
        "KingCrownOrb",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.135),
        mat_celestial, parent=head, loc=(0, 0.01, orb_z),
    )
    add_primitive_mesh(
        "KingCrownRingA",
        lambda bm: make_torus_bmesh(bm, 0.195, 0.016, 28, 8),
        mat_celestial, parent=head, loc=(0, 0.01, orb_z), rot=(math.radians(62), math.radians(22), 0),
    )

    # Royal Monde Orb & flared Cross Pattee Finial above the arch apex
    apex_z = crown_z + 0.53
    add_primitive_mesh(
        "KingMondeOrb",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.078),
        mat_gold, parent=head, loc=(0, 0.01, apex_z),
    )
    add_primitive_mesh(
        "KingCrossV",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.056, 0.050, 0.26, 1.0))),
        mat_gold, parent=head, loc=(0, 0.01, apex_z + 0.15),
    )
    add_primitive_mesh(
        "KingCrossH",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.20, 0.050, 0.056, 1.0))),
        mat_gold, parent=head, loc=(0, 0.01, apex_z + 0.19),
    )
    add_primitive_mesh(
        "KingVisorGlow",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.20, 0.08, 0.032, 1.0))),
        mat_glow, parent=head, loc=(0, -0.26, max(h_zs) * 0.48),
    )

    # Greatsword in RightArm (KingSwordRune parented to KingGreatsword so sword drops cleanly intact on checkmate!)
    right_arm = bpy.data.objects.new("RightArm", None)
    right_arm.parent = body
    right_arm.location = (0.0, -0.52, 2.9)
    bpy.context.scene.collection.objects.link(right_arm)
    sword.name = "KingGreatsword"
    sword.parent = right_arm
    for v in sword.data.vertices:
        v.co.y += 0.52
        v.co.z -= (body_z0 + 2.9)

    add_primitive_mesh(
        "KingSwordRune",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.025, 0.06, 1.6, 1.0))),
        mat_glow, parent=sword, loc=(0, -0.04, -1.2),
    )
    eff = bpy.data.objects.new("EffectOrigin", None)
    eff.parent = right_arm
    eff.location = (0, 0, -2.5)
    bpy.context.scene.collection.objects.link(eff)

    # Scale: Tallest & most imposing piece on the board! Base ~0.91 wide, Height ~2.12
    root.scale = (0.46, 0.46, 0.365)
    return root


BUILDERS = {
    'p': build_pawn,
    'r': build_rook,
    'n': build_knight,
    'b': build_bishop,
    'q': build_queen,
    'k': build_king,
}


def render_preview(faction, piece_type, root_obj):
    scene = bpy.context.scene
    avail_engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in avail_engines else 'BLENDER_EEVEE'
    scene.render.resolution_x = 480
    scene.render.resolution_y = 480

    world = bpy.data.worlds.new("World")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.08, 0.09, 0.13, 1.0)
    bg.inputs[1].default_value = 1.6

    key_d = bpy.data.lights.new("Key", 'AREA')
    key_d.energy = 160
    key_d.size = 3.5
    key_o = bpy.data.objects.new("Key", key_d)
    key_o.location = (2.2, -2.8, 3.2)
    key_o.rotation_euler = (math.radians(52), 0, math.radians(36))
    scene.collection.objects.link(key_o)

    rim_d = bpy.data.lights.new("Rim", 'AREA')
    rim_d.energy = 120
    rim_d.color = (1.0, 0.80, 0.52)
    rim_o = bpy.data.objects.new("Rim", rim_d)
    rim_o.location = (-2.4, 2.6, 2.5)
    rim_o.rotation_euler = (math.radians(122), 0, math.radians(-40))
    scene.collection.objects.link(rim_o)

    # Compute world bounds
    bpy.context.view_layer.update()
    pts = []
    for o in bpy.data.objects:
        if o.type == 'MESH':
            pts.extend([o.matrix_world @ Vector(c) for c in o.bound_box])
    zs = [p.z for p in pts]
    h = max(zs) - min(zs)

    cam_d = bpy.data.cameras.new("Cam")
    cam_o = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o
    dist = max(1.4, h * 1.45)
    cam_o.location = (dist * 0.65, -dist * 0.95, h * 0.55 + 0.35)
    target = Vector((0, 0, h * 0.48))
    cam_o.rotation_euler = (target - cam_o.location).to_track_quat('-Z', 'Y').to_euler()

    scene.render.filepath = os.path.join(PREVIEW_DIR, f"{faction}_{piece_type}.png")
    bpy.ops.render.render(write_still=True)


def run_all(render_previews=False, only_types=None):
    geoms = parse_collada_meshes(DAE_PATH)
    manifest = []
    if only_types and os.path.exists(MANIFEST_PATH):
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as mf:
                manifest = json.load(mf)
        except Exception:
            manifest = []

    target_types = only_types if only_types else ['p', 'r', 'n', 'b', 'q', 'k']
    for piece_type in target_types:
        for faction in ['w', 'b']:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            root_obj = BUILDERS[piece_type](faction, geoms)

            bpy.context.view_layer.update()
            total_tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
            pts = []
            for o in bpy.data.objects:
                if o.type == 'MESH':
                    pts.extend([o.matrix_world @ Vector(c) for c in o.bound_box])
            xs = [p.x for p in pts]
            ys = [p.y for p in pts]
            zs = [p.z for p in pts]

            blend_path = os.path.join(EDITED_DIR, f"{faction}_{piece_type}.blend")
            bpy.ops.wm.save_as_mainfile(filepath=blend_path)

            glb_path = os.path.join(OUT_GLB_DIR, f"{faction}_{piece_type}.glb")
            bpy.ops.export_scene.gltf(
                filepath=glb_path,
                export_format='GLB',
                export_apply=True,
                export_yup=True,
                export_materials='EXPORT',
                export_texcoords=True,
                export_normals=True,
                export_image_format='JPEG',
                export_jpeg_quality=85,
            )

            if render_previews:
                render_preview(faction, piece_type, root_obj)

            entry = {
                "pieceType": piece_type,
                "faction": "white" if faction == "w" else "black",
                "modelPath": f"/assets/models/chess/{faction}_{piece_type}.glb",
                "blendPath": f"assets-edited/{faction}_{piece_type}.blend",
                "triangles": total_tris,
                "glbSizeKB": round(os.path.getsize(glb_path) / 1024.0, 1),
                "dimensions": {
                    "width": round(max(xs) - min(xs), 3),
                    "depth": round(max(ys) - min(ys), 3),
                    "height": round(max(zs) - min(zs), 3),
                },
                "scale": [round(s, 3) for s in root_obj.scale],
                "orientation": "Three.js +Z forward (canonical), Y-up, grounded at y=0",
                "articulatedNodes": [o.name for o in bpy.data.objects if o.name in (
                    "Pedestal", "Body", "Head", "LeftArm", "RightArm", "Steed", "SteedNeck", "EffectOrigin",
                    "SwordL", "SwordR", "SheathSocketL", "SheathSocketR", "HandSocketL", "HandSocketR",
                    "QueenCrystal", "QueenStaffRingA", "QueenStaffRingB"
                )],
                "materials": [m.name for m in bpy.data.materials],
                "source": "assets-source/wizards-chess/source/model.zip (model/model.dae)",
                "license": "User-supplied asset pack (see docs/ASSET_LICENSING.md)",
            }
            if only_types:
                manifest = [m for m in manifest if not (m.get("pieceType") == piece_type and m.get("faction") == entry["faction"])]
            manifest.append(entry)
            print(f"EXPORTED {faction}_{piece_type}.glb: tris={total_tris}, size={entry['glbSizeKB']}KB, dims={entry['dimensions']}")

    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print("WROTE MANIFEST:", MANIFEST_PATH)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--previews", action="store_true")
    parser.add_argument("--pieces", nargs="*", default=None)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)
    run_all(render_previews=args.previews, only_types=args.pieces)
