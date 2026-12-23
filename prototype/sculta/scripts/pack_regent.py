"""Fuse the Sculta scene, remove enclosed shells and label recessed surfaces.
Run with Python, numpy and manifold3d 4.0.0. The intermediate GLB is Sculta's
strict --scene export of night_regent.sculta, before union and face routing.
"""
import json
import struct
import sys
from pathlib import Path
from collections import defaultdict

import numpy as np
import manifold3d as md


def read_glb(path):
    raw = path.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    data = json.loads(raw[20:20+size])
    binary = raw[28+size:]

    def read(index):
        a = data['accessors'][index]
        view = data['bufferViews'][a['bufferView']]
        dtype = {5126: '<f4', 5123: '<u2', 5125: '<u4'}[a['componentType']]
        dim = {'VEC3': 3, 'SCALAR': 1}[a['type']]
        offset = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(binary, dtype, a['count']*dim, offset).reshape(-1, dim)

    for mesh in data['meshes']:
        for group in mesh['primitives']:
            points = read(group['attributes']['POSITION'])
            faces = read(group['indices']).reshape(-1,3)
            yield mesh['name'], data['materials'][group['material']]['name'], points, faces


def weld(points, faces):
    vertices, index = np.unique(points, axis=0, return_inverse=True)
    return vertices.astype('float64'), index.ravel()[faces].astype('uint64')


def assemble(path):
    parts, origin = [], {}
    for name, mat, points, faces in read_glb(path):
        vertices, triangles = weld(points, faces)
        shape = md.Manifold(md.Mesh64(vertices, triangles)).as_original()
        assert shape.status() == md.Error.NoError and shape.volume() > 0, name
        origin[shape.original_id()] = (name, mat)
        parts.append(shape)
    solid = md.Manifold.batch_boolean(parts, md.OpType.Add).with_precision(0.000003).remove_degenerates().simplify(.00009)
    print('Union', solid.status(), solid.num_tri(), solid.volume(), solid.genus())
    print('Components', [(s.num_tri(), round(s.volume(),7)) for s in solid.decompose()][:20])
    assert solid.status() == md.Error.NoError and len(solid.decompose()) == 1
    mesh = solid.to_mesh64()
    vertices = np.asarray(mesh.vert_properties)[:, :3]
    triangles = np.asarray(mesh.tri_verts).astype(int)
    labels = np.empty(len(triangles), int)
    for i, key in enumerate(mesh.run_original_id):
        start, end = (v // 3 for v in mesh.run_index[i:i+2])
        name, mat = origin[key]
        tri = vertices[triangles[start:end]]
        labels[start:end] = int(mat == 'Mat_AccentTrim')
        # Negative Y in Sculta maps to positive Z in glTF. Only the pocket
        # floors glow. The sloping walls keep their physical material.
        depth = {'Blade': .324, 'Visor': .165,
                 'Heart': .07, 'Pommel': .306, 'Socket': .367, 'Spine': -.273}
        if name == 'Diadem':
            glow = np.all(abs(abs(tri[:,:,2]) - .196) < .0001, axis=1)
        elif name in depth:
            glow = np.all(np.abs(tri[:,:,2] - depth[name]) < .0001, axis=1)
        elif name == 'SideTrim':
            glow = np.all(abs(abs(tri[:,:,0]) - .421) < .0001, axis=1)
        elif name == 'Seat':
            # Eight planar, radial chevrons with floors 327mm from the axis.
            directions = np.arange(8)*np.pi/4
            planar = tri[:,:,[0,2]] @ np.array([np.cos(directions),np.sin(directions)])
            glow = np.any(np.all(abs(planar-.327) < .0001,axis=1),axis=1)
        else:
            continue
        labels[start:end][glow] = 2
        print(name, 'mana faces', glow.sum())
    # Isolate the exterior by edge connectivity, discarding enclosed voids.
    neighbors = defaultdict(list)
    for i, tri in enumerate(triangles):
        for v in tri:
            neighbors[v].append(i)
    keep = set()
    stack = [int(np.argmin(vertices[triangles,1])//3)]
    while stack:
        i = stack.pop()
        if i in keep:
            continue
        keep.add(i)
        for v in triangles[i]:
            stack.extend(f for f in neighbors[v] if f not in keep)
    outer = sorted(keep)
    print('Removed interior triangles',len(triangles)-len(outer))
    return vertices, triangles[outer], labels[outer]


def save_glb(dest, verts, faces, labels):
    materials = [
        ('Mat_PrimaryBody', [.021, .031, .077], .46, .34),
        ('Mat_AccentTrim', [.94, .428, .094], .81, .263),
        ('Mat_ManaGlow', [.0, .26, .9], .08, .21)
    ]
    mesh = {'name': 'NightRegent', 'primitives': []}
    data = {'asset': {'version': '2.0','generator':'Sculta / Night Regent'},
            'scene':0,'scenes':[{'nodes':[0]}], 'nodes':[{'name':'NightRegent','mesh':0}],
            'meshes':[mesh], 'accessors':[], 'bufferViews':[], 'materials':[]}
    buf = bytearray()

    def accessor(values, indices=False):
        array = np.ascontiguousarray(values, dtype='<u2' if indices else '<f4')
        n = len(data['bufferViews'])
        data['bufferViews'].append({'buffer':0,'byteOffset':len(buf),'byteLength':array.nbytes,
                                    'target':34963 if indices else 34962})
        record = {'bufferView':n,'componentType':5123 if indices else 5126,
                  'type':'SCALAR' if indices else 'VEC3','count':len(array)}
        if not indices:
            record.update(min=array.min(0).tolist(), max=array.max(0).tolist())
        data['accessors'].append(record)
        buf.extend(array.tobytes())
        buf.extend(bytes(-len(buf)%4))
        return n

    for slot, (name, color, metal, rough) in enumerate(materials):
        info = {'name':name, 'pbrMetallicRoughness':{'baseColorFactor':color+[1],
                'metallicFactor':metal,'roughnessFactor':rough}}
        if slot == 2:
            info['emissiveFactor'] = [.0,.44,1]
            data['extensionsUsed'] = ['KHR_materials_emissive_strength']
            info['extensions'] = {'KHR_materials_emissive_strength': {'emissiveStrength':1.52}}
        data['materials'].append(info)
        tri = verts[faces[labels == slot]].astype('<f4').astype(float)
        normals = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])
        lengths = np.linalg.norm(normals,axis=1)
        print(name,len(tri),'min double area',lengths.min())
        assert lengths.min() > 1e-14
        normals /= lengths[:,None]
        # Retain intentional crease normals, sharing coplanar positions.
        attributes = np.column_stack([tri.reshape(-1,3),np.repeat(normals.round(5),3,axis=0)])
        unique, indices = np.unique(attributes,axis=0,return_inverse=True)
        assert len(unique) < 65536
        mesh['primitives'].append({'material':slot,'indices':accessor(indices.ravel(),True),
            'attributes':{'POSITION':accessor(unique[:,:3]),'NORMAL':accessor(unique[:,3:])}})
    data['buffers'] = [{'byteLength':len(buf)}]
    js = json.dumps(data,separators=(',',':')).encode()
    js += b' '*(-len(js)%4)
    dest.write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(js)+len(buf),len(js),0x4e4f534a)
                     + js + struct.pack('<II',len(buf),0x004e4942) + buf)


def verify(path):
    points, faces = [], []
    for _, _, p, f in read_glb(path):
        faces.extend(f.astype(int)+len(points))
        points.extend(p)
    v, t = weld(np.asarray(points),np.asarray(faces))
    edges = np.concatenate([t[:,[0,1]], t[:,[1,2]], t[:,[2,0]]])
    _, counts = np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)
    print('Bad edges',sum(counts != 2),'bounds',v.min(0),v.max(0))
    assert np.all(counts == 2)
    check = md.Manifold(md.Mesh64(v,t))
    assert check.status() == md.Error.NoError and len(check.decompose()) == 1
    assert v[:,1].min() == 0 and max(abs(v[:,[0,2]]).ravel()) < .5
    print('Verified',len(t),'tris',len(v),'welded vertices', path.stat().st_size,'bytes')


if __name__ == '__main__':
    src, dst = map(Path, sys.argv[1:])
    save_glb(dst, *assemble(src))
    verify(dst)
