import * as T from 'three';
import { pieceAssets } from './assetLoader';
import type { PieceColor, PieceType } from './types';

// A still for each cut-in, composed from the same GLB and shaded materials.
// Readback is asynchronous. The capture clock never waits for a portrait.
export class InkPortraits {
  private readonly ready = new Map<string,HTMLCanvasElement>();
  private readonly pending = new Set<string>();
  private readonly stage = new T.Scene();
  private readonly lens = new T.OrthographicCamera(-1,1,1,-1,.1,16);

  constructor(private readonly renderer: T.WebGLRenderer) {
    const key = new T.DirectionalLight(0xffdfbd,1.7);
    key.position.set(-4,6,3);
    this.stage.add(key,new T.HemisphereLight(0xddeaff,0x67455a,.66));
    for (const side of ['w','b'] as const) this.prepare(side,'n');
  }

  get(side: PieceColor, type: PieceType) {
    return this.ready.get(side+type);
  }

  prepare(side: PieceColor, type: PieceType) {
    const id = side+type;
    if (this.ready.has(id) || this.pending.has(id)) return;
    const model = pieceAssets.clonePieceScene(side,type);
    if (!model) return;
    this.pending.add(id);
    const {scene, height} = model;
    const renderer = this.renderer;
    const knight = type === 'n';
    const size = knight ? 640 : 384;
    const target = new T.WebGLRenderTarget(size,size,{ colorSpace:T.SRGBColorSpace, samples: 2 });
    const pixels = new Uint8Array(size*size*4);
    const old = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new T.Color());
    const alpha = renderer.getClearAlpha();
    const shadow = renderer.shadowMap.needsUpdate;
    this.stage.add(scene);
    scene.rotation.y = knight ? .94 : -.62;
    const lens = this.lens;
    lens.zoom = 2/(height*(knight ? 1.04 : .96));
    lens.position.set(0,height*.42,5);
    lens.lookAt(0,height*.6,0);
    lens.updateProjectionMatrix();
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000,0);
      renderer.render(this.stage,lens);
      void renderer.readRenderTargetPixelsAsync(target,0,0,size,size,pixels).then(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const image = new ImageData(new Uint8ClampedArray(pixels.buffer),size,size);
        canvas.getContext('2d')!.putImageData(image,0,0);
        this.ready.set(id,canvas);
      }).catch(() => {
        // A lost context may interrupt readback. Allow a fresh attempt next time.
      }).finally(() => {
        this.pending.delete(id);
        target.dispose();
      });
    } finally {
      renderer.setRenderTarget(old);
      renderer.setClearColor(clear,alpha);
      renderer.shadowMap.needsUpdate = shadow;
      this.stage.remove(scene);
    }
  }
}
