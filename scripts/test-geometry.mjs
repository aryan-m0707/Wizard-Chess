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
  assert.equal(p.sample(2,'low',300,25,0),2);
  assert.equal(p.sample(2,'low',300,60,2000),2);
  assert.equal(p.sample(2,'low',300,60,4000),1);
  p.committed(4000);
  assert.equal(p.sample(1,'low',165,50,5000),1);
  assert.equal(p.sample(1,'low',125,25,5500),1);
  assert.equal(p.sample(1,'low',125,25,6900),1);
  assert.equal(p.sample(1,'low',125,25,8600),2);
  p.committed(8600);
  assert.equal(p.sample(2,'high',40,25,9000),2);
  assert.equal(p.sample(2,'high',40,25,11000),2);
  assert.equal(p.sample(2,'high',80,60,16000),2);
  assert.equal(p.sample(2,'high',120,60,17000),2);
  assert.equal(p.sample(2,'high',120,60,19000),1);
  p.committed(19000);
  assert.equal(p.sample(1,'high',220,60,24000),1);
  assert.equal(p.sample(1,'high',220,60,26000),0);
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
    for(const [time,tier,level] of [[0,'high',0],[8000,'medium',1],[16000,'low',2]]){
      const sample=now=>pool.adapt(tier,tier==='high'?250:110,55,now);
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

test('AR puzzle scene reuses real GLB proxies, GPU batches and transforms across 240 positions',async t=>{
  const {TableScene}=await vite.ssrLoadModule('/src/ar/scene.ts');
  const {Chess}=await import('chess.js');
  const {MeshStandardMaterial,Vector3,Matrix4}=await import('three');
  const oldDocument=globalThis.document;
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){}})})};
  t.after(()=>{if(oldDocument)globalThis.document=oldDocument;else delete globalThis.document;});
  const mats=new Proxy({}, {get(target,key){return target[key]??=(new MeshStandardMaterial({color:0xbbbbbb}));}});
  // TableScene spreads the materials, so expose the board keys before creation.
  for(const key of ['lightTile','darkTile','boardFrame','runeBorder','goldMetal','bronzeMetal'])void mats[key];
  const vfx={group:new Group(),combat:{detail:0,reduced:true},particleScale:.18,
    clearCombat(){},configureCombat(){},hasLiveEffects(){return false;}};
  const audio={stopCombatCues(){},positionTabletop(){},playCheck(){},playDrawChime(){}};
  const pool=new PieceInstancePool();pool.initFromAssets(false);
  const table=new TableScene(mats,null,pool,true,{audio,vfx,tier:'low',preset:'performance'},new Chess());
  table.place(new Vector3(.3,.2,.7),.56);
  table.resize(.08);
  const pose=table.root.matrix.clone(),position=table.root.position.clone(),scale=table.root.scale.clone();
  const meshes=[...pool.group.children],board=table.root.children[0];
  const manifest=JSON.parse(readFileSync('public/puzzles/manifest.json','utf8'));
  const fens=manifest.packs.flatMap(meta=>JSON.parse(readFileSync('public/puzzles/'+meta.file,'utf8')).filter((_,i)=>i%200===0).map(r=>r[1])).slice(0,118);
  fens.push('4k3/8/8/8/8/QQQQQQQQ/Q7/4K3 w - - 0 1','4k3/8/8/8/8/NNNNNNNN/NN6/4K3 w - - 0 1');
  const times=[];
  let high=0;
  for(let pass=0;pass<2;pass++){
    for(const fen of fens){
      assert.ok(table.loadPuzzle(fen,false));
      times.push(table.transitionMs);
      assert.equal(table.root.children[0],board);
      assert.ok(table.root.position.equals(position)&&table.root.scale.equals(scale)&&table.root.rotation.y===.56);
      assert.deepEqual(pool.group.children,meshes);
      const cells=table.match.chess.board().flat().filter(Boolean);
      assert.equal(table.rigs.size,cells.length);
      for(const cell of cells) {
        const rig=table.rigs.get(cell.square);
        assert.equal(rig.color+rig.type,cell.color+cell.type);
        assert.equal(rig.square,cell.square);
        assert.equal(rig.animState,'idle');
      }
      for(const key of pool.pools.keys()){
        const count=cells.filter(c=>c.color+'_'+c.type===key).length;
        assert.equal(pool.pools.get(key).active,count);
      }
      if(pass===0)high=table.retainedRigs;
    }
    assert.equal(table.retainedRigs,high);
  }
  assert.ok(high<=98);
  // Reparenting by king-defeat is repaired by the next puzzle reset.
  const king=[...table.rigs.values()].find(r=>r.type==='k'&&r.kingSword);
  if(king){const parent=king.kingSword.parent;king.root.attach(king.kingSword);table.loadPuzzle(table.match.chess.fen(),false);assert.equal(king.kingSword.parent,parent);}
  const ordered=times.sort((a,b)=>a-b);
  console.log('Real GLB AR transitions', {n:times.length,retained:high,p50:ordered[Math.floor(times.length*.5)],p95:ordered[Math.floor(times.length*.95)],max:ordered.at(-1)});
  // Exercise real presentation, not just FEN reconciliation, for special moves.
  for(const [fen,from,to,promotion] of [
    ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1','e5','d6'],
    ['4k3/P7/8/8/8/8/8/4K3 w - - 0 1','a7','a8','n'],
    ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1','e1','g1'],
  ]){
    assert.ok(table.loadPuzzle(fen,false));
    const move=table.match.chess.move({from,to,promotion});
    table.match.clear();
    await table.changed(move,true);
    const cells=table.match.chess.board().flat().filter(Boolean);
    assert.equal(table.rigs.size,cells.length);
    for(const c of cells){const r=table.rigs.get(c.square);assert.equal(r.color+r.type,c.color+c.type);}
  }
  table.dispose();pool.dispose();
});

test('High uses separate desktop and handheld XR pixel bands', () => {
  const p = new GeometryPolicy();
  const sample = (current, pixels, now) => p.sample(current, 'high', pixels, 55, now, true);
  assert.equal(sample(0,106,0),0);
  assert.equal(sample(0,106,1100),1);
  p.committed(1100);
  assert.equal(sample(1,190,4000),1);
  assert.equal(sample(1,48,5000),1);
  assert.equal(sample(1,48,6100),2);
  p.committed(6100);
  assert.equal(sample(2,68,11000),2);
  assert.equal(sample(2,98,12000),2);
  assert.equal(sample(2,98,14000),1);
  p.committed(14000);
  assert.equal(sample(1,228,17000),1);
  assert.equal(sample(1,228,19000),0);
  assert.equal(sample(0,188,23000),0);
  const xr = new GeometryPolicy();
  assert.equal(xr.sample(0,'high',48,55,0),0);
  assert.equal(xr.sample(0,'high',48,55,5000),2);
  assert.equal(xr.sample(0,'high',0,55,7000),0);
});

test('capture detail follows the two rigs through slot compaction and restores without a rebuild', async () => {
  const {BoxGeometry,MeshStandardMaterial} = await import('three');
  const group = new Group(), material = new MeshStandardMaterial();
  const actors = ['w','b','b'].map(color=>{
    const root = new Group();
    const rig = {root,body:root,isInstanced:true,type:'p',color};
    root.userData.rig = rig;
    group.add(root);
    return rig;
  });
  const model = new Map(['w_p','b_p'].map(key=>[key,[{
    geometry:new BoxGeometry(),material,nodeName:'',localMatrix:group.matrix,
    castShadow:true,receiveShadow:true,
  }]]));
  const masters = new Map(['w','b'].map(color=>[color,{parts:[{geometry:new BoxGeometry(1,1,1,2,2,2)}]}]));
  const original = pieceAssets.getCached;
  const pool = new PieceInstancePool();
  try {
    pieceAssets.getCached = color=>masters.get(color);
    // Use the same multi-draw pool as a loaded High board.
    pool.multiDraw = true;
    pool.install(model,true);
    pool.syncFromGroup(group);
    const [mesh] = pool.group.children;
    const [w,b] = ['w_p','b_p'].map(key=>pool.pools.get(key).slots[0]);
    pool.focusCapture(actors[0],actors[1]);
    pool.syncFromGroup(group);
    assert.equal(mesh.getGeometryIdAt(w.ids[0]),w.detail.close);
    assert.equal(mesh.getGeometryIdAt(b.ids[0]),b.detail.close);
    assert.equal(mesh.getGeometryIdAt(b.ids[1]),b.detail.normal);
    group.remove(actors[1].root);
    pool.syncFromGroup(group);
    assert.equal(mesh.getGeometryIdAt(b.ids[0]),b.detail.normal);
    pool.endCapture();
    pool.syncFromGroup(group);
    assert.equal(mesh.getGeometryIdAt(w.ids[0]),w.detail.normal);
    assert.equal(pool.group.children[0],mesh);
  } finally {
    pieceAssets.getCached = original;
    pool.dispose();
    for (const m of masters.values()) m.parts[0].geometry.dispose();
    for (const parts of model.values()) parts[0].geometry.dispose();
    material.dispose();
  }
});
