"""blender -b -t 2 --factory-startup --python-exit-code 1 -P generate.py -- assets/models/chess output"""
import bpy,sys,copy,re
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from glb import *

def ratio(name,faces,level,kind):
    if faces<150 or re.search('Glow|Crystal|Orb|Gem|Socket|Visor',name):return 1
    if name=='Pedestal':return (.51,.29)[level-1]
    if name=='Head':return (.89,.68)[level-1]
    if 'Ring' in name or 'Collar' in name or 'Rim' in name:return (.54,.32)[level-1]
    if name=='Body':return {'p':(.65,.39),'k':(.72,.43),'q':(.72,.46),'n':(.75,.49),'b':(.67,.42),'r':(.7,.45)}[kind][level-1]
    if faces<300:return (.85,.63)[level-1]
    return (.68,.44)[level-1]
def reduce_mesh(parts,factor):
    # Weld matching positions across UV and material seams *within* each static node.
    # Interpolate original split normals and UVs as face-corner data.
    coords=[]; faces=[]; attributes=[]; materials=[]; count=0
    for j,(idx,a) in enumerate(parts):
        coords.append(a['POSITION'])
        faces.append(idx.astype('i4')+count)
        count+=len(coords[-1])
        attributes.append(np.column_stack([a['NORMAL'],a.get('TEXCOORD_0',np.zeros((len(coords[-1]),2),'f4'))])[idx.ravel()])
        materials.extend([j]*len(idx))
    vs,inv=np.unique(np.vstack(coords),axis=0,return_inverse=True)
    tris=inv.ravel()[np.vstack(faces)]
    # Keep opposing surfaces separate where a simple position weld would lose faces.
    _,keys,counts=np.unique(np.sort(tris,axis=1),axis=0,return_inverse=True,return_counts=True)
    if counts.max()>1:
        overlap=np.unique(tris[counts[keys.ravel()]>1])
        normals=np.vstack([a['NORMAL'] for _,a in parts]).copy()
        normals[~np.isin(inv.ravel(),overlap)]=0
        split,inv=np.unique(np.hstack([np.vstack(coords),normals]),axis=0,return_inverse=True)
        vs=split[:,:3]
        tris=inv.ravel()[np.vstack(faces)]

    if len(np.unique(np.sort(tris,axis=1),axis=0))!=len(tris) or np.any(np.diff(np.sort(tris,axis=1),axis=1)==0):return
    mesh=bpy.data.meshes.new('temporary')
    obj=bpy.data.objects.new('temporary',mesh)
    bpy.context.collection.objects.link(obj)
    try:
        mesh.from_pydata(vs.tolist(),[],tris.tolist())
        if mesh.validate():return
        for j in range(len(parts)):mesh.materials.append(bpy.data.materials['placeholder'])
        mesh.polygons.foreach_set('material_index',np.array(materials,'i4'))
        attr=np.vstack(attributes)
        for key,data in [('N',attr[:,:3]),('T',np.column_stack((attr[:,3:],attr[:,0]*0)))]:
            mesh.attributes.new(key,'FLOAT_VECTOR','CORNER').data.foreach_set('vector',data.astype('f4').ravel())
        md=obj.modifiers.new('LOD','DECIMATE')
        md.ratio=factor
        md.use_collapse_triangulate=True
        out=obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        if not len(out.polygons) or len(out.loops)!=3*len(out.polygons):return
        def data(coll,key,width,dtype='f4'):
            a=np.empty(len(coll)*width,dtype)
            coll.foreach_get(key,a)
            return a.reshape(-1,width)
        xyz=data(out.vertices,'co',3)[data(out.loops,'vertex_index',1,'i4').ravel()]
        n=data(out.attributes['N'].data,'vector',3)
        l=np.linalg.norm(n,axis=1)
        if l.min()<.2:return
        n=n/l[:,None]
        uv=data(out.attributes['T'].data,'vector',3)[:,:2]
        mat=data(out.polygons,'material_index',1,'i4').ravel()
        result=[]
        for j,(idx,a) in enumerate(parts):
            mask=np.repeat(mat==j,3)
            if not mask.any():return
            fields=[xyz[mask],n[mask]]
            if 'TEXCOORD_0' in a:fields.append(uv[mask])
            unique,remap=np.unique(np.hstack(fields),axis=0,return_inverse=True)
            if len(unique)>np.iinfo(idx.dtype).max: return
            values={'POSITION':unique[:,:3],'NORMAL':unique[:,3:6]}
            if 'TEXCOORD_0' in a:values['TEXCOORD_0']=unique[:,6:]
            result.append((remap.reshape(-1,3).astype(idx.dtype),values))
        def size(ps):return sum(idx.nbytes+sum(v.nbytes for v in a.values()) for idx,a in ps)
        if size(result)<size(parts):return result
    finally:
        bpy.data.objects.remove(obj,do_unlink=True)
        bpy.data.meshes.remove(mesh)
def convert(src,dst,level):
    doc,buf=load(src)
    if any(k in doc for k in ['animations','skins','extensionsRequired']) or any('uri' not in img for img in doc.get('images',[])):raise ValueError('Expected static GLB with external textures')
    old=doc['accessors']
    data=[array(doc,buf,i) for i in range(len(old))]
    arrays=[]; access=[]; lookup={}
    def put(i,arr):
        arr=np.ascontiguousarray(arr)
        key=(i,arr.tobytes())
        if key not in lookup:
            lookup[key]=len(arrays)
            access.append(copy.deepcopy(old[i]))
            arrays.append(arr)
        return lookup[key]
    names={n['mesh']:n['name'] for n in doc['nodes'] if 'mesh' in n}
    for i,m in enumerate(doc['meshes']):
        parts=[]
        for p in m['primitives']:
            if p.get('mode',4)!=4 or set(p)-{'attributes','indices','mode','material'} or set(p['attributes']) not in [{'POSITION','NORMAL'},{'POSITION','NORMAL','TEXCOORD_0'}]:raise ValueError('Unsupported primitive')
            parts.append((data[p['indices']].reshape(-1,3),{key:data[v] for key,v in p['attributes'].items()}))
        factor=ratio(names[i],sum(len(idx) for idx,a in parts),level,src.stem[-1])
        if factor<1:parts=reduce_mesh(parts,factor) or parts
        for p,(idx,a) in zip(m['primitives'],parts):
            p['indices']=put(p['indices'],idx.reshape(-1,1))
            p['attributes']={key:put(i,a[key]) for key,i in p['attributes'].items()}
    doc['accessors']=access
    save(dst,doc,arrays)
if __name__=='__main__':
    root,dest=map(Path,sys.argv[sys.argv.index('--')+1:])
    reference=json.loads(Path(__file__).with_name('audit.json').read_text())
    for key,entries in reference['pieces'].items():
        if sha256((root/(key+'.glb')).read_bytes()).hexdigest()!=entries[0]['sha256']:
            raise ValueError('Source changed: '+key+'. Inspect and retune before regeneration.')
    if dest.exists():raise FileExistsError('Choose a new empty destination path')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.data.materials.new('placeholder')
    for level in [1,2]:
        target=dest/f'lod{level}'
        target.mkdir(parents=True,exist_ok=True)
        for key in sorted(reference['pieces']):
            file=root/(key+'.glb')
            convert(file,target/file.name,level)
            print(level,file.name,stats(target/file.name)['triangles'],flush=True)
