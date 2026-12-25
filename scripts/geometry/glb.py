"""Small GLB 2.0 reader/writer for the project's static, indexed chess meshes."""
import json,struct
from pathlib import Path
import numpy as np
from hashlib import sha256
types={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}
width={'SCALAR':1,'VEC3':3,'VEC2':2,'VEC4':4}
def load(path):
    raw=Path(path).read_bytes()
    magic,version,size,length,kind=struct.unpack_from('<4sIII4s',raw)
    assert (magic,version,size,kind)==(b'glTF',2,len(raw),b'JSON')
    doc=json.loads(raw[20:20+length])
    size,kind=struct.unpack_from('<I4s',raw,20+length)
    buf=raw[28+length:]
    assert kind==b'BIN\0' and len(buf)==size and len(doc['buffers'])==1
    return doc,buf
def array(doc,buf,i):
    a=doc['accessors'][i]
    v=doc['bufferViews'][a['bufferView']]
    assert not any(k in a for k in ('sparse','normalized')) and 'byteStride' not in v and not v['buffer']
    arr=np.frombuffer(buf,dtype=types[a['componentType']],count=a['count']*width[a['type']],offset=v.get('byteOffset',0)+a.get('byteOffset',0))
    return arr.reshape(a['count'],width[a['type']])
def primitives(doc):
    for mesh in doc['meshes']:
        for p in mesh['primitives']:
            yield p
def stats(path):
    d,b=load(path)
    ids=set()
    for p in primitives(d):
        ids.update(p['attributes'].values())
        ids.add(p['indices'])
    v=t=n=0
    for node in d['nodes']:
        if 'mesh' not in node:continue
        for p in d['meshes'][node['mesh']]['primitives']:
            assert p.get('mode',4)==4
            v+=d['accessors'][p['attributes']['POSITION']]['count']
            t+=d['accessors'][p['indices']]['count']//3
            n+=1
    return dict(vertices=v,triangles=t,primitives=n,buffer_bytes=sum(a['count']*width[a['type']]*np.dtype(types[a['componentType']]).itemsize for a in (d['accessors'][i] for i in ids)),file_bytes=path.stat().st_size,sha256=sha256(path.read_bytes()).hexdigest())
def save(path,doc,arrays):
    buf=bytearray()
    doc['bufferViews']=[]
    for i,a in enumerate(doc['accessors']):
        data=arrays[i]
        assert len(data)>0 and np.isfinite(data).all()
        buf.extend(b'\0'*(-len(buf)%4))
        doc['bufferViews'].append(dict(buffer=0,byteOffset=len(buf),byteLength=data.nbytes))
        a.update(bufferView=i,byteOffset=0,count=len(data))
        if 'min' in a:a['min']=data.min(axis=0).tolist()
        if 'max' in a:a['max']=data.max(axis=0).tolist()
        buf.extend(data.tobytes())
    doc['buffers']=[dict(byteLength=len(buf))]
    buf.extend(b'\0'*(-len(buf)%4))
    meta=json.dumps(doc,separators=(',',':')).encode()
    meta+=b' '*(-len(meta)%4)
    path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(buf),len(meta),b'JSON')+meta+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
