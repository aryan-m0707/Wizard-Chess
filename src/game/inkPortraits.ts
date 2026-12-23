import * as T from 'three';
import { pieceAssets } from './assetLoader';
import type { PieceColor, PieceType } from './types';

// Two independent copies of the GLBs, posed without touching the match rigs.
// Readback is asynchronous. Only one pose per fighter can be in flight.
export class InkPortraits {
  private readonly ready = new Map<string,HTMLCanvasElement>();
  private readonly poses = new Map<string,number>();
  private readonly pending = new Set<string>();
  private readonly stage = new T.Scene();
  private readonly lens = new T.OrthographicCamera(-1,1,1,-1,.1,16);

  constructor(private readonly renderer: T.WebGLRenderer) {
    const key = new T.DirectionalLight(0xffdfbd,1.7);
    key.position.set(-4,6,3);
    this.stage.add(key,new T.HemisphereLight(0xddeaff,0x67455a,.66));
    for (const side of ['w','b'] as const) this.prepare(side,'n',true);
  }

  get(side: PieceColor, type: PieceType) {
    return this.ready.get(side+type);
  }

  prepare(side: PieceColor, type: PieceType, attacking: boolean, progress = 0, low = false) {
    const id = side+type;
    const frames = low ? 8 : 15;
    const frame = Math.round(progress*frames);
    if (this.poses.get(id) === frame || this.pending.has(id)) return;
    const model = pieceAssets.clonePieceScene(side,type);
    if (!model) return;
    this.pending.add(id);
    const {scene, height} = model;
    const renderer = this.renderer;
    const knight = attacking;
    const size = low ? 320 : knight ? 576 : 416;
    const target = new T.WebGLRenderTarget(size,size,{ colorSpace:T.SRGBColorSpace, samples: 2 });
    const pixels = new Uint8Array(size*size*4);
    const old = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new T.Color());
    const alpha = renderer.getClearAlpha();
    const shadow = renderer.shadowMap.needsUpdate;
    this.stage.add(scene);
    const t = frame/frames;
    const wind = T.MathUtils.smoothstep(t,0,.74);
    const strike = T.MathUtils.smoothstep(t,.74,1);
    const pose = (name: string, x: number, y = 0) => {
      const joint = scene.getObjectByName(name);
      if (joint) {
        joint.rotation.x += x;
        joint.rotation.y += y;
      }
    };
    scene.rotation.y += knight ? .77+.32*t : -.42-.36*t;
    if (knight) {
      pose('Steed',-.17*wind+.21*strike);
      pose('SteedNeck',-.14*wind+.23*strike);
      pose('FrontLeftLeg',-.58*wind+.38*strike);
      pose('FrontRightLeg',-.4*wind+.25*strike);
      pose('RightArm',.45*wind+1.05*strike);
      pose('Head',.16*wind,-.2*t);
    } else {
      pose('Body',-.12*wind+.23*strike);
      pose('Head',-.24*wind+.28*strike,-.32*wind);
      pose('LeftArm',-.5*wind);
      pose('RightArm',-.33*wind);
    }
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
        const canvas = this.ready.get(id) ?? document.createElement('canvas');
        if (canvas.width !== size) canvas.width = canvas.height = size;
        const image = new ImageData(new Uint8ClampedArray(pixels.buffer),size,size);
        canvas.getContext('2d')!.putImageData(image,0,0);
        this.ready.set(id,canvas);
        this.poses.set(id,frame);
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
