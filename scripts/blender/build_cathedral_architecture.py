"""
Blender 5.3 (`bpy`) procedural + bmesh Gothic architectural builder for
Wizard's Chess 3D: The Forbidden Cathedral.

Builds modular, beveled, vertex-AO-shaded, world-UV-mapped Gothic architecture GLBs:
  - cathedral_floor.glb      (52m x 66m stone flagstone floor + UV2 lightmap channel)
  - sanctuary_dais.glb       (Stepped octagonal dais + corner brazier plinths + gold compass ring)
  - pier_compound.glb        (Clustered Gothic stone pier with 8 engaged shafts & capital)
  - cathedral_bay.glb        (7.2m pointed arcade arch + side aisle + tall stained-glass lancet)
  - vault_bay.glb            (33.6m x 7.2m quadripartite ribbed groin vault + central boss)
  - forbidden_apse.glb       (North sanctum steps, triumphal arch, sealed portal frame, rose window, altar)
  - south_choir.glb          (South triumphal arch & twin lancet choir wall for 360-deg coherence)
  - gothic_brazier.glb       (Ornate carved stone & wrought-iron brazier replacing primitive cones)
  - hanging_banner.glb       (Wrought-iron wall crossbar + weathered medieval swallowtail banner)
  - rune_stele.glb           (Carved ancient stone obelisk with glowing magical inscription)

Every GLB uses canonical semantic material names (`Cathedral_Ashlar`, `Cathedral_Masonry`,
`Cathedral_Floor`, `Cathedral_Slate`, `Cathedral_MarbleDark`, `Cathedral_MarblePale`,
`Cathedral_Iron`, `Cathedral_Gold`, `Cathedral_StainedGlass`, `Cathedral_RuneBlue`,
`Cathedral_RuneGold`, `Cathedral_Banner`) so Three.js binds shared 512x512 CC0 PBR textures
with zero duplicate GPU texture allocations.
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = r"c:\Users\Palash\Downloads\Chess"
EDITED_DIR = os.path.join(ROOT, "assets-edited", "cathedral")
OUT_GLB_DIR = os.path.join(ROOT, "public", "assets", "models", "environment")
os.makedirs(EDITED_DIR, exist_ok=True)
os.makedirs(OUT_GLB_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_mat(name, color=(0.25, 0.25, 0.28), metallic=0.0, roughness=0.75, emission=None, emission_strength=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*color, 1.0)
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Roughness'].default_value = roughness
        if emission is not None and 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
            bsdf.inputs['Emission Strength'].default_value = emission_strength
    return m


def create_shared_materials():
    return {
        'ashlar': get_or_create_mat("Cathedral_Ashlar", (0.28, 0.28, 0.31), 0.04, 0.82),
        'masonry': get_or_create_mat("Cathedral_Masonry", (0.18, 0.19, 0.22), 0.05, 0.86),
        'floor': get_or_create_mat("Cathedral_Floor", (0.22, 0.22, 0.25), 0.04, 0.78),
        'slate': get_or_create_mat("Cathedral_Slate", (0.14, 0.15, 0.19), 0.08, 0.62),
        'marble_dark': get_or_create_mat("Cathedral_MarbleDark", (0.11, 0.12, 0.15), 0.06, 0.44),
        'marble_pale': get_or_create_mat("Cathedral_MarblePale", (0.45, 0.43, 0.41), 0.04, 0.52),
        'iron': get_or_create_mat("Cathedral_Iron", (0.09, 0.09, 0.11), 0.85, 0.46),
        'gold': get_or_create_mat("Cathedral_Gold", (0.72, 0.54, 0.24), 0.90, 0.28),
        'glass': get_or_create_mat("Cathedral_StainedGlass", (0.14, 0.28, 0.52), 0.05, 0.22, (0.22, 0.48, 0.88), 1.35),
        'rune_blue': get_or_create_mat("Cathedral_RuneBlue", (0.18, 0.45, 0.65), 0.10, 0.32, (0.30, 0.78, 1.0), 1.8),
        'rune_gold': get_or_create_mat("Cathedral_RuneGold", (0.62, 0.44, 0.16), 0.15, 0.32, (1.0, 0.68, 0.22), 1.75),
        'banner': get_or_create_mat("Cathedral_Banner", (0.22, 0.08, 0.10), 0.0, 0.88),
    }


def apply_box_uvs(mesh, scale=0.28):
    """Consistent world-space triplanar-style box UV projection so brick/stone scale matches everywhere."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            v = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (v.x * scale, v.y * scale)
            elif ax >= ay and ax >= az:
                loop[uv_layer].uv = (v.y * scale, v.z * scale)
            else:
                loop[uv_layer].uv = (v.x * scale, v.z * scale)
    bm.to_mesh(mesh)
    bm.free()


def apply_vertex_ao(obj, floor_z=-0.88, max_h=16.0, strength=0.48):
    """Bakes sculptural height + concavity AO into COLOR_0 for grounded dark-fantasy contrast."""
    mesh = obj.data
    if not mesh.color_attributes:
        mesh.color_attributes.new(name="Color", type='BYTE_COLOR', domain='CORNER')
    col_attr = mesh.color_attributes[0]

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    vert_ao = {}
    for v in bm.verts:
        concavity = 0.0
        for e in v.link_edges:
            other = e.other_vert(v)
            vec = other.co - v.co
            if vec.length > 1e-5:
                d = vec.normalized().dot(v.normal)
                if d > 0.0:
                    concavity += d
        cav = min(1.0, (concavity / max(1, len(v.link_edges))) * 1.45)
        # Ground contact darkening near floor_z
        h_rel = max(0.0, v.co.z - floor_z)
        ground_fade = min(1.0, 0.68 + 0.32 * min(1.0, h_rel / 1.8))
        # Subtle upper ceiling shadow fade above 15m
        top_fade = 1.0 - 0.22 * max(0.0, min(1.0, (h_rel - max_h * 0.72) / (max_h * 0.45)))
        ao = max(0.30, (1.0 - cav * strength) * ground_fade * top_fade)
        vert_ao[v.index] = ao
    bm.free()

    for poly in mesh.polygons:
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            ao = vert_ao.get(vi, 1.0)
            col_attr.data[li].color = (ao, ao, ao, 1.0)


def assign_mat_index(bm, mat_idx, faces):
    for f in faces:
        f.material_index = mat_idx


def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx=0, bevel=0.0):
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res['verts']
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.transform(bm, matrix=mat, verts=verts)
    faces = list({f for v in verts for f in v.link_faces})
    assign_mat_index(bm, mat_idx, faces)
    if bevel > 0.001:
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect='EDGES')
    return verts


def add_oct_prism(bm, cx, cy, z0, z1, r_bot, r_top, segs=8, mat_idx=0):
    h = z1 - z0
    mat = Matrix.Translation((cx, cy, z0 + h * 0.5))
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r_bot, radius2=r_top, depth=h, matrix=mat
    )
    verts = res['verts']
    faces = list({f for v in verts for f in v.link_faces})
    assign_mat_index(bm, mat_idx, faces)
    return verts


def pointed_arch_points(half_span, spring_z, rise, steps=12):
    """
    Computes authentic two-centered Gothic pointed arch centerline points in (span_coord, z).
    For equilateral / lancet pointed arch: center of right arc is offset to left.
    """
    # Radius R chosen so arc passes through (-half_span, 0) and (0, rise)
    # R^2 = (R - half_span)^2 + rise^2 -> 2*R*half_span = half_span^2 + rise^2
    R = (half_span * half_span + rise * rise) / (2.0 * half_span)
    cx_left = half_span - R   # center for right side (+span -> 0)
    cx_right = -half_span + R # center for left side (-span -> 0)

    pts = []
    # Left half: from -half_span up to (0, rise) around center cx_right
    ang_start = math.pi
    ang_apex_l = math.atan2(rise, 0.0 - cx_right)
    for i in range(steps + 1):
        t = i / float(steps)
        a = ang_start + (ang_apex_l - ang_start) * t
        s = cx_right + R * math.cos(a)
        z = spring_z + R * math.sin(a)
        pts.append((s, z))
    # Right half: from apex down to (+half_span, spring_z) around center cx_left
    ang_apex_r = math.atan2(rise, 0.0 - cx_left)
    ang_end = 0.0
    for i in range(1, steps + 1):
        t = i / float(steps)
        a = ang_apex_r + (ang_end - ang_apex_r) * t
        s = cx_left + R * math.cos(a)
        z = spring_z + R * math.sin(a)
        pts.append((s, z))
    return pts


def add_pointed_arch_rib(bm, axis_x, half_span, spring_z, rise, thickness_x, radial_thick, steps=10, mat_idx=0, along_y=True):
    """Sweeps a rectangular/chamfered stone arch rib along a Gothic pointed arch curve."""
    pts = pointed_arch_points(half_span, spring_z, rise, steps=steps)
    rings = []
    hx = thickness_x * 0.5
    for idx, (s, z) in enumerate(pts):
        if idx == 0:
            ds, dz = pts[1][0] - s, pts[1][1] - z
        elif idx == len(pts) - 1:
            ds, dz = s - pts[-2][0], z - pts[-2][1]
        else:
            ds, dz = pts[idx + 1][0] - pts[idx - 1][0], pts[idx + 1][1] - pts[idx - 1][1]
        length = max(1e-5, math.hypot(ds, dz))
        # Outward radial normal in (s, z)
        ns, nz = -dz / length, ds / length
        if s * ns + (z - spring_z) * nz < 0:
            ns, nz = -ns, -nz

        if along_y:
            p00 = Vector((axis_x - hx, s, z))
            p01 = Vector((axis_x + hx, s, z))
            p11 = Vector((axis_x + hx, s + ns * radial_thick, z + nz * radial_thick))
            p10 = Vector((axis_x - hx, s + ns * radial_thick, z + nz * radial_thick))
        else:
            p00 = Vector((s, axis_x - hx, z))
            p01 = Vector((s, axis_x + hx, z))
            p11 = Vector((s + ns * radial_thick, axis_x + hx, z + nz * radial_thick))
            p10 = Vector((s + ns * radial_thick, axis_x - hx, z + nz * radial_thick))
        ring = [bm.verts.new(p) for p in (p00, p01, p11, p10)]
        rings.append(ring)

    created_faces = []
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            try:
                f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
                created_faces.append(f)
            except ValueError:
                pass
    # Cap ends
    try:
        created_faces.append(bm.faces.new(list(reversed(rings[0]))))
        created_faces.append(bm.faces.new(rings[-1]))
    except ValueError:
        pass
    assign_mat_index(bm, mat_idx, created_faces)
    return created_faces


def add_pointed_spandrel_wall(bm, axis_x, half_span, spring_z, rise, top_z, thickness_x, steps=10, mat_idx=0, along_y=True):
    """Fills solid stone masonry spandrel above the pointed arch curve up to top_z."""
    pts = pointed_arch_points(half_span, spring_z, rise, steps=steps)
    hx = thickness_x * 0.5
    faces = []
    front_bot, front_top = [], []
    back_bot, back_top = [], []

    for s, z in pts:
        zt = max(z + 0.05, top_z)
        if along_y:
            front_bot.append(bm.verts.new((axis_x - hx, s, z)))
            front_top.append(bm.verts.new((axis_x - hx, s, zt)))
            back_bot.append(bm.verts.new((axis_x + hx, s, z)))
            back_top.append(bm.verts.new((axis_x + hx, s, zt)))
        else:
            front_bot.append(bm.verts.new((s, axis_x - hx, z)))
            front_top.append(bm.verts.new((s, axis_x - hx, zt)))
            back_bot.append(bm.verts.new((s, axis_x + hx, z)))
            back_top.append(bm.verts.new((s, axis_x + hx, zt)))

    for i in range(len(pts) - 1):
        for quad in (
            (front_bot[i], front_bot[i + 1], front_top[i + 1], front_top[i]),
            (back_bot[i + 1], back_bot[i], back_top[i], back_top[i + 1]),
            (front_top[i], front_top[i + 1], back_top[i + 1], back_top[i]),
            (back_bot[i], back_bot[i + 1], front_bot[i + 1], front_bot[i]),
        ):
            try:
                faces.append(bm.faces.new(quad))
            except ValueError:
                pass
    # Side caps
    for quad in (
        (front_bot[0], front_top[0], back_top[0], back_bot[0]),
        (back_bot[-1], back_top[-1], front_top[-1], front_bot[-1]),
    ):
        try:
            faces.append(bm.faces.new(quad))
        except ValueError:
            pass
    assign_mat_index(bm, mat_idx, faces)
    return faces


def finalize_and_export(name, objs, uv_scale=0.25, ao_strength=0.45, preserve_custom_uv=False):
    for obj in objs:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        if not preserve_custom_uv:
            apply_box_uvs(obj.data, scale=uv_scale)
        apply_vertex_ao(obj, strength=ao_strength)
        # Smooth shading with sharp edges preserved via auto smooth
        for p in obj.data.polygons:
            p.use_smooth = True
        obj.select_set(False)

    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    blend_path = os.path.join(EDITED_DIR, f"{name}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    glb_path = os.path.join(OUT_GLB_DIR, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_vertex_color='ACTIVE',
        export_animations=False,
    )
    kb = os.path.getsize(glb_path) // 1024
    print(f"BUILT {name}.glb ({kb} KB)")


def build_cathedral_floor():
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()
    # Grid 52m x 66m (X in [-26, 26], Y_b in [-33, 33]) at Z_b = -0.88
    nx, ny = 26, 32
    x0, x1 = -26.0, 26.0
    y0, y1 = -33.0, 33.0
    grid = []
    for iy in range(ny + 1):
        row = []
        y = y0 + (y1 - y0) * (iy / ny)
        for ix in range(nx + 1):
            x = x0 + (x1 - x0) * (ix / nx)
            row.append(bm.verts.new((x, y, -0.88)))
        grid.append(row)

    uv0 = bm.loops.layers.uv.new("UVMap")
    uv1 = bm.loops.layers.uv.new("UVMap_Lightmap")

    for iy in range(ny):
        for ix in range(nx):
            v00 = grid[iy][ix]
            v10 = grid[iy][ix + 1]
            v11 = grid[iy + 1][ix + 1]
            v01 = grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            cx = (v00.co.x + v11.co.x) * 0.5
            cy = (v00.co.y + v11.co.y) * 0.5
            # Central nave slate carpet runner along X in [-10.5, 10.5]
            f.material_index = 1 if abs(cx) < 10.5 and abs(cy) < 22.0 else 0
            for loop in f.loops:
                vx, vy = loop.vert.co.x, loop.vert.co.y
                loop[uv0].uv = (vx * 0.24, vy * 0.24)
                # Map X in [-25,25], Y_b in [-32,32] -> Three.js Z = -Y_b -> invert V for image coords
                u_lm = max(0.0, min(1.0, (vx + 25.0) / 50.0))
                v_lm = max(0.0, min(1.0, 1.0 - (-vy + 32.0) / 64.0))
                loop[uv1].uv = (u_lm, v_lm)

    # Raised stone aisle curb strips at x = ±14.8
    for sx in (-14.8, 14.8):
        add_box(bm, sx, 0.0, -0.83, 0.48, 38.0, 0.12, mat_idx=2, bevel=0.02)

    mesh = bpy.data.meshes.new("CathedralFloor")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("CathedralFloor", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['floor'])
    obj.data.materials.append(mats['slate'])
    obj.data.materials.append(mats['masonry'])
    # Re-apply box UV only on curb faces? Better preserve custom UVMap_Lightmap!
    # Apply box UVs to curb faces manually without touching uv1:
    bm2 = bmesh.new()
    bm2.from_mesh(obj.data)
    u0 = bm2.loops.layers.uv["UVMap"]
    u1 = bm2.loops.layers.uv["UVMap_Lightmap"]
    for f in bm2.faces:
        if f.material_index == 2:
            for l in f.loops:
                l[u0].uv = (l.vert.co.y * 0.28, l.vert.co.z * 0.28)
                u_lm = max(0.0, min(1.0, (l.vert.co.x + 25.0) / 50.0))
                v_lm = max(0.0, min(1.0, 1.0 - (-l.vert.co.y + 32.0) / 64.0))
                l[u1].uv = (u_lm, v_lm)
    bm2.to_mesh(obj.data)
    bm2.free()
    finalize_and_export("cathedral_floor", [obj], preserve_custom_uv=True, ao_strength=0.32)


def build_sanctuary_dais():
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # 1. Board support cap directly under existing 11.95x11.95 apron (y_three = -0.28 down to -0.48)
    add_box(bm, 0, 0, -0.38, 12.6, 12.6, 0.20, mat_idx=0, bevel=0.03)
    # Gold fascia molding around top step
    add_box(bm, 0, 0, -0.30, 12.74, 12.74, 0.045, mat_idx=3, bevel=0.01)

    # 2. Middle Sanctuary Step (14.6 x 14.6 chamfered, -0.48 to -0.68)
    add_oct_prism(bm, 0, 0, -0.68, -0.48, 10.2, 10.1, segs=8, mat_idx=1)
    # 3. Lower Ceremonial Dais Landing (17.2 x 17.2 chamfered, -0.68 to -0.88)
    add_oct_prism(bm, 0, 0, -0.88, -0.68, 11.8, 11.6, segs=8, mat_idx=2)

    # 4. Two Ceremonial Side Brazier Pedestal Platforms at (±6.85, 0.0) rising cleanly from floor (-0.88) to -0.22
    for sx in (-6.85, 6.85):
        add_oct_prism(bm, sx, 0.0, -0.88, -0.52, 1.05, 0.92, segs=8, mat_idx=2)
        add_oct_prism(bm, sx, 0.0, -0.52, -0.24, 0.86, 0.78, segs=8, mat_idx=1)
        add_oct_prism(bm, sx, 0.0, -0.24, -0.20, 0.82, 0.80, segs=8, mat_idx=0)
        add_oct_prism(bm, sx, 0.0, -0.22, -0.18, 0.84, 0.84, segs=8, mat_idx=3)

    # 5. Inlaid antique bronze arcane compass ring around dais perimeter on floor (-0.865)
    ring_segs = 48
    r_in, r_out = 11.95, 12.28
    for i in range(ring_segs):
        a0 = (i / ring_segs) * math.pi * 2
        a1 = ((i + 1) / ring_segs) * math.pi * 2
        v0 = bm.verts.new((math.cos(a0) * r_in, math.sin(a0) * r_in, -0.865))
        v1 = bm.verts.new((math.cos(a0) * r_out, math.sin(a0) * r_out, -0.865))
        v2 = bm.verts.new((math.cos(a1) * r_out, math.sin(a1) * r_out, -0.865))
        v3 = bm.verts.new((math.cos(a1) * r_in, math.sin(a1) * r_in, -0.865))
        f = bm.faces.new((v0, v1, v2, v3))
        f.material_index = 3

    mesh = bpy.data.meshes.new("SanctuaryDais")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("SanctuaryDais", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['marble_dark'])
    obj.data.materials.append(mats['slate'])
    obj.data.materials.append(mats['masonry'])
    obj.data.materials.append(mats['gold'])
    finalize_and_export("sanctuary_dais", [obj], uv_scale=0.28, ao_strength=0.45)


def build_pier_compound():
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # Stepped octagonal plinth (-0.88 to +0.55)
    add_oct_prism(bm, 0, 0, -0.88, -0.35, 1.48, 1.38, segs=8, mat_idx=1)
    add_oct_prism(bm, 0, 0, -0.35, 0.25, 1.30, 1.12, segs=8, mat_idx=1)
    add_oct_prism(bm, 0, 0, 0.25, 0.60, 1.15, 0.96, segs=8, mat_idx=0)

    # Central stone pier core (0.60 to 13.0)
    add_oct_prism(bm, 0, 0, 0.60, 13.0, 0.72, 0.70, segs=12, mat_idx=0)

    # 4 cardinal engaged colonnette shafts
    for dx, dy in ((0.72, 0), (-0.72, 0), (0, 0.72), (0, -0.72)):
        add_oct_prism(bm, dx, dy, 0.60, 13.0, 0.23, 0.22, segs=10, mat_idx=0)
        add_oct_prism(bm, dx, dy, 0.45, 0.68, 0.30, 0.25, segs=10, mat_idx=1)

    # 4 diagonal slender nook shafts
    for dx, dy in ((0.54, 0.54), (-0.54, 0.54), (0.54, -0.54), (-0.54, -0.54)):
        add_oct_prism(bm, dx, dy, 0.60, 13.0, 0.14, 0.135, segs=8, mat_idx=1)

    # Molded mid-height shaft rings & subtle bronze collar bands
    for hz in (5.2, 9.4):
        add_oct_prism(bm, 0, 0, hz - 0.14, hz + 0.14, 1.04, 1.04, segs=12, mat_idx=1)
        add_oct_prism(bm, 0, 0, hz - 0.04, hz + 0.04, 1.07, 1.07, segs=12, mat_idx=2)

    # Multi-tiered Gothic Capital & Vault Springer Impost (13.0 to 14.3)
    add_oct_prism(bm, 0, 0, 13.0, 13.45, 0.92, 1.24, segs=8, mat_idx=0)
    add_oct_prism(bm, 0, 0, 13.45, 13.85, 1.26, 1.44, segs=8, mat_idx=1)
    add_box(bm, 0, 0, 14.08, 2.3, 2.3, 0.46, mat_idx=0, bevel=0.04)

    mesh = bpy.data.meshes.new("PierCompound")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("PierCompound", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['ashlar'])
    obj.data.materials.append(mats['masonry'])
    obj.data.materials.append(mats['gold'])
    finalize_and_export("pier_compound", [obj], uv_scale=0.30, ao_strength=0.50)


def build_cathedral_bay():
    """
    7.2m wide Nave Arcade + Side Aisle + Tall Stained-Glass Lancet Bay.
    Local origin: pier line (X_b = 0), facing inward toward -X_b.
    Side aisle extends outward to X_b = +3.8m (outer wall).
    """
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # 1. Pointed Arcade Arch (x=0, y in [-3.6, +3.6], springing at z=9.2, rise=4.6 -> apex 13.8)
    add_pointed_arch_rib(bm, axis_x=0.0, half_span=3.55, spring_z=9.2, rise=4.6, thickness_x=1.25, radial_thick=0.45, steps=10, mat_idx=0, along_y=True)
    add_pointed_arch_rib(bm, axis_x=0.0, half_span=3.15, spring_z=9.2, rise=4.2, thickness_x=0.82, radial_thick=0.38, steps=10, mat_idx=1, along_y=True)
    # Spandrel masonry above arcade arch up to z=15.0
    add_pointed_spandrel_wall(bm, axis_x=0.0, half_span=3.55, spring_z=9.2, rise=4.6, top_z=15.0, thickness_x=1.05, steps=10, mat_idx=0, along_y=True)
    # Upper clerestory cornice shelf
    add_box(bm, -0.05, 0.0, 14.8, 1.35, 7.2, 0.45, mat_idx=1, bevel=0.04)

    # 2. Outer Side-Aisle Wall at X_b = +3.8 (with blind arcading below & tall lancet window above)
    # Lower dado masonry wall (-0.88 to 6.0)
    add_box(bm, 4.05, 0.0, 2.56, 0.70, 7.2, 6.88, mat_idx=1, bevel=0.02)
    # Carved blind-arch pilasters & pointed blind arches along lower wall
    for dy in (-2.4, 0.0, 2.4):
        add_box(bm, 3.60, dy, 2.2, 0.28, 0.36, 6.0, mat_idx=0, bevel=0.02)
    add_pointed_arch_rib(bm, axis_x=3.58, half_span=1.2, spring_z=3.6, rise=1.4, thickness_x=0.28, radial_thick=0.24, steps=7, mat_idx=0, along_y=True)
    add_pointed_arch_rib(bm, axis_x=3.58, half_span=1.2, spring_z=3.6, rise=1.4, thickness_x=0.28, radial_thick=0.24, steps=7, mat_idx=0, along_y=True)
    # Stone stringcourse ledge at z=5.9
    add_box(bm, 3.55, 0.0, 5.95, 0.48, 7.2, 0.32, mat_idx=0, bevel=0.03)

    # Upper Outer Wall flanking the tall Lancet Window (y in [-3.6,-1.65] and [1.65,3.6], z in [6.1, 16.5])
    add_box(bm, 4.05, -2.625, 11.3, 0.70, 1.95, 10.4, mat_idx=0, bevel=0.02)
    add_box(bm, 4.05, 2.625, 11.3, 0.70, 1.95, 10.4, mat_idx=0, bevel=0.02)
    # Window pointed stone arch & upper spandrel
    add_pointed_arch_rib(bm, axis_x=3.85, half_span=1.68, spring_z=12.6, rise=2.6, thickness_x=0.75, radial_thick=0.35, steps=8, mat_idx=1, along_y=True)
    add_pointed_spandrel_wall(bm, axis_x=4.05, half_span=1.68, spring_z=12.6, rise=2.6, top_z=16.5, thickness_x=0.70, steps=8, mat_idx=0, along_y=True)

    # Gothic stone window mullions + central rose tracery ring
    add_box(bm, 3.85, -0.55, 9.4, 0.16, 0.14, 6.8, mat_idx=1, bevel=0.01)
    add_box(bm, 3.85, 0.55, 9.4, 0.16, 0.14, 6.8, mat_idx=1, bevel=0.01)
    add_box(bm, 3.85, 0.0, 12.4, 0.16, 3.3, 0.18, mat_idx=1, bevel=0.01)

    # Stained-Glass Pane (with exact UV mapping 0..1 across window width/height!)
    sg_v0 = bm.verts.new((3.95, -1.65, 6.1))
    sg_v1 = bm.verts.new((3.95, 1.65, 6.1))
    sg_v2 = bm.verts.new((3.95, 1.65, 15.1))
    sg_v3 = bm.verts.new((3.95, -1.65, 15.1))
    sg_f = bm.faces.new((sg_v0, sg_v1, sg_v2, sg_v3))
    sg_f.material_index = 2

    # 3. Side Aisle Roof / Vault Slab (x in [0, 4.4], z = 15.0..16.5) AND Side Aisle Floor Slab (z = -0.88)
    add_box(bm, 2.2, 0.0, 15.8, 4.5, 7.2, 1.1, mat_idx=1)
    add_box(bm, 2.2, 0.0, -0.96, 4.5, 7.2, 0.16, mat_idx=1)

    mesh = bpy.data.meshes.new("CathedralBay")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("CathedralBay", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['ashlar'])
    obj.data.materials.append(mats['masonry'])
    obj.data.materials.append(mats['glass'])

    # Apply box UVs first, then map StainedGlass face cleanly to 0..1
    apply_box_uvs(obj.data, scale=0.26)
    bm_uv = bmesh.new()
    bm_uv.from_mesh(obj.data)
    uv_l = bm_uv.loops.layers.uv.verify()
    for f in bm_uv.faces:
        if f.material_index == 2:
            for l in f.loops:
                u = (l.vert.co.y + 1.65) / 3.3
                v = (l.vert.co.z - 6.1) / 9.0
                l[uv_l].uv = (u, v)
    bm_uv.to_mesh(obj.data)
    bm_uv.free()

    finalize_and_export("cathedral_bay", [obj], preserve_custom_uv=True, ao_strength=0.48)


def build_vault_bay():
    """
    Gothic Quadripartite Ribbed Vault spanning X_b in [-16.8, +16.8], Y_b in [-3.6, +3.6],
    springing from z_b=14.6 up to pointed apex z_b=25.8.
    """
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # 1. Transverse pointed arch ribs at Y_b = -3.6 and +3.6 (or one at Y_b = 0 centered for clean instancing!)
    add_pointed_arch_rib(bm, axis_x=-3.55, half_span=16.8, spring_z=14.4, rise=11.0, thickness_x=0.68, radial_thick=0.65, steps=12, mat_idx=1, along_y=False)
    add_pointed_arch_rib(bm, axis_x=3.55, half_span=16.8, spring_z=14.4, rise=11.0, thickness_x=0.68, radial_thick=0.65, steps=12, mat_idx=1, along_y=False)

    # 2. Curved Gothic Vault Webbing spanning X in [-16.8, 16.8] along pointed profile
    pts = pointed_arch_points(16.8, 14.6, 11.2, steps=10)
    row_a = [bm.verts.new((x, -3.62, z)) for x, z in pts]
    # Center ridge slightly arched up by +0.45m for groin domical depth
    row_m = [bm.verts.new((x, 0.0, z + 0.45 * (1.0 - abs(x) / 16.8))) for x, z in pts]
    row_b = [bm.verts.new((x, 3.62, z)) for x, z in pts]
    web_faces = []
    for i in range(len(pts) - 1):
        web_faces.append(bm.faces.new((row_a[i], row_m[i], row_m[i + 1], row_a[i + 1])))
        web_faces.append(bm.faces.new((row_m[i], row_b[i], row_b[i + 1], row_m[i + 1])))
    assign_mat_index(bm, 0, web_faces)

    # 3. Diagonal Cross Groin Ribs meeting at center boss (0, 0, 25.8)
    for sx in (-16.6, 16.6):
        for sy in (-3.5, 3.5):
            # 6-segment curved rib from (sx, sy, 14.5) to (0, 0, 25.6)
            p_start = Vector((sx, sy, 14.5))
            p_end = Vector((0.0, 0.0, 25.6))
            prev = None
            for k in range(7):
                t = k / 6.0
                pos = p_start.lerp(p_end, t)
                pos.z += math.sin(t * math.pi * 0.5) * 2.1
                if prev is not None:
                    mid = (prev + pos) * 0.5
                    seg_vec = pos - prev
                    seg_len = seg_vec.length
                    rot_q = Vector((0, 0, 1)).rotation_difference(seg_vec.normalized())
                    mat = Matrix.Translation(mid) @ rot_q.to_matrix().to_4x4() @ Matrix.Diagonal((0.36, 0.36, seg_len * 1.06, 1.0))
                    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
                    assign_mat_index(bm, 1, list({f for v in res['verts'] for f in v.link_faces}))
                prev = pos

    # 4. Longitudinal Ridge Rib & Sculpted Central Boss Medallion
    add_box(bm, 0.0, 0.0, 25.95, 0.48, 7.24, 0.42, mat_idx=1)
    add_oct_prism(bm, 0.0, 0.0, 25.4, 26.0, 0.95, 0.72, segs=8, mat_idx=2)

    mesh = bpy.data.meshes.new("VaultBay")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("VaultBay", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['masonry'])
    obj.data.materials.append(mats['ashlar'])
    obj.data.materials.append(mats['gold'])
    finalize_and_export("vault_bay", [obj], uv_scale=0.22, ao_strength=0.45)


def build_forbidden_apse():
    """
    Monumental North Sanctum Apse & Sealed Forbidden Entrance.
    Placed at Y_b = +16.8 to +27.5 (Three.js Z = -16.8 to -27.5).
    """
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # 1. Four-Tier Grand Sanctuary Staircase (y_b = 16.8 to 20.0, z_b = -0.88 to +0.20)
    for step_i in range(4):
        sz0 = -0.88 + step_i * 0.27
        sy_start = 16.8 + step_i * 0.78
        depth = 28.0 - sy_start
        width = 29.0 - step_i * 1.1
        add_box(bm, 0.0, sy_start + depth * 0.5, sz0 + 0.135, width, depth, 0.27, mat_idx=1 if step_i % 2 == 0 else 2, bevel=0.025)

    # 2. North Triumphal Pointed Arch at Y_b = 18.0 + Side-Aisle End Walls sealing X in [16.8, 21.4]
    add_pointed_arch_rib(bm, axis_x=18.0, half_span=16.8, spring_z=14.0, rise=11.4, thickness_x=1.25, radial_thick=0.75, steps=12, mat_idx=0, along_y=False)
    add_pointed_spandrel_wall(bm, axis_x=18.0, half_span=16.8, spring_z=14.0, rise=11.4, top_z=27.0, thickness_x=1.1, steps=12, mat_idx=1, along_y=False)
    for sx in (-19.1, 19.1):
        add_box(bm, sx, 18.2, 7.8, 4.8, 1.0, 17.6, mat_idx=1)

    # 3. Apse Side Walls (X = ±16.8, Y_b = 18.0..27.0, Z = -0.88..26.5) & Vault Ceiling
    for sx in (-16.8, 16.8):
        add_box(bm, sx, 22.6, 12.6, 1.4, 9.8, 27.0, mat_idx=1)
        add_pointed_arch_rib(bm, axis_x=sx + (-0.65 if sx > 0 else 0.65), half_span=2.8, spring_z=8.0, rise=4.0, thickness_x=0.35, radial_thick=0.35, steps=8, mat_idx=0, along_y=True)

    pts = pointed_arch_points(16.8, 14.4, 11.2, steps=10)
    r0 = [bm.verts.new((x, 17.8, z)) for x, z in pts]
    r1 = [bm.verts.new((x, 27.2, z)) for x, z in pts]
    for i in range(len(pts) - 1):
        f = bm.faces.new((r0[i], r1[i], r1[i + 1], r0[i + 1]))
        f.material_index = 1

    # 4. Back Apse Monumental Wall (Y_b = 26.8) with Sealed Portal, Flanking Lancets & Upper Rose Window
    add_box(bm, -10.5, 26.8, 2.0, 13.0, 1.4, 5.8, mat_idx=1)
    add_box(bm, 10.5, 26.8, 2.0, 13.0, 1.4, 5.8, mat_idx=1)
    add_box(bm, -4.4, 26.8, 8.0, 2.4, 1.4, 16.2, mat_idx=0)
    add_box(bm, 4.4, 26.8, 8.0, 2.4, 1.4, 16.2, mat_idx=0)
    add_box(bm, -13.2, 26.8, 13.2, 8.0, 1.4, 21.0, mat_idx=1)
    add_box(bm, 13.2, 26.8, 13.2, 8.0, 1.4, 21.0, mat_idx=1)
    add_box(bm, 0.0, 26.8, 22.8, 34.0, 1.4, 7.6, mat_idx=0)
    # Dark obsidian backing chamber behind Sealed Iron Gate (Y_b = 27.9)
    add_box(bm, 0.0, 28.1, 4.2, 7.4, 0.6, 9.2, mat_idx=2)

    # Flanking Stained-Glass Lancets at X = ±7.4 (Z = 4.2 to 15.2) with crisp pointed stone spandrels masking rectangular corners
    for lx in (-7.4, 7.4):
        v0 = bm.verts.new((lx - 1.85, 26.65, 4.2))
        v1 = bm.verts.new((lx + 1.85, 26.65, 4.2))
        v2 = bm.verts.new((lx + 1.85, 26.65, 14.8))
        v3 = bm.verts.new((lx - 1.85, 26.65, 14.8))
        f = bm.faces.new((v0, v1, v2, v3))
        f.material_index = 4
        # Pointed spandrel mask directly in front of glass corners + carved arch rib
        add_pointed_spandrel_wall(bm, axis_x=26.35, half_span=1.88, spring_z=10.8, rise=3.6, top_z=15.4, thickness_x=0.55, steps=8, mat_idx=0, along_y=False)
        add_pointed_arch_rib(bm, axis_x=26.1, half_span=1.9, spring_z=10.8, rise=3.6, thickness_x=0.7, radial_thick=0.4, steps=8, mat_idx=0, along_y=False)
        add_box(bm, lx, 26.4, 9.2, 0.18, 0.25, 9.6, mat_idx=0)
        # Sill molding beneath lancets
        add_box(bm, lx, 26.15, 4.15, 4.2, 0.65, 0.36, mat_idx=0, bevel=0.03)

    # Central Monumental Rose & Lancet Window Backdrop (X in [-3.4, 3.4], Z in [9.0, 19.2])
    sg_v0 = bm.verts.new((-3.4, 26.65, 9.0))
    sg_v1 = bm.verts.new((3.4, 26.65, 9.0))
    sg_v2 = bm.verts.new((3.4, 26.65, 19.2))
    sg_v3 = bm.verts.new((-3.4, 26.65, 19.2))
    sg_f = bm.faces.new((sg_v0, sg_v1, sg_v2, sg_v3))
    sg_f.material_index = 4
    add_pointed_spandrel_wall(bm, axis_x=26.35, half_span=3.45, spring_z=13.8, rise=5.2, top_z=19.8, thickness_x=0.65, steps=10, mat_idx=0, along_y=False)
    add_pointed_arch_rib(bm, axis_x=26.0, half_span=3.5, spring_z=13.8, rise=5.2, thickness_x=0.85, radial_thick=0.5, steps=10, mat_idx=0, along_y=False)
    for mx in (-1.15, 0.0, 1.15):
        add_box(bm, mx, 26.35, 13.6, 0.22, 0.25, 8.8, mat_idx=0)

    # 5. Sealed Forbidden Portal Frame (Y_b = 25.0 to 26.5)
    for sx in (-3.15, 3.15):
        add_box(bm, sx, 25.7, 3.8, 1.1, 1.8, 7.6, mat_idx=0, bevel=0.05)
    add_pointed_arch_rib(bm, axis_x=25.4, half_span=3.1, spring_z=5.3, rise=3.1, thickness_x=1.45, radial_thick=0.65, steps=10, mat_idx=0, along_y=False)
    add_pointed_arch_rib(bm, axis_x=25.0, half_span=2.7, spring_z=5.3, rise=2.7, thickness_x=0.75, radial_thick=0.45, steps=10, mat_idx=2, along_y=False)

    # Arcane Forbidden Ward Seal Circle on Threshold
    add_oct_prism(bm, 0.0, 23.8, 0.20, 0.235, 2.25, 2.20, segs=16, mat_idx=2)
    add_oct_prism(bm, 0.0, 23.8, 0.23, 0.25, 1.88, 1.88, segs=16, mat_idx=5)

    # 6. The Grand Forbidden Altar (Y_b = 20.6, Z_b = 0.20) with carved trefoil front & slim rune strip
    add_box(bm, 0.0, 20.6, 0.34, 5.2, 2.4, 0.28, mat_idx=2, bevel=0.03)
    add_box(bm, 0.0, 20.6, 0.88, 4.1, 1.45, 0.92, mat_idx=3, bevel=0.03)
    # Carved stone pilasters dividing altar front into 3 blind gothic panels
    for px in (-1.85, -0.65, 0.65, 1.85):
        add_box(bm, px, 19.84, 0.88, 0.22, 0.16, 0.86, mat_idx=0, bevel=0.02)
    # Altar top dark-marble mensa slab & antique gold trim
    add_box(bm, 0.0, 20.6, 1.40, 4.55, 1.78, 0.16, mat_idx=2, bevel=0.03)
    add_box(bm, 0.0, 20.6, 1.32, 4.60, 1.82, 0.045, mat_idx=6, bevel=0.01)
    # Slim glowing rune band inlay across altar front center (subtle, not a glowing rectangle!)
    add_box(bm, 0.0, 19.86, 0.88, 0.92, 0.04, 0.56, mat_idx=5)

    mesh = bpy.data.meshes.new("ForbiddenApse")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("ForbiddenApse", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['ashlar'])       # 0
    obj.data.materials.append(mats['masonry'])      # 1
    obj.data.materials.append(mats['marble_dark'])  # 2
    obj.data.materials.append(mats['slate'])        # 3
    obj.data.materials.append(mats['glass'])        # 4
    obj.data.materials.append(mats['rune_gold'])    # 5
    obj.data.materials.append(mats['gold'])         # 6

    apply_box_uvs(obj.data, scale=0.25)
    bm_uv = bmesh.new()
    bm_uv.from_mesh(obj.data)
    uv_l = bm_uv.loops.layers.uv.verify()
    for f in bm_uv.faces:
        if f.material_index == 4:
            cx_f = sum(l.vert.co.x for l in f.loops) / len(f.loops)
            if abs(cx_f) < 4.5:
                for l in f.loops:
                    l[uv_l].uv = ((l.vert.co.x + 3.4) / 6.8, (l.vert.co.z - 9.0) / 10.2)
            else:
                lx = -7.4 if cx_f < 0 else 7.4
                for l in f.loops:
                    l[uv_l].uv = ((l.vert.co.x - (lx - 1.85)) / 3.7, (l.vert.co.z - 4.2) / 10.6)
        elif f.material_index == 5:
            for l in f.loops:
                l[uv_l].uv = (l.vert.co.x * 0.45 + 0.5, l.vert.co.z * 0.7 + 0.2)
    bm_uv.to_mesh(obj.data)
    bm_uv.free()

    finalize_and_export("forbidden_apse", [obj], preserve_custom_uv=True, ao_strength=0.50)


def build_south_choir():
    """
    Symmetrical South Choir / Cathedral Entrance Closure at Y_b = -18.0 to -26.5 (Three.js Z = +18.0 to +26.5)
    so Reverse camera & 360-deg orbit always look into finished Gothic architecture.
    """
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # South Triumphal Arch at Y_b = -18.0 + Side-Aisle End Walls sealing X in [16.8, 21.4]
    add_pointed_arch_rib(bm, axis_x=-18.0, half_span=16.8, spring_z=14.0, rise=11.4, thickness_x=1.25, radial_thick=0.75, steps=12, mat_idx=0, along_y=False)
    add_pointed_spandrel_wall(bm, axis_x=-18.0, half_span=16.8, spring_z=14.0, rise=11.4, top_z=27.0, thickness_x=1.1, steps=12, mat_idx=1, along_y=False)
    for sx in (-19.1, 19.1):
        add_box(bm, sx, -18.2, 7.8, 4.8, 1.0, 17.6, mat_idx=1)

    # Choir side walls & vaulted roof
    for sx in (-16.8, 16.8):
        add_box(bm, sx, -22.2, 12.6, 1.4, 8.8, 27.0, mat_idx=1)
    pts = pointed_arch_points(16.8, 14.4, 11.2, steps=10)
    r0 = [bm.verts.new((x, -17.8, z)) for x, z in pts]
    r1 = [bm.verts.new((x, -26.4, z)) for x, z in pts]
    for i in range(len(pts) - 1):
        f = bm.faces.new((r1[i], r0[i], r0[i + 1], r1[i + 1]))
        f.material_index = 1

    # Back Choir Wall at Y_b = -26.2 with twin tall stained-glass lancets & recessed lower Choir Portal
    add_box(bm, -9.8, -26.2, 2.8, 14.4, 1.4, 7.6, mat_idx=1)
    add_box(bm, 9.8, -26.2, 2.8, 14.4, 1.4, 7.6, mat_idx=1)
    add_box(bm, 0.0, -26.8, 2.8, 6.4, 0.6, 7.6, mat_idx=1)
    add_box(bm, 0.0, -26.2, 16.2, 5.2, 1.4, 19.6, mat_idx=0)
    add_box(bm, -12.6, -26.2, 16.2, 9.2, 1.4, 19.6, mat_idx=0)
    add_box(bm, 12.6, -26.2, 16.2, 9.2, 1.4, 19.6, mat_idx=0)
    add_box(bm, 0.0, -26.2, 23.8, 34.0, 1.4, 5.2, mat_idx=0)

    # Twin Choir Stained-Glass Lancets (X = ±5.3) with crisp pointed stone spandrels
    for lx in (-5.3, 5.3):
        v0 = bm.verts.new((lx - 2.6, -25.45, 6.6))
        v1 = bm.verts.new((lx + 2.6, -25.45, 6.6))
        v2 = bm.verts.new((lx + 2.6, -25.45, 19.8))
        v3 = bm.verts.new((lx - 2.6, -25.45, 19.8))
        f = bm.faces.new((v1, v0, v3, v2))
        f.material_index = 2
        add_pointed_spandrel_wall(bm, axis_x=-25.15, half_span=2.62, spring_z=14.8, rise=4.6, top_z=20.2, thickness_x=0.6, steps=8, mat_idx=0, along_y=False)
        add_pointed_arch_rib(bm, axis_x=-24.9, half_span=2.6, spring_z=14.8, rise=4.6, thickness_x=0.75, radial_thick=0.45, steps=8, mat_idx=0, along_y=False)
        add_box(bm, lx, -25.2, 13.0, 0.22, 0.25, 12.8, mat_idx=0)
        add_box(bm, lx, -25.1, 6.55, 5.6, 0.6, 0.34, mat_idx=0, bevel=0.03)

    # Recessed lower Choir Portal Arch with carved stone jamb columns & wrought-iron grille
    for sx in (-2.65, 2.65):
        add_box(bm, sx, -25.25, 1.75, 0.95, 1.35, 5.2, mat_idx=0, bevel=0.04)
    add_pointed_arch_rib(bm, axis_x=-25.05, half_span=2.65, spring_z=4.2, rise=2.8, thickness_x=1.2, radial_thick=0.52, steps=8, mat_idx=0, along_y=False)
    add_pointed_spandrel_wall(bm, axis_x=-25.35, half_span=2.55, spring_z=4.2, rise=2.6, top_z=7.4, thickness_x=0.6, steps=8, mat_idx=1, along_y=False)
    add_box(bm, 0.0, -25.75, 2.1, 4.6, 0.3, 6.0, mat_idx=3)
    # Iron vertical bars across choir grille
    for bx in (-1.6, -0.8, 0.0, 0.8, 1.6):
        add_box(bm, bx, -25.55, 2.1, 0.12, 0.18, 5.8, mat_idx=3)

    mesh = bpy.data.meshes.new("SouthChoir")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("SouthChoir", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['ashlar'])
    obj.data.materials.append(mats['masonry'])
    obj.data.materials.append(mats['glass'])
    obj.data.materials.append(mats['iron'])

    apply_box_uvs(obj.data, scale=0.25)
    bm_uv = bmesh.new()
    bm_uv.from_mesh(obj.data)
    uv_l = bm_uv.loops.layers.uv.verify()
    for f in bm_uv.faces:
        if f.material_index == 2:
            for l in f.loops:
                lx = -5.3 if l.vert.co.x < 0 else 5.3
                l[uv_l].uv = ((l.vert.co.x - (lx - 2.6)) / 5.2, (l.vert.co.z - 6.6) / 13.2)
    bm_uv.to_mesh(obj.data)
    bm_uv.free()

    finalize_and_export("south_choir", [obj], preserve_custom_uv=True, ao_strength=0.48)


def build_gothic_brazier():
    """Royal ceremonial Gothic brazier with carved stone plinth, buttress ribs, gilded filigree crown, and wrought-iron basin."""
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # 1. Stepped octagonal carved stone & dark marble plinth (Z = 0.0 to 0.38)
    add_oct_prism(bm, 0, 0, 0.00, 0.14, 0.56, 0.50, segs=8, mat_idx=0)
    add_oct_prism(bm, 0, 0, 0.14, 0.24, 0.48, 0.40, segs=8, mat_idx=4)
    add_oct_prism(bm, 0, 0, 0.24, 0.30, 0.42, 0.36, segs=8, mat_idx=2)
    add_oct_prism(bm, 0, 0, 0.30, 0.38, 0.36, 0.30, segs=8, mat_idx=0)

    # 2. Fluted central pedestal column + 4 projecting Gothic buttress fins (Z = 0.38 to 0.96)
    add_oct_prism(bm, 0, 0, 0.38, 0.96, 0.24, 0.21, segs=8, mat_idx=0)
    for i in range(4):
        a = (i / 4.0) * math.pi * 2.0 + math.pi * 0.25
        ca, sa = math.cos(a), math.sin(a)
        rot_m = Matrix.Rotation(a, 4, 'Z')
        # Buttress stone fin + antique gold trim rib
        mat_fin = Matrix.Translation((ca * 0.24, sa * 0.24, 0.65)) @ rot_m @ Matrix.Diagonal((0.18, 0.08, 0.52, 1.0))
        res_f = bmesh.ops.create_cube(bm, size=1.0, matrix=mat_fin)
        assign_mat_index(bm, 1, list({f for v in res_f['verts'] for f in v.link_faces}))
        mat_gold = Matrix.Translation((ca * 0.31, sa * 0.31, 0.68)) @ rot_m @ Matrix.Diagonal((0.045, 0.045, 0.48, 1.0))
        res_g = bmesh.ops.create_cube(bm, size=1.0, matrix=mat_gold)
        assign_mat_index(bm, 2, list({f for v in res_g['verts'] for f in v.link_faces}))

    # 3. Sculpted iron & antique gold basin support capital (Z = 0.96 to 1.08)
    add_oct_prism(bm, 0, 0, 0.96, 1.04, 0.23, 0.38, segs=8, mat_idx=1)
    add_oct_prism(bm, 0, 0, 1.04, 1.09, 0.41, 0.41, segs=8, mat_idx=2)

    # 4. Wide royal flared wrought-iron fire chalice (Z = 1.09 to 1.38)
    add_oct_prism(bm, 0, 0, 1.09, 1.36, 0.32, 0.58, segs=8, mat_idx=1)
    # Gilded royal rim ring & lower chalice filigree band
    add_oct_prism(bm, 0, 0, 1.34, 1.40, 0.59, 0.61, segs=8, mat_idx=2)
    add_oct_prism(bm, 0, 0, 1.18, 1.22, 0.44, 0.46, segs=8, mat_idx=2)

    # 5. Eight gilded Gothic crown spires & ornate outer iron ribs around the basin
    for i in range(8):
        a = (i / 8.0) * math.pi * 2.0
        ca, sa = math.cos(a), math.sin(a)
        rot_m = Matrix.Rotation(a, 4, 'Z')
        # Outer curved/angled rib strut
        mat_rib = Matrix.Translation((ca * 0.46, sa * 0.46, 1.22)) @ rot_m @ Matrix.Rotation(-0.42, 4, 'Y') @ Matrix.Diagonal((0.055, 0.055, 0.32, 1.0))
        res_r = bmesh.ops.create_cube(bm, size=1.0, matrix=mat_rib)
        assign_mat_index(bm, 2, list({f for v in res_r['verts'] for f in v.link_faces}))
        # Crown finial spike on rim
        mat_sp = Matrix.Translation((ca * 0.57, sa * 0.57, 1.46))
        res_s = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.055, radius2=0.008, depth=0.18, matrix=mat_sp)
        assign_mat_index(bm, 2, list({f for v in res_s['verts'] for f in v.link_faces}))

    # 6. Glowing recessed ember coal bed inside basin (Z = 1.32 to 1.37)
    add_oct_prism(bm, 0, 0, 1.31, 1.365, 0.44, 0.41, segs=8, mat_idx=3)

    mesh = bpy.data.meshes.new("GothicBrazier")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("GothicBrazier", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['masonry'])      # 0
    obj.data.materials.append(mats['iron'])         # 1
    obj.data.materials.append(mats['gold'])         # 2
    obj.data.materials.append(mats['rune_gold'])    # 3
    obj.data.materials.append(mats['marble_dark'])  # 4
    finalize_and_export("gothic_brazier", [obj], uv_scale=0.85, ao_strength=0.45)


def build_hanging_banner():
    """Wrought-iron crossbar + weathered swallowtail banner hung from pier (pivot at top crossbar Z=0)."""
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    # Crossbar & finials
    add_box(bm, 0.0, 0.0, 0.0, 0.08, 1.56, 0.08, mat_idx=1)
    add_oct_prism(bm, 0.0, -0.82, -0.04, 0.04, 0.07, 0.07, segs=6, mat_idx=2)
    add_oct_prism(bm, 0.0, 0.82, -0.04, 0.04, 0.07, 0.07, segs=6, mat_idx=2)

    # Subdivided hanging banner cloth (Y_b in [-0.64, +0.64], Z_b from -0.04 down to -4.1)
    cols, rows = 4, 10
    grid = []
    for r in range(rows + 1):
        t = r / float(rows)
        row_v = []
        for c in range(cols + 1):
            u = c / float(cols)
            y = -0.64 + u * 1.28
            # Swallowtail notch at bottom
            tail = 0.0
            if r == rows:
                tail = 0.45 * (1.0 - abs(u - 0.5) * 2.0)
            z = -0.04 - t * 3.95 + tail
            x = math.sin(u * math.pi * 2.0) * 0.03 * t
            row_v.append(bm.verts.new((x, y, z)))
        grid.append(row_v)

    uv_l = bm.loops.layers.uv.verify()
    for r in range(rows):
        for c in range(cols):
            f = bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
            f.material_index = 2 if (c == 0 or c == cols - 1) and r < rows - 1 else 0
            for l in f.loops:
                l[uv_l].uv = ((l.vert.co.y + 0.64) / 1.28, -l.vert.co.z / 4.0)

    mesh = bpy.data.meshes.new("HangingBanner")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("HangingBanner", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['banner'])
    obj.data.materials.append(mats['iron'])
    obj.data.materials.append(mats['gold'])
    finalize_and_export("hanging_banner", [obj], preserve_custom_uv=True, ao_strength=0.45)


def build_rune_stele():
    """Monolithic carved Gothic rune inscription stele (grounded at Z=0, height ~2.9m)."""
    reset_scene()
    mats = create_shared_materials()
    bm = bmesh.new()

    add_oct_prism(bm, 0, 0, 0.0, 0.25, 0.72, 0.64, segs=6, mat_idx=0)
    add_box(bm, 0, 0, 1.45, 0.96, 0.36, 2.4, mat_idx=0, bevel=0.04)
    # Pointed monolithic cap
    add_oct_prism(bm, 0, 0, 2.65, 3.10, 0.46, 0.08, segs=4, mat_idx=0)
    # Glowing carved rune inscription tablet face (+Y and -Y sides)
    add_box(bm, 0, -0.19, 1.48, 0.68, 0.03, 1.75, mat_idx=1)

    mesh = bpy.data.meshes.new("RuneStele")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("RuneStele", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mats['masonry'])
    obj.data.materials.append(mats['rune_blue'])

    apply_box_uvs(obj.data, scale=0.45)
    bm_uv = bmesh.new()
    bm_uv.from_mesh(obj.data)
    uv_l = bm_uv.loops.layers.uv.verify()
    for f in bm_uv.faces:
        if f.material_index == 1:
            for l in f.loops:
                l[uv_l].uv = ((l.vert.co.x + 0.34) / 0.68, (l.vert.co.z - 0.60) / 1.75)
    bm_uv.to_mesh(obj.data)
    bm_uv.free()

    finalize_and_export("rune_stele", [obj], preserve_custom_uv=True, ao_strength=0.5)


if __name__ == "__main__":
    build_cathedral_floor()
    build_sanctuary_dais()
    build_pier_compound()
    build_cathedral_bay()
    build_vault_bay()
    build_forbidden_apse()
    build_south_choir()
    build_gothic_brazier()
    build_hanging_banner()
    build_rune_stele()
    print("ALL CATHEDRAL ARCHITECTURE GLBS BUILT")
