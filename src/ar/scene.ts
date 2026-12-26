import * as T from 'three';
import type { Chess, Move, Square } from 'chess.js';
import { piecePixels } from '../game/geometryLod';
import { pieceAssets } from '../game/assetLoader';
import { WizardBoard } from '../game/board';
import type { WizardMaterials } from '../game/materials';
import type { PieceInstancePool } from '../game/pieceInstances';
import { createWizardPiece, resetRestPoses } from '../game/pieces';
import { BOARD_SIZE, squareToWorld, type PieceRig } from '../game/types';
import { Battle, type Effects } from './battle';
import { TableMatch, localPointer } from './match';
import { RigReconciler } from './reconcile';
import { ManhwaFinish } from '../game/manhwa';
import { attacks } from '../game/inkStrikes';

const apron = BOARD_SIZE + 2.35;
const baseDepth = 0.28;
const tilePlane = new T.Plane(new T.Vector3(0, 1, 0), 0);

// Opt-in AR finish. Reuse the exact color/emission maps and geometry,
// approximate polished metal with tinted specular instead of a PMREM lookup.
function mobileFinish(src:T.MeshStandardMaterial) {
  const metal = src.metalness;
  const specular = new T.Color(.045,.045,.045).lerp(src.color,metal*.55);
  return new T.MeshPhongMaterial({
    name:src.name, color:src.color, map:src.map, vertexColors:src.vertexColors,
    emissive:src.emissive, emissiveMap:src.emissiveMap, emissiveIntensity:src.emissiveIntensity,
    specular, shininess: 8 + 88 * (1-src.roughness)**2,
    side:src.side, opacity:src.opacity, transparent:src.transparent, alphaTest:src.alphaTest,
    alphaMap:src.alphaMap, depthWrite:src.depthWrite, toneMapped:src.toneMapped,
  });
}

function contactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.shadowBlur = 6;
  ctx.shadowColor = '#000';
  ctx.fillRect(8, 8, 112, 112);
  const size = apron * 128 / 112;
  const mesh = new T.Mesh(new T.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({map: new T.CanvasTexture(canvas), transparent: true, opacity: 0.48, depthWrite: false}));
  mesh.position.y = -baseDepth - 0.005;
  return mesh;
}

export class TableScene {
  readonly scene = new T.Scene();
  readonly scanScene = new T.Scene();
  readonly match: TableMatch;
  readonly root = new T.Group();
  readonly reticle = new T.Mesh(new T.RingGeometry(.042, .047, 48).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({color: 0xffdc88, toneMapped: false}));
  private readonly shadow = contactShadow();
  private readonly board: WizardBoard;
  // Proxies stay unparented. The instance pool consumes their local matrices,
  // and only the visible batch inherits the tabletop pose.
  private readonly proxies = new T.Group();
  private readonly reconciler = new RigReconciler<Square,PieceRig>();
  private readonly rigs = this.reconciler.active;
  private readonly attachments = new WeakMap<PieceRig,Array<[T.Object3D,T.Object3D]>>();
  private readonly manhwa?: ManhwaFinish;
  get retainedRigs() { return this.reconciler.retained; }
  transitionMs = 0;
  transitions = 0;
  comic = '';
  private readonly fast: boolean;
  private readonly finishes = new Map<T.Material, T.Material>();
  readonly battle: Battle;
  busy = false;
  notify = () => {};
  private disposed = false;
  private idleAt = 0;
  get geometryLevel() { return this.pool.level; }
  private sampleStart = 0;
  private sampleFrames = 0;
  private readonly frustum = new T.Frustum();
  private readonly viewProjection = new T.Matrix4();
  private readonly batches: T.BatchedMesh[] = [];
  private culling = true;
  width = 0.48;

  constructor(private readonly mats: WizardMaterials, env: T.Texture | null, private readonly pool: PieceInstancePool,
    private readonly reduced: boolean, effects: Effects, chess: Chess) {
    this.fast = effects.preset === 'performance';
    if (effects.manhwa) this.manhwa = new ManhwaFinish();
    this.match = new TableMatch(chess);
    for (const cell of this.match.chess.board().flat()) {
      if (cell && !pieceAssets.getCached(cell.color, cell.type)) throw Error('Piece assets incomplete');
    }
    // Material.clone retains the cached texture maps without copying live
    // Manhwa shader hooks. Never mutate the user's selected finish.
    const boardMats = {...mats};
    for (const key of ['lightTile', 'darkTile', 'boardFrame', 'runeBorder', 'goldMetal'] as const) {
      Object.assign(boardMats, {[key]: this.clean(mats[key], key)});
    }
    this.board = new WizardBoard(boardMats, true);
    this.bindPool();
    this.root.add(this.board.group, this.pool.group, this.shadow);
    this.root.visible = this.reticle.visible = false;
    this.scene.environment = this.fast ? null : env;
    this.scene.environmentIntensity = 0.5;
    const sun = new T.DirectionalLight(0xfff1db, 2.1);
    sun.position.set(3, 6, 4);
    const rim = new T.DirectionalLight(0xbad9ff, 1.25);
    rim.position.set(-4, 3, -4);
    // Three updates world matrices even below invisible parents. Keep the
    // scan pass independent of board transforms, lights and environment.
    this.scanScene.add(this.reticle);
    this.scene.add(this.root, sun, rim, new T.HemisphereLight(0xe5eeff, 0x957355, 1.3));
    this.sync();
    this.highlight();
    this.battle = new Battle(this.root, effects, reduced);
  }

  private clean(material: T.Material, name = material.name) {
    if (!this.finishes.has(material)) {
      const finish = this.fast && material instanceof T.MeshStandardMaterial
        ? mobileFinish(material) : material.clone();
      this.manhwa?.tabletop(finish,name);
      this.finishes.set(material,finish);
    }
    return this.finishes.get(material)!;
  }

  hidePiecesForProbe() { this.pool.group.visible = false; }

  private bindPool() {
    this.batches.length = 0;
    this.culling = true;
    for (const mesh of this.pool.group.children) {
      if (mesh instanceof T.BatchedMesh) this.batches.push(mesh);
      if (mesh instanceof T.Mesh) mesh.material = this.clean(mesh.material);
    }
  }

  place(point: T.Vector3, yaw: number) {
    this.root.position.copy(point);
    this.contactHeight = point.y;
    this.root.rotation.y = yaw;
    this.resize(0);
    this.root.visible = true;
    this.reticle.visible = false;
  }

  resize(delta: number) {
    this.width = T.MathUtils.clamp(this.width + delta, 0.28, 0.88);
    this.root.scale.setScalar(this.width / apron);
    this.root.position.y = this.contactHeight + baseDepth * this.root.scale.x;
  }

  private contactHeight = 0;

  rebuild() {
    this.battle?.reset();
    this.comic = '';
    this.sync(true);
    this.highlight();
  }

  // The scene, root pose, board, GPU batches and cached assets are kept.
  loadPuzzle(fen:string, flip:boolean) {
    if (this.busy || this.disposed) return false;
    const start = performance.now();
    this.match.chess.load(fen);
    this.match.clear();
    if (flip) this.root.rotation.y += Math.PI;
    this.rebuild();
    this.transitionMs = performance.now()-start;
    this.transitions++;
    return true;
  }

  private resetRig(rig:PieceRig,square:Square) {
    // King defeat and sword choreography can change parenting as well as pose.
    for(const [object,parent] of this.attachments.get(rig) ?? []) {
      if(object.parent!==parent) parent.add(object);
    }
    resetRestPoses(rig,false);
    rig.root.visible = rig.body.visible = true;
    rig.animState = 'idle';
    rig.square = square;
    rig.idlePhase = (square.charCodeAt(0)-97)*.77 + (Number(square[1])-1)*1.43;
    rig.root.position.copy(squareToWorld(square));
  }

  private sync(resetAll = false) {
    this.reconciler.sync(this.match.chess.board(), cell => {
      const rig=createWizardPiece(cell.type as PieceRig['type'],cell.color as PieceRig['color'],cell.square,this.mats,true);
      const attached:Array<[T.Object3D,T.Object3D]> = [];
      for(const object of [rig.kingSword,rig.swordL,rig.swordR]) {
        if(object?.parent) attached.push([object,object.parent]);
      }
      this.attachments.set(rig,attached);
      return rig;
    }, rig => this.proxies.add(rig.root), rig => this.proxies.remove(rig.root),
      (rig,cell) => this.resetRig(rig,cell.square),resetAll);
    this.proxies.updateMatrixWorld(true);
    this.pool.syncFromGroup(this.proxies,true);
  }

  puzzleHighlight(squares:{from?:string;to?:string;lastFrom?:string;lastTo?:string;wrong?:string}) {
    this.highlight();
    if (squares.lastFrom) this.board.setHighlight(squares.lastFrom,'last');
    if (squares.lastTo) this.board.setHighlight(squares.lastTo,'last');
    if (squares.from) this.board.setHighlight(squares.from,'selected');
    if (squares.to) this.board.setHighlight(squares.to,'move');
    if (squares.wrong) this.board.setHighlight(squares.wrong,'capture');
  }

  pick(ray: Float32Array) {
    if (this.busy || this.match.promotion) return;
    this.root.updateWorldMatrix(true, false);
    const pointer = localPointer(ray, this.root.matrixWorld);
    const hit = pointer.intersectObjects(this.proxies.children, true)[0];
    const rig: PieceRig | undefined = hit?.object.parent?.userData.rig;
    // The board mesh already inherits root. Applying its inverse to a local
    // ray again would send taps on empty squares outside the board.
    const tile = pointer.ray.intersectPlane(tilePlane, new T.Vector3());
    const sq = rig?.square ?? (tile && this.board.squareAtPoint(tile));
    this.changed(this.match.tap(sq as Square | undefined));
  }

  changed(move?: Move, instant = false): Promise<void> {
    if (!move) { this.highlight(); return Promise.resolve(); }
    this.busy = true;
    this.comic = this.manhwa ? (move.captured ? attacks[move.piece][2] : 'SWIFT!') : '';
    this.board.clearHighlights();
    this.notify();
    return this.present(move,instant).catch(error => {
      if (!this.disposed) {
        console.warn('Restoring tabletop position', error);
        this.rebuild();
      }
    }).finally(() => {
      if (this.disposed) return;
      this.busy = false;
      this.highlight();
      this.notify();
    });
  }

  private async present(move: Move, instant:boolean) {
    const from = this.rigs.get(move.from)!;
    const victim = move.captured ? this.rigs.get(move.isEnPassant()
      ? (move.to[0] + move.from[1]) as Square : move.to) : undefined;
    if (from && !instant) await this.battle.play(move, from, victim, () => this.proxies.remove(victim!.root));
    // Keep the moving rig in its new square (promotion will release it).
    if (from && !move.promotion) {
      const target = this.rigs.get(move.to);
      if (!target || target === from) {
        this.rigs.delete(move.from); this.rigs.set(move.to, from);
        this.resetRig(from,move.to);
      }
    }
    if (this.disposed) return;
    this.sync();
    const chess = this.match.chess;
    if (chess.isCheckmate()) {
      const king = [...this.rigs.values()].find(r => r.type === 'k' && r.color === chess.turn());
      if (king && !instant && !this.manhwa) await this.battle.defeat(king);
      if (this.manhwa) this.comic = "CHECKMATE!";
    } else if (chess.inCheck()) this.battle.audio.playCheck();
    else if (chess.isDraw()) this.battle.audio.playDrawChime();
  }

  private highlight() {
    this.board.clearHighlights();
    if (this.match.chess.inCheck()) {
      for (const [square, rig] of this.rigs) {
        if (rig.color === this.match.chess.turn() && rig.type === 'k') this.board.setHighlight(square, 'check');
      }
    }
    if (this.match.selected) this.board.setHighlight(this.match.selected, 'selected');
    for (const m of this.match.moves) this.board.setHighlight(m.to, m.captured ? 'capture' : 'move');
  }

  // Fully framed opaque batches can reuse Three's draw list. Keep per-bone
  // culling for close-ups, stereo and attacks that extend past the apron.
  private updateCulling(view?: XRView) {
    let cull = this.busy || !view;
    if (!cull && view) {
      this.viewProjection.fromArray(view.transform.matrix).invert()
        .premultiply(this.projection.fromArray(view.projectionMatrix));
      this.frustum.setFromProjectionMatrix(this.viewProjection);
      for (const plane of this.frustum.planes) {
        const distance = plane.distanceToPoint(this.root.position);
        // Include the apron, raised crowns, weapons and contact shadow.
        // Keep combat live even when its caster is just outside the view.
        if (distance < -this.width && !this.battle.active) return false;
        if (distance < this.width*.66) cull=true;
      }
    }
    if (this.culling === cull) return true;
    this.culling = cull;
    for (const mesh of this.batches) {
      mesh.perObjectFrustumCulled = cull;
      // Force a fresh list after a previously cropped frame.
      if (!cull && mesh.instanceCount) {
        const visible = mesh.getVisibleAt(0);
        mesh.setVisibleAt(0,!visible);
        mesh.setVisibleAt(0,visible);
      }
    }
    return true;
  }
  private readonly projection = new T.Matrix4();

  update(time: number, viewer: Float32Array, view?: XRView, height = 0) {
    if (!this.updateCulling(view)) {
      this.root.visible = false;
      this.sampleStart = this.idleAt = 0;
      return;
    }
    if (!this.sampleStart || time - this.sampleStart > 2000 || this.busy) {
      this.sampleStart = time;
      this.sampleFrames = 0;
    } else {
      this.sampleFrames++;
    }
    if (time - this.sampleStart >= 500) {
      const fps = this.sampleFrames * 1000 / (time - this.sampleStart);
      this.sampleStart = time;
      this.sampleFrames = 0;
      // A tilted phone can approach the nearest rank while the board
      // centre is still far away. Bound the nearest footprint by the
      // playable half diagonal and the viewer height above the table.
      const horizontal = Math.hypot(viewer[12]-this.root.position.x, viewer[14]-this.root.position.z);
      const distance = Math.hypot(Math.max(0,horizontal-this.width*.57), viewer[13]-this.root.position.y);
      const pixels = piecePixels(height, view?.projectionMatrix[5] ?? 1, distance, this.root.scale.x);
      if (this.pool.adapt(this.battle.quality.tier, pixels, fps, time)) {
        this.bindPool();
        this.pool.syncFromGroup(this.proxies);
        this.updateCulling(view);
      }
    }
    this.battle.frame(time, viewer, this.busy);
    if (!this.busy && (this.reduced || time < this.idleAt)) return;
    this.idleAt = time + this.battle.quality.idleMs;
    if (!this.reduced) {
      for (const rig of this.rigs.values()) {
        if (rig.animState !== 'idle') continue;
        const torso = rig.torso;
        const rest = torso && rig.restPoses.get(torso);
        const breath = Math.sin(time * .00185 + rig.idlePhase);
        if (torso && rest) {
          torso.rotation.x = rest.rot.x + breath * .022;
          torso.position.y = rest.pos.y + (breath + 1) * .003;
        }
        const head = rig.head;
        const neutral = head && rig.restPoses.get(head);
        if (head && neutral) head.rotation.y = neutral.rot.y + Math.sin(time * .00095 + rig.idlePhase) * .085;
      }
    }
    this.proxies.updateMatrixWorld(true);
    this.pool.syncFromGroup(this.proxies);
  }

  dispose() {
    this.disposed = true;
    this.battle.dispose();
    this.board.dispose();
    this.manhwa?.restore();
    this.finishes.forEach(m => m.dispose());
    this.shadow.material.map?.dispose();
    for (const m of [this.reticle, this.shadow]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.scene.clear();
    this.scanScene.clear();
  }
}
