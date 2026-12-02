"""
Build upgraded White Pawn & Black Pawn visual prototypes in Blender 5.3:
- Extracts clean welded Pawn islands from model.dae
- Uses bmesh.ops.bisect_plane for razor-sharp architectural gold bands on Pedestal, Helm, Collar, and Shield Cross
- Preserves clean stone/obsidian silhouette & normal-mapped carving
- Adds flush planted front Broadsword with antique gold guard/pommel & subtle arcane rune fuller
- Adds subtle recessed glowing visor slit under kettle helm
- Normalizes origin (0,0,0), canonical orientation (-Y = Three.js +Z), and scale (~0.97 width, ~1.05 height)
"""

import os
import sys
import math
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
PREVIEW_DIR = r"C:\Users\Palash\.gemini\antigravity\brain\b49a3bae-554f-48a2-898f-66bd98c9c4dc\scratch\proto_previews"

os.makedirs(EDITED_DIR, exist_ok=True)
os.makedirs(OUT_GLB_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)


def extract_welded_piece_islands(geom, xc, zc):
    from collections import deque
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
    speckle = rng.normal(0.0, 0.032, (size, size)).astype(np.float32)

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
            base_rgb=(0.90, 0.86, 0.78),
            vein1_rgb=(0.66, 0.60, 0.52),
            vein2_rgb=(0.97, 0.95, 0.90),
            seed=101,
        )
        stone_rough = 0.36
        stone_metal = 0.04
        gold_col = (0.91, 0.70, 0.26, 1.0)
        gold_rough = 0.22
        steel_col = (0.80, 0.83, 0.88, 1.0)
        glow_col = (0.38, 0.88, 1.0, 1.0)
        glow_strength = 2.6
    else:
        stone_img = create_marble_image(
            f"{prefix}ObsidianAlbedo",
            base_rgb=(0.12, 0.135, 0.175),
            vein1_rgb=(0.24, 0.27, 0.34),
            vein2_rgb=(0.065, 0.075, 0.10),
            seed=202,
        )
        stone_rough = 0.28
        stone_metal = 0.20
        gold_col = (0.88, 0.64, 0.23, 1.0)
        gold_rough = 0.24
        steel_col = (0.42, 0.46, 0.52, 1.0)
        glow_col = (1.0, 0.32, 0.14, 1.0)
        glow_strength = 2.8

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
    norm_map.inputs["Strength"].default_value = 0.45
    nt.links.new(norm_tex.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    mat_gold = bpy.data.materials.new(f"{prefix}GoldTrim")
    bsdf_g = mat_gold.node_tree.nodes.get("Principled BSDF")
    bsdf_g.inputs["Base Color"].default_value = gold_col
    bsdf_g.inputs["Metallic"].default_value = 0.92
    bsdf_g.inputs["Roughness"].default_value = gold_rough

    mat_steel = bpy.data.materials.new(f"{prefix}BladeSteel")
    bsdf_s = mat_steel.node_tree.nodes.get("Principled BSDF")
    bsdf_s.inputs["Base Color"].default_value = steel_col
    bsdf_s.inputs["Metallic"].default_value = 0.88
    bsdf_s.inputs["Roughness"].default_value = 0.25

    mat_glow = bpy.data.materials.new(f"{prefix}MagicGlow")
    bsdf_e = mat_glow.node_tree.nodes.get("Principled BSDF")
    bsdf_e.inputs["Base Color"].default_value = glow_col
    bsdf_e.inputs["Emission Color"].default_value = glow_col
    bsdf_e.inputs["Emission Strength"].default_value = glow_strength
    bsdf_e.inputs["Roughness"].default_value = 0.18

    return mat_stone, mat_gold, mat_steel, mat_glow


def decimate_object(obj, target_faces):
    n_faces = len(obj.data.polygons)
    if n_faces <= target_faces:
        return
    ratio = max(0.08, float(target_faces) / float(n_faces))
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


def bisect_clean_gold_bands(obj, z_bands, stone_idx=0, gold_idx=1, max_nz=0.72):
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


def bisect_shield_cross_and_rim(obj, stone_idx=0, gold_idx=1):
    """Carve crisp flush gold border & cross emblem onto the back-facing face of the curved heater shield."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    verts_z = [v.co.z for v in bm.verts]
    verts_x = [v.co.x for v in bm.verts]
    zmin, zmax = min(verts_z), max(verts_z)
    zc = (zmin + zmax) * 0.5 + (zmax - zmin) * 0.08
    half_bar = 0.065

    # Cut exact cross planes on X and Z
    planes = [
        ((-half_bar, 0, 0), (1, 0, 0)),
        ((half_bar, 0, 0), (1, 0, 0)),
        ((0, 0, zc - half_bar), (0, 0, 1)),
        ((0, 0, zc + half_bar), (0, 0, 1)),
        ((0, 0, zmin + 0.14), (0, 0, 1)),
        ((0, 0, zmax - 0.11), (0, 0, 1)),
    ]
    for pco, pno in planes:
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=pco, plane_no=pno)

    bm.faces.ensure_lookup_table()
    max_ax = max(abs(x) for x in verts_x)
    for f in bm.faces:
        c = f.calc_center_median()
        back_face = f.normal.y > 0.30
        in_cross_v = abs(c.x) < half_bar and (zmin + 0.14 <= c.z <= zmax - 0.11)
        in_cross_h = abs(c.z - zc) < half_bar and abs(c.x) < max_ax * 0.72
        in_rim = (c.z >= zmax - 0.11) or (c.z <= zmin + 0.14)
        if back_face and (in_cross_v or in_cross_h):
            f.material_index = gold_idx
        elif in_rim and abs(f.normal.y) < 0.75:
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


def process_pawn(faction, geoms):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    gid = "meshId2" if faction == "w" else "meshId3"
    xc, zc = (-7, 5) if faction == "w" else (-7, -5)
    norm_tex = os.path.join(TEX_SRC, "lambert3SG_normal.png" if faction == "w" else "lambert2SG_normal.png")

    mat_stone, mat_gold, mat_steel, mat_glow = build_pbr_materials(faction, norm_tex)
    islands = extract_welded_piece_islands(geoms[gid], xc, zc)
    islands.sort(key=lambda x: -len(x['positions']))

    objs = []
    for i, isl in enumerate(islands):
        o = create_blender_object(f"raw_isl_{i}", isl)
        o.data.materials.append(mat_stone)
        o.data.materials.append(mat_gold)
        o.data.materials.append(mat_glow)
        objs.append(o)

    # Rotate White 180 deg around Z so BOTH White & Black face -Y in Blender (= +Z in Three.js)
    if faction == "w":
        for o in objs:
            for v in o.data.vertices:
                v.co.x = -v.co.x
                v.co.y = -v.co.y
            o.data.update()

    pedestal_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) < 0.95]
    upper_objs = [o for o in objs if max(v.co.z for v in o.data.vertices) >= 0.95]

    bpy.ops.object.select_all(action='DESELECT')
    for o in pedestal_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = pedestal_objs[0]
    if len(pedestal_objs) > 1:
        bpy.ops.object.join()
    pedestal = bpy.context.active_object
    pedestal.name = "Pedestal"
    decimate_object(pedestal, 1800)
    bisect_clean_gold_bands(pedestal, [(0.26, 0.35), (0.46, 0.53), (0.68, 0.76)], 0, 1)

    upper_objs.sort(key=lambda o: -len(o.data.vertices))
    soldier_full = upper_objs[0]
    shield = upper_objs[1]
    shield.name = "Shield"

    body, head = split_object_by_face_pred(soldier_full, lambda p: p.center.z >= 1.66, "Body", "Head")
    body.name = "Body"
    decimate_object(body, 2200)
    decimate_object(shield, 900)
    if head:
        head.name = "Head"
        decimate_object(head, 1100)

    # Clean stone body with subtle greave cuff trim; gold on helm brim edge & dome band
    bisect_clean_gold_bands(body, [(0.82, 0.87)], 0, 1, max_nz=0.82)
    bisect_shield_cross_and_rim(shield, 0, 1)
    if head:
        # Kettle helm brim rim (1.88..1.93) and dome crown band (2.00..2.04)
        bisect_clean_gold_bands(head, [(1.88, 1.93), (2.00, 2.04)], 0, 1, max_nz=0.92)

    # --- Hierarchical Articulated Statue Tree ---
    root = bpy.data.objects.new("PawnRoot", None)
    bpy.context.scene.collection.objects.link(root)

    pedestal.parent = root

    body_z0 = min(v.co.z for v in body.data.vertices)
    for v in body.data.vertices:
        v.co.z -= body_z0
    body.location = (0, 0, body_z0)
    body.parent = root

    for v in shield.data.vertices:
        v.co.z -= body_z0
    shield.parent = body

    if head:
        neck_z = min(v.co.z for v in head.data.vertices)
        # Measure actual helm dome center (vertices above z=1.95) so finial & visor align cleanly!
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
        # Crisp gold finial seated flush on top of kettle helm dome
        add_primitive_mesh(
            "HelmFinial",
            lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.055),
            mat_gold,
            parent=head,
            loc=(0.0, 0.0, max(h_zs) - 0.015),
        )
        # Twin subtle glowing eyes tucked directly under the kettle helm shadow brow!
        for ex in (-0.052, 0.052):
            add_primitive_mesh(
                "VisorGlow_" + ("L" if ex < 0 else "R"),
                lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.052, 0.05, 0.02, 1.0))),
                mat_glow,
                parent=head,
                loc=(ex, -0.132, 0.195),
            )

    # Planted Front Broadsword (resting cleanly on pedestal front edge at y=-0.68, z=0..0.78,
    # directly in front of crossed arms so zero knee clipping!)
    right_arm = bpy.data.objects.new("RightArm", None)
    right_arm.parent = body
    right_arm.location = (0.0, -0.72, 0.62)
    bpy.context.scene.collection.objects.link(right_arm)

    add_primitive_mesh(
        "SwordBlade",
        lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.075, radius2=0.015, depth=0.68),
        mat_steel,
        parent=right_arm,
        loc=(0.0, 0.0, -0.28),
        rot=(math.radians(180), 0, math.radians(45)),
    )
    add_primitive_mesh(
        "SwordGuard",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.32, 0.06, 0.055, 1.0))),
        mat_gold,
        parent=right_arm,
        loc=(0.0, 0.0, 0.06),
    )
    add_primitive_mesh(
        "SwordGrip",
        lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.032, radius2=0.032, depth=0.16),
        mat_gold,
        parent=right_arm,
        loc=(0.0, 0.0, 0.15),
    )
    add_primitive_mesh(
        "SwordPommel",
        lambda bm: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.055),
        mat_gold,
        parent=right_arm,
        loc=(0.0, 0.0, 0.24),
    )
    add_primitive_mesh(
        "SwordRune",
        lambda bm: bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((0.016, 0.036, 0.36, 1.0))),
        mat_glow,
        parent=right_arm,
        loc=(0.0, -0.024, -0.22),
    )

    eff = bpy.data.objects.new("EffectOrigin", None)
    eff.parent = right_arm
    eff.location = (0.0, 0.0, -0.60)
    bpy.context.scene.collection.objects.link(eff)

    # Scale to fit 1.2 x 1.2 chessboard square cleanly
    target_scale = 0.49
    root.scale = (target_scale, target_scale, target_scale)

    blend_path = os.path.join(EDITED_DIR, f"{faction}_p.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    glb_path = os.path.join(OUT_GLB_DIR, f"{faction}_p.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        export_image_format='JPEG',
        export_jpeg_quality=86,
    )

    # Render front-3/4 preview
    scene = bpy.context.scene
    avail_engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in avail_engines else 'BLENDER_EEVEE'
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640

    world = bpy.data.worlds.new("World")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.08, 0.09, 0.13, 1.0)
    bg.inputs[1].default_value = 1.6

    key_d = bpy.data.lights.new("Key", 'AREA')
    key_d.energy = 160
    key_d.size = 3.0
    key_o = bpy.data.objects.new("Key", key_d)
    key_o.location = (1.8, -2.4, 2.6)
    key_o.rotation_euler = (math.radians(52), 0, math.radians(36))
    scene.collection.objects.link(key_o)

    rim_d = bpy.data.lights.new("Rim", 'AREA')
    rim_d.energy = 120
    rim_d.color = (1.0, 0.80, 0.52)
    rim_o = bpy.data.objects.new("Rim", rim_d)
    rim_o.location = (-2.0, 2.2, 2.0)
    rim_o.rotation_euler = (math.radians(122), 0, math.radians(-40))
    scene.collection.objects.link(rim_o)

    cam_d = bpy.data.cameras.new("Cam")
    cam_o = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o
    cam_o.location = (1.05, -1.55, 0.92)
    target = Vector((0, 0, 0.48))
    cam_o.rotation_euler = (target - cam_o.location).to_track_quat('-Z', 'Y').to_euler()

    scene.render.filepath = os.path.join(PREVIEW_DIR, f"proto_{faction}_p.png")
    bpy.ops.render.render(write_still=True)

    print(f"BUILT {faction}_p: glb_size={os.path.getsize(glb_path)/1024:.1f} KB")


if __name__ == "__main__":
    geoms = parse_collada_meshes(DAE_PATH)
    process_pawn("w", geoms)
    process_pawn("b", geoms)
