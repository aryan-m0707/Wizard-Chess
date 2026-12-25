"""Validate variants and record a static asset inventory. Requires numpy and Pillow."""
from glb import *
from PIL import Image,ImageDraw
from math import sin,cos,radians
import sys
weights=dict(p=8,b=2,n=2,q=1,k=1,r=2)
def triangles(path,original=None):
    d,b=load(path)
    if original:
        base,_=load(original)
        for k in ('nodes','scenes','materials','samplers','textures','images','extensionsUsed'):
            assert d.get(k)==base.get(k), (path,k)
        assert len(d['meshes'])==len(base['meshes'])
        for m,ref in zip(d['meshes'],base['meshes']):
            assert m.get('name')==ref.get('name') and len(m['primitives'])==len(ref['primitives'])
            for p,q in zip(m['primitives'],ref['primitives']):
                assert p.get('material')==q.get('material') and p['attributes'].keys()==q['attributes'].keys()
    tris=[]
    def visit(i,world):
        n=d['nodes'][i]
        if 'matrix' in n:mat=np.array(n['matrix']).reshape(4,4).T
        else:
            x,y,z,w=n.get('rotation',[0,0,0,1])
            mat=np.eye(4)
            mat[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
                                 [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
                                 [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])@np.diag(n.get('scale',[1]*3))
            mat[:3,3]=n.get('translation',[0]*3)
        world=world@mat
        if 'mesh' in n:
            for p in d['meshes'][n['mesh']]['primitives']:
                a={k:array(d,b,j) for k,j in p['attributes'].items()}
                pos=a['POSITION']
                assert all(len(v)==len(pos) and np.isfinite(v).all() for v in a.values())
                assert np.allclose(np.linalg.norm(a['NORMAL'],axis=1),1,atol=.003)
                idx=array(d,b,p['indices']).reshape(-1,3)
                assert len(idx) and idx.max()<len(pos)
                xyz=pos@world[:3,:3].T+world[:3,3]
                tris.append(xyz[idx])
        for j in n.get('children',[]):visit(j,world)
    for i in d['scenes'][d.get('scene',0)]['nodes']:visit(i,np.eye(4))
    return np.vstack(tris)
def masks(src,models):
    # Render binary orthographic coverage, with all faces treated as opaque and double sided.
    results=[[] for _ in models]
    for az,el in [(0,0),(90,0),(180,0),(270,0),(45,30),(135,30),(225,55),(315,55),(0,90)]:
        a,e=radians(az),radians(el)
        view=np.array([[cos(a),0,-sin(a)],[-sin(a)*sin(e),cos(e),-cos(a)*sin(e)]]).T
        bounds=src.reshape(-1,3)@view
        scale=480/np.ptp(bounds,axis=0).max()
        center=(bounds.min(0)+bounds.max(0))/2
        def raster(t):
            xy=np.rint(((t.reshape(-1,3)@view)-center)*scale+256).astype('i4').reshape(-1,6)
            canvas=Image.new('L',(512,512))
            draw=ImageDraw.Draw(canvas)
            for poly in xy.tolist():draw.polygon(poly,fill=1)
            return np.asarray(canvas)
        ref=raster(src)
        for out,t in zip(results,models):
            mask=raster(t)
            out.append(round(float((mask&ref).sum()/(mask|ref).sum()),5))
    return results
def audit(root,variants):
    report=dict(pieces={},board={},arena_files={})
    for code in weights:
        for side in 'wb':
            key=side+'_'+code
            files=[p/(key+'.glb') for p in (root,variants/'lod1',variants/'lod2')]
            measurements=[stats(f) for f in files]
            coverage=masks(triangles(files[0]),[triangles(f,files[0]) for f in files[1:]])
            for entry,scores in zip(measurements[1:],coverage):
                entry['silhouette_iou']=scores
                assert min(scores)>.95,(key,min(scores))
                assert entry['triangles']<measurements[0]['triangles']
            report['pieces'][key]=measurements
            print(key,[(v['triangles'],v['vertices'],min(v.get('silhouette_iou',[1]))) for v in measurements],flush=True)
    for i in range(3):
        row={}
        for metric in ('vertices','triangles','primitives','buffer_bytes','file_bytes'):
            row[metric]=sum(levels[i][metric]*(weights[key[-1]] if metric in ('vertices','triangles','primitives') else 1) for key,levels in report['pieces'].items())
        report['board']['lod'+str(i)]=row
    for f in sorted((root.parent/'environment').glob('*.glb')):
        report['arena_files'][f.name]=stats(f)
    print(report['board'])
    return report
if __name__=='__main__':
    root,variants,report=map(Path,sys.argv[1:])
    if report.exists():raise FileExistsError(report)
    report.write_text(json.dumps(audit(root,variants),indent=2)+'\n')
