import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Group} from 'three';

const vite = await createServer({configFile:false, appType:'custom', optimizeDeps:{noDiscovery:true},
  server:{middlewareMode:true, hmr:false, ws:false}});
after(() => vite.close());
const load = name => vite.ssrLoadModule('/src/game/' + name + '.ts');
const {GeometryPolicy, piecePixels, initialLevel} = await load('geometryLod');
const {pieceAssets} = await load('assetLoader');
const {PieceInstancePool} = await load('pieceInstances');
const audit = JSON.parse(readFileSync('scripts/geometry/audit.json','utf8'));

test('LOD selection accounts for XR scale, load, hysteresis and cooldown', () => {
  assert.deepEqual(['high','medium','low'].map(initialLevel),[0,1,2]);
  assert.equal(piecePixels(800,2,.8,.05),80);
  const p = new GeometryPolicy();
  assert.equal(p.sample(2,'low',300,20,0),2);
  assert.equal(p.sample(2,'low',300,60,2000),2);
  assert.equal(p.sample(2,'low',300,60,4000),1);
  p.committed(4000);
  assert.equal(p.sample(1,'low',165,50,5000),1);
  assert.equal(p.sample(1,'low',60,20,5500),1);
  assert.equal(p.sample(1,'low',60,20,6900),1);
  assert.equal(p.sample(1,'low',60,20,8600),2);
  assert.equal(p.sample(1,'high',40,25,9000),1);
  assert.equal(p.sample(1,'high',40,25,11000),0);
});

test('all 36 GLBs match the audited geometry, textures and node layout', () => {
  for (const [key,rows] of Object.entries(audit.pieces)) {
    let base;
    for (const [level,row] of rows.entries()) {
      const file=readFileSync('public/assets/models/chess/'+(level?'lod'+level+'/':'')+key+'.glb');
      assert.equal(createHash('sha256').update(file).digest('hex'),row.sha256);
      const doc=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
      base ??= doc;
      for(const field of ['nodes','images','materials','textures']) assert.deepEqual(doc[field],base[field]);
      if(level)assert.ok(row.triangles<rows[level-1].triangles);
    }
  }
});

test('actual GLTFLoader, batching, transitions and disposal with a complete board', async t => {
  // Stub image decoding only. Geometry, GLTF parsing, materials and pool are real.
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
  globalThis.ProgressEvent ??= class extends Event {};
  const urls=[];
  t.mock.method(globalThis,'fetch',async request=>{
    const path=new URL(typeof request==='string'?request:request.url,'http://localhost').pathname;
    urls.push(path);
    return new Response(readFileSync('public'+path));
  });
  const NativeRequest=Request;
  t.after(()=>{ globalThis.Request=NativeRequest; });
  globalThis.Request=class extends NativeRequest {
    constructor(url,opts){super(new URL(url,'http://localhost'),opts);}
  };
  await pieceAssets.preloadAll(2);
  assert.equal(pieceAssets.primaryParts().size,12);
  const textures=urls.filter(x=>x.endsWith('.jpg')).length;
  const group=new Group();
  for(const key of Object.keys(audit.pieces)){
    const [color,,type]=key;
    for(let i=0;i<({p:8,q:1,k:1}[type]??2);i++){
      const {scene}=pieceAssets.clonePieceScene(color,type);
      const root=new Group();
      root.add(scene);
      root.userData.rig={root,body:scene,isInstanced:true,type,color};
      group.add(root);
    }
  }
  group.updateMatrixWorld(true);
  for (const multi of [true,false]){
    const pool=new PieceInstancePool();
    pool.initFromAssets(multi);
    const verify=level=>{
      pool.syncFromGroup(group);
      assert.equal(pool.level,level);
      let tris=0;
      for(const model of pool.pools.values())for(const slot of model.slots)
        tris+=model.active*slot.part.geometry.index.count/3;
      assert.equal(tris,audit.board['lod'+level].triangles);
    };
    verify(2);
    // Repeated XR sessions must return the same live batches with their original
    // Manhwa/Classic finishes and counts, even after a capture or XR LOD switch.
    const meshes = [...pool.group.children];
    const materials = meshes.map(mesh=>mesh.material);
    let disposals = 0;
    for (const mesh of meshes) mesh.addEventListener('dispose',()=>disposals++);
    for (const changeLevel of [false,true]) {
      const table = pool.forTabletop();
      assert.equal(pool.group.children.length,0);
      assert.equal(table.group.children.length,meshes.length);
      const captured = group.children[0];
      captured.visible = false;
      table.syncFromGroup(group);
      for (const mesh of table.group.children) {
        mesh.material = mesh.material.clone();
        if (mesh.isBatchedMesh) mesh.perObjectFrustumCulled = false;
      }
      if (changeLevel) {
        table.adapt('high',300,60,0);
        table.adapt('high',300,60,2000);
        for(let i=0;table.request&&i<300;i++)await new Promise(r=>setTimeout(r,10));
        assert.ok(table.adapt('high',300,60,2600));
        assert.equal(table.level,0);
        table.syncFromGroup(group);
      }
      table.dispose();
      assert.equal(disposals,0);
      assert.equal(pool.group.children.length,meshes.length);
      meshes.forEach((mesh,i)=>{
        assert.equal(pool.group.children[i],mesh);
        assert.equal(mesh.material,materials[i]);
        if (mesh.isBatchedMesh) assert.equal(mesh.perObjectFrustumCulled,true);
      });
      captured.visible = true;
      verify(2);
    }
    for(const [time,tier,pixels,level] of [[0,'high',110,0],[8000,'medium',110,1],[16000,'low',60,2]]){
      const sample=now=>pool.adapt(tier,pixels,55,now);
      sample(time);
      sample(time+2000);
      for(let i=0;pool.request&&i<300;i++)await new Promise(r=>setTimeout(r,10));
      assert.equal(sample(time+2600),true);
      verify(level);
    }
    pool.dispose();
    assert.equal(pool.group.children.length,0);
  }
  assert.equal(urls.filter(x=>x.endsWith('.jpg')).length,textures);
});

test('superseded loads never replace the active pool', async t => {
  const pool = new PieceInstancePool();
  pool.initFromAssets(false);
  const current = [...pool.group.children];
  let resolve;
  t.mock.method(pieceAssets,'alternateParts', () => new Promise(done => {resolve=done;}));
  pool.adapt('high',300,60,0);
  pool.adapt('high',300,60,2000);
  const request = pool.request;
  assert.ok(request);
  pool.adapt('low',45,25,2600);
  assert.ok(request.signal.aborted);
  resolve(new Map());
  await new Promise(done=>setImmediate(done));
  assert.equal(pool.pending,undefined);
  assert.ok(current.every((mesh,i)=>pool.group.children[i]===mesh));
  pool.dispose();
});
