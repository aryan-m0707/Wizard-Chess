import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {Group} from 'three';

test('portrait readbacks stay independent, recycle by resolution and stop on disposal', async t => {
  const vite = await createServer({configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},
    server:{middlewareMode:true,hmr:false,ws:false}});
  t.after(()=>vite.close());
  const {pieceAssets}=await vite.ssrLoadModule('/src/game/assetLoader.ts');
  const {InkPortraits}=await vite.ssrLoadModule('/src/game/inkPortraits.ts');
  t.mock.method(pieceAssets,'clonePieceScene',()=>({scene:new Group(),height:1}));
  globalThis.ImageData=class {constructor(data){this.data=data;}};
  globalThis.document={createElement:()=>({getContext(){return {putImageData:image=>{this.pixel=image.data[0];}};}})};
  const requests=[];
  const renderer={getRenderTarget(){},getClearColor:c=>c,getClearAlpha:()=>0,shadowMap:{},
    setRenderTarget(){},setClearColor(){},render(){},
    readRenderTargetPixelsAsync(...args){
      return new Promise((resolve,reject)=>requests.push({resolve,reject,bytes:args.at(-1)}));
    }};
  const portraits=new InkPortraits(renderer);
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  const [a,b]=requests;
  assert.notEqual(a.bytes,b.bytes);
  a.bytes[0]=42;
  a.resolve();
  await settle();
  portraits.prepare('w','q',true);
  assert.equal(requests[2].bytes,a.bytes);
  requests[2].bytes[0]=17;
  assert.equal(portraits.get('w','n').pixel,42);
  portraits.prepare('w','p',true,0,true);
  assert.equal(requests[3].bytes.length,320*320*4);
  requests[3].reject(Error('context lost'));
  await settle();
  portraits.prepare('w','p',true,0,true);
  assert.equal(requests[4].bytes,requests[3].bytes);
  portraits.dispose();
  for(const r of requests)r.resolve();
  await settle();
  assert.equal(portraits.buffers.size,0);
  assert.equal(portraits.pending.size,0);
  assert.equal(portraits.get('w','q'),undefined);
});
