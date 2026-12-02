import { Chess, Move, Square } from 'chess.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { chooseBestMove } from './ai';
import { PieceAnimator } from './animations';
import { pieceAssets } from './assetLoader';
import { WizardAudio } from './audio';
import { WizardBoard } from './board';
import { createWizardMaterials, WizardMaterials } from './materials';
import { createWizardPiece } from './pieces';
import {
  ATTACK_TITLES,
  GameMode,
  PIECE_GLYPHS,
  PIECE_NAMES,
  PIECE_VALUES,
  PieceColor,
  PieceRig,
  PieceType,
  indicesToSquare,
  squareToWorld,
} from './types';
import { WizardVFX } from './vfx';

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

export type GraphicsQuality = 'low' | 'medium' | 'high';

export class WizardChessGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private moonLight!: THREE.DirectionalLight;

  private readonly mats: WizardMaterials;
  private readonly board: WizardBoard;
  private readonly vfx: WizardVFX;
  private readonly audio: WizardAudio;
  private readonly animator: PieceAnimator;

  private chess = new Chess();
  private pieceRigs = new Map<string, PieceRig>();
  private piecesGroup = new THREE.Group();

  private selectedSquare: string | null = null;
  private legalMovesForSelected: Move[] = [];
  private isAnimating = false;
  private lastMoveSquares: [string, string] | null = null;

  private gameMode: GameMode = 'ai';
  private aiDifficulty: 1 | 2 | 3 = 2;
  private humanColor: PieceColor = 'w';
  private cinematicCam = true;
  private cameraPresetIndex = 0;
  private graphicsQuality: GraphicsQuality = 'high';
  private useBloom = true;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  private pendingPromotion: { from: string; to: string } | null = null;
  private pointerDownPos = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Clock();

  // Drag-and-drop with ghost shadow piece preview
  private dragOriginSquare: string | null = null;
  private isDraggingPiece = false;
  private dragHoverSquare: string | null = null;
  private ghostGroup = new THREE.Group();
  private ghostRig: PieceRig | null = null;
  private ghostValidMat = new THREE.MeshStandardMaterial({
    color: 0x5be8b5,
    emissive: 0x1ea87a,
    emissiveIntensity: 0.75,
    roughness: 0.4,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  private ghostCaptureMat = new THREE.MeshStandardMaterial({
    color: 0xff6b5b,
    emissive: 0xe62e24,
    emissiveIntensity: 0.95,
    roughness: 0.4,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  private ghostNeutralMat = new THREE.MeshStandardMaterial({
    color: 0xbac2d4,
    emissive: 0x3b4254,
    emissiveIntensity: 0.25,
    roughness: 0.5,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });

  // Captured pieces tracking
  private capturedWhite: PieceType[] = [];
  private capturedBlack: PieceType[] = [];

  // Camera transition state
  private camTween: {
    active: boolean;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    progress: number;
    duration: number;
  } | null = null;

  // DOM refs
  private turnDotEl = document.getElementById('turn-dot')!;
  private turnTextEl = document.getElementById('turn-text')!;
  private checkBadgeEl = document.getElementById('check-badge')!;
  private capturedWhiteEl = document.getElementById('captured-white')!;
  private capturedBlackEl = document.getElementById('captured-black')!;
  private advWhiteEl = document.getElementById('adv-white')!;
  private advBlackEl = document.getElementById('adv-black')!;
  private combatFeedEl = document.getElementById('combat-feed')!;
  private movesListEl = document.getElementById('moves-list')!;
  private promoModalEl = document.getElementById('promotion-modal')!;
  private settingsModalEl = document.getElementById('settings-modal')!;
  private showcaseModalEl = document.getElementById('showcase-modal')!;
  private gameOverModalEl = document.getElementById('gameover-modal')!;
  private perfReadoutEl = document.getElementById('perf-readout');

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111017);
    this.scene.fog = new THREE.FogExp2(0x131118, 0.017);

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 10.6, 10.8);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 20;
    this.controls.target.set(0, 0.4, 0);

    const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Selective bloom (>1.06 threshold) with 4x MSAA so only magic energy blooms cleanly
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.36,
      0.36,
      1.06
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.setupLighting();

    this.mats = createWizardMaterials();
    this.board = new WizardBoard(this.mats);
    this.vfx = new WizardVFX(this.mats);
    this.audio = new WizardAudio();
    this.animator = new PieceAnimator(this.vfx, this.audio);

    this.scene.add(this.board.group);
    this.scene.add(this.piecesGroup);
    this.scene.add(this.ghostGroup);
    this.scene.add(this.vfx.group);

    this.bindEvents();
    this.setCameraStyle(true);
    this.setGraphicsQuality('high');
    this.updateHUD();
    void this.initAssetsAndStart();
    this.animateLoop();
  }

  private async initAssetsAndStart(): Promise<void> {
    await pieceAssets.preloadAll();
    this.syncBoardFromChess();
    this.refreshHighlights();
  }

  private setupLighting(): void {
    // Environment reflections (IBL) for metallic antique gold and obsidian stone highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0x98b0dc, 0x3b2c20, 0.56);
    this.scene.add(hemi);

    // Cool moonlight key directional light (calibrated so White marble retains carved depth)
    const moon = new THREE.DirectionalLight(0xe0ecff, 1.24);
    moon.position.set(5.5, 13, 6.5);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.near = 2;
    moon.shadow.camera.far = 32;
    const d = 8.5;
    moon.shadow.camera.left = -d;
    moon.shadow.camera.right = d;
    moon.shadow.camera.top = d;
    moon.shadow.camera.bottom = -d;
    moon.shadow.bias = -0.0008;
    this.moonLight = moon;
    this.scene.add(moon);

    // Dual subtle rim catchlights from behind Black faction ranks so obsidian edges & gold gleams stand out
    const warmRim = new THREE.DirectionalLight(0xffbe7a, 0.92);
    warmRim.position.set(-8, 5.5, -8);
    this.scene.add(warmRim);

    const coolRim = new THREE.DirectionalLight(0x7ca8f0, 0.68);
    coolRim.position.set(8, 5.0, -7);
    this.scene.add(coolRim);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const label = document.getElementById('quality-label');
    if (label) {
      label.textContent = quality.charAt(0).toUpperCase() + quality.slice(1);
    }
    const segGroup = document.getElementById('quality-select');
    if (segGroup) {
      segGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-quality') === quality);
      });
    }

    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.useBloom = false;
      this.vfx.setParticleScale(0.45);
      this.board.setTorchShadowsEnabled(false);
      this.scene.environmentIntensity = 0.36;
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      this.renderer.shadowMap.enabled = true;
      if (this.moonLight) {
        this.moonLight.shadow.mapSize.set(1024, 1024);
        this.moonLight.shadow.map?.dispose();
        this.moonLight.shadow.map = null;
      }
      this.useBloom = false;
      this.vfx.setParticleScale(0.75);
      this.board.setTorchShadowsEnabled(false);
      this.scene.environmentIntensity = 0.40;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      if (this.moonLight) {
        this.moonLight.shadow.mapSize.set(2048, 2048);
        this.moonLight.shadow.map?.dispose();
        this.moonLight.shadow.map = null;
      }
      this.useBloom = true;
      this.vfx.setParticleScale(1.0);
      this.board.setTorchShadowsEnabled(true);
      this.scene.environmentIntensity = 0.44;
    }
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.bloomPass.setSize(window.innerWidth, window.innerHeight);
    });

    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0) return;
        this.pointerDownPos.set(e.clientX, e.clientY);
        this.dragOriginSquare = null;
        this.isDraggingPiece = false;

        if (!this.isAnimating && this.isHumanTurn() && !this.pendingPromotion) {
          const sq = this.pickSquare(e);
          const rig = sq ? this.pieceRigs.get(sq) : undefined;
          if (sq && rig && rig.color === this.chess.turn()) {
            this.dragOriginSquare = sq;
            this.controls.enabled = false;
          }
        }
      },
      { capture: true }
    );

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.isAnimating) {
        this.canvas.classList.remove('pointer');
        return;
      }

      if (this.dragOriginSquare) {
        const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        if (!this.isDraggingPiece && dist > 6) {
          this.startPieceDrag(this.dragOriginSquare);
        }
        if (this.isDraggingPiece) {
          this.updatePieceDrag(e);
          this.canvas.classList.add('pointer');
          return;
        }
      }

      const sq = this.pickSquare(e);
      const isSelectable =
        sq !== null &&
        ((this.pieceRigs.get(sq)?.color === this.chess.turn() && this.isHumanTurn()) ||
          this.legalMovesForSelected.some((m) => m.to === sq));
      this.canvas.classList.toggle('pointer', isSelectable);
    });

    const endPointer = (e: PointerEvent, isCancel = false) => {
      this.controls.enabled = true;
      if (this.isDraggingPiece) {
        const fromSq = this.dragOriginSquare;
        const targetSq = isCancel ? null : (this.pickBoardTileOnly(e) ?? this.dragHoverSquare);
        this.clearDragState();

        if (fromSq && targetSq) {
          const moveMatch = this.legalMovesForSelected.filter((m) => m.to === targetSq);
          if (moveMatch.length > 0) {
            const needsPromotion = moveMatch.some((m) => m.promotion);
            if (needsPromotion) {
              this.pendingPromotion = { from: fromSq, to: targetSq };
              this.promoModalEl.classList.remove('hidden');
            } else {
              void this.performMove(fromSq, targetSq);
            }
            return;
          }
        }
        this.clearSelection();
        return;
      }

      this.dragOriginSquare = null;
      if (isCancel || e.button !== 0) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 6) return; // User dragged camera
      this.handleBoardClick(e);
    };

    window.addEventListener('pointerup', (e) => {
      if (this.dragOriginSquare || this.isDraggingPiece) {
        endPointer(e, false);
      } else if (e.target === this.canvas) {
        endPointer(e, false);
      }
    });
    window.addEventListener('pointercancel', (e) => endPointer(e, true));
    window.addEventListener('blur', () => {
      this.controls.enabled = true;
      this.clearDragState();
    });

    // HUD buttons
    document.getElementById('btn-new-game')!.addEventListener('click', () => this.resetMatch());
    document.getElementById('btn-play-again')!.addEventListener('click', () => {
      this.gameOverModalEl.classList.add('hidden');
      this.resetMatch();
    });
    document.getElementById('btn-inspect-board')!.addEventListener('click', () => {
      this.gameOverModalEl.classList.add('hidden');
    });

    document.getElementById('btn-undo')!.addEventListener('click', () => this.undoMove());

    document.getElementById('btn-quality')!.addEventListener('click', () => {
      const order: GraphicsQuality[] = ['low', 'medium', 'high'];
      const next = order[(order.indexOf(this.graphicsQuality) + 1) % order.length];
      this.setGraphicsQuality(next);
    });

    document.getElementById('btn-sound')!.addEventListener('click', () => {
      this.audio.enabled = !this.audio.enabled;
      document.getElementById('sound-label')!.textContent = `Sound: ${this.audio.enabled ? 'ON' : 'OFF'}`;
    });

    document.getElementById('btn-cinematic')!.addEventListener('click', () => {
      this.setCameraStyle(!this.cinematicCam);
    });

    document.getElementById('btn-camera')!.addEventListener('click', () => this.cycleCameraView());

    document.getElementById('btn-toggle-history')!.addEventListener('click', (e) => {
      const panel = document.getElementById('panel-history')!;
      panel.classList.toggle('collapsed');
      (e.currentTarget as HTMLButtonElement).textContent = panel.classList.contains('collapsed') ? '+' : '−';
    });

    // Promotion buttons
    this.promoModalEl.querySelectorAll('.promo-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const piece = (btn as HTMLElement).dataset.piece as 'q' | 'r' | 'b' | 'n';
        if (this.pendingPromotion) {
          const { from, to } = this.pendingPromotion;
          this.pendingPromotion = null;
          this.promoModalEl.classList.add('hidden');
          void this.performMove(from, to, piece);
        }
      });
    });

    // Settings modal
    const setupSegmented = (id: string) => {
      const group = document.getElementById(id)!;
      group.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          group.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (id === 'mode-select') {
            const mode = (btn as HTMLElement).dataset.mode;
            document.getElementById('ai-options')!.classList.toggle('hidden', mode !== 'ai');
            document.getElementById('side-options')!.classList.toggle('hidden', mode !== 'ai');
          }
        });
      });
    };
    setupSegmented('style-select');
    setupSegmented('mode-select');
    setupSegmented('difficulty-select');
    setupSegmented('side-select');
    setupSegmented('quality-select');

    document.getElementById('btn-settings')!.addEventListener('click', () => {
      this.setCameraStyle(this.cinematicCam);
      this.settingsModalEl.classList.remove('hidden');
    });
    document.getElementById('btn-close-settings')!.addEventListener('click', () => {
      this.settingsModalEl.classList.add('hidden');
    });

    document.getElementById('btn-showcase')!.addEventListener('click', () => {
      if (!this.isAnimating) this.showcaseModalEl.classList.remove('hidden');
    });
    document.getElementById('btn-close-showcase')!.addEventListener('click', () => {
      this.showcaseModalEl.classList.add('hidden');
    });
    this.showcaseModalEl.querySelectorAll('.showcase-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const piece = (btn as HTMLElement).dataset.attack as PieceType;
        this.showcaseModalEl.classList.add('hidden');
        void this.previewAttack(piece);
      });
    });
    document.getElementById('btn-apply-settings')!.addEventListener('click', () => {
      const style = document.querySelector('#style-select .seg-btn.active')?.getAttribute('data-style') ?? 'cinematic';
      const mode = document.querySelector('#mode-select .seg-btn.active')?.getAttribute('data-mode') as GameMode;
      const diff = Number(document.querySelector('#difficulty-select .seg-btn.active')?.getAttribute('data-diff') || 2) as 1 | 2 | 3;
      const side = (document.querySelector('#side-select .seg-btn.active')?.getAttribute('data-side') || 'w') as PieceColor;
      const qual = (document.querySelector('#quality-select .seg-btn.active')?.getAttribute('data-quality') || 'high') as GraphicsQuality;
      this.setCameraStyle(style === 'cinematic');
      this.setGraphicsQuality(qual);
      this.gameMode = mode;
      this.aiDifficulty = diff;
      this.humanColor = side;
      this.settingsModalEl.classList.add('hidden');
      this.resetMatch();
    });
  }

  private getCameraPresets(): CameraPreset[] {
    const isBlackHome = this.gameMode === 'ai' && this.humanColor === 'b';
    const zSign = isBlackHome ? -1 : 1;
    return [
      { pos: new THREE.Vector3(0, 10.6, 10.8 * zSign), target: new THREE.Vector3(0, 0.4, 0) },
      { pos: new THREE.Vector3(7.4, 8.8, 8.8 * zSign), target: new THREE.Vector3(0, 0.4, 0) },
      { pos: new THREE.Vector3(0, 14.5, 0.01 * zSign), target: new THREE.Vector3(0, 0, 0) },
      { pos: new THREE.Vector3(0, 10.6, -10.8 * zSign), target: new THREE.Vector3(0, 0.4, 0) },
    ];
  }

  private cycleCameraView(): void {
    const presets = this.getCameraPresets();
    this.cameraPresetIndex = (this.cameraPresetIndex + 1) % presets.length;
    const p = presets[this.cameraPresetIndex];
    this.tweenCameraTo(p.pos, p.target, 0.55);
  }

  private tweenCameraTo(toPos: THREE.Vector3, toTarget: THREE.Vector3, duration = 0.55): void {
    this.camTween = {
      active: true,
      fromPos: this.camera.position.clone(),
      toPos: toPos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: toTarget.clone(),
      progress: 0,
      duration,
    };
  }

  private isHumanTurn(): boolean {
    if (this.chess.isGameOver()) return false;
    if (this.gameMode === 'local') return true;
    return this.chess.turn() === this.humanColor;
  }

  private setCameraStyle(cinematic: boolean): void {
    this.cinematicCam = cinematic;
    const label = document.getElementById('cinematic-state');
    if (label) label.textContent = cinematic ? 'Cinematic' : 'Action';
    const styleGroup = document.getElementById('style-select');
    if (styleGroup) {
      styleGroup.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-style') === (cinematic ? 'cinematic' : 'action'));
      });
    }
  }

  private pickBoardTileOnly(e: PointerEvent): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const tileHits = this.raycaster.intersectObjects(this.board.hitMeshes, false);
    if (tileHits.length > 0) {
      return tileHits[0].object.userData.square as string;
    }
    return null;
  }

  private startPieceDrag(sq: string): void {
    const rig = this.pieceRigs.get(sq);
    if (!rig) return;

    this.isDraggingPiece = true;
    this.selectedSquare = sq;
    this.legalMovesForSelected = this.chess.moves({ square: sq as Square, verbose: true });
    this.audio.playSelect();
    this.refreshHighlights();

    this.ghostGroup.clear();
    this.ghostRig = createWizardPiece(rig.type, rig.color, sq, this.mats);
    this.ghostRig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    this.applyGhostMaterial(this.ghostNeutralMat);
    const p = squareToWorld(sq);
    this.ghostRig.root.position.set(p.x, 0.08, p.z);
    this.ghostGroup.add(this.ghostRig.root);
    this.dragHoverSquare = sq;
  }

  private updatePieceDrag(e: PointerEvent): void {
    if (!this.ghostRig) return;
    const hoverSq = this.pickBoardTileOnly(e);
    if (!hoverSq) {
      this.ghostRig.root.visible = false;
      this.dragHoverSquare = null;
      return;
    }

    this.ghostRig.root.visible = true;
    this.dragHoverSquare = hoverSq;
    const p = squareToWorld(hoverSq);
    this.ghostRig.root.position.set(p.x, 0.08, p.z);

    const legal = this.legalMovesForSelected.find((m) => m.to === hoverSq);
    if (legal?.captured) {
      this.applyGhostMaterial(this.ghostCaptureMat);
    } else if (legal) {
      this.applyGhostMaterial(this.ghostValidMat);
    } else {
      this.applyGhostMaterial(this.ghostNeutralMat);
    }
  }

  private applyGhostMaterial(mat: THREE.Material): void {
    if (!this.ghostRig) return;
    this.ghostRig.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const curMat = mesh.material as THREE.Material;
      if (curMat.colorWrite === false) return; // keep invisible hit cylinder hidden
      mesh.material = mat;
    });
  }

  private clearDragState(): void {
    this.dragOriginSquare = null;
    this.isDraggingPiece = false;
    this.dragHoverSquare = null;
    this.ghostGroup.clear();
    this.ghostRig = null;
  }

  private pickSquare(e: PointerEvent): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    // Check piece meshes first, then square tiles
    const pieceHits = this.raycaster.intersectObjects(this.piecesGroup.children, true);
    for (const hit of pieceHits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur && cur.parent !== this.piecesGroup) {
        cur = cur.parent;
      }
      if (cur && cur.userData.square) {
        return cur.userData.square as string;
      }
    }

    const tileHits = this.raycaster.intersectObjects(this.board.hitMeshes, false);
    if (tileHits.length > 0) {
      return tileHits[0].object.userData.square as string;
    }
    return null;
  }

  private handleBoardClick(e: PointerEvent): void {
    if (this.isAnimating || !this.isHumanTurn() || this.pendingPromotion) return;

    const sq = this.pickSquare(e);
    if (!sq) {
      this.clearSelection();
      return;
    }

    // Check if clicking a legal destination square
    const moveMatch = this.legalMovesForSelected.filter((m) => m.to === sq);
    if (this.selectedSquare && moveMatch.length > 0) {
      const needsPromotion = moveMatch.some((m) => m.promotion);
      if (needsPromotion) {
        this.pendingPromotion = { from: this.selectedSquare, to: sq };
        this.promoModalEl.classList.remove('hidden');
      } else {
        void this.performMove(this.selectedSquare, sq);
      }
      return;
    }

    // Otherwise select a piece of the active player's color
    const rig = this.pieceRigs.get(sq);
    if (rig && rig.color === this.chess.turn()) {
      this.selectedSquare = sq;
      this.legalMovesForSelected = this.chess.moves({ square: sq as Square, verbose: true });
      this.audio.playSelect();
      this.refreshHighlights();
    } else {
      this.clearSelection();
    }
  }

  private clearSelection(): void {
    this.selectedSquare = null;
    this.legalMovesForSelected = [];
    this.refreshHighlights();
  }

  private refreshHighlights(): void {
    this.board.clearHighlights();

    if (this.lastMoveSquares) {
      this.board.setHighlight(this.lastMoveSquares[0], 'last');
      this.board.setHighlight(this.lastMoveSquares[1], 'last');
    }

    if (this.chess.inCheck()) {
      const kingSq = this.findKingSquare(this.chess.turn());
      if (kingSq) this.board.setHighlight(kingSq, 'check');
    }

    if (this.selectedSquare) {
      this.board.setHighlight(this.selectedSquare, 'selected');
      for (const m of this.legalMovesForSelected) {
        this.board.setHighlight(m.to, m.captured ? 'capture' : 'move');
      }
    }
  }

  private findKingSquare(color: PieceColor): string | null {
    for (const [sq, rig] of this.pieceRigs.entries()) {
      if (rig.color === color && rig.type === 'k') return sq;
    }
    return null;
  }

  private async performMove(fromSq: string, toSq: string, promotion?: 'q' | 'r' | 'b' | 'n'): Promise<void> {
    this.isAnimating = true;
    this.clearSelection();

    const move = this.chess.move({ from: fromSq, to: toSq, promotion });
    if (!move) {
      this.isAnimating = false;
      return;
    }

    const attacker = this.pieceRigs.get(fromSq);
    if (!attacker) {
      this.syncBoardFromChess();
      this.isAnimating = false;
      return;
    }

    // Determine captured piece square (accounts for en passant!)
    let victimSq = toSq;
    if (move.flags.includes('e')) {
      const rank = move.color === 'w' ? parseInt(toSq[1], 10) - 1 : parseInt(toSq[1], 10) + 1;
      victimSq = `${toSq[0]}${rank}`;
    }
    const victim = move.captured ? this.pieceRigs.get(victimSq) : undefined;

    // Save pre-combat camera if cinematic mode zooms in
    const savedCamPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();

    if (victim) {
      if (this.cinematicCam) {
        const pFrom = squareToWorld(fromSq);
        const pTo = squareToWorld(toSq);
        const mid = pFrom.clone().add(pTo).multiplyScalar(0.5);
        const span = pFrom.distanceTo(pTo);
        const zoomDist = Math.max(6.5, span * 1.45);
        const dirToCam = savedCamPos.clone().sub(savedTarget).normalize();
        const zoomPos = mid.clone().addScaledVector(dirToCam, zoomDist);
        zoomPos.y = Math.max(3.8, zoomPos.y * 0.68);
        this.tweenCameraTo(zoomPos, mid.clone().setY(0.75), 0.42);
      }

      this.logCombat(
        `${move.color === 'w' ? 'Marble' : 'Obsidian'} ${PIECE_NAMES[move.piece as PieceType]} unleashes ${ATTACK_TITLES[move.piece as PieceType]}!`,
        true
      );

      this.pieceRigs.delete(fromSq);
      this.pieceRigs.delete(victimSq);

      await this.animator.executeCapture(attacker, victim, fromSq, toSq, () => {
        this.piecesGroup.remove(victim.root);
        if (victim.color === 'w') this.capturedWhite.push(victim.type);
        else this.capturedBlack.push(victim.type);
      });

      if (this.cinematicCam) {
        this.tweenCameraTo(savedCamPos, savedTarget, 0.55);
      }
    } else {
      this.pieceRigs.delete(fromSq);
      await this.animator.walkTo(attacker, squareToWorld(fromSq), squareToWorld(toSq));
      // Face enemy ranks again
      await this.animator.rotateTowards(attacker, attacker.color === 'w' ? Math.PI : 0, 0.16);
      this.logCombat(
        `${move.color === 'w' ? 'Marble' : 'Obsidian'} ${PIECE_NAMES[move.piece as PieceType]} marches ${fromSq} → ${toSq}.`,
        false
      );
    }

    // Handle Castling rook coordination
    if (move.flags.includes('k') || move.flags.includes('q')) {
      const rank = move.color === 'w' ? '1' : '8';
      const rookFrom = move.flags.includes('k') ? `h${rank}` : `a${rank}`;
      const rookTo = move.flags.includes('k') ? `f${rank}` : `d${rank}`;
      const rookRig = this.pieceRigs.get(rookFrom);
      if (rookRig) {
        this.pieceRigs.delete(rookFrom);
        await this.animator.walkTo(rookRig, squareToWorld(rookFrom), squareToWorld(rookTo));
        await this.animator.rotateTowards(rookRig, rookRig.color === 'w' ? Math.PI : 0, 0.15);
        rookRig.square = rookTo;
        rookRig.root.userData.square = rookTo;
        this.pieceRigs.set(rookTo, rookRig);
      }
    }

    // Handle Pawn Promotion transformation
    if (move.promotion) {
      this.piecesGroup.remove(attacker.root);
      const promoted = createWizardPiece(move.promotion as PieceType, move.color, toSq, this.mats);
      const pos = squareToWorld(toSq);
      promoted.root.position.copy(pos);
      promoted.root.userData.square = toSq;
      this.piecesGroup.add(promoted.root);
      this.pieceRigs.set(toSq, promoted);
      this.vfx.spawnShockwave(pos, 0xffd982, 2.2, 0.5);
      this.vfx.spawnSparks(pos.clone().setY(0.8), 0xffd982, 18, 3.2);
      this.logCombat(`Pawn ascends into ${PIECE_NAMES[move.promotion as PieceType]}!`, false);
    } else {
      attacker.square = toSq;
      attacker.root.userData.square = toSq;
      attacker.root.position.copy(squareToWorld(toSq));
      this.pieceRigs.set(toSq, attacker);
    }

    this.lastMoveSquares = [fromSq, toSq];
    this.isAnimating = false;
    this.refreshHighlights();
    this.updateHUD();

    if (this.chess.inCheck() && !this.chess.isCheckmate()) {
      this.audio.playCheck();
    }

    if (this.chess.isGameOver()) {
      this.handleGameOver();
      return;
    }

    // Trigger AI move if needed
    if (this.gameMode === 'ai' && this.chess.turn() !== this.humanColor) {
      this.scheduleAIMove();
    }
  }

  private scheduleAIMove(): void {
    window.setTimeout(() => {
      if (this.chess.isGameOver() || this.isAnimating) return;
      const move = chooseBestMove(this.chess, this.aiDifficulty);
      if (move) {
        void this.performMove(move.from, move.to, move.promotion as 'q' | 'r' | 'b' | 'n' | undefined);
      }
    }, 340);
  }

  private undoMove(): void {
    if (this.isAnimating) return;
    if (this.chess.history().length === 0) return;

    this.chess.undo();
    if (this.gameMode === 'ai' && this.chess.turn() !== this.humanColor && this.chess.history().length > 0) {
      this.chess.undo();
    }

    this.lastMoveSquares = null;
    this.recomputeCapturedFromBoard();
    this.syncBoardFromChess();
    this.clearSelection();
    this.updateHUD();
    this.logCombat('Turn rewound through time.', false);
  }

  private resetMatch(): void {
    if (this.isAnimating) return;
    this.clearDragState();
    this.controls.enabled = true;
    this.chess.reset();
    this.lastMoveSquares = null;
    this.capturedWhite = [];
    this.capturedBlack = [];
    this.combatFeedEl.innerHTML = '';
    this.syncBoardFromChess();
    this.clearSelection();
    this.updateHUD();

    const preset = this.getCameraPresets()[0];
    this.cameraPresetIndex = 0;
    this.tweenCameraTo(preset.pos, preset.target, 0.55);

    this.logCombat('New match begins. Command your enchanted pieces!', false);

    if (this.gameMode === 'ai' && this.humanColor === 'b') {
      this.scheduleAIMove();
    }
  }

  private recomputeCapturedFromBoard(): void {
    const startCounts: Record<PieceColor, Record<PieceType, number>> = {
      w: { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 },
      b: { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 },
    };
    const b = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = b[r][c];
        if (cell) startCounts[cell.color][cell.type]--;
      }
    }
    this.capturedWhite = [];
    this.capturedBlack = [];
    (['q', 'r', 'b', 'n', 'p'] as PieceType[]).forEach((t) => {
      for (let i = 0; i < Math.max(0, startCounts.w[t]); i++) this.capturedWhite.push(t);
      for (let i = 0; i < Math.max(0, startCounts.b[t]); i++) this.capturedBlack.push(t);
    });
  }

  private syncBoardFromChess(): void {
    this.piecesGroup.clear();
    this.pieceRigs.clear();

    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        const sq = indicesToSquare(c, 7 - r);
        const rig = createWizardPiece(cell.type as PieceType, cell.color as PieceColor, sq, this.mats);
        rig.root.position.copy(squareToWorld(sq));
        rig.root.userData.square = sq;
        this.piecesGroup.add(rig.root);
        this.pieceRigs.set(sq, rig);
      }
    }
  }

  private handleGameOver(): void {
    const titleEl = document.getElementById('gameover-title')!;
    const descEl = document.getElementById('gameover-desc')!;
    const crestEl = document.getElementById('gameover-crest')!;

    if (this.chess.isCheckmate()) {
      const winner: PieceColor = this.chess.turn() === 'w' ? 'b' : 'w';
      this.pieceRigs.forEach((rig) => {
        if (rig.color === winner) {
          rig.animState = 'victory';
        }
      });
      const winnerName = winner === 'w' ? 'Marble (White)' : 'Obsidian (Black)';
      titleEl.textContent = 'Checkmate!';
      descEl.textContent = `${winnerName} shatters the opposing monarch and claims victory.`;
      crestEl.textContent = winner === 'w' ? '♔' : '♚';
      const humanWon = this.gameMode === 'local' || winner === this.humanColor;
      this.audio.playGameOver(humanWon);
    } else {
      titleEl.textContent = 'Stalemate / Draw';
      descEl.textContent = 'The chamber settles into an arcane stalemate.';
      crestEl.textContent = '⚖';
      this.audio.playGameOver(false);
    }
    this.gameOverModalEl.classList.remove('hidden');
  }

  private logCombat(msg: string, isCapture: boolean): void {
    const div = document.createElement('div');
    div.className = `feed-item${isCapture ? ' capture' : ''}`;
    div.textContent = msg;
    this.combatFeedEl.prepend(div);
    while (this.combatFeedEl.children.length > 14) {
      this.combatFeedEl.lastChild?.remove();
    }
  }

  private updateHUD(): void {
    const turn = this.chess.turn();
    this.turnDotEl.classList.toggle('black', turn === 'b');
    const sideLabel = turn === 'w' ? 'Marble (White)' : 'Obsidian (Black)';
    const aiTag = this.gameMode === 'ai' && turn !== this.humanColor ? ' · Thinking...' : '';
    this.turnTextEl.textContent = `${sideLabel}${aiTag}`;
    this.checkBadgeEl.classList.toggle('hidden', !this.chess.inCheck());

    // Captured glyphs & material diff
    this.capturedBlackEl.innerHTML = this.capturedBlack
      .map((t) => `<span class="captured-glyph black-piece">${PIECE_GLYPHS.b[t]}</span>`)
      .join('');
    this.capturedWhiteEl.innerHTML = this.capturedWhite
      .map((t) => `<span class="captured-glyph white-piece">${PIECE_GLYPHS.w[t]}</span>`)
      .join('');

    const whiteScore = this.capturedBlack.reduce((acc, t) => acc + PIECE_VALUES[t], 0);
    const blackScore = this.capturedWhite.reduce((acc, t) => acc + PIECE_VALUES[t], 0);
    const diff = whiteScore - blackScore;
    this.advWhiteEl.textContent = diff > 0 ? `+${diff}` : '';
    this.advBlackEl.textContent = diff < 0 ? `+${-diff}` : '';

    // Move Chronicle
    const history = this.chess.history();
    this.movesListEl.innerHTML = '';
    for (let i = 0; i < history.length; i += 2) {
      const row = document.createElement('div');
      row.className = 'move-row';
      row.innerHTML = `
        <span class="move-num">${i / 2 + 1}.</span>
        <span class="move-san">${history[i] ?? ''}</span>
        <span class="move-san">${history[i + 1] ?? ''}</span>
      `;
      this.movesListEl.appendChild(row);
    }
    this.movesListEl.scrollTop = this.movesListEl.scrollHeight;
  }

  private animateLoop = (): void => {
    requestAnimationFrame(this.animateLoop);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    this.board.update(elapsed);
    this.vfx.update(dt);
    this.updateIdleAnimations(elapsed);

    if (this.ghostRig && this.ghostRig.root.visible) {
      this.ghostRig.root.position.y = 0.08 + Math.sin(elapsed * 5.0) * 0.04;
    }

    // Smooth camera preset / cinematic transitions
    if (this.camTween && this.camTween.active) {
      this.camTween.progress += dt / this.camTween.duration;
      const t = Math.min(1, this.camTween.progress);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.camTween.fromPos, this.camTween.toPos, ease);
      this.controls.target.lerpVectors(this.camTween.fromTarget, this.camTween.toTarget, ease);
      if (t >= 1) {
        this.camTween.active = false;
      }
    }

    this.controls.update();

    const renderFrame = () => {
      this.renderer.info.reset();
      if (this.useBloom) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };

    // Apply transient impact screen shake without drifting OrbitControls
    if (this.vfx.shakeIntensity > 0.001) {
      const s = this.vfx.shakeIntensity;
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * s,
        (Math.random() - 0.5) * s * 0.7,
        (Math.random() - 0.5) * s
      );
      this.camera.position.add(offset);
      renderFrame();
      this.camera.position.sub(offset);
    } else {
      renderFrame();
    }

    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      const stats = {
        fps: this.currentFps,
        quality: this.graphicsQuality,
        pieceCount: this.pieceRigs.size,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      };
      (window as unknown as { __WIZARD_CHESS_DEBUG__?: unknown }).__WIZARD_CHESS_DEBUG__ = stats;
      if (this.perfReadoutEl) {
        this.perfReadoutEl.textContent = `${stats.fps} FPS · ${stats.drawCalls} calls`;
      }
    }
  };

  private updateIdleAnimations(elapsed: number): void {
    if (this.isAnimating) return;
    this.pieceRigs.forEach((rig, sq) => {
      if (rig.animState === 'victory') {
        const pulse = Math.sin(elapsed * 4.0 + rig.idlePhase);
        if (rig.rightArm) {
          const base = rig.restPoses.get(rig.rightArm);
          if (base) rig.rightArm.rotation.x = base.rot.x - 0.35 + pulse * 0.12;
        }
        if (rig.torso) {
          const base = rig.restPoses.get(rig.torso);
          if (base) rig.torso.position.y = base.pos.y + Math.abs(pulse) * 0.025;
        }
        return;
      }
      if (rig.animState !== 'idle') return;
      const ph = rig.idlePhase;
      const isSelected = this.selectedSquare === sq;
      const breath = Math.sin(elapsed * 1.85 + ph);
      const sway = Math.sin(elapsed * 0.95 + ph * 1.3);

      // Subtle living-statue upper-body poise (no rubbery scaling)
      if (rig.torso) {
        const base = rig.restPoses.get(rig.torso);
        if (base) {
          rig.torso.position.y = base.pos.y + (isSelected ? 0.032 : 0.006 * (breath + 1) * 0.5);
          rig.torso.rotation.x = base.rot.x + breath * 0.022 + (isSelected ? -0.06 : 0);
        }
      }
      if (rig.head) {
        const base = rig.restPoses.get(rig.head);
        if (base) {
          rig.head.rotation.y = base.rot.y + sway * 0.085;
          rig.head.rotation.x = base.rot.x + breath * 0.03 + (isSelected ? -0.05 : 0);
        }
      }
      if (rig.rightArm) {
        const base = rig.restPoses.get(rig.rightArm);
        if (base) {
          rig.rightArm.rotation.x = base.rot.x + breath * 0.035 + (isSelected ? -0.18 : 0);
        }
      }
      if (rig.leftArm) {
        const base = rig.restPoses.get(rig.leftArm);
        if (base) {
          rig.leftArm.rotation.x = base.rot.x - breath * 0.025 + (isSelected ? -0.12 : 0);
        }
      }
      if (rig.steedNeck) {
        const base = rig.restPoses.get(rig.steedNeck);
        if (base) {
          rig.steedNeck.rotation.x = base.rot.x + Math.sin(elapsed * 1.5 + ph) * 0.045;
        }
      }
      // Queen's floating celestial crystal & rotating magical rings
      if (rig.staffRingA) {
        rig.staffRingA.rotation.y = elapsed * 1.35 + ph;
      }
      if (rig.staffRingB) {
        rig.staffRingB.rotation.x = -elapsed * 1.65 - ph;
      }
      if (rig.staffCrystal) {
        const cBase = rig.restPoses.get(rig.staffCrystal);
        if (cBase) {
          rig.staffCrystal.position.y = cBase.pos.y + Math.sin(elapsed * 2.4 + ph) * 0.035;
          rig.staffCrystal.rotation.y = elapsed * 0.8 + ph;
        }
      }
    });
  }

  private async previewAttack(type: PieceType): Promise<void> {
    if (this.isAnimating) return;
    this.isAnimating = true;
    this.clearSelection();

    const fromSq = type === 'n' ? 'c3' : type === 'b' || type === 'q' ? 'b2' : 'd3';
    const toSq = type === 'n' ? 'd5' : type === 'b' || type === 'q' ? 'f6' : 'd5';

    const showcaseGroup = new THREE.Group();
    const attacker = createWizardPiece(type, 'w', fromSq, this.mats);
    const victim = createWizardPiece('p', 'b', toSq, this.mats);
    attacker.root.position.copy(squareToWorld(fromSq));
    victim.root.position.copy(squareToWorld(toSq));
    showcaseGroup.add(attacker.root, victim.root);

    this.piecesGroup.visible = false;
    this.scene.add(showcaseGroup);

    const savedCamPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();

    if (this.cinematicCam) {
      const pFrom = squareToWorld(fromSq);
      const pTo = squareToWorld(toSq);
      const mid = pFrom.clone().add(pTo).multiplyScalar(0.5);
      const span = pFrom.distanceTo(pTo);
      const zoomDist = Math.max(6.6, span * 1.45);
      const dirToCam = savedCamPos.clone().sub(savedTarget).normalize();
      const zoomPos = mid.clone().addScaledVector(dirToCam, zoomDist);
      zoomPos.y = Math.max(4.0, zoomPos.y * 0.7);
      this.tweenCameraTo(zoomPos, mid.clone().setY(0.85), 0.45);
    }

    this.logCombat(`Showcase: Marble ${PIECE_NAMES[type]} demonstrates ${ATTACK_TITLES[type]}!`, true);

    await this.animator.executeCapture(attacker, victim, fromSq, toSq, () => {
      showcaseGroup.remove(victim.root);
    });

    await new Promise((r) => window.setTimeout(r, 750));

    if (this.cinematicCam) {
      this.tweenCameraTo(savedCamPos, savedTarget, 0.55);
    }

    this.scene.remove(showcaseGroup);
    this.piecesGroup.visible = true;
    this.isAnimating = false;
    this.refreshHighlights();
  }
}
