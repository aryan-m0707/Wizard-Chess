"""
Blender 5.3 (`bpy`) pipeline for processing, decimating, grounding, re-materializing,
and exporting downloaded CC0 Poly Haven 3D environmental props into optimized runtime GLBs.

Inputs:
  assets-source/forbidden-cathedral/models/<asset_id>/*.blend
  assets-source/forbidden-cathedral/hdri/rostock_arches_1k.hdr
Outputs:
  assets-edited/cathedral/<prop>.blend
  public/assets/models/environment/<prop>.glb
  public/assets/textures/environment/rostock_arches_512.hdr
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = r"c:\Users\Palash\Downloads\Chess"
SRC_MODELS = os.path.join(ROOT, "assets-source", "forbidden-cathedral", "models")
SRC_HDRI = os.path.join(ROOT, "assets-source", "forbidden-cathedral", "hdri")
EDITED_DIR = os.path.join(ROOT, "assets-edited", "cathedral")
OUT_GLB_DIR = os.path.join(ROOT, "public", "assets", "models", "environment")
OUT_TEX_DIR = os.path.join(ROOT, "public", "assets", "textures", "environment")
PREVIEW_DIR = r"C:\Users\Palash\.gemini\antigravity\brain\9426ca3b-d76f-42ef-9d6d-bf3ab5726be3\scratch\prop_previews"

os.makedirs(EDITED_DIR, exist_ok=True)
os.makedirs(OUT_GLB_DIR, exist_ok=True)
os.makedirs(OUT_TEX_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)


def clear_non_mesh_and_unused_images(keep_names=None):
    for obj in list(bpy.data.objects):
        if obj.type != 'MESH':
            bpy.data.objects.remove(obj, do_unlink=True)
        elif keep_names is not None and obj.name not in keep_names:
            bpy.data.objects.remove(obj, do_unlink=True)

    for img in list(bpy.data.images):
        if img.name.endswith('.hdr') or img.name.endswith('.exr') or img.name == 'Viewer Node' or img.name == 'Render Result':
            bpy.data.images.remove(img, do_unlink=True)

    # Purge orphaned data blocks
    for _ in range(3):
        bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)


def downscale_images(max_dim=512):
    for img in bpy.data.images:
        if img.source != 'FILE' or img.size[0] == 0:
            continue
        try:
            w, h = img.size[0], img.size[1]
            if w > max_dim or h > max_dim:
                scale = max_dim / float(max(w, h))
                nw = max(64, int(round(w * scale)))
                nh = max(64, int(round(h * scale)))
                img.scale(nw, nh)
            img.pack()
        except Exception as e:
            print(f"Warn scaling image {img.name}: {e}")


def get_mesh_tris(obj):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(depsgraph)
    m = ev.to_mesh()
    m.calc_loop_triangles()
    c = len(m.loop_triangles)
    ev.to_mesh_clear()
    return c


def decimate_mesh(obj, target_tris):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    # Apply any pre-existing artist modifiers cleanly before decimating
    for existing in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=existing.name)
        except Exception:
            pass
    cur = get_mesh_tris(obj)
    if cur <= target_tris or cur == 0:
        obj.select_set(False)
        return cur
    ratio = max(0.04, min(0.95, float(target_tris) / float(cur)))
    mod = obj.modifiers.new(name="DecimateEnv", type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)
    return get_mesh_tris(obj)


def join_objects(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    valid = [o for o in objs if o and o.type == 'MESH']
    if not valid:
        return None
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    if len(valid) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return joined


def get_world_bounds(objs):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        if obj.type != 'MESH':
            continue
        for c in obj.bound_box:
            w = obj.matrix_world @ Vector(c)
            mn.x = min(mn.x, w.x); mn.y = min(mn.y, w.y); mn.z = min(mn.z, w.z)
            mx.x = max(mx.x, w.x); mx.y = max(mx.y, w.y); mx.z = max(mx.z, w.z)
    return mn, mx


def set_origin_pivot(objs, z_mode='ground'):
    mn, mx = get_world_bounds(objs)
    cx = (mn.x + mx.x) * 0.5
    cy = (mn.y + mx.y) * 0.5
    cz = mn.z if z_mode == 'ground' else mx.z
    offset = Vector((-cx, -cy, -cz))
    for obj in objs:
        obj.location += offset
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def add_vertex_ao(obj, strength=0.45):
    """Fast topological & height-weighted vertex AO so dark crevices read in Low preset."""
    mesh = obj.data
    if not mesh.color_attributes:
        mesh.color_attributes.new(name="Color", type='BYTE_COLOR', domain='CORNER')
    col_attr = mesh.color_attributes[0]

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    zs = [v.co.z for v in bm.verts]
    zmin = min(zs) if zs else 0.0
    zspan = max(0.01, (max(zs) - zmin) if zs else 1.0)

    # Concavity approximation via neighbor dot products
    vert_ao = {}
    for v in bm.verts:
        concavity = 0.0
        for e in v.link_edges:
            other = e.other_vert(v)
            vec = (other.co - v.co)
            if vec.length > 1e-5:
                d = vec.normalized().dot(v.normal)
                if d > 0.0:
                    concavity += d
        n_edges = max(1, len(v.link_edges))
        cav = min(1.0, (concavity / n_edges) * 1.6)
        height_ao = min(1.0, 0.65 + 0.35 * ((v.co.z - zmin) / zspan))
        ao = max(0.32, (1.0 - cav * strength) * height_ao)
        vert_ao[v.index] = ao

    bm.free()
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            ao = vert_ao.get(vi, 1.0)
            col_attr.data[li].color = (ao, ao, ao, 1.0)


def make_emissive_mat(name, color_rgb, strength=2.6):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (*color_rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.35
    if 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*color_rgb, 1.0)
        bsdf.inputs['Emission Strength'].default_value = strength
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def make_chain_mesh(name, top_z, bottom_z, link_r=0.045):
    """Builds a lightweight wrought-iron link chain connecting chandelier to vault."""
    bm = bmesh.new()
    span = max(0.2, top_z - bottom_z)
    step = 0.16
    count = max(2, int(span / step))
    iron_mat = bpy.data.materials.new(name="Chain_WroughtIron")
    iron_mat.use_nodes = True
    bsdf = iron_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (0.08, 0.085, 0.095, 1.0)
        bsdf.inputs['Metallic'].default_value = 0.84
        bsdf.inputs['Roughness'].default_value = 0.48

    for i in range(count):
        zc = bottom_z + (i + 0.5) * (span / count)
        rot = Matrix.Rotation(math.pi * 0.5 if i % 2 == 1 else 0.0, 4, 'Z')
        mat = Matrix.Translation((0, 0, zc)) @ rot
        bmesh.ops.create_cube(bm, size=1.0, matrix=mat @ Matrix.Diagonal((link_r * 0.9, link_r * 0.35, step * 1.15, 1.0)))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(iron_mat)
    return obj


def export_glb(out_name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    blend_out = os.path.join(EDITED_DIR, f"{out_name}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_out)

    glb_out = os.path.join(OUT_GLB_DIR, f"{out_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_out,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_unused_images=False,
        export_unused_textures=False,
        export_image_format='WEBP',
        export_image_quality=80,
        export_vertex_color='ACTIVE',
        export_animations=False,
    )
    kb = os.path.getsize(glb_out) // 1024
    tris = sum(get_mesh_tris(o) for o in objs if o.type == 'MESH')
    print(f"EXPORTED {out_name}.glb: {tris} tris, {kb} KB")


def process_guardian_statue():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC_MODELS, "gothic_statue", "gothic_statue_1k.blend"))
    clear_non_mesh_and_unused_images()
    statue = bpy.data.objects["gothic_statue"]
    set_origin_pivot([statue], z_mode='ground')
    # Scale statue cleanly to ~2.4m tall, then mount on 1.15m carved Gothic plinth -> 3.55m total
    statue.scale = (1.38, 1.38, 1.38)
    bpy.ops.object.select_all(action='DESELECT')
    statue.select_set(True)
    bpy.context.view_layer.objects.active = statue
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    decimate_mesh(statue, 3600)
    statue.location.z = 1.15
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Dark weathered cathedral statue tint & roughness calibration
    mat = statue.data.materials[0]
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        # Insert subtle darkening multiplier on diffuse if linked, and raise metallic slightly for bronze-stone feel
        bsdf.inputs['Metallic'].default_value = 0.18

    # Build octagonal stepped Gothic Plinth underneath (z=0.0 to 1.15)
    bm = bmesh.new()
    tiers = [
        (0.00, 0.22, 1.18, 1.12),
        (0.22, 0.34, 1.08, 0.96),
        (0.34, 0.98, 0.92, 0.90),
        (0.98, 1.15, 0.98, 1.05),
    ]
    for z0, z1, r_bot, r_top in tiers:
        h = z1 - z0
        mat_t = Matrix.Translation((0, 0, z0 + h * 0.5))
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=r_bot, radius2=r_top, depth=h, matrix=mat_t)
    plinth_mesh = bpy.data.meshes.new("GuardianPlinth")
    bm.to_mesh(plinth_mesh)
    bm.free()
    plinth = bpy.data.objects.new("GuardianPlinth", plinth_mesh)
    bpy.context.collection.objects.link(plinth)

    plinth_mat = bpy.data.materials.new(name="Cathedral_Masonry")
    plinth_mat.use_nodes = True
    pbsdf = plinth_mat.node_tree.nodes.get("Principled BSDF")
    if pbsdf:
        pbsdf.inputs['Base Color'].default_value = (0.14, 0.15, 0.18, 1.0)
        pbsdf.inputs['Roughness'].default_value = 0.82
    plinth.data.materials.append(plinth_mat)

    add_vertex_ao(statue, 0.45)
    add_vertex_ao(plinth, 0.55)
    downscale_images(512)
    export_glb("guardian_statue", [statue, plinth])


def process_forbidden_gate():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC_MODELS, "large_iron_gate", "large_iron_gate_1k.blend"))
    clear_non_mesh_and_unused_images()
    parts = [o for o in bpy.data.objects if o.type == 'MESH']
    gate = join_objects(parts, "ForbiddenGate")
    set_origin_pivot([gate], z_mode='ground')
    decimate_mesh(gate, 3600)
    # Darken gate iron slightly & add AO
    mat = gate.data.materials[0]
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs['Metallic'].default_value = 0.86
    add_vertex_ao(gate, 0.4)
    downscale_images(512)
    export_glb("forbidden_gate", [gate])


def process_chandelier_ornate():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC_MODELS, "Chandelier_03", "Chandelier_03_1k.blend"))
    clear_non_mesh_and_unused_images()
    obj = bpy.data.objects["Chandelier_03"]
    # Remove modern glass shades (`Chandelier_03_glass`)
    glass_idx = next((i for i, m in enumerate(obj.data.materials) if m and "glass" in m.name.lower()), None)
    if glass_idx is not None:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        to_del = [f for f in bm.faces if f.material_index == glass_idx]
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context='FACES')
        bm.to_mesh(obj.data)
        bm.free()

    # Scale chandelier to majestic cathedral scale (2.2x -> ~1.7m diameter, 2.3m drop)
    obj.scale = (2.2, 2.2, 2.2)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_origin_pivot([obj], z_mode='top')
    decimate_mesh(obj, 3400)

    # Replace bulb material with warm candle flame emissive
    for i, m in enumerate(obj.data.materials):
        if m and "bulb" in m.name.lower():
            obj.data.materials[i] = make_emissive_mat("CandleFlame", (1.0, 0.62, 0.22), strength=3.4)

    chain = make_chain_mesh("ChandelierChain", top_z=6.6, bottom_z=-0.02, link_r=0.04)
    add_vertex_ao(obj, 0.35)
    downscale_images(512)
    export_glb("chandelier_ornate", [obj, chain])


def process_chandelier_lantern():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC_MODELS, "lantern_chandelier_01", "lantern_chandelier_01_1k.blend"))
    clear_non_mesh_and_unused_images()
    obj = bpy.data.objects["lantern_chandelier_01"]
    # Remove single-channel alpha glass faces so open iron cage shows glowing ember core cleanly & exports WEBP cleanly
    glass_idx = next((i for i, m in enumerate(obj.data.materials) if m and "glass" in m.name.lower()), None)
    if glass_idx is not None:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        to_del = [f for f in bm.faces if f.material_index == glass_idx]
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context='FACES')
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.materials.pop(index=glass_idx)

    for img in list(bpy.data.images):
        if "alpha" in img.name.lower():
            bpy.data.images.remove(img, do_unlink=True)

    obj.scale = (2.1, 2.1, 2.1)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_origin_pivot([obj], z_mode='top')
    decimate_mesh(obj, 2100)

    for i, m in enumerate(obj.data.materials):
        if m and "lamp" in m.name.lower():
            obj.data.materials[i] = make_emissive_mat("LanternEmber", (1.0, 0.56, 0.18), strength=3.6)

    chain = make_chain_mesh("LanternChain", top_z=6.4, bottom_z=-0.02, link_r=0.036)
    add_vertex_ao(obj, 0.35)
    downscale_images(512)
    export_glb("chandelier_lantern", [obj, chain])


def process_altar_props():
    # 1. Tall 5-arm ornate brass candelabra
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC_MODELS, "brass_candleholders", "brass_candleholders_1k.blend"))
    clear_non_mesh_and_unused_images(keep_names={"brass_candleholder_03"})
    cand = bpy.data.objects["brass_candleholder_03"]
    set_origin_pivot([cand], z_mode='ground')
    cand.scale = (1.35, 1.35, 1.35)
    bpy.ops.object.select_all(action='DESELECT')
    cand.select_set(True)
    bpy.context.view_layer.objects.active = cand
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    decimate_mesh(cand, 2200)
    for i, m in enumerate(cand.data.materials):
        if m and "flame" in m.name.lower():
            cand.data.materials[i] = make_emissive_mat("AltarCandleFlame", (1.0, 0.60, 0.20), strength=3.5)
    add_vertex_ao(cand, 0.3)
    downscale_images(512)
    export_glb("altar_candelabra", [cand])

    # 2. Brass Goblet / Chalice
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC_MODELS, "brass_goblets", "brass_goblets_1k.blend"))
    clear_non_mesh_and_unused_images(keep_names={"brass_goblet_01"})
    gob = bpy.data.objects["brass_goblet_01"]
    set_origin_pivot([gob], z_mode='ground')
    gob.scale = (1.6, 1.6, 1.6)
    bpy.ops.object.select_all(action='DESELECT')
    gob.select_set(True)
    bpy.context.view_layer.objects.active = gob
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    decimate_mesh(gob, 700)
    downscale_images(256)
    export_glb("altar_chalice", [gob])


def process_lion_medallion():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC_MODELS, "lion_head", "lion_head_1k.blend"))
    clear_non_mesh_and_unused_images()
    lion = bpy.data.objects["lion_head"]
    set_origin_pivot([lion], z_mode='ground')
    lion.scale = (2.1, 2.1, 2.1)
    bpy.ops.object.select_all(action='DESELECT')
    lion.select_set(True)
    bpy.context.view_layer.objects.active = lion
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    decimate_mesh(lion, 1400)
    add_vertex_ao(lion, 0.4)
    downscale_images(512)
    export_glb("lion_medallion", [lion])


def downsample_hdri():
    """Creates a compact 512x256 nocturnal HDRI from Poly Haven rostock_arches_1k.hdr."""
    src = os.path.join(SRC_HDRI, "rostock_arches_1k.hdr")
    dst = os.path.join(OUT_TEX_DIR, "rostock_arches_512.hdr")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = bpy.data.images.load(src)
    img.scale(512, 256)
    img.filepath_raw = dst
    img.file_format = 'HDR'
    img.save()
    print(f"Saved compact IBL HDR: {dst} ({os.path.getsize(dst)//1024} KB)")


if __name__ == "__main__":
    process_guardian_statue()
    process_forbidden_gate()
    process_chandelier_ornate()
    process_chandelier_lantern()
    process_altar_props()
    process_lion_medallion()
    downsample_hdri()
    print("ALL EXTERNAL CC0 PROPS PROCESSED")
