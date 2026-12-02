"""
Reusable Collada (.dae) geometry parser & Blender 5.3 importer for wizards-chess model.dae.
Since Blender 5.x removed the legacy C++ Collada importer, this module parses COLLADA 1.4.1
<library_geometries> directly and constructs native Blender Mesh objects with UVs and normals.
"""

import xml.etree.ElementTree as ET
import numpy as np
import bpy
import bmesh
from mathutils import Vector

COLLADA_NS = {'c': 'http://www.collada.org/2005/11/COLLADASchema'}


def parse_collada_meshes(dae_path):
    """Return dict: geom_id -> {positions (N,3), normals (N,3), uvs (M,2), faces (F,3) or list, uv_indices}."""
    tree = ET.parse(dae_path)
    root = tree.getroot()
    geoms = {}

    for g in root.find('c:library_geometries', COLLADA_NS):
        gid = g.attrib['id']
        mesh_el = g.find('c:mesh', COLLADA_NS)
        sources = {}
        for src in mesh_el.findall('c:source', COLLADA_NS):
            sid = src.attrib['id']
            fa = src.find('c:float_array', COLLADA_NS)
            if fa is not None:
                arr = np.fromstring(fa.text, sep=' ', dtype=np.float32)
                accessor = src.find('.//c:accessor', COLLADA_NS)
                stride = int(accessor.attrib.get('stride', 3)) if accessor is not None else 3
                sources[sid] = arr.reshape(-1, stride)

        # Find vertices -> position source mapping
        verts_el = mesh_el.find('c:vertices', COLLADA_NS)
        vert_src_id = None
        tex_src_id = None
        norm_src_id = None
        for inp in verts_el.findall('c:input', COLLADA_NS):
            sem = inp.attrib.get('semantic')
            src_id = inp.attrib.get('source', '').lstrip('#')
            if sem == 'POSITION':
                vert_src_id = src_id
            elif sem == 'NORMAL':
                norm_src_id = src_id
            elif sem == 'TEXCOORD':
                tex_src_id = src_id

        pl = mesh_el.find('c:polylist', COLLADA_NS)
        if pl is None:
            pl = mesh_el.find('c:triangles', COLLADA_NS)

        inputs = pl.findall('c:input', COLLADA_NS)
        max_off = max(int(i.attrib['offset']) for i in inputs)
        stride = max_off + 1
        offsets = {}
        for inp in inputs:
            sem = inp.attrib.get('semantic')
            off = int(inp.attrib['offset'])
            src_id = inp.attrib.get('source', '').lstrip('#')
            if sem == 'VERTEX':
                offsets['VERTEX'] = off
            elif sem == 'NORMAL' and norm_src_id is None:
                norm_src_id = src_id
                offsets['NORMAL'] = off
            elif sem == 'TEXCOORD' and tex_src_id is None:
                tex_src_id = src_id
                offsets['TEXCOORD'] = off

        p_arr = np.fromstring(pl.find('c:p', COLLADA_NS).text, sep=' ', dtype=np.int32)
        vcount_el = pl.find('c:vcount', COLLADA_NS)
        if vcount_el is not None:
            vcounts = np.fromstring(vcount_el.text, sep=' ', dtype=np.int32)
        else:
            vcounts = np.full(int(pl.attrib['count']), 3, dtype=np.int32)

        pos = sources[vert_src_id]
        norms = sources[norm_src_id] if norm_src_id in sources else None
        uvs = sources[tex_src_id] if tex_src_id in sources else None

        v_off = offsets.get('VERTEX', 0)
        t_off = offsets.get('TEXCOORD', v_off)

        v_indices = p_arr[v_off::stride]
        t_indices = p_arr[t_off::stride] if uvs is not None else None

        # Assume triangles (verified vcounts == 3 for all meshes in model.dae)
        if np.all(vcounts == 3):
            faces = v_indices.reshape(-1, 3)
            uv_faces = t_indices.reshape(-1, 3) if t_indices is not None else None
        else:
            faces = []
            uv_faces = [] if t_indices is not None else None
            c = 0
            for vc in vcounts:
                faces.append(v_indices[c:c + vc].tolist())
                if uv_faces is not None:
                    uv_faces.append(t_indices[c:c + vc].tolist())
                c += vc

        geoms[gid] = {
            'positions': pos,
            'normals': norms,
            'uvs': uvs,
            'faces': faces,
            'uv_faces': uv_faces,
        }
    return geoms


def extract_square_submesh(geom, xc, zc, half_size=1.0, y_min_filter=None):
    """
    Extract all triangles whose centroid falls inside [xc - half_size, xc + half_size] x [zc - half_size, zc + half_size].
    Also converts COLLADA Y-up (X, Y, Z) -> Blender Z-up (X, -Z, Y) and re-centers XZ around (0, 0), min_z=0.
    """
    pos = geom['positions']
    norms = geom['normals']
    uvs = geom['uvs']
    faces = geom['faces']  # (F, 3)

    tri_verts = pos[faces]  # (F, 3, 3)
    centroids = tri_verts.mean(axis=1)
    mask = (np.abs(centroids[:, 0] - xc) <= half_size) & (np.abs(centroids[:, 2] - zc) <= half_size)
    if y_min_filter is not None:
        mask &= (centroids[:, 1] >= y_min_filter)

    sel_faces = faces[mask]
    if len(sel_faces) == 0:
        return None

    used_verts, inv = np.unique(sel_faces.ravel(), return_inverse=True)
    new_faces = inv.reshape(-1, 3)

    sub_pos = pos[used_verts].copy()
    # Convert COLLADA Y-up -> Blender Z-up: (x, y, z) -> (x, -z, y)
    bx = sub_pos[:, 0] - xc
    by = -(sub_pos[:, 2] - zc)
    bz = sub_pos[:, 1]
    bz = bz - bz.min()
    blender_pos = np.stack([bx, by, bz], axis=1)

    blender_norms = None
    if norms is not None and len(norms) == len(pos):
        sn = norms[used_verts]
        blender_norms = np.stack([sn[:, 0], -sn[:, 2], sn[:, 1]], axis=1)

    loop_uvs = None
    if uvs is not None and geom['uv_faces'] is not None:
        sel_uv_faces = geom['uv_faces'][mask]
        loop_uvs = uvs[sel_uv_faces.ravel()]

    return {
        'positions': blender_pos,
        'normals': blender_norms,
        'faces': new_faces,
        'loop_uvs': loop_uvs,
    }


def create_blender_object(name, submesh, collection=None):
    """Build a Blender Mesh Object from extracted submesh dict."""
    mesh = bpy.data.meshes.new(name + "_mesh")
    verts = submesh['positions'].tolist()
    faces = submesh['faces'].tolist()
    mesh.from_pydata(verts, [], faces)
    mesh.update()

    if submesh['loop_uvs'] is not None:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        uv_flat = submesh['loop_uvs'].ravel().tolist()
        uv_layer.data.foreach_set("uv", uv_flat)

    # Smooth shade all polygons
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    if collection is None:
        bpy.context.scene.collection.objects.link(obj)
    else:
        collection.objects.link(obj)
    return obj
