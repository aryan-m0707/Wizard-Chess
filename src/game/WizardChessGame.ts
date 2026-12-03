import { Chess, Move, Square } from 'chess.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { chooseBestMove } from './ai';
import { PieceAnimator } from './animations';
import { pieceAssets } from './assetLoader';
import { WizardAudio } from './audio';
import { WizardBoard } from './board';
import { CathedralQualityTier, ForbiddenCathedral } from './cathedral';
import { createWizardMaterials, WizardMaterials } from './materials';
import { PieceInstancePool } from './pieceInstances';
import { createWizardPiece, setPieceInstancedMode } from './pieces';
import {
  ATTACK_TITLES,
  GameMode,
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

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type ParticleQuality = 'low' | 'medium' | 'high';
export type AnimationPace = 'cinematic' | 'fast';
export type OrbitFeel = 'smooth' | 'snappy';

interface PersistedPreferences {
  quality: GraphicsQuality;
  shadowQuality: ShadowQuality;
  particleQuality: ParticleQuality;
  renderScale: number;
  bloomIntensity: number;
  showPerfOverlay: boolean;
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  cinematicCam: boolean;
  animationPace: AnimationPace;
  orbitFeel: OrbitFeel;
  autoHideHud: boolean;
  boardHints: boolean;
  reducedMotion: boolean;
  timeControlSec: number;
  timeIncrementSec: number;
}

const PREFS_STORAGE_KEY = 'wizards_chess_prefs_v2';

const PIECE_SILHOUETTE_PATHS: Record<PieceType, string> = {
  k: '<path d="M5 17h10M6.5 14.5l1-6.5 2.5 2 2.5-5 2.5 5 2.5-2 1 6.5H6.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="3.2" r="1.1" fill="currentColor"/>',
  q: '<path d="M5 17h10M6 14.5l-1.2-6 3.2 2.6L10 5.5l2 5.6 3.2-2.6-1.2 6H6Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  r: '<path d="M5.5 17h9M6.5 14.5V8H5V5h2.5v1.6h1.7V5h1.6v1.6h1.7V5H15v3h-1.5v6.5h-7Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>',
  b: '<path d="M6 17h8M7.5 14.5c-.3-3 1-6.5 2.5-8.8 1.5 2.3 2.8 5.8 2.5 8.8h-5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="3.8" r="1" fill="currentColor"/>',
  n: '<path d="M6 17h8M7 14.5c0-2.6 1.2-4.2 2.4-5.5L7 8l1.4-3L12 4l2 1.8c1.3 1.8 1.6 4.7 1 8.7H7Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  p: '<path d="M6 17h8M7.5 14.5c.3-2.5 1-4.5 2.5-5.5 1.5 1 2.2 3 2.5 5.5h-5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="6.2" r="2.1" stroke="currentColor" stroke-width="1.4"/>',
};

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
  private readonly cathedral: ForbiddenCathedral;
  private readonly vfx: WizardVFX;
  private readonly audio: WizardAudio;
  private readonly animator: PieceAnimator;

  private chess = new Chess();
  private pieceRigs = new Map<string, PieceRig>();
  private piecesGroup = new THREE.Group();
  private readonly pieceInstances = new PieceInstancePool();

  private selectedSquare: string | null = null;
  private legalMovesForSelected: Move[] = [];
  private isAnimating = false;
  private aiTimerId: number | null = null;
  private lastMoveSquares: [string, string] | null = null;

  private gameMode: GameMode = 'ai';
  private aiDifficulty: 1 | 2 | 3 = 2;
  private humanColor: PieceColor = 'w';
  private cameraPresetIndex = 0;

  private prefs: PersistedPreferences = {
    quality: 'high',
    shadowQuality: 'high',
    particleQuality: 'high',
    renderScale: 1,
    bloomIntensity: 0.36,
    showPerfOverlay: false,
    muted: false,
    masterVolume: 0.85,
    musicVolume: 0.4,
    sfxVolume: 0.9,
    ambientVolume: 0.45,
    cinematicCam: true,
    animationPace: 'cinematic',
    orbitFeel: 'smooth',
    autoHideHud: true,
    boardHints: true,
    reducedMotion: false,
    timeControlSec: 300,
    timeIncrementSec: 0,
  };

  private whiteTimeMs = 300_000;
  private blackTimeMs = 300_000;
  private clockExpired = false;
  private clockSnapshots: Array<{ whiteMs: number; blackMs: number }> = [];
  private clockLastSyncTime = -1;

  private useBloom = true;
  private effectiveQuality: CathedralQualityTier = 'high';
  private autoLowFpsStreak = 0;
  private autoHighFpsStreak = 0;
  private autoLastSwitchTime = 0;
  private envTexture: THREE.Texture | null = null;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  private pendingPromotion: { from: string; to: string } | null = null;
  private pointerDownPos = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Clock();
  private readonly _shakeOffset = new THREE.Vector3();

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
  private appEl = document.getElementById('app')!;
  private turnDotEl = document.getElementById('turn-dot')!;
  private turnTextEl = document.getElementById('turn-text')!;
  private turnCounterEl = document.getElementById('turn-counter')!;
  private checkBadgeEl = document.getElementById('check-badge')!;
  private fallenSectionEl = document.getElementById('fallen-section')!;
  private fallenBlackGroupEl = document.getElementById('fallen-black-group')!;
  private fallenWhiteGroupEl = document.getElementById('fallen-white-group')!;
  private capturedWhiteEl = document.getElementById('captured-white')!;
  private capturedBlackEl = document.getElementById('captured-black')!;
  private advWhiteEl = document.getElementById('adv-white')!;
  private advBlackEl = document.getElementById('adv-black')!;
  private combatFeedEl = document.getElementById('combat-feed')!;
  private movesListEl = document.getElementById('moves-list')!;
  private moveTotalEl = document.getElementById('move-total')!;
  private promoModalEl = document.getElementById('promotion-modal')!;
  private settingsModalEl = document.getElementById('settings-modal')!;
  private newMatchModalEl = document.getElementById('new-match-modal')!;
  private gameOverModalEl = document.getElementById('gameover-modal')!;
  private cinematicCaptionEl = document.getElementById('cinematic-caption')!;
  private hudHintEl = document.getElementById('hud-hint')!;
  private perfOverlayEl = document.getElementById('perf-overlay')!;
  private perfFpsEl = document.getElementById('perf-fps')!;
  private perfMsEl = document.getElementById('perf-ms')!;
  private perfCallsEl = document.getElementById('perf-calls')!;
  private perfTrisEl = document.getElementById('perf-tris')!;
  private perfMemEl = document.getElementById('perf-mem')!;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.loadPreferences();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070a12);
    this.scene.fog = new THREE.FogExp2(0x090d17, 0.0155);

    this.camera = new THREE.PerspectiveCamera(this.computeResponsiveFov(), window.innerWidth / window.innerHeight, 0.1, 100);
    const initialPreset = this.getCameraPresets()[0];
    this.camera.position.copy(initialPreset.pos);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = this.computeResponsiveMaxDistance();
    this.controls.target.set(0, 0.4, 0);
    this.controls.addEventListener('start', () => {
      if (this.camTween) {
        this.camTween.active = false;
      }
    });

    const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.HalfFloatType,
      samples: 2,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      this.prefs.bloomIntensity,
      0.36,
      1.06
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.setupLighting();

    this.mats = createWizardMaterials();
    this.board = new WizardBoard(this.mats);
    this.cathedral = new ForbiddenCathedral(this.renderer.capabilities.getMaxAnisotropy(), () => {
      this.board.setCornerBraziersReplaced(true);
    });
    this.vfx = new WizardVFX(this.mats);
    this.audio = new WizardAudio();
    this.animator = new PieceAnimator(this.vfx, this.audio);

    this.scene.add(this.board.group);
    this.scene.add(this.cathedral.group);
    this.scene.add(this.piecesGroup);
    this.scene.add(this.pieceInstances.group);
    this.scene.add(this.ghostGroup);
    this.scene.add(this.vfx.group);

    this.bindEvents();
    if (this.prefs.quality === 'auto') {
      this.effectiveQuality = this.detectHardwareTier();
    } else {
      this.effectiveQuality = this.prefs.quality;
    }
    this.applyAllPreferencesToRuntime();
    this.resetClocks();
    this.syncSettingsUIFromState();
    this.updateHUD();
    void this.initAssetsAndStart();
    this.animateLoop();
  }

  private computeResponsiveFov(): number {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return aspect < 1 ? THREE.MathUtils.clamp(44 / Math.pow(aspect, 0.66), 44, 78) : 44;
  }

  private computeResponsiveMaxDistance(): number {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return aspect < 0.85 ? 28.5 : 21.0;
  }

  private loadPreferences(): void {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedPreferences>;
      this.prefs = { ...this.prefs, ...parsed };
    } catch {
      // Ignore storage errors
    }
  }

  private savePreferences(): void {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(this.prefs));
    } catch {
      // Ignore storage errors
    }
  }

  private async initAssetsAndStart(): Promise<void> {
    await Promise.all([pieceAssets.preloadAll(), this.cathedral.loadAll()]);
    this.board.setCathedralEnvironmentActive(true);
    this.pieceInstances.initFromAssets();
    this.syncBoardFromChess();
    this.refreshHighlights();
    this.syncClockVisuals();
  }

  private setupLighting(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const fallbackEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.envTexture = fallbackEnv;
    this.scene.environment = fallbackEnv;
    this.scene.environmentIntensity = 0.44;

    // Replace fallback RoomEnvironment with genuine CC0 nocturnal cathedral HDRI reflections
    new RGBELoader().load(
      '/assets/textures/environment/rostock_arches_512.hdr',
      (hdr) => {
        const envTex = pmrem.fromEquirectangular(hdr).texture;
        hdr.dispose();
        pmrem.dispose();
        if (this.envTexture && this.envTexture !== envTex) {
          this.envTexture.dispose();
        }
        this.envTexture = envTex;
        this.scene.environment = envTex;
      },
      undefined,
      () => {
        pmrem.dispose();
      }
    );

    const hemi = new THREE.HemisphereLight(0x7ca2dc, 0x261d17, 0.56);
    this.scene.add(hemi);

    // Cold blue moonlight slanting through Gothic stained-glass lancets
    const moon = new THREE.DirectionalLight(0xaecbff, 1.46);
    moon.position.set(-7.5, 16.5, -5.5);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.near = 2;
    moon.shadow.camera.far = 36;
    const d = 10.2;
    moon.shadow.camera.left = -d;
    moon.shadow.camera.right = d;
    moon.shadow.camera.top = d;
    moon.shadow.camera.bottom = -d;
    moon.shadow.bias = -0.0007;
    this.moonLight = moon;
    this.scene.add(moon);

    // Warm antique candlelight rim catching gold trims and Black obsidian silhouettes
    const warmRim = new THREE.DirectionalLight(0xffb86c, 0.96);
    warmRim.position.set(8.5, 5.5, 9.0);
    this.scene.add(warmRim);

    // Cool moonlight back-rim separating Black's rear ranks from dark sanctuary shadows
    const coolRim = new THREE.DirectionalLight(0x6d9ef0, 0.72);
    coolRim.position.set(8.5, 5.0, -8.5);
    this.scene.add(coolRim);
  }

  private detectHardwareTier(): CathedralQualityTier {
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      const lower = rendererStr.toLowerCase();
      const cores = navigator.hardwareConcurrency || 4;
      const devMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;

      if (/swiftshader|llvmpipe|software|basic render/.test(lower) || cores <= 2 || devMem <= 2) {
        return 'low';
      }
      if (/nvidia|radeon|rx |rtx|gtx|geforce/.test(lower) && cores >= 6) {
        return 'high';
      }
      if (/intel|uhd|iris|mali|adreno/.test(lower)) {
        return cores >= 8 && devMem >= 8 ? 'medium' : 'low';
      }
      return cores >= 6 ? 'medium' : 'low';
    } catch {
      return 'medium';
    }
  }

  private applyTierPresetDefaults(tier: CathedralQualityTier): void {
    this.effectiveQuality = tier;
    if (tier === 'low') {
      this.prefs.shadowQuality = 'off';
      this.prefs.particleQuality = 'low';
      this.prefs.renderScale = 0.85;
      this.prefs.bloomIntensity = 0;
    } else if (tier === 'medium') {
      this.prefs.shadowQuality = 'medium';
      this.prefs.particleQuality = 'medium';
      this.prefs.renderScale = 1;
      this.prefs.bloomIntensity = 0;
    } else {
      this.prefs.shadowQuality = 'high';
      this.prefs.particleQuality = 'high';
      this.prefs.renderScale = 1;
      this.prefs.bloomIntensity = 0.36;
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.prefs.quality = quality;
    this.autoLowFpsStreak = 0;
    this.autoHighFpsStreak = 0;
    const tier: CathedralQualityTier = quality === 'auto' ? this.detectHardwareTier() : quality;
    this.applyTierPresetDefaults(tier);
    this.applyGraphicsSettings();
    this.syncSettingsUIFromState();
    this.savePreferences();
  }

  private updateQualityStatusUI(): void {
    const el = document.getElementById('val-quality-status');
    if (!el) return;
    const tierLabel = this.effectiveQuality.charAt(0).toUpperCase() + this.effectiveQuality.slice(1);
    if (this.prefs.quality === 'auto') {
      el.textContent = `Auto scaling active: currently running ${tierLabel} tier based on hardware & FPS`;
    } else if (this.effectiveQuality === 'high') {
      el.textContent = 'High fidelity: 2048px shadows, volumetric shafts, mist, wisps, and selective bloom';
    } else if (this.effectiveQuality === 'medium') {
      el.textContent = 'Balanced detail: 1024px shadows, full cathedral props, and restrained particles';
    } else {
      el.textContent = 'Performance mode: baked floor lightmap, simplified cathedral props, shadows & bloom off';
    }
  }

  private applyGraphicsSettings(): void {
    const tier: CathedralQualityTier =
      this.prefs.quality === 'auto' ? this.effectiveQuality : this.prefs.quality;
    this.effectiveQuality = tier;

    const baseDpr =
      tier === 'low'
        ? 1
        : tier === 'medium'
          ? Math.min(window.devicePixelRatio, 1.5)
          : Math.min(window.devicePixelRatio, 2);
    const effectiveDpr = Math.max(0.6, baseDpr * this.prefs.renderScale);
    this.renderer.setPixelRatio(effectiveDpr);

    // Shadow quality
    if (this.prefs.shadowQuality === 'off') {
      this.renderer.shadowMap.enabled = false;
    } else {
      this.renderer.shadowMap.enabled = true;
      const size =
        this.prefs.shadowQuality === 'low' ? 512 : this.prefs.shadowQuality === 'medium' ? 1024 : 2048;
      if (this.moonLight && this.moonLight.shadow.mapSize.x !== size) {
        this.moonLight.shadow.mapSize.set(size, size);
        this.moonLight.shadow.map?.dispose();
        this.moonLight.shadow.map = null;
      }
    }

    // Particle scale, board reflections & cathedral detail tier
    const pScale =
      this.prefs.particleQuality === 'low' ? 0.38 : this.prefs.particleQuality === 'medium' ? 0.72 : 1.0;
    this.vfx.setParticleScale(pScale);
    this.board.setReflectionsQuality(tier !== 'low');
    this.cathedral.applyQualityTier(tier);

    // Bloom (bypass EffectComposer entirely when bloom <= 0.01)
    this.bloomPass.strength = this.prefs.bloomIntensity;
    this.useBloom = this.prefs.bloomIntensity > 0.01;

    this.scene.environmentIntensity = tier === 'low' ? 0.38 : tier === 'medium' ? 0.44 : 0.48;
    this.board.setTorchShadowsEnabled(false);

    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.setSize(window.innerWidth, window.innerHeight);

    this.perfOverlayEl.classList.toggle('hidden', !this.prefs.showPerfOverlay);
    this.updateQualityStatusUI();
  }

  private updateAutoQuality(fps: number, elapsed: number): void {
    if (this.prefs.quality !== 'auto' || document.hidden || elapsed < 3.0) return;
    if (fps < 28) {
      this.autoLowFpsStreak++;
      this.autoHighFpsStreak = 0;
      if (this.autoLowFpsStreak >= 4) {
        this.autoLowFpsStreak = 0;
        const next: CathedralQualityTier | null =
          this.effectiveQuality === 'high' ? 'medium' : this.effectiveQuality === 'medium' ? 'low' : null;
        if (next) {
          this.autoLastSwitchTime = elapsed;
          this.applyTierPresetDefaults(next);
          this.applyGraphicsSettings();
          this.syncSettingsUIFromState();
        }
      }
    } else if (fps >= 54) {
      this.autoHighFpsStreak++;
      this.autoLowFpsStreak = 0;
      if (this.autoHighFpsStreak >= 10 && elapsed - this.autoLastSwitchTime > 15.0) {
        this.autoHighFpsStreak = 0;
        const next: CathedralQualityTier | null =
          this.effectiveQuality === 'low' ? 'medium' : this.effectiveQuality === 'medium' ? 'high' : null;
        if (next) {
          this.autoLastSwitchTime = elapsed;
          this.applyTierPresetDefaults(next);
          this.applyGraphicsSettings();
          this.syncSettingsUIFromState();
        }
      }
    } else {
      this.autoLowFpsStreak = 0;
      this.autoHighFpsStreak = 0;
    }
  }

  private applyAllPreferencesToRuntime(): void {
    this.applyGraphicsSettings();
    this.audio.applySettings({
      muted: this.prefs.muted,
      masterVolume: this.prefs.masterVolume,
      musicVolume: this.prefs.musicVolume,
      sfxVolume: this.prefs.sfxVolume,
      ambientVolume: this.prefs.ambientVolume,
    });
    this.animator.speedMultiplier = this.prefs.animationPace === 'fast' ? 1.75 : 1.0;
    this.controls.dampingFactor = this.prefs.orbitFeel === 'snappy' ? 0.16 : 0.07;
    this.board.setBoardHintsVisible(this.prefs.boardHints);
    this.hudHintEl.classList.toggle('hidden', !this.prefs.boardHints);
    this.appEl.setAttribute('data-reduced-motion', String(this.prefs.reducedMotion));
    this.updateSoundButtonUI();
  }

  private updateSoundButtonUI(): void {
    const soundBtn = document.getElementById('btn-sound')!;
    const iconOn = document.getElementById('icon-sound-on')!;
    const iconOff = document.getElementById('icon-sound-off')!;
    const soundLabel = document.getElementById('sound-label')!;
    const isMuted = this.prefs.muted;
    soundBtn.classList.toggle('is-muted', isMuted);
    iconOn.classList.toggle('hidden', isMuted);
    iconOff.classList.toggle('hidden', !isMuted);
    soundLabel.textContent = isMuted ? 'Muted' : 'Audio';
  }

  private setSegmentedActive(groupId: string, attr: string, value: string): void {
    const group = document.getElementById(groupId);
    if (!group) return;
    group.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute(attr) === value);
    });
  }

  private setTimeSegmentedActive(groupId: string, timeSec: number, incSec: number): void {
    const group = document.getElementById(groupId);
    if (!group) return;
    group.querySelectorAll('.seg-btn').forEach((btn) => {
      const t = Number(btn.getAttribute('data-time') ?? 300);
      const inc = Number(btn.getAttribute('data-inc') ?? 0);
      btn.classList.toggle('active', t === timeSec && inc === incSec);
    });
  }

  private setSwitchState(btnId: string, active: boolean): void {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }

  private syncSettingsUIFromState(): void {
    this.setSegmentedActive('mode-select', 'data-mode', this.gameMode);
    this.setSegmentedActive('difficulty-select', 'data-diff', String(this.aiDifficulty));
    this.setSegmentedActive('side-select', 'data-side', this.humanColor);
    this.setTimeSegmentedActive('time-select', this.prefs.timeControlSec, this.prefs.timeIncrementSec);
    document.getElementById('ai-options')!.classList.toggle('hidden', this.gameMode !== 'ai');
    document.getElementById('side-options')!.classList.toggle('hidden', this.gameMode !== 'ai');

    this.setSegmentedActive('quality-select', 'data-quality', this.prefs.quality);
    this.setSegmentedActive('shadow-select', 'data-shadow', this.prefs.shadowQuality);
    this.setSegmentedActive('particle-select', 'data-particles', this.prefs.particleQuality);
    this.setSegmentedActive('res-select', 'data-res', String(this.prefs.renderScale));
    this.setSegmentedActive('camera-view-select', 'data-cam', String(this.cameraPresetIndex));
    this.setSegmentedActive('style-select', 'data-style', this.prefs.cinematicCam ? 'cinematic' : 'action');
    this.setSegmentedActive('pace-select', 'data-pace', this.prefs.animationPace);
    this.setSegmentedActive('orbit-feel-select', 'data-orbit', this.prefs.orbitFeel);

    const bloomPct = Math.round((this.prefs.bloomIntensity / 0.65) * 100);
    (document.getElementById('slider-bloom') as HTMLInputElement).value = String(bloomPct);
    document.getElementById('val-bloom')!.textContent = `${bloomPct}%`;

    const setAudioSlider = (sliderId: string, valId: string, v: number) => {
      const pct = Math.round(v * 100);
      (document.getElementById(sliderId) as HTMLInputElement).value = String(pct);
      document.getElementById(valId)!.textContent = `${pct}%`;
    };
    setAudioSlider('slider-master-vol', 'val-master-vol', this.prefs.masterVolume);
    setAudioSlider('slider-music-vol', 'val-music-vol', this.prefs.musicVolume);
    setAudioSlider('slider-sfx-vol', 'val-sfx-vol', this.prefs.sfxVolume);
    setAudioSlider('slider-ambient-vol', 'val-ambient-vol', this.prefs.ambientVolume);

    this.setSwitchState('toggle-perf-overlay', this.prefs.showPerfOverlay);
    this.setSwitchState('toggle-mute-audio', this.prefs.muted);
    this.setSwitchState('toggle-cinematic-hud', this.prefs.autoHideHud);
    this.setSwitchState('toggle-board-hints', this.prefs.boardHints);
    this.setSwitchState('toggle-reduced-motion', this.prefs.reducedMotion);
  }

  private setCinematicHudActive(active: boolean, caption?: string): void {
    if (caption) {
      this.cinematicCaptionEl.textContent = caption;
    }
    const show = active && this.prefs.autoHideHud;
    this.appEl.setAttribute('data-cinematic-hud', show ? 'true' : 'false');
  }

  private bindEvents(): void {
    const unlockAudioOnce = () => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
    window.addEventListener('keydown', unlockAudioOnce, { once: true });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.camera.fov = this.computeResponsiveFov();
      this.controls.maxDistance = this.computeResponsiveMaxDistance();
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
      if (dist > 6) return;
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

    // Top HUD buttons
    document.getElementById('btn-new-game')!.addEventListener('click', () => this.openNewMatchModal());
    document.getElementById('btn-play-again')!.addEventListener('click', () => {
      this.gameOverModalEl.classList.add('hidden');
      this.openNewMatchModal();
    });
    document.getElementById('btn-inspect-board')!.addEventListener('click', () => {
      this.gameOverModalEl.classList.add('hidden');
    });

    document.getElementById('btn-close-new-match')!.addEventListener('click', () => {
      this.newMatchModalEl.classList.add('hidden');
    });
    document.getElementById('btn-cancel-new-match')!.addEventListener('click', () => {
      this.newMatchModalEl.classList.add('hidden');
    });
    this.newMatchModalEl.addEventListener('click', (e) => {
      if (e.target === this.newMatchModalEl) {
        this.newMatchModalEl.classList.add('hidden');
      }
    });

    document.getElementById('btn-undo')!.addEventListener('click', () => this.undoMove());
    document.getElementById('btn-camera')!.addEventListener('click', () => this.cycleCameraView());
    document.getElementById('btn-sound')!.addEventListener('click', () => this.toggleMute());
    document.getElementById('btn-fullscreen')!.addEventListener('click', () => this.toggleFullscreen());

    document.getElementById('btn-settings')!.addEventListener('click', () => {
      this.syncSettingsUIFromState();
      this.settingsModalEl.classList.remove('hidden');
    });
    document.getElementById('btn-close-settings')!.addEventListener('click', () => {
      this.settingsModalEl.classList.add('hidden');
    });
    this.settingsModalEl.addEventListener('click', (e) => {
      if (e.target === this.settingsModalEl) {
        this.settingsModalEl.classList.add('hidden');
      }
    });

    // Wing collapse & mobile drawers
    document.getElementById('btn-toggle-history')!.addEventListener('click', (e) => {
      const panel = document.getElementById('panel-history')!;
      const collapsed = panel.classList.toggle('is-collapsed');
      (e.currentTarget as HTMLButtonElement).setAttribute('aria-expanded', String(!collapsed));
    });
    document.getElementById('btn-toggle-combat')!.addEventListener('click', (e) => {
      const section = document.getElementById('combat-section')!;
      const collapsed = section.classList.toggle('is-collapsed');
      (e.currentTarget as HTMLButtonElement).setAttribute('aria-expanded', String(!collapsed));
    });

    const ledgerWing = document.getElementById('panel-ledger')!;
    const chronicleWing = document.getElementById('panel-history')!;
    const btnLedgerDrawer = document.getElementById('btn-toggle-ledger-drawer')!;
    const btnChronicleDrawer = document.getElementById('btn-toggle-chronicle-drawer')!;

    btnLedgerDrawer.addEventListener('click', () => {
      const open = ledgerWing.classList.toggle('drawer-open');
      btnLedgerDrawer.classList.toggle('active', open);
      if (open) {
        chronicleWing.classList.remove('drawer-open');
        btnChronicleDrawer.classList.remove('active');
      }
    });
    btnChronicleDrawer.addEventListener('click', () => {
      const open = chronicleWing.classList.toggle('drawer-open');
      btnChronicleDrawer.classList.toggle('active', open);
      if (open) {
        ledgerWing.classList.remove('drawer-open');
        btnLedgerDrawer.classList.remove('active');
      }
    });

    // Settings Tabs
    const tabs = this.settingsModalEl.querySelectorAll('.tab-btn');
    const panels = this.settingsModalEl.querySelectorAll('.tab-panel');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-tab');
        tabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        panels.forEach((p) => {
          p.classList.toggle('active', p.getAttribute('data-panel') === target);
        });
      });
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

    // Match tab segmented buttons
    const bindSegmented = (id: string, onPick: (btn: HTMLElement) => void) => {
      const group = document.getElementById(id);
      if (!group) return;
      group.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          group.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          onPick(btn as HTMLElement);
        });
      });
    };

    bindSegmented('mode-select', (btn) => {
      const mode = btn.dataset.mode;
      document.getElementById('ai-options')!.classList.toggle('hidden', mode !== 'ai');
      document.getElementById('side-options')!.classList.toggle('hidden', mode !== 'ai');
    });
    bindSegmented('difficulty-select', () => {});
    bindSegmented('side-select', () => {});
    bindSegmented('time-select', () => {});

    document.getElementById('btn-apply-settings')!.addEventListener('click', () => {
      const mode = (document.querySelector('#mode-select .seg-btn.active')?.getAttribute('data-mode') || 'ai') as GameMode;
      const diff = Number(document.querySelector('#difficulty-select .seg-btn.active')?.getAttribute('data-diff') || 2) as 1 | 2 | 3;
      const side = (document.querySelector('#side-select .seg-btn.active')?.getAttribute('data-side') || 'w') as PieceColor;
      const activeTimeBtn = document.querySelector('#time-select .seg-btn.active');
      const timeRaw = Number(activeTimeBtn?.getAttribute('data-time') ?? 300);
      const incRaw = Number(activeTimeBtn?.getAttribute('data-inc') ?? 0);
      this.gameMode = mode;
      this.aiDifficulty = diff;
      this.humanColor = side;
      this.prefs.timeControlSec = Number.isFinite(timeRaw) && timeRaw >= 0 ? timeRaw : 300;
      this.prefs.timeIncrementSec = this.prefs.timeControlSec > 0 && Number.isFinite(incRaw) && incRaw >= 0 ? incRaw : 0;
      this.savePreferences();
      this.settingsModalEl.classList.add('hidden');
      this.resetMatch();
    });

    // New Match Setup Modal controls
    bindSegmented('nm-mode-select', (btn) => {
      const mode = btn.dataset.mode;
      document.getElementById('nm-ai-options')!.classList.toggle('hidden', mode !== 'ai');
      document.getElementById('nm-side-options')!.classList.toggle('hidden', mode !== 'ai');
    });
    bindSegmented('nm-difficulty-select', () => {});
    bindSegmented('nm-side-select', () => {});
    bindSegmented('nm-time-select', () => {});

    document.getElementById('btn-confirm-new-match')!.addEventListener('click', () => {
      const mode = (document.querySelector('#nm-mode-select .seg-btn.active')?.getAttribute('data-mode') || 'ai') as GameMode;
      const diff = Number(document.querySelector('#nm-difficulty-select .seg-btn.active')?.getAttribute('data-diff') || 2) as 1 | 2 | 3;
      const side = (document.querySelector('#nm-side-select .seg-btn.active')?.getAttribute('data-side') || 'w') as PieceColor;
      const activeTimeBtn = document.querySelector('#nm-time-select .seg-btn.active');
      const timeRaw = Number(activeTimeBtn?.getAttribute('data-time') ?? 300);
      const incRaw = Number(activeTimeBtn?.getAttribute('data-inc') ?? 0);
      this.gameMode = mode;
      this.aiDifficulty = diff;
      this.humanColor = side;
      this.prefs.timeControlSec = Number.isFinite(timeRaw) && timeRaw >= 0 ? timeRaw : 300;
      this.prefs.timeIncrementSec = this.prefs.timeControlSec > 0 && Number.isFinite(incRaw) && incRaw >= 0 ? incRaw : 0;
      this.savePreferences();
      this.newMatchModalEl.classList.add('hidden');
      this.resetMatch();
    });

    // Graphics tab live controls
    bindSegmented('quality-select', (btn) => {
      this.setGraphicsQuality((btn.dataset.quality || 'high') as GraphicsQuality);
    });
    bindSegmented('shadow-select', (btn) => {
      this.prefs.shadowQuality = (btn.dataset.shadow || 'high') as ShadowQuality;
      this.applyGraphicsSettings();
      this.savePreferences();
    });
    bindSegmented('particle-select', (btn) => {
      this.prefs.particleQuality = (btn.dataset.particles || 'high') as ParticleQuality;
      this.applyGraphicsSettings();
      this.savePreferences();
    });
    bindSegmented('res-select', (btn) => {
      this.prefs.renderScale = Number(btn.dataset.res || 1);
      this.applyGraphicsSettings();
      this.savePreferences();
    });

    const bloomSlider = document.getElementById('slider-bloom') as HTMLInputElement;
    bloomSlider.addEventListener('input', () => {
      const pct = Number(bloomSlider.value);
      this.prefs.bloomIntensity = (pct / 100) * 0.65;
      document.getElementById('val-bloom')!.textContent = `${pct}%`;
      this.applyGraphicsSettings();
      this.savePreferences();
    });

    document.getElementById('toggle-perf-overlay')!.addEventListener('click', () => {
      this.prefs.showPerfOverlay = !this.prefs.showPerfOverlay;
      this.setSwitchState('toggle-perf-overlay', this.prefs.showPerfOverlay);
      this.perfOverlayEl.classList.toggle('hidden', !this.prefs.showPerfOverlay);
      this.savePreferences();
    });

    // Audio tab live controls
    document.getElementById('toggle-mute-audio')!.addEventListener('click', () => this.toggleMute());

    const bindAudioSlider = (sliderId: string, valId: string, key: 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'ambientVolume') => {
      const el = document.getElementById(sliderId) as HTMLInputElement;
      el.addEventListener('input', () => {
        const pct = Number(el.value);
        this.prefs[key] = pct / 100;
        document.getElementById(valId)!.textContent = `${pct}%`;
        this.audio.applySettings({ [key]: this.prefs[key] });
        this.savePreferences();
      });
    };
    bindAudioSlider('slider-master-vol', 'val-master-vol', 'masterVolume');
    bindAudioSlider('slider-music-vol', 'val-music-vol', 'musicVolume');
    bindAudioSlider('slider-sfx-vol', 'val-sfx-vol', 'sfxVolume');
    bindAudioSlider('slider-ambient-vol', 'val-ambient-vol', 'ambientVolume');

    // Camera & Showcase tab live controls
    bindSegmented('camera-view-select', (btn) => {
      const idx = Number(btn.dataset.cam || 0);
      this.setCameraPreset(idx);
    });
    bindSegmented('style-select', (btn) => {
      this.prefs.cinematicCam = btn.dataset.style === 'cinematic';
      this.savePreferences();
    });
    bindSegmented('pace-select', (btn) => {
      this.prefs.animationPace = (btn.dataset.pace || 'cinematic') as AnimationPace;
      this.animator.speedMultiplier = this.prefs.animationPace === 'fast' ? 1.75 : 1.0;
      this.savePreferences();
    });
    bindSegmented('orbit-feel-select', (btn) => {
      this.prefs.orbitFeel = (btn.dataset.orbit || 'smooth') as OrbitFeel;
      this.controls.dampingFactor = this.prefs.orbitFeel === 'snappy' ? 0.16 : 0.07;
      this.savePreferences();
    });

    document.getElementById('toggle-cinematic-hud')!.addEventListener('click', () => {
      this.prefs.autoHideHud = !this.prefs.autoHideHud;
      this.setSwitchState('toggle-cinematic-hud', this.prefs.autoHideHud);
      this.savePreferences();
    });
    document.getElementById('toggle-board-hints')!.addEventListener('click', () => {
      this.prefs.boardHints = !this.prefs.boardHints;
      this.setSwitchState('toggle-board-hints', this.prefs.boardHints);
      this.board.setBoardHintsVisible(this.prefs.boardHints);
      this.hudHintEl.classList.toggle('hidden', !this.prefs.boardHints);
      this.savePreferences();
    });
    document.getElementById('toggle-reduced-motion')!.addEventListener('click', () => {
      this.prefs.reducedMotion = !this.prefs.reducedMotion;
      this.setSwitchState('toggle-reduced-motion', this.prefs.reducedMotion);
      this.appEl.setAttribute('data-reduced-motion', String(this.prefs.reducedMotion));
      this.savePreferences();
    });

    this.settingsModalEl.querySelectorAll('.showcase-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const piece = (btn as HTMLElement).dataset.attack as PieceType;
        this.settingsModalEl.classList.add('hidden');
        void this.previewAttack(piece);
      });
    });

    // Keyboard shortcuts (instantaneous response, zero animation delay)
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (!this.newMatchModalEl.classList.contains('hidden')) {
          this.newMatchModalEl.classList.add('hidden');
        } else if (!this.settingsModalEl.classList.contains('hidden')) {
          this.settingsModalEl.classList.add('hidden');
        } else if (!this.gameOverModalEl.classList.contains('hidden')) {
          this.gameOverModalEl.classList.add('hidden');
        }
        return;
      }
      if (!this.settingsModalEl.classList.contains('hidden') || !this.newMatchModalEl.classList.contains('hidden')) return;
      const k = e.key.toLowerCase();
      if (k === 'u') this.undoMove();
      else if (k === 'v') this.cycleCameraView();
      else if (k === 'm') this.toggleMute();
      else if (k === 'f') this.toggleFullscreen();
      else if (e.key === ',') {
        this.syncSettingsUIFromState();
        this.settingsModalEl.classList.remove('hidden');
      }
    });
  }

  private toggleMute(): void {
    this.prefs.muted = !this.prefs.muted;
    this.audio.applySettings({ muted: this.prefs.muted });
    this.updateSoundButtonUI();
    this.setSwitchState('toggle-mute-audio', this.prefs.muted);
    this.savePreferences();
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  private getCameraPresets(): CameraPreset[] {
    const isBlackHome = this.gameMode === 'ai' && this.humanColor === 'b';
    const zSign = isBlackHome ? -1 : 1;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const distScale = aspect < 0.85 ? THREE.MathUtils.clamp(0.84 / aspect, 1.0, 1.72) : 1.0;
    return [
      { pos: new THREE.Vector3(0, 10.6 * distScale, 10.8 * zSign * distScale), target: new THREE.Vector3(0, 0.4, 0) },
      { pos: new THREE.Vector3(7.4 * distScale, 8.8 * distScale, 8.8 * zSign * distScale), target: new THREE.Vector3(0, 0.4, 0) },
      { pos: new THREE.Vector3(0, 14.5 * distScale, 0.01 * zSign), target: new THREE.Vector3(0, 0, 0) },
      { pos: new THREE.Vector3(0, 10.6 * distScale, -10.8 * zSign * distScale), target: new THREE.Vector3(0, 0.4, 0) },
    ];
  }

  private setCameraPreset(index: number): void {
    const presets = this.getCameraPresets();
    this.cameraPresetIndex = ((index % presets.length) + presets.length) % presets.length;
    const p = presets[this.cameraPresetIndex];
    const dur = this.prefs.reducedMotion ? 0.05 : this.prefs.orbitFeel === 'snappy' ? 0.32 : 0.55;
    this.tweenCameraTo(p.pos, p.target, dur);
    this.setSegmentedActive('camera-view-select', 'data-cam', String(this.cameraPresetIndex));
  }

  private cycleCameraView(): void {
    this.setCameraPreset(this.cameraPresetIndex + 1);
  }

  private tweenCameraTo(toPos: THREE.Vector3, toTarget: THREE.Vector3, duration = 0.55): void {
    this.camTween = {
      active: true,
      fromPos: this.camera.position.clone(),
      toPos: toPos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: toTarget.clone(),
      progress: 0,
      duration: Math.max(0.05, duration),
    };
  }

  private isHumanTurn(): boolean {
    if (this.clockExpired || this.chess.isGameOver()) return false;
    if (this.gameMode === 'local') return true;
    return this.chess.turn() === this.humanColor;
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
      return this.board.squareFromHit(tileHits[0]);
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
      if (curMat.colorWrite === false) return;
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
      return this.board.squareFromHit(tileHits[0]);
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

  private computeCinematicCapturePose(
    fromSq: string,
    toSq: string,
    savedCamPos: THREE.Vector3,
    savedTarget: THREE.Vector3,
    pieceType: PieceType
  ): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const pFrom = squareToWorld(fromSq);
    const pTo = squareToWorld(toSq);
    const target = pFrom.clone().lerp(pTo, 0.5);
    target.y = pieceType === 'q' ? 1.18 : 0.95;

    const span = pFrom.distanceTo(pTo);
    const camDirXZ = savedCamPos.clone().sub(savedTarget);
    camDirXZ.y = 0;
    if (camDirXZ.lengthSq() < 0.01) camDirXZ.set(0, 0, 1);
    camDirXZ.normalize();

    const attackXZ = pTo.clone().sub(pFrom);
    attackXZ.y = 0;
    let viewDir = camDirXZ.clone();
    if (attackXZ.lengthSq() > 0.01) {
      attackXZ.normalize();
      const perp = new THREE.Vector3(-attackXZ.z, 0, attackXZ.x);
      if (perp.dot(camDirXZ) < 0) perp.negate();
      viewDir = perp.multiplyScalar(0.68).addScaledVector(camDirXZ, 0.32).normalize();
    }

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = Math.max(0.4, this.camera.aspect);
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);

    const pad = pieceType === 'q' || pieceType === 'b' ? 2.4 : 1.75;
    const needHalfW = Math.max(2.2, span * 0.5 + pad);
    const needHalfH = pieceType === 'q' ? 2.75 : 2.25;
    const distW = needHalfW / Math.max(0.2, Math.tan(hFov * 0.5));
    const distH = needHalfH / Math.max(0.2, Math.tan(vFov * 0.5));
    const zoomDist = THREE.MathUtils.clamp(Math.max(distW, distH) * 1.12, 6.2, 15.5);

    const pos = target.clone().addScaledVector(viewDir, zoomDist);
    pos.y = THREE.MathUtils.clamp(2.5 + zoomDist * 0.25, 3.2, 6.2);
    pos.x = THREE.MathUtils.clamp(pos.x, -15.2, 15.2);
    pos.z = THREE.MathUtils.clamp(pos.z, -16.2, 22.0);
    return { pos, target };
  }

  private async performMove(fromSq: string, toSq: string, promotion?: 'q' | 'r' | 'b' | 'n'): Promise<void> {
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    this.isAnimating = true;
    this.clearSelection();

    const prevClocks = { whiteMs: this.whiteTimeMs, blackMs: this.blackTimeMs };
    const move = this.chess.move({ from: fromSq, to: toSq, promotion });
    if (!move) {
      this.isAnimating = false;
      return;
    }
    this.clockSnapshots.push(prevClocks);
    if (this.prefs.timeControlSec > 0 && this.prefs.timeIncrementSec > 0) {
      const incMs = this.prefs.timeIncrementSec * 1000;
      if (move.color === 'w') this.whiteTimeMs += incMs;
      else this.blackTimeMs += incMs;
    }
    this.syncClockVisuals();

    const attacker = this.pieceRigs.get(fromSq);
    if (!attacker) {
      this.syncBoardFromChess();
      this.isAnimating = false;
      return;
    }

    let victimSq = toSq;
    if (move.flags.includes('e')) {
      const rank = move.color === 'w' ? parseInt(toSq[1], 10) - 1 : parseInt(toSq[1], 10) + 1;
      victimSq = `${toSq[0]}${rank}`;
    }
    const victim = move.captured ? this.pieceRigs.get(victimSq) : undefined;

    const savedCamPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();

    try {
      if (victim) {
        const pieceType = move.piece as PieceType;
        this.setCinematicHudActive(
          true,
          `${PIECE_NAMES[pieceType]} · ${ATTACK_TITLES[pieceType]}`
        );

        if (this.prefs.cinematicCam) {
          const pose = this.computeCinematicCapturePose(fromSq, toSq, savedCamPos, savedTarget, pieceType);
          this.controls.minDistance = 3.2;
          this.tweenCameraTo(pose.pos, pose.target, 0.38);
        }

        this.logCombat(
          `${move.color === 'w' ? 'Marble' : 'Obsidian'} ${PIECE_NAMES[pieceType]} unleashes ${ATTACK_TITLES[pieceType]}.`,
          true
        );

        this.pieceRigs.delete(fromSq);
        this.pieceRigs.delete(victimSq);

        // If Queen is casting telekinetic glowing cracks on an instanced victim, switch victim to unique mesh rendering
        if (pieceType === 'q' && victim.isInstanced) {
          setPieceInstancedMode(victim, false);
        }

        await this.animator.executeCapture(attacker, victim, fromSq, toSq, () => {
          this.piecesGroup.remove(victim.root);
          if (victim.color === 'w') this.capturedWhite.push(victim.type);
          else this.capturedBlack.push(victim.type);
        });

        if (this.prefs.cinematicCam) {
          this.controls.minDistance = 3.2;
          this.tweenCameraTo(savedCamPos, savedTarget, 0.48);
        }
      } else {
        this.pieceRigs.delete(fromSq);
        await this.animator.walkTo(attacker, squareToWorld(fromSq), squareToWorld(toSq), false);
        await this.animator.rotateTowards(attacker, attacker.color === 'w' ? Math.PI : 0, 0.16);
        this.logCombat(
          `${move.color === 'w' ? 'Marble' : 'Obsidian'} ${PIECE_NAMES[move.piece as PieceType]} moves ${fromSq} to ${toSq}.`,
          false
        );
      }

      if (move.flags.includes('k') || move.flags.includes('q')) {
        const rank = move.color === 'w' ? '1' : '8';
        const rookFrom = move.flags.includes('k') ? `h${rank}` : `a${rank}`;
        const rookTo = move.flags.includes('k') ? `f${rank}` : `d${rank}`;
        const rookRig = this.pieceRigs.get(rookFrom);
        if (rookRig) {
          this.pieceRigs.delete(rookFrom);
          await this.animator.walkTo(rookRig, squareToWorld(rookFrom), squareToWorld(rookTo), false);
          await this.animator.rotateTowards(rookRig, rookRig.color === 'w' ? Math.PI : 0, 0.15);
          rookRig.square = rookTo;
          rookRig.root.userData.square = rookTo;
          rookRig.root.visible = true;
          rookRig.body.visible = true;
          rookRig.animState = 'idle';
          this.pieceRigs.set(rookTo, rookRig);
        }
      }

      if (move.promotion) {
        this.piecesGroup.remove(attacker.root);
        const promoted = createWizardPiece(move.promotion as PieceType, move.color, toSq, this.mats, true);
        const pos = squareToWorld(toSq);
        promoted.root.position.copy(pos);
        promoted.root.userData.square = toSq;
        this.piecesGroup.add(promoted.root);
        this.pieceRigs.set(toSq, promoted);
        this.vfx.spawnShockwave(pos, 0xffd982, 2.2, 0.5);
        this.vfx.spawnSparks(pos.clone().setY(0.8), 0xffd982, 18, 3.2);
        this.logCombat(`Pawn ascends into ${PIECE_NAMES[move.promotion as PieceType]}.`, false);
      } else {
        attacker.square = toSq;
        attacker.root.userData.square = toSq;
        attacker.root.position.copy(squareToWorld(toSq));
        attacker.root.visible = true;
        attacker.body.visible = true;
        attacker.animState = 'idle';
        if (!this.piecesGroup.children.includes(attacker.root)) {
          this.piecesGroup.add(attacker.root);
        }
        this.pieceRigs.set(toSq, attacker);
      }
    } finally {
      this.controls.minDistance = 3.2;
      this.setCinematicHudActive(false);
      this.isAnimating = false;
      this.syncClockVisuals();
    }

    this.lastMoveSquares = [fromSq, toSq];
    this.refreshHighlights();
    this.updateHUD();

    if (this.chess.inCheck() && !this.chess.isCheckmate()) {
      this.audio.playCheck();
    }

    if (this.chess.isGameOver()) {
      void this.handleGameOver();
      return;
    }

    if (this.gameMode === 'ai' && this.chess.turn() !== this.humanColor) {
      this.scheduleAIMove();
    }
  }

  private scheduleAIMove(): void {
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
    }
    this.aiTimerId = window.setTimeout(() => {
      this.aiTimerId = null;
      if (this.clockExpired || this.chess.isGameOver() || this.isAnimating) return;
      const move = chooseBestMove(this.chess, this.aiDifficulty);
      if (move) {
        void this.performMove(move.from, move.to, move.promotion as 'q' | 'r' | 'b' | 'n' | undefined);
      }
    }, 340);
  }

  private undoMove(): void {
    if (this.isAnimating) return;
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    if (this.chess.history().length === 0) return;

    this.chess.undo();
    let restored = this.clockSnapshots.pop();
    if (this.gameMode === 'ai' && this.chess.turn() !== this.humanColor && this.chess.history().length > 0) {
      this.chess.undo();
      const earlier = this.clockSnapshots.pop();
      if (earlier) restored = earlier;
    }
    if (restored) {
      this.whiteTimeMs = restored.whiteMs;
      this.blackTimeMs = restored.blackMs;
    }
    this.clockExpired = false;
    this.gameOverModalEl.classList.add('hidden');

    this.lastMoveSquares = null;
    this.recomputeCapturedFromBoard();
    this.syncBoardFromChess();
    this.clearSelection();
    this.updateHUD();
    this.syncClockVisuals();
    this.logCombat('Turn rewound.', false);
  }

  private resetMatch(): void {
    if (this.isAnimating) return;
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    this.clearDragState();
    this.controls.enabled = true;
    this.chess.reset();
    this.resetClocks();
    this.lastMoveSquares = null;
    this.capturedWhite = [];
    this.capturedBlack = [];
    this.combatFeedEl.innerHTML = '';
    this.syncBoardFromChess();
    this.clearSelection();
    this.updateHUD();
    this.setCameraPreset(0);

    this.logCombat('New match begins. Select a marble piece to command.', false);

    if (this.gameMode === 'ai' && this.humanColor === 'b') {
      this.scheduleAIMove();
    }
  }

  private openNewMatchModal(): void {
    this.setSegmentedActive('nm-mode-select', 'data-mode', this.gameMode);
    this.setSegmentedActive('nm-difficulty-select', 'data-diff', String(this.aiDifficulty));
    this.setSegmentedActive('nm-side-select', 'data-side', this.humanColor);
    this.setTimeSegmentedActive('nm-time-select', this.prefs.timeControlSec, this.prefs.timeIncrementSec);
    document.getElementById('nm-ai-options')!.classList.toggle('hidden', this.gameMode !== 'ai');
    document.getElementById('nm-side-options')!.classList.toggle('hidden', this.gameMode !== 'ai');
    this.newMatchModalEl.classList.remove('hidden');
  }

  private resetClocks(): void {
    const initialMs = Math.max(0, this.prefs.timeControlSec) * 1000;
    this.whiteTimeMs = initialMs;
    this.blackTimeMs = initialMs;
    this.clockExpired = false;
    this.clockSnapshots = [];
    this.clockLastSyncTime = -1;
    this.syncClockVisuals();
  }

  private isClockRunning(): boolean {
    if (this.prefs.timeControlSec <= 0) return false;
    if (this.clockExpired || this.chess.isGameOver()) return false;
    if (this.isAnimating || document.hidden) return false;
    if (!this.settingsModalEl.classList.contains('hidden')) return false;
    if (!this.newMatchModalEl.classList.contains('hidden')) return false;
    if (!this.promoModalEl.classList.contains('hidden')) return false;
    if (!this.gameOverModalEl.classList.contains('hidden')) return false;
    return true;
  }

  private syncClockVisuals(): void {
    this.cathedral.setClockState({
      whiteMs: this.whiteTimeMs,
      blackMs: this.blackTimeMs,
      activeColor: this.chess.turn(),
      running: this.isClockRunning(),
      unlimited: this.prefs.timeControlSec <= 0,
    });
  }

  private handleClockTimeout(loser: PieceColor): void {
    if (this.clockExpired || this.chess.isGameOver()) return;
    this.clockExpired = true;
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    this.clearDragState();
    this.clearSelection();
    this.syncClockVisuals();

    const winner: PieceColor = loser === 'w' ? 'b' : 'w';
    const winnerName = winner === 'w' ? 'Marble (White)' : 'Obsidian (Black)';
    const loserName = loser === 'w' ? 'Marble (White)' : 'Obsidian (Black)';
    const titleEl = document.getElementById('gameover-title')!;
    const descEl = document.getElementById('gameover-desc')!;
    titleEl.textContent = 'Time Expired';
    descEl.textContent = `${loserName}'s brazier died out. ${winnerName} claims the match.`;
    this.logCombat(`${loserName} ran out of time. ${winnerName} claims victory.`, true);
    const humanWon = this.gameMode === 'local' || winner === this.humanColor;
    this.audio.playGameOver(humanWon);
    this.gameOverModalEl.classList.remove('hidden');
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
        const rig = createWizardPiece(cell.type as PieceType, cell.color as PieceColor, sq, this.mats, true);
        rig.root.position.copy(squareToWorld(sq));
        rig.root.userData.square = sq;
        this.piecesGroup.add(rig.root);
        this.pieceRigs.set(sq, rig);
      }
    }
  }

  private async handleGameOver(): Promise<void> {
    const titleEl = document.getElementById('gameover-title')!;
    const descEl = document.getElementById('gameover-desc')!;

    if (this.chess.isCheckmate()) {
      const loser: PieceColor = this.chess.turn();
      const winner: PieceColor = loser === 'w' ? 'b' : 'w';
      const defeatedKingSq = this.findKingSquare(loser);
      const defeatedKing = defeatedKingSq ? this.pieceRigs.get(defeatedKingSq) : undefined;

      if (defeatedKing && defeatedKingSq) {
        this.isAnimating = true;
        this.setCinematicHudActive(true, 'Checkmate — Monarch Fallen');
        if (this.prefs.cinematicCam && !this.prefs.reducedMotion) {
          const kPos = squareToWorld(defeatedKingSq);
          const dirToCam = this.camera.position.clone().sub(this.controls.target).normalize();
          const closePos = kPos.clone().addScaledVector(dirToCam, 6.4);
          closePos.y = Math.max(3.4, closePos.y * 0.72);
          this.tweenCameraTo(closePos, kPos.clone().setY(0.72), 0.45);
        }
        await this.animator.kingCheckmateDefeat(defeatedKing);
        await new Promise((r) => window.setTimeout(r, 380));
        this.setCinematicHudActive(false);
        this.isAnimating = false;
      }

      this.pieceRigs.forEach((rig) => {
        if (rig.color === winner) {
          rig.animState = 'victory';
        }
      });
      const winnerName = winner === 'w' ? 'Marble (White)' : 'Obsidian (Black)';
      titleEl.textContent = 'Checkmate';
      descEl.textContent = `${winnerName} shatters the opposing monarch and claims victory.`;
      const humanWon = this.gameMode === 'local' || winner === this.humanColor;
      this.audio.playGameOver(humanWon);
    } else {
      titleEl.textContent = 'Stalemate';
      descEl.textContent = 'The chamber settles into an arcane draw.';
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

  private renderCapturedTokens(pieces: PieceType[], colorClass: 'white-piece' | 'black-piece'): string {
    return pieces
      .map(
        (t) =>
          `<span class="captured-token ${colorClass}" title="${PIECE_NAMES[t]}"><svg viewBox="0 0 20 20" fill="none" aria-hidden="true">${PIECE_SILHOUETTE_PATHS[t]}</svg></span>`
      )
      .join('');
  }

  private updateHUD(): void {
    const turn = this.chess.turn();
    this.turnDotEl.classList.toggle('black', turn === 'b');
    const sideLabel = turn === 'w' ? 'Marble' : 'Obsidian';
    const isThinking = this.gameMode === 'ai' && turn !== this.humanColor && !this.chess.isGameOver();
    this.turnTextEl.textContent = isThinking ? `${sideLabel} Thinking…` : `${sideLabel} to Move`;

    const history = this.chess.history();
    const fullMoveNum = Math.floor(history.length / 2) + 1;
    this.turnCounterEl.textContent = `Turn ${fullMoveNum}`;
    this.checkBadgeEl.classList.toggle('hidden', !this.chess.inCheck());

    // Fallen material — collapse empty rows so zero dead space sits on screen
    const hasBlackFallen = this.capturedBlack.length > 0;
    const hasWhiteFallen = this.capturedWhite.length > 0;
    this.fallenSectionEl.classList.toggle('hidden', !hasBlackFallen && !hasWhiteFallen);
    this.fallenBlackGroupEl.classList.toggle('hidden', !hasBlackFallen);
    this.fallenWhiteGroupEl.classList.toggle('hidden', !hasWhiteFallen);

    if (hasBlackFallen) {
      this.capturedBlackEl.innerHTML = this.renderCapturedTokens(this.capturedBlack, 'black-piece');
    } else {
      this.capturedBlackEl.innerHTML = '';
    }
    if (hasWhiteFallen) {
      this.capturedWhiteEl.innerHTML = this.renderCapturedTokens(this.capturedWhite, 'white-piece');
    } else {
      this.capturedWhiteEl.innerHTML = '';
    }

    const whiteScore = this.capturedBlack.reduce((acc, t) => acc + PIECE_VALUES[t], 0);
    const blackScore = this.capturedWhite.reduce((acc, t) => acc + PIECE_VALUES[t], 0);
    const diff = whiteScore - blackScore;
    this.advWhiteEl.textContent = diff > 0 ? `+${diff}` : '';
    this.advBlackEl.textContent = diff < 0 ? `+${-diff}` : '';

    // Move Chronicle
    this.moveTotalEl.textContent = `${history.length} ${history.length === 1 ? 'ply' : 'plies'}`;
    if (history.length === 0) {
      this.movesListEl.innerHTML = '<div class="empty-chronicle">Awaiting opening move</div>';
    } else {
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
  }

  private animateLoop = (): void => {
    requestAnimationFrame(this.animateLoop);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    if (this.isClockRunning()) {
      const turn = this.chess.turn();
      const dtMs = dt * 1000;
      if (turn === 'w') {
        this.whiteTimeMs = Math.max(0, this.whiteTimeMs - dtMs);
        if (this.whiteTimeMs <= 0) this.handleClockTimeout('w');
      } else {
        this.blackTimeMs = Math.max(0, this.blackTimeMs - dtMs);
        if (this.blackTimeMs <= 0) this.handleClockTimeout('b');
      }
      if (elapsed - this.clockLastSyncTime >= 0.2) {
        this.clockLastSyncTime = elapsed;
        this.syncClockVisuals();
      }
    } else if (elapsed - this.clockLastSyncTime >= 0.4) {
      this.clockLastSyncTime = elapsed;
      this.syncClockVisuals();
    }

    this.board.update(elapsed);
    this.cathedral.update(elapsed, dt, this.camera.position);
    this.vfx.update(dt);
    this.updateIdleAnimations(elapsed);

    if (this.ghostRig && this.ghostRig.root.visible) {
      this.ghostRig.root.position.y = 0.08 + Math.sin(elapsed * 5.0) * 0.04;
    }

    this.piecesGroup.updateMatrixWorld(true);
    this.pieceInstances.syncFromGroup(this.piecesGroup);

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

    // Prevent camera from clipping through nave piers, sanctuary stairs, or vaulted ceiling
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -15.4, 15.4);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -16.6, 22.8);
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 1.15, 24.5);

    const renderFrame = () => {
      this.renderer.info.reset();
      if (this.useBloom) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };

    if (!this.prefs.reducedMotion && this.vfx.shakeIntensity > 0.001) {
      const s = this.vfx.shakeIntensity;
      this._shakeOffset.set(
        (Math.random() - 0.5) * s,
        (Math.random() - 0.5) * s * 0.7,
        (Math.random() - 0.5) * s
      );
      this.camera.position.add(this._shakeOffset);
      renderFrame();
      this.camera.position.sub(this._shakeOffset);
    } else {
      renderFrame();
    }

    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      const avgMs = this.fpsFrames > 0 ? ((this.fpsAccum / this.fpsFrames) * 1000).toFixed(1) : '0.0';
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      const stats = {
        fps: this.currentFps,
        frameMs: Number(avgMs),
        quality: this.prefs.quality,
        effectiveQuality: this.effectiveQuality,
        pieceCount: this.pieceRigs.size,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      };
      (window as unknown as { __WIZARD_CHESS_DEBUG__?: unknown }).__WIZARD_CHESS_DEBUG__ = stats;
      this.updateAutoQuality(this.currentFps, elapsed);

      // Only touch DOM if the optional Developer Performance Overlay is enabled
      if (this.prefs.showPerfOverlay) {
        this.perfFpsEl.textContent = String(stats.fps);
        this.perfMsEl.textContent = `${avgMs} ms`;
        this.perfCallsEl.textContent = String(stats.drawCalls);
        this.perfTrisEl.textContent = `${(stats.triangles / 1000).toFixed(1)}k`;
        this.perfMemEl.textContent = `${stats.geometries}g / ${stats.textures}t`;
      }
    }
  };

  private updateIdleAnimations(elapsed: number): void {
    this.pieceRigs.forEach((rig, sq) => {
      if (rig.animState === 'defeat') return;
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
      if (rig.crownRing) {
        rig.crownRing.rotation.y = elapsed * 1.25 + ph;
        rig.crownRing.rotation.z = Math.sin(elapsed * 0.9 + ph) * 0.14;
      }
      if (rig.crownOrb) {
        const kBase = rig.restPoses.get(rig.crownOrb);
        if (kBase) {
          rig.crownOrb.position.y = kBase.pos.y + Math.sin(elapsed * 2.2 + ph) * 0.022;
          rig.crownOrb.rotation.y = elapsed * 0.9 + ph;
        }
      }
    });
  }

  private async previewAttack(type: PieceType): Promise<void> {
    if (this.isAnimating) return;
    this.isAnimating = true;
    this.clearSelection();
    this.setCinematicHudActive(true, `${PIECE_NAMES[type]} · ${ATTACK_TITLES[type]}`);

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

    try {
      if (this.prefs.cinematicCam) {
        const pose = this.computeCinematicCapturePose(fromSq, toSq, savedCamPos, savedTarget, type);
        this.controls.minDistance = 3.2;
        this.tweenCameraTo(pose.pos, pose.target, 0.38);
      }

      this.logCombat(`Showcase: Marble ${PIECE_NAMES[type]} demonstrates ${ATTACK_TITLES[type]}.`, true);

      await this.animator.executeCapture(attacker, victim, fromSq, toSq, () => {
        showcaseGroup.remove(victim.root);
      });

      await new Promise((r) => window.setTimeout(r, 650));

      if (this.prefs.cinematicCam) {
        this.controls.minDistance = 3.2;
        this.tweenCameraTo(savedCamPos, savedTarget, 0.48);
      }
    } finally {
      this.controls.minDistance = 3.2;
      this.scene.remove(showcaseGroup);
      this.piecesGroup.visible = true;
      this.setCinematicHudActive(false);
      this.isAnimating = false;
      this.refreshHighlights();
    }
  }
}
