import * as T from 'three';
import { pieceAssets } from './assetLoader';
import type { PieceColor, PieceType } from './types';

// Two independent copies of the GLBs, posed without touching the match rigs.
// Readback is asynchronous. Only one pose per fighter can be in flight.
export class InkPortraits {
  private readonly ready = new Map<string,HTMLCanvasElement>();
  private readonly poses = new Map<string,string>();
  private readonly pending = new Set<string>();
  private readonly models = new Map<string,NonNullable<ReturnType<typeof pieceAssets.clonePieceScene>>>();
  private readonly rest = new WeakMap<T.Object3D,T.Euler>();
  private readonly targets = new Map<string,T.WebGLRenderTarget>();
  private readonly scratchClear = new T.Color();
  // Only idle pixel buffers live here. Concurrent fighters need separate storage
  // until their asynchronous GPU readbacks and canvas uploads have finished.
  private readonly buffers = new Map<number, Uint8Array<ArrayBuffer>[]>();
  private readonly joints = new WeakMap<T.Object3D, Map<string,T.Object3D>>();
  private disposed = false;
  private readonly stage = new T.Scene();
  private readonly lens = new T.OrthographicCamera(-1,1,1,-1,.1,16);

  constructor(private readonly renderer: T.WebGLRenderer) {
    const key = new T.DirectionalLight(0xffdfbd,1.7);
    key.position.set(-4,6,3);
    this.stage.add(key,new T.HemisphereLight(0xddeaff,0x67455a,.66));
    for (const side of ['w','b'] as const) this.prepare(side,'n',true);
  }

  dispose() {
    this.disposed = true;
    this.targets.forEach(target => target.dispose());
    this.targets.clear();
    this.models.clear();
    this.ready.clear();
    this.buffers.clear();
  }

  get(side: PieceColor, type: PieceType, warning = false) {
    return this.ready.get(side+type+(warning ? 'check' : ''));
  }

  prepare(side: PieceColor, type: PieceType, attacking: boolean, progress = 0, low = false, warning = false) {
    if (this.disposed) return;
    const id = side+type+(warning ? 'check' : '');
    const frames = low ? 8 : 15;
    const frame = Math.round(progress*frames);
    const poseKey = [frame,attacking,low].join('/');
    if (this.poses.get(id) === poseKey || this.pending.has(id)) return;
    const model = this.models.get(id) ?? pieceAssets.clonePieceScene(side,type);
    if (!model) return;
    this.models.set(id,model);
    this.pending.add(id);
    const {scene, height} = model;
    const renderer = this.renderer;
    const knight = attacking && type === 'n';
    const size = low ? 320 : attacking || warning ? 576 : 416;
    const samples = low ? 0 : 2;
    const targetKey = size + ':' + samples;
    let target = this.targets.get(targetKey);
    if (!target) {
      target = new T.WebGLRenderTarget(size,size,{ colorSpace:T.SRGBColorSpace, samples });
      this.targets.set(targetKey,target);
    }
    let idle = this.buffers.get(size);
    if (!idle) this.buffers.set(size, idle = []);
    const pixels = idle.pop() ?? new Uint8Array(size * size * 4);
    const release = () => {
      this.pending.delete(id);
      if (!this.disposed && idle.length < 2 && pixels.byteLength === size * size * 4) idle.push(pixels);
    };
    const old = renderer.getRenderTarget();
    const clear = renderer.getClearColor(this.scratchClear);
    const alpha = renderer.getClearAlpha();
    const shadow = renderer.shadowMap.needsUpdate;
    this.stage.add(scene);
    const t = frame/frames;
    const wind = T.MathUtils.smoothstep(t,0,.74);
    const strike = T.MathUtils.smoothstep(t,.74,1);
    let nodes = this.joints.get(scene);
    if (!nodes) {
      nodes = new Map();
      // Match getObjectByName's first traversal hit for duplicate mesh names.
      scene.traverse(node => {
        if (node.name && !nodes!.has(node.name)) nodes!.set(node.name, node);
      });
      this.joints.set(scene, nodes);
    }
    const pose = (name: string, x: number, y = 0, z = 0) => {
      const joint = name ? nodes.get(name) : scene;
      if (!joint) return;
      const base = this.rest.get(joint) ?? joint.rotation.clone();
      this.rest.set(joint,base);
      joint.rotation.set(base.x+x,base.y+y,base.z+z);
    };
    pose('',0,knight ? .77+.32*t : attacking ? .42+.32*t : -.42-.36*t);
    // Reset optional joints when a former attacker becomes the defender.
    for (const name of ['Steed','SteedNeck','FrontLeftLeg','FrontRightLeg','Body','Head','LeftArm','RightArm']) pose(name,0);
    if (knight) {
      pose('Steed',-.17*wind+.21*strike);
      pose('SteedNeck',-.14*wind+.23*strike);
      pose('FrontLeftLeg',-.58*wind+.38*strike);
      pose('FrontRightLeg',-.4*wind+.25*strike);
      pose('RightArm',.45*wind+1.05*strike);
      pose('Head',.16*wind,-.2*t);
    } else if (warning) {
      const flinch = Math.sin(Math.PI*t);
      pose('Head',-.24*flinch+.13*wind,.48*flinch);
      pose('Body',-.08*flinch,-.27*wind);
      pose('LeftArm',-.56*wind);
      pose('RightArm',-.22*flinch);
    } else if (attacking) {
      const sweep = wind-strike;
      pose('Body',type === 'r' ? .22*wind : -.09*sweep+.16*strike,-.32*wind+.54*strike);
      pose('Head',.15*sweep,-.21*wind);
      pose('RightArm',({p:-.84,r:-.35,b:-.7,q:-.65,k:-1.05,n:0}[type])*sweep+.28*strike,0,.17*wind);
      pose('LeftArm',type === 'p' ? -.85*wind : -.52*sweep,.22*strike,-.2*wind);
    } else {
      pose('Body',-.12*wind+.23*strike);
      pose('Head',-.24*wind+.28*strike,-.32*wind);
      pose('LeftArm',-.5*wind);
      pose('RightArm',-.33*wind);
    }
    const lens = this.lens;
    lens.zoom = 2/(height*(warning ? .74 : knight ? 1.04 : .96));
    lens.position.set(0,height*.42,5);
    lens.lookAt(0,height*(warning ? .71 : .6),0);
    lens.updateProjectionMatrix();
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000,0);
      renderer.render(this.stage,lens);
      void renderer.readRenderTargetPixelsAsync(target,0,0,size,size,pixels).then(() => {
        if (this.disposed) return;
        const canvas = this.ready.get(id) ?? document.createElement('canvas');
        if (canvas.width !== size) canvas.width = canvas.height = size;
        const image = new ImageData(new Uint8ClampedArray(pixels.buffer),size,size);
        canvas.getContext('2d')!.putImageData(image,0,0);
        this.ready.set(id,canvas);
        this.poses.set(id,poseKey);
      }).catch(() => {
        // A lost context may interrupt readback. Allow a fresh attempt next time.
      }).finally(release);
    } catch (error) {
      release();
      throw error;
    } finally {
      renderer.setRenderTarget(old);
      renderer.setClearColor(clear,alpha);
      renderer.shadowMap.needsUpdate = shadow;
      this.stage.remove(scene);
    }
  }
}
