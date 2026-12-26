import { Online, type RoomState } from '../online';
import type { Setup as TableSetup } from '../ar/play';
import type { VoicePanel } from '../voice/panel';
import type { PuzzleController } from '../puzzles/controller';
import type { PuzzleTraining } from '../ar/puzzlePlay';
import { Chess, Move, Square } from 'chess.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { EngineStatus, StockfishEngineController } from './ai';
import { PieceAnimator } from './animations';
import { initialLevel, piecePixels } from './geometryLod';
import { pieceAssets } from './assetLoader';
import { WizardAudio } from './audio';
import { WizardBoard } from './board';
import type { CathedralQualityTier, ClockVisualState } from './cathedral';
import { distanceLimit, distanceScale, environmentId, framePreset, galleryAngle, interiorClearance, vaultLimit, prepareArena, rooms, type Arena, type Environment } from './environments/arena';
import { ArenaGpuTimer, EnvironmentBudget } from './environments/budget';
import { displayTime } from './environments/clocks';
import { ELO_DEFAULT, EloSliderInstance, clampElo, getEloRankInfo, mountEloSlider } from './elo';
import { createWizardMaterials, WizardMaterials } from './materials';
import { InkOutput, ManhwaFinish } from './manhwa';
import { InkPortraits } from './inkPortraits';
import { InkMotion } from './inkMotion';
import { InkScenes } from './inkScenes';
import { attacks, attackVariants } from './inkStrikes';
import { InkCapture } from './phantomCharge';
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
import { FantasySliderInstance, mountFantasySlider } from '../ui/fantasySlider';

// Three r174 funnels both touch and mouse rotation through this hook.
// Vertical inversion is shared by pointer and touch rotation.
class HallControls extends OrbitControls {
  invertVertical = false;

  _rotateUp(angle: number) {
    // @ts-expect-error The examples typings omit OrbitControls' input hooks.
    super._rotateUp(this.invertVertical ? -angle : angle);
  }
  private wheelRadius = 0;
  private wheelDirection = 0;

  cancelWheelZoom(): void {
    this.wheelRadius = 0;
  }

  _handleMouseWheel(event: { deltaY: number }): void {
    const direction = Math.sign(event.deltaY);
    if (!direction) return;
    const radius = this.getDistance();
    const base = this.wheelRadius && this.wheelDirection === direction ? this.wheelRadius : radius;
    // OrbitControls already normalized pixel, line, and page deltas.
    const delta = THREE.MathUtils.clamp(event.deltaY, -600, 600);
    const factor = Math.pow(0.95, -delta * 0.01 * this.zoomSpeed);
    // Bound pending travel to keep a burst responsive to a direction change.
    const desired = THREE.MathUtils.clamp(base * factor, radius / 1.45, radius * 1.45);
    this.wheelRadius = THREE.MathUtils.clamp(desired, this.minDistance, this.maxDistance);
    this.wheelDirection = direction;
  }

  advanceWheelZoom(seconds: number): void {
    if (!this.wheelRadius) return;
    const radius = this.getDistance();
    const goal = THREE.MathUtils.clamp(this.wheelRadius, this.minDistance, this.maxDistance);
    const next = THREE.MathUtils.damp(radius, goal, 16, seconds);
    const settled = Math.abs(goal - next) < 0.0005;
    this.object.position.sub(this.target).multiplyScalar((settled ? goal : next) / radius).add(this.target);
    if (settled) this.cancelWheelZoom();
  }

}

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type ParticleQuality = 'low' | 'medium' | 'high';
export type AnimationPace = 'cinematic' | 'fast';
export type OrbitFeel = 'smooth' | 'snappy';
export type EndingCinematicMode = 'full' | 'short' | 'off';

type GraphicsOverride = 'shadowQuality' | 'particleQuality' | 'renderScale' | 'bloomIntensity';
type Promotion = 'q' | 'r' | 'b' | 'n';
type MoveIntent = { from: string; to: string; promotion?: Promotion };

interface PersistedPreferences {
  visualStyle: 'classic' | 'manhwa';
  environment: Environment;
  autoOverrides?: GraphicsOverride[];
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
  endingCinematic: EndingCinematicMode;
  animationPace: AnimationPace;
  invertVertical: boolean;
  orbitFeel: OrbitFeel;
  autoHideHud: boolean;
  boardHints: boolean;
  premove: boolean;
  voiceConfirm: boolean;
  voiceWake: boolean;
  reducedMotion: boolean;
  timeControlSec: number;
  timeIncrementSec: number;
  aiElo: number;
}

interface MatchEndingDetails {
  outcome: 'victory' | 'defeat' | 'draw';
  winner: PieceColor | null;
  loser: PieceColor | null;
  kind: 'checkmate' | 'timeout' | 'draw' | 'resign';
  title: string;
  kicker: string;
  reason: string;
}

const PREFS_STORAGE_KEY = 'wizards_chess_prefs_v3';

const DEFAULT_GRAPHICS: Pick<
  PersistedPreferences,
  'visualStyle' | 'quality' | 'shadowQuality' | 'particleQuality' | 'renderScale' | 'bloomIntensity' | 'showPerfOverlay'
> = {
  visualStyle: 'classic',
  quality: 'auto',
  shadowQuality: 'high',
  particleQuality: 'high',
  renderScale: 1,
  bloomIntensity: 0.36,
  showPerfOverlay: false,
};

const DEFAULT_AUDIO: Pick<
  PersistedPreferences,
  'muted' | 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'ambientVolume'
> = {
  muted: false,
  masterVolume: 0.85,
  musicVolume: 0.4,
  sfxVolume: 0.9,
  ambientVolume: 0.45,
};

const PIECE_SILHOUETTE_PATHS: Record<PieceType, string> = {
  k: '<path d="M5 17h10M6.5 14.5l1-6.5 2.5 2 2.5-5 2.5 5 2.5-2 1 6.5H6.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="3.2" r="1.1" fill="currentColor"/>',
  q: '<path d="M5 17h10M6 14.5l-1.2-6 3.2 2.6L10 5.5l2 5.6 3.2-2.6-1.2 6H6Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  r: '<path d="M5.5 17h9M6.5 14.5V8H5V5h2.5v1.6h1.7V5h1.6v1.6h1.7V5H15v3h-1.5v6.5h-7Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>',
  b: '<path d="M6 17h8M7.5 14.5c-.3-3 1-6.5 2.5-8.8 1.5 2.3 2.8 5.8 2.5 8.8h-5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="3.8" r="1" fill="currentColor"/>',
  n: '<path d="M6 17h8M7 14.5c0-2.6 1.2-4.2 2.4-5.5L7 8l1.4-3L12 4l2 1.8c1.3 1.8 1.6 4.7 1 8.7H7Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  p: '<path d="M6 17h8M7.5 14.5c.3-2.5 1-4.5 2.5-5.5 1.5 1 2.2 3 2.5 5.5h-5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="6.2" r="2.1" stroke="currentColor" stroke-width="1.4"/>',
};

// Only reduce the glow pyramid. The scene and output retain the requested resolution.
class ScaledBloomPass extends UnrealBloomPass {
  override setSize(width: number, height: number): void {
    // Keep native bloom through 1080p. Limit bandwidth on high-DPI screens.
    const factor = Math.min(1, Math.sqrt((1920 * 1080) / (width * height)));
    super.setSize(Math.max(1, Math.round(width * factor)), Math.max(1, Math.round(height * factor)));
  }
}

export class WizardChessGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly output = new InkOutput();
  private useComposer = false;
  private readonly bloomPass: UnrealBloomPass;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: HallControls;
  private moonLight!: THREE.DirectionalLight;

  private readonly mats: WizardMaterials;
  private finish?: ManhwaFinish;
  private portraits?: InkPortraits;
  private charge?: InkCapture;
  private inkMotion?: InkMotion;
  private inkScenes?: InkScenes;
  private composition = 0;
  private showcaseVariant = 0;
  private readonly lastStyleByPiece = new Map<PieceType, number>();
  private readonly board: WizardBoard;
  private cathedral?: Arena;
  private arenaRequest = 0;
  private pendingTier?: CathedralQualityTier;
  private noticeTimer = 0;
  private hemi = new THREE.HemisphereLight(0x7ca2dc, 0x261d17, 0.56);
  private warmRim = new THREE.DirectionalLight(0xffb86c, 0.96);
  private coolRim = new THREE.DirectionalLight(0x6d9ef0, 0.72);
  private loadingEl = document.getElementById('arena-loading')!;
  private clockLabels = [document.getElementById('time-white')!, document.getElementById('time-black')!];
  private readonly vfx: WizardVFX;
  private readonly audio: WizardAudio;
  private voice?: VoicePanel;
  private puzzles?: PuzzleController;
  private puzzleSnapshot?: {
    fen: string;
    history: string[];
    humanColor: PieceColor;
    gameMode: GameMode;
    matchStarted: boolean;
    visualStyle: 'classic' | 'manhwa';
    reducedMotion: boolean;
    environment: Environment;
    whiteTimeMs: number;
    blackTimeMs: number;
    clockOwner: PieceColor | null;
  };
  private viewLocked = false;

  private lockView(lock: boolean): void {
    if (lock === this.viewLocked || (lock && (!this.matchStarted || this.mainMenuOpen ||
        this.reviewActive || this.isAnimating || this.isEndingCinematic || this.matchEnded ||
        this.isDraggingPiece || this.pendingPromotion))) return;
    this.viewLocked = lock;
    this.appEl.toggleAttribute('data-locked', lock);
    this.controls.cancelWheelZoom();
    this.camTween = null;
    this.controls.enabled = !lock && !this.mainMenuOpen && !this.dragOriginSquare && !this.animator.capturing;
    const button = document.getElementById('btn-lock')!;
    button.setAttribute('aria-pressed', String(lock));
    button.title = lock ? 'Restore HUD and unlock camera (L)' : 'Lock camera and hide HUD (L)';
    button.setAttribute('aria-label', button.title);
  }
  private voiceMatch = 0;
  private voiceRevision = 0;
  private readonly animator: PieceAnimator;
  private readonly engine: StockfishEngineController;

  private chess = new Chess();
  private pieceRigs = new Map<string, PieceRig>();
  private piecesGroup = new THREE.Group();
  private readonly pieceInstances = new PieceInstancePool();

  private selectedSquare: string | null = null;
  private legalMovesForSelected: Move[] = [];
  private isAnimating = false;
  private showcaseSide: PieceColor = 'w';
  private aiTimerId: number | null = null;
  private aiGeneration = 0;
  private lastMoveSquares: [string, string] | null = null;

  private gameMode: GameMode = 'ai';
  private humanColor: PieceColor = 'w';
  private cameraPresetIndex = 0;
  private previousDistance = 0;
  private appliedGalleryAngle = 0;
  private orbitLift = 0;
  private boardFov = 44;

  // Match lifecycle & menus
  private mainMenuOpen = true;
  private arenaFrame = 0;
  private arActive = false;
  private arOpening = false;
  private queuedView?: string;
  private readonly viewingMode = document.getElementById('viewing-mode') as HTMLSelectElement;
  private readonly viewingModeTrigger = document.getElementById('viewing-mode-trigger') as HTMLButtonElement;
  private readonly viewingModeMenu = document.getElementById('viewing-mode-menu') as HTMLElement;
  private readonly viewingModeLabel = document.getElementById('viewing-mode-label') as HTMLElement;
  private showcaseSandbox: {
    type: PieceType;
    color: PieceColor;
    variant?: number;
    from: string;
    targets: Map<string, PieceRig>;
    group: THREE.Group;
    attacker: PieceRig;
    menuWasOpen: boolean;
    resumeAI: boolean;
  } | null = null;
  private matchStarted = false;
  private matchEnded = false;
  private matchStartTimeMs = performance.now();
  private matchDurationSec = 0;
  private isEndingCinematic = false;
  private endingSkipped = false;
  private lastEndingDetails: MatchEndingDetails | null = null;

  // Read-only battle review state
  private reviewActive = false;
  private reviewSans: string[] = [];
  private reviewPly = 0;

  private prefs: PersistedPreferences = {
    ...DEFAULT_GRAPHICS,
    ...DEFAULT_AUDIO,
    environment: 'B',
    cinematicCam: true,
    endingCinematic: 'full',
    animationPace: 'cinematic',
    invertVertical: false,
    orbitFeel: 'smooth',
    autoHideHud: true,
    boardHints: true,
    premove: false,
    voiceConfirm: false,
    voiceWake: false,
    reducedMotion: false,
    timeControlSec: 300,
    timeIncrementSec: 0,
    aiElo: ELO_DEFAULT,
  };

  private whiteTimeMs = 300_000;
  private blackTimeMs = 300_000;
  // Only the previously active side owns the interval since this monotonic sample.
  private clockOwner: PieceColor | null = null;
  private clockSampleMs = 0;
  private clockExpired = false;
  private clockSnapshots: Array<{ whiteMs: number; blackMs: number }> = [];
  private shownWhite = -1;
  private shownBlack = -1;
  private shownOwner: PieceColor | null = null;

  private useBloom = true;
  private effectiveQuality: CathedralQualityTier = 'high';
  private autoLowFpsStreak = 0;
  private autoHighFpsStreak = 0;
  private autoLastSwitchTime = 0;
  private envTexture: THREE.Texture | null = null;
  private fpsAccum = 0;
  private frameIntervals: number[] = [];
  private skipFrameSample = true;
  private currentFps = 60;
  private shadowDirty = true;
  private readonly environmentBudget = new EnvironmentBudget();
  private arenaTimer: ArenaGpuTimer;
  private modalThrottleCounter = 0;
  private contextLost = false;
  private isDiscreteGpu = false;
  private pendingAutoTier?: CathedralQualityTier;
  private readonly isCoarseTouch =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 1);
  private readonly isMobileOrLowCore =
    typeof navigator !== 'undefined' &&
    (/mobi|android|iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)) ||
      (navigator.hardwareConcurrency || 0) > 0 && navigator.hardwareConcurrency <= 4);

  private pendingPromotion: (MoveIntent & { premove?: boolean }) | null = null;
  private premove?: MoveIntent;
  private animationSide?: PieceColor;
  private pointerDownPos = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Clock();
  private readonly _shakeOffset = new THREE.Vector3();

  // Drag-and-drop with ghost shadow piece preview
  private dragOriginSquare: string | null = null;
  private isDraggingPiece = false;
  private heldPointer: number | null = null;
  private heldAt = 0;
  private restoreCaptureCamera?: () => void;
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

  // Custom fantasy sliders
  private nmEloSlider!: EloSliderInstance;
  private returnFocus: HTMLElement | null = null;
  private settingsEloSlider!: EloSliderInstance;
  private bloomSlider!: FantasySliderInstance;
  private masterVolSlider!: FantasySliderInstance;
  private musicVolSlider!: FantasySliderInstance;
  private sfxVolSlider!: FantasySliderInstance;
  private ambientVolSlider!: FantasySliderInstance;

  // Camera transition state
  private camTween: {
    active: boolean;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    progress: number;
    duration: number;
    fromFov: number;
    toFov: number;
    orbit?: { from: THREE.Spherical; to: THREE.Spherical };
  } | null = null;

  // DOM refs
  private appEl = document.getElementById('app')!;
  private mainMenuEl = document.getElementById('main-menu')!;
  private btnContinueEl = document.getElementById('btn-menu-continue')!;
  private menuContinueMetaEl = document.getElementById('menu-continue-meta')!;
  private turnDotEl = document.getElementById('turn-dot')!;
  private turnTextEl = document.getElementById('turn-text')!;
  private turnCounterEl = document.getElementById('turn-counter')!;
  private checkBadgeEl = document.getElementById('check-badge')!;
  private aiStatusPillEl = document.getElementById('ai-status-pill')!;
  private aiStatusTextEl = document.getElementById('ai-status-text')!;
  private fallenSectionEl = document.getElementById('fallen-section')!;
  private fallenBlackGroupEl = document.getElementById('fallen-black-group')!;
  private fallenWhiteGroupEl = document.getElementById('fallen-white-group')!;
  private capturedWhiteEl = document.getElementById('captured-white')!;
  private capturedBlackEl = document.getElementById('captured-black')!;
  private advWhiteEl = document.getElementById('adv-white')!;
  private advBlackEl = document.getElementById('adv-black')!;
  private movesListEl = document.getElementById('moves-list')!;
  private moveTotalEl = document.getElementById('move-total')!;
  private reviewControlsEl = document.getElementById('review-controls')!;
  private reviewPlyLabelEl = document.getElementById('review-ply-label')!;
  private promoModalEl = document.getElementById('promotion-modal')!;
  private settingsModalEl = document.getElementById('settings-modal')!;
  private newMatchModalEl = document.getElementById('new-match-modal')!;
  private creditsModalEl = document.getElementById('credits-modal')!;
  private gameOverModalEl = document.getElementById('gameover-modal')!;
  private gameOverCardEl = document.getElementById('gameover-card')!;
  private matchConfirmBoxEl = document.getElementById('match-confirm-box')!;
  private skipCinematicBtnEl = document.getElementById('btn-skip-cinematic')!;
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
    this.canvas.style.touchAction = 'none';
    this.loadPreferences();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.arenaTimer = new ArenaGpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070a12);
    this.scene.fog = new THREE.FogExp2(0x090d17, 0.0155);

    this.camera = new THREE.PerspectiveCamera(this.computeResponsiveFov(), window.innerWidth / window.innerHeight, 0.1, 100);
    const initialPreset = this.getCameraPresets()[0];
    this.camera.position.copy(initialPreset.pos);

    this.controls = new HallControls(this.camera, this.canvas);
    this.controls.invertVertical = this.prefs.invertVertical === true;
    this.canvas.addEventListener('pointerdown', () => this.controls.cancelWheelZoom(), true);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 3.2;
    this.configureCamera();
    this.controls.target.set(0, 0.4, 0);
    this.controls.addEventListener('start', () => {
      if (this.camTween) {
        if (this.camTween.active && this.camTween.orbit) {
          this.orbitLift = Math.max(0, this.controls.target.y - this.camTween.toTarget.y);
        }
        this.camTween.active = false;
      }
    });

    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase() : '';
      this.isDiscreteGpu = /nvidia|radeon|rx |rtx|gtx|geforce/.test(rendererStr);
    } catch {
      this.isDiscreteGpu = false;
    }

    const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: this.isDiscreteGpu ? 2 : 0,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new ScaledBloomPass(
      new THREE.Vector2(1, 1),
      this.prefs.bloomIntensity,
      0.36,
      1.06
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.output);

    this.setupLighting();

    this.mats = createWizardMaterials();
    this.board = new WizardBoard(this.mats);
    this.vfx = new WizardVFX(this.mats);
    this.audio = new WizardAudio();
    this.animator = new PieceAnimator(this.vfx, this.audio);
    this.engine = new StockfishEngineController((status, msg) => this.handleEngineStatus(status, msg));

    this.scene.add(this.board.group);
    this.scene.add(this.piecesGroup);
    this.scene.add(this.pieceInstances.group);
    this.scene.add(this.ghostGroup);
    this.scene.add(this.vfx.group);

    this.initCustomSliders();
    this.bindEvents();
    if (this.prefs.quality === 'auto') {
      this.applyTierPresetDefaults(this.detectHardwareTier());
    } else {
      this.effectiveQuality = this.prefs.quality;
    }
    this.applyAllPreferencesToRuntime();
    this.resetClocks();
    this.syncSettingsUIFromState();
    this.updateHUD();
    this.openMainMenu(false);
    void this.initAssetsAndStart().then(()=>this.online.init());
    this.animateLoop();
  }

  private handleEngineStatus(status: EngineStatus, message?: string): void {
    const show =
      this.gameMode === 'ai' &&
      !this.mainMenuOpen &&
      !this.matchEnded &&
      (status === 'loading' || status === 'thinking' || status === 'error');
    this.aiStatusPillEl.classList.toggle('hidden', !show);
    document.getElementById('ai-retry')!.hidden = status !== 'error';
    if (status === 'loading') {
      this.aiStatusTextEl.textContent = message || 'Summoning Stockfish…';
    } else if (status === 'thinking') {
      const info = getEloRankInfo(this.prefs.aiElo);
      this.aiStatusTextEl.textContent = `Adversary is thinking… (${info.name} · ${this.prefs.aiElo})`;
    } else if (status === 'error') {
      this.aiStatusTextEl.textContent = message || 'Engine fallback active';
    }
  }

  private updateDraftStrength(elo: number): void {
    document.querySelectorAll<HTMLButtonElement>('#nm-elo-presets button').forEach((btn) => {
      const selected = Number(btn.dataset.elo) === elo;
      btn.classList.toggle('active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
  }

  private initCustomSliders(): void {
    this.nmEloSlider = mountEloSlider(
      document.getElementById('nm-elo-slider-mount')!, this.prefs.aiElo,
      (elo) => this.updateDraftStrength(elo)
    );
    this.settingsEloSlider = mountEloSlider(
      document.getElementById('settings-elo-slider-mount')!, this.prefs.aiElo,
      (elo) => {
        this.prefs.aiElo = clampElo(elo);
        this.savePreferences();
      }
    );
    document.querySelectorAll<HTMLButtonElement>('#nm-elo-presets button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const elo = Number(btn.dataset.elo);
        this.nmEloSlider.setValue(elo, false);
        this.updateDraftStrength(elo);
      });
    });

    this.bloomSlider = mountFantasySlider(document.getElementById('slider-bloom-mount')!, {
      label: 'Bloom Intensity',
      min: 0,
      max: 100,
      initial: Math.round((this.prefs.bloomIntensity / 0.65) * 100),
      onChange: (pct) => {
        this.markGraphicsOverride('bloomIntensity');
        this.prefs.bloomIntensity = (pct / 100) * 0.65;
        this.applyGraphicsSettings();
        this.savePreferences();
      },
    });

    const makeAudioSlider = (
      id: string,
      label: string,
      key: 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'ambientVolume'
    ) =>
      mountFantasySlider(document.getElementById(id)!, {
        label,
        min: 0,
        max: 100,
        initial: Math.round(this.prefs[key] * 100),
        onChange: (pct) => {
          this.prefs[key] = pct / 100;
          this.audio.applySettings({ [key]: this.prefs[key] });
          this.savePreferences();
        },
      });

    this.masterVolSlider = makeAudioSlider('slider-master-mount', 'Master Volume', 'masterVolume');
    this.musicVolSlider = makeAudioSlider('slider-music-mount', 'Music Volume', 'musicVolume');
    this.sfxVolSlider = makeAudioSlider('slider-sfx-mount', 'Combat & UI Sound Effects', 'sfxVolume');
    this.ambientVolSlider = makeAudioSlider('slider-ambient-mount', 'Ambient Chamber Sound', 'ambientVolume');
  }

  private computeResponsiveFov(): number {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return aspect < 1 ? THREE.MathUtils.clamp(44 / Math.pow(aspect, 0.66), 44, 78) : 44;
  }

  private loadPreferences(): void {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY) || localStorage.getItem('wizards_chess_prefs_v2');
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedPreferences>;
      this.prefs = { ...this.prefs, ...parsed };
      this.prefs.visualStyle = parsed.visualStyle === 'manhwa' ? 'manhwa' : 'classic';
      this.prefs.premove = parsed.premove === true;
      this.prefs.environment = environmentId(this.prefs.environment);
      this.prefs.aiElo = clampElo(this.prefs.aiElo ?? ELO_DEFAULT);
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

  private assetsReady = false;
  private warmedVariant = '';

  private warmArchitecture(): Promise<void> | void {
    if (!this.cathedral || !this.assetsReady || this.contextLost) return;
    const gl = this.renderer.getContext();
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    if (!parallel) return;
    const key = [this.prefs.visualStyle, this.effectiveQuality, this.useBloom, this.renderer.shadowMap.enabled].join('/');
    if (key === this.warmedVariant) return;
    // Include off-camera cathedral architecture, board, instanced pieces, and pooled VFX.
    // Reference existing meshes without reparenting or adding any lights twice.
    const batch = new THREE.Group();
    const collect = (root: THREE.Object3D, includeHidden: boolean) => {
      const fn = (object: THREE.Object3D) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite || object instanceof THREE.Points) batch.children.push(object);
      };
      if (includeHidden) root.traverse(fn);
      else root.traverseVisible(fn);
    };
    collect(this.cathedral.group, false);
    collect(this.board.group, false);
    collect(this.pieceInstances.group, false);
    collect(this.vfx.group, true);
    const previous = this.renderer.getRenderTarget();
    try {
      if (this.useComposer) this.renderer.setRenderTarget(this.composer.readBuffer);
      this.warmedVariant = key;
      // Three r174 compileAsync polls disposed material properties if a hall
      // is replaced during compilation. Poll live WebGL handles instead.
      this.renderer.compile(batch, this.camera, this.scene);
      const arena = this.cathedral;
      const info = this.renderer.info;
      const pending = new Set(info.programs);
      return new Promise<void>(resolve => {
        const poll = () => {
          if (this.contextLost || gl.isContextLost() || this.renderer.info !== info ||
              this.cathedral !== arena || this.warmedVariant !== key) return resolve();
          for (const shader of pending) {
            if (!shader.program || gl.getProgramParameter(shader.program, parallel.COMPLETION_STATUS_KHR)) {
              pending.delete(shader);
            }
          }
          if (pending.size) window.setTimeout(poll, 10);
          else resolve();
        };
        poll();
      });
    } catch (error) {
      console.warn('Unable to start shader warm-up', error);
    } finally {
      this.renderer.setRenderTarget(previous);
    }
  }

  private showLoading(id: Environment) {
    this.appEl.inert = true;
    this.loadingEl.textContent = rooms[id].name;
    this.loadingEl.classList.remove('hidden');
  }

  private async revealArena() {
    // First render and GPU uploads happen behind the veil, before starting either clock.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    this.loadingEl.classList.add('hidden');
    this.appEl.inert = false;
    this.skipFrameSample = true;
  }

  private async initAssetsAndStart(): Promise<void> {
    this.showLoading(this.prefs.environment);
    await Promise.all([pieceAssets.preloadAll(initialLevel(this.effectiveQuality)), this.installArena(this.prefs.environment)]);
    this.board.setCathedralEnvironmentActive(true);
    this.pieceInstances.initFromAssets(this.renderer.extensions.has('WEBGL_multi_draw'));
    this.assetsReady = true;
    this.applyVisualStyle();
    this.syncBoardFromChess();
    this.refreshHighlights();
    this.syncClockVisuals();
    await this.warmArchitecture();
    await this.revealArena();
  }

  private async installArena(id: Environment, changingTier = false) {
    const serial = ++this.arenaRequest;
    const tier = this.effectiveQuality;
    this.pendingTier = changingTier ? tier : undefined;
    const load = (key: Environment) => prepareArena(key, tier, this.renderer.capabilities.getMaxAnisotropy(), this.renderer.extensions.has('WEBGL_multi_draw'));
    let next: Arena;
    try {
      next = await load(id);
    } catch (error) {
      if (serial !== this.arenaRequest) return;
      this.pendingTier = undefined;
      console.warn('Could not prepare ' + rooms[id].name, error);
      const notice = document.getElementById('arena-notice')!;
      notice.textContent = changingTier ? 'Detail change failed. Keeping the current hall.' :
        rooms[id].name + ' unavailable. Using the Legacy Cathedral.';
      notice.classList.remove('hidden');
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = window.setTimeout(() => notice.classList.add('hidden'), 6500);
      if (changingTier) return;
      this.showLoading('legacy');
      next = await load('legacy');
    }
    if (serial !== this.arenaRequest) {
      next.dispose();
      return;
    }

    this.pendingTier = undefined;
    const previous = this.cathedral;
    this.cathedral = next;
    this.resetArenaSamples();
    next.setParticles?.(this.prefs.particleQuality);
    this.scene.add(next.group);
    this.board.setCornerBraziersReplaced(next.hasBraziers);
    this.appEl.dataset.environment = next.id;
    this.applyVisualStyle();
    this.configureCamera();
    this.syncClockVisuals();
    this.shadowDirty = true;
    this.warmedVariant = '';
    if (previous) {
      this.scene.remove(previous.group);
      previous.dispose();
    }
    await this.warmArchitecture();
  }

  private syncViewingMode() {
    this.viewingMode.value = this.prefs.visualStyle;
    const text = this.viewingMode.selectedOptions[0]?.text ?? 'Classic';
    this.viewingModeLabel.textContent = text;
    this.viewingModeMenu.querySelectorAll<HTMLElement>('[role="option"]').forEach((opt) => {
      const selected = opt.dataset.value === this.prefs.visualStyle;
      opt.classList.toggle('is-selected', selected);
      opt.setAttribute('aria-selected', String(selected));
    });
  }

  private setViewingModeMenuOpen(open: boolean) {
    this.viewingModeMenu.classList.toggle('hidden', !open);
    this.viewingModeTrigger.setAttribute('aria-expanded', String(open));
  }

  private selectStyle(next: 'classic' | 'manhwa') {
    if (next === this.prefs.visualStyle) return;
    this.prefs.visualStyle = next;
    this.applyVisualStyle();
    this.setGroupActive('visual-style', 'data-look', next);
    void this.warmArchitecture();
    this.savePreferences();
  }

  private applyVisualStyle() {
    this.syncViewingMode();
    this.finish?.restore();
    this.finish = undefined;
    const arena = this.cathedral;
    if (!arena) return;
    this.applyAtmosphere(arena.id);
    if (this.prefs.visualStyle === 'manhwa' && this.assetsReady) {
      this.finish = new ManhwaFinish(this.mats, arena);
      if (arena.id === 'A') {
        this.scene.fog = new THREE.FogExp2(0x351d38, 0.014);
        this.hemi.groundColor.set(0x542247);
        this.moonLight.color.set(0xc6ceff);
        this.moonLight.intensity = 2.12;
        this.warmRim.color.set(0xffa05c);
        this.coolRim.intensity = 0.48;
      } else if (arena.id === 'B') {
        this.scene.fog = new THREE.FogExp2(0x0c1a3a, 0.013);
        this.hemi.groundColor.set(0x162d57);
        this.moonLight.color.set(0x9be2ff);
        this.moonLight.intensity = 2.08;
        this.warmRim.color.set(0xe9c46a);
        this.coolRim.intensity = 0.62;
      } else if (arena.id === 'C') {
        this.scene.fog = new THREE.FogExp2(0x1b1029, 0.0135);
        this.hemi.groundColor.set(0x3d1c33);
        this.moonLight.color.set(0xd7b8ff);
        this.moonLight.intensity = 1.98;
        this.warmRim.color.set(0xff9b4d);
        this.coolRim.intensity = 0.44;
      } else {
        this.scene.fog = new THREE.FogExp2(0x121526, 0.0135);
        this.hemi.groundColor.set(0x2d2438);
        this.moonLight.color.set(0xbfd4ff);
        this.moonLight.intensity = 1.88;
        this.warmRim.color.set(0xffab62);
        this.coolRim.intensity = 0.52;
      }
    }
    if (this.finish) {
      this.portraits ??= new InkPortraits(this.renderer);
      this.inkMotion ??= new InkMotion(this.canvas, this.portraits);
      this.inkScenes ??= new InkScenes(this.canvas, this.portraits);
    } else if (this.portraits) {
      this.inkMotion?.cancel();
      this.inkMotion = undefined;
      this.inkScenes?.cancel();
      this.inkScenes = undefined;
      this.portraits.dispose();
      this.portraits = undefined;
    }
    this.syncShowcaseLabels();
    this.resizeRenderer(this.effectiveQuality);
    this.shadowDirty = true;
  }

  private syncShowcaseLabels() {
    document.querySelectorAll<HTMLElement>('.showcase-btn[data-attack]').forEach(button => {
      const type = button.dataset.attack as PieceType;
      const meta = button.closest('.showcase-card')!.querySelector('.showcase-meta')!;
      const title = meta.querySelector('strong')!;
      const caption = meta.querySelector('span')!;
      title.dataset.classic ??= title.textContent!;
      caption.dataset.classic ??= caption.textContent!;
      const v = attackVariants[type][this.showcaseVariant] ?? { name: attacks[type][0], description: attacks[type][1] };
      title.textContent = this.finish ? title.dataset.classic.split(' — ')[0] + ' — ' + v.name : title.dataset.classic;
      caption.textContent = this.finish ? v.description : caption.dataset.classic;
    });
    const extra = document.getElementById('manhwa-showcase-extra');
    if (extra) extra.classList.toggle('hidden', !this.finish);
  }

  private applyAtmosphere(id: Environment) {
    const legacy = id === 'legacy';
    const room = rooms[id];
    this.mainMenuEl.querySelector('.menu-subtitle')!.textContent = room.name;
    this.scene.background = new THREE.Color(legacy ? 0x070a12 : 0x090e1c);
    this.scene.fog = new THREE.FogExp2(room.fog, room.density);
    this.renderer.toneMappingExposure = legacy ? 0.96 : 1.12;
    this.hemi.color.set(legacy ? 0x7ca2dc : 0xb4ceff);
    this.hemi.groundColor.set(legacy ? 0x261d17 : 0x5b4960);
    this.hemi.intensity = legacy ? 0.56 : id === 'C' ? 0.36 : 0.64;
    this.moonLight.color.set(legacy ? 0xaecbff : id === 'B' ? 0x9ebdff : 0xc6dcff);
    this.moonLight.intensity = legacy ? 1.46 : 1.74;
    this.warmRim.color.set(legacy ? 0xffb86c : id === 'C' ? 0xff9352 : 0xd8bdac);
    this.warmRim.intensity = legacy ? 0.96 : 0.79;
    this.coolRim.intensity = legacy ? 0.72 : 0.25;
  }

  private configureCamera() {
    if (this.camera.view?.enabled) this.camera.clearViewOffset();
    const id = this.cathedral?.id ?? this.prefs.environment;
    const aspect = this.camera.aspect;
    this.controls.maxDistance = distanceLimit(id, aspect);
    this.controls.maxPolarAngle = rooms[id].polar;
    this.controls.minPolarAngle = id === 'legacy' ? 0.2 : 0.001;
    this.controls.enablePan = id === 'legacy';
    this.camera.far = 160;
    this.camera.fov = this.boardFov = this.presetFov();
    this.camera.updateProjectionMatrix();
  }

  private presetFov() {
    const preset = this.getCameraPresets()[this.cameraPresetIndex];
    const base = this.computeResponsiveFov();
    return this.cathedral ? framePreset(this.cathedral, base, this.camera.aspect, innerHeight,
      preset.pos, preset.target, this.cameraPresetIndex) : base;
  }

  private setupLighting(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const fallbackEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.envTexture = fallbackEnv;
    this.scene.environment = fallbackEnv;
    this.scene.environmentIntensity = 0.44;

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

    this.scene.add(this.hemi);

    const moon = new THREE.DirectionalLight(0xaecbff, 1.46);
    moon.position.set(-7.5, 16.5, -5.5);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.near = 2;
    moon.shadow.camera.far = 36;
    // Cover the apron, elevated pieces and side braziers at the fixed moon angle.
    const d = 8.9;
    moon.shadow.camera.left = -d;
    moon.shadow.camera.right = d;
    moon.shadow.camera.top = d;
    moon.shadow.camera.bottom = -d;
    moon.shadow.bias = -0.0007;
    this.moonLight = moon;
    this.scene.add(moon);

    this.warmRim.position.set(8.5, 5.5, 9.0);
    this.coolRim.position.set(8.5, 5.0, -8.5);
    this.scene.add(this.warmRim, this.coolRim);
  }

  private detectHardwareTier(): CathedralQualityTier {
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      const lower = rendererStr.toLowerCase();
      const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096);
      const hasFloat =
        this.renderer.extensions.has('EXT_color_buffer_float') ||
        this.renderer.extensions.has('EXT_color_buffer_half_float');
      // Treat missing hardwareConcurrency/deviceMemory (Safari, Firefox) as unknown, not low-end.
      const cores = navigator.hardwareConcurrency || 0;
      const devMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
      const isApple = /apple gpu|iphone|ipad|ipod|macintosh/i.test(`${lower} ${navigator.userAgent}`);

      if (/swiftshader|llvmpipe|software|basic render/.test(lower) || maxTex < 4096 || !hasFloat) {
        return 'low';
      }
      if ((cores > 0 && cores <= 2) || (devMem !== undefined && devMem <= 2)) {
        return 'low';
      }
      if (this.isDiscreteGpu && (cores === 0 || cores >= 4)) {
        return 'high';
      }
      if (this.isCoarseTouch) {
        if (isApple && (cores === 0 || cores >= 6)) return 'medium';
        return devMem !== undefined && devMem >= 8 && cores >= 8 ? 'medium' : 'low';
      }
      if (/intel|uhd|iris/.test(lower)) {
        return (cores >= 8 && (devMem === undefined || devMem >= 8)) ? 'medium' : 'low';
      }
      // Masked desktop GPU (e.g., Firefox/Safari macOS): rely on texture limit + core count.
      if (maxTex >= 16384 && (cores === 0 || cores >= 6)) return 'medium';
      return cores >= 6 || (devMem !== undefined && devMem >= 8) ? 'medium' : 'low';
    } catch {
      return 'medium';
    }
  }

  private markGraphicsOverride(key: GraphicsOverride): void {
    if (this.prefs.quality !== 'auto') return;
    const keys = this.prefs.autoOverrides ??= [];
    if (!keys.includes(key)) keys.push(key);
  }

  private applyTierPresetDefaults(tier: CathedralQualityTier): void {
    const { shadowQuality, particleQuality, renderScale, bloomIntensity } = this.prefs;
    this.effectiveQuality = tier;
    if (tier === 'low') {
      this.prefs.shadowQuality = 'off';
      this.prefs.particleQuality = 'low';
      this.prefs.renderScale = this.isCoarseTouch ? 1.0 : 0.85;
      this.prefs.bloomIntensity = 0;
    } else if (tier === 'medium') {
      this.prefs.shadowQuality = 'medium';
      this.prefs.particleQuality = 'medium';
      this.prefs.renderScale = 1.0;
      this.prefs.bloomIntensity = 0;
    } else {
      this.prefs.shadowQuality = 'high';
      this.prefs.particleQuality = 'high';
      this.prefs.renderScale = this.isDiscreteGpu ? 1.0 : 0.85;
      this.prefs.bloomIntensity = 0.36;
    }
    // Explicit edits survive automatic tier changes and reloads until a preset is selected.
    const overrides = this.prefs.autoOverrides;
    if (this.prefs.quality === 'auto' && Array.isArray(overrides)) {
      if (overrides.includes('shadowQuality')) this.prefs.shadowQuality = shadowQuality;
      if (overrides.includes('particleQuality')) this.prefs.particleQuality = particleQuality;
      if (overrides.includes('renderScale')) this.prefs.renderScale = renderScale;
      if (overrides.includes('bloomIntensity')) this.prefs.bloomIntensity = bloomIntensity;
    }
  }

  private resetArenaSamples() {
    this.arenaTimer.reset();
    this.environmentBudget.reset();
    this.skipFrameSample = true;
    this.frameIntervals.length = 0;
    this.fpsAccum = 0;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.resetArenaSamples();
    this.prefs.quality = quality;
    this.prefs.autoOverrides = [];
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
      el.textContent = 'Full atmospheric detail with up to 2048px shadows and selective bloom';
    } else if (this.effectiveQuality === 'medium') {
      el.textContent = 'Balanced detail with 1024px shadows and fewer particles';
    } else {
      el.textContent = 'Baked lighting and simplified props with shadows and bloom off by default';
    }
  }

  private resizeRenderer(tier: CathedralQualityTier, forceComposer = false): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const rawDpr = Math.max(1, window.devicePixelRatio || 1);
    const tierMaxDpr = tier === 'low' ? 1.5 : tier === 'medium' ? 1.5 : 2;
    const dpr = Math.min(rawDpr, tierMaxDpr);
    // Device-aware total-pixel budgets prevent HiDPI tablets/4K screens from oversampling while preserving aspect ratio.
    const maxPixels =
      tier === 'low'
        ? 921_600
        : tier === 'medium'
          ? 1_500_000
          : this.isDiscreteGpu
            ? 3_686_400
            : 2_073_600;
    const budgetRatio = Math.sqrt(maxPixels / (width * height));
    const requestedRatio = dpr * this.prefs.renderScale;
    const ratio = Math.max(0.55, Math.min(requestedRatio, budgetRatio));
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    if (this.canvas.width !== Math.floor(width * ratio) || this.canvas.height !== Math.floor(height * ratio) ||
        this.canvas.style.width !== width + 'px' || this.canvas.style.height !== height + 'px') {
      this.renderer.setSize(width, height);
    }
    // Composer was created at DPR 1. Pass physical pixels once, including fractional DPR rounding.
    // Release full-sized HDR targets when switching to direct rendering.
    const ink = !!this.finish && tier !== 'low' && this.renderer.extensions.has('EXT_color_buffer_float');
    this.useComposer = this.useBloom || ink;
    this.bloomPass.enabled = this.useBloom;
    this.output.configure(this.composer, ink, tier === 'high' ? 'high' : 'medium');
    const w = this.useComposer ? this.canvas.width : 1;
    const h = this.useComposer ? this.canvas.height : 1;
    if (forceComposer || this.composer.readBuffer.width !== w || this.composer.readBuffer.height !== h) {
      this.composer.setSize(w, h);
    }
    this.resizeShadowMap();
  }

  private resizeShadowMap(): void {
    const quality = this.prefs.shadowQuality;
    const shadow = this.moonLight.shadow;
    this.renderer.shadowMap.enabled = quality !== 'off';
    // Use stable size bands so ordinary window resizing does not churn depth targets.
    const pixels = this.canvas.width * this.canvas.height;
    const high = pixels <= 1_100_000 ? 1280 : pixels <= 2_300_000 ? 1536 : 2048;
    const size = quality === 'low' ? 512 : quality === 'medium' ? 1024 : high;
    if (quality === 'off' || shadow.mapSize.x !== size) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.set(size, size);
    }
    this.shadowDirty = true;
  }

  private applyGraphicsSettings(forceComposer = false): void {
    const tier: CathedralQualityTier =
      this.prefs.quality === 'auto' ? this.effectiveQuality : this.prefs.quality;
    this.effectiveQuality = tier;

    this.useBloom = this.prefs.bloomIntensity > 0.01 &&
      (this.renderer.extensions.has('EXT_color_buffer_float') ||
       this.renderer.extensions.has('EXT_color_buffer_half_float'));
    this.resizeRenderer(tier, forceComposer);

    const pScale =
      this.prefs.particleQuality === 'low' ? 0.38 : this.prefs.particleQuality === 'medium' ? 0.72 : 1.0;
    this.vfx.configureCombat(tier, pScale, this.prefs.reducedMotion);
    this.cathedral?.setParticles?.(this.prefs.particleQuality);
    this.board.setReflectionsQuality(tier !== 'low');
    if (this.cathedral?.id === 'legacy') this.cathedral.applyTier(tier);
    else if (this.cathedral && this.cathedral.tier !== tier) {
      if (this.pendingTier !== tier) void this.installArena(this.cathedral.id, true);
    } else if (this.pendingTier) {
      // Reverting the preset invalidates any older in-flight detail change.
      this.arenaRequest++;
      this.pendingTier = undefined;
    }
    this.warmArchitecture();

    this.bloomPass.strength = this.prefs.bloomIntensity;

    this.scene.environmentIntensity = tier === 'low' ? 0.38 : tier === 'medium' ? 0.44 : 0.48;
    this.board.setTorchShadowsEnabled(false);

    this.perfOverlayEl.classList.toggle('hidden', !this.prefs.showPerfOverlay);
    this.shadowDirty = true;
    this.updateQualityStatusUI();
  }

  private updateAutoQuality(fps: number, p95Ms: number, elapsed: number): void {
    if (this.appEl.inert || this.pendingTier || this.prefs.quality !== 'auto' || document.hidden || this.contextLost || elapsed < 4.0) return;
    // Never change resolution or quality settings mid-combat, mid-move, or while dragging.
    if (this.isAnimating || this.isEndingCinematic || this.isDraggingPiece || this.mainMenuOpen) return;

    const overrides = this.prefs.autoOverrides ?? [];
    const canScaleRes = !overrides.includes('renderScale');
    const canEditBloom = !overrides.includes('bloomIntensity');
    const canEditParticles = !overrides.includes('particleQuality');
    const canEditShadows = !overrides.includes('shadowQuality');
    const minFps = this.isMobileOrLowCore ? 26 : 36;
    const maxP95 = this.isMobileOrLowCore ? 40 : 29;
    const restoreFps = this.isMobileOrLowCore ? 52 : 54;
    const restoreP95 = this.isMobileOrLowCore ? 22 : 21;
    const scaleSteps = [1.0, 0.9, 0.85, 0.78, 0.7, 0.62];

    if (fps < minFps || p95Ms > maxP95) {
      this.autoLowFpsStreak++;
      this.autoHighFpsStreak = 0;
      if (this.autoLowFpsStreak >= 6 && elapsed - this.autoLastSwitchTime >= 8.0) {
        this.autoLowFpsStreak = 0;
        // Background scheduling responds first, within three windows. Auto only
        // steps down after six poor windows and its existing longer cooldown.
        if (canScaleRes && this.prefs.renderScale > 0.64) {
          const nextScale = scaleSteps.find((s) => s < this.prefs.renderScale - 0.03);
          if (nextScale !== undefined) {
            this.autoLastSwitchTime = elapsed;
            this.prefs.renderScale = nextScale;
            this.resizeRenderer(this.effectiveQuality);
            this.updateQualityStatusUI();
            this.syncSettingsUIFromState();
            return;
          }
        }
        // 2. Soften expensive effects in-place WITHOUT rebuilding the hall arena mid-match.
        if (canEditBloom && this.prefs.bloomIntensity > 0) {
          this.autoLastSwitchTime = elapsed;
          this.prefs.bloomIntensity = 0;
          this.applyGraphicsSettings();
          this.syncSettingsUIFromState();
          return;
        }
        if (canEditParticles && this.prefs.particleQuality !== 'low') {
          this.autoLastSwitchTime = elapsed;
          this.prefs.particleQuality = this.prefs.particleQuality === 'high' ? 'medium' : 'low';
          this.applyGraphicsSettings();
          this.syncSettingsUIFromState();
          return;
        }
        if (canEditShadows && this.prefs.shadowQuality !== 'off') {
          this.autoLastSwitchTime = elapsed;
          const nextShadow: ShadowQuality =
            this.prefs.shadowQuality === 'high' ? 'medium' : this.prefs.shadowQuality === 'medium' ? 'low' : 'off';
          this.prefs.shadowQuality = nextShadow;
          this.resizeShadowMap();
          this.updateQualityStatusUI();
          this.syncSettingsUIFromState();
          return;
        }
        // 3. Defer full arena geometry tier downgrade until match ends / main menu.
        const next: CathedralQualityTier | null =
          this.effectiveQuality === 'high' ? 'medium' : this.effectiveQuality === 'medium' ? 'low' : null;
        if (next) {
          this.autoLastSwitchTime = elapsed;
          const activeMatch = (this.matchStarted && !this.matchEnded) || Boolean(this.online?.state);
          if (activeMatch && this.cathedral?.id !== 'legacy') {
            this.pendingAutoTier = next;
          } else {
            const previousScale = this.prefs.renderScale;
            this.applyTierPresetDefaults(next);
            this.prefs.renderScale = Math.min(previousScale, this.prefs.renderScale);
            this.applyGraphicsSettings();
            this.syncSettingsUIFromState();
          }
        }
      }
    } else if (fps >= restoreFps && p95Ms <= restoreP95 && !this.environmentBudget.pressure) {
      this.autoHighFpsStreak++;
      this.autoLowFpsStreak = 0;
      if (this.autoHighFpsStreak >= 14 && elapsed - this.autoLastSwitchTime >= 18.0) {
        this.autoHighFpsStreak = 0;
        // Gradually restore resolution one notch at a time; never abruptly reset to 1.0 or rebuild mid-match.
        if (canScaleRes && this.prefs.renderScale < 0.98) {
          const nextScale = [...scaleSteps].reverse().find((s) => s > this.prefs.renderScale + 0.03);
          if (nextScale !== undefined) {
            this.autoLastSwitchTime = elapsed;
            this.prefs.renderScale = nextScale;
            this.resizeRenderer(this.effectiveQuality);
            this.updateQualityStatusUI();
            this.syncSettingsUIFromState();
            return;
          }
        }
        this.pendingAutoTier = undefined;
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

  private setGroupActive(groupId: string, attr: string, value: string): void {
    const group = document.getElementById(groupId);
    if (!group) return;
    group.querySelectorAll(`[${attr}]`).forEach((btn) => {
      const active = btn.getAttribute(attr) === value;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  private setTimeGridActive(groupId: string, timeSec: number, incSec: number): void {
    const group = document.getElementById(groupId);
    if (!group) return;
    group.querySelectorAll('[data-time]').forEach((btn) => {
      const t = Number(btn.getAttribute('data-time') ?? 300);
      const inc = Number(btn.getAttribute('data-inc') ?? 0);
      const active = t === timeSec && inc === incSec;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  private setSwitchState(btnId: string, active: boolean): void {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  }

  private syncMatchPanelsFromState(): void {
    this.setGroupActive('mode-select', 'data-mode', this.gameMode);
    this.setGroupActive('side-select', 'data-side', this.humanColor);
    this.setTimeGridActive('time-select', this.prefs.timeControlSec, this.prefs.timeIncrementSec);
    document.getElementById('ai-options')!.classList.toggle('hidden', this.gameMode !== 'ai');
    document.getElementById('side-options')!.classList.toggle('hidden', this.gameMode !== 'ai');

    this.setGroupActive('nm-mode-select', 'data-mode', this.gameMode);
    this.setGroupActive('nm-side-select', 'data-side', this.humanColor);
    this.setTimeGridActive('nm-time-select', this.prefs.timeControlSec, this.prefs.timeIncrementSec);
    document.getElementById('nm-ai-options')!.classList.toggle('hidden', this.gameMode !== 'ai');
    document.getElementById('nm-side-options')!.classList.toggle('hidden', this.gameMode !== 'ai');

    this.nmEloSlider.setValue(this.prefs.aiElo, false);
    this.updateDraftStrength(this.prefs.aiElo);
    this.settingsEloSlider.setValue(this.prefs.aiElo, false);
    this.matchConfirmBoxEl.classList.add('hidden');
  }

  private syncSettingsUIFromState(): void {
    this.syncMatchPanelsFromState();

    this.setGroupActive('visual-style', 'data-look', this.prefs.visualStyle);
    this.setGroupActive('quality-select', 'data-quality', this.prefs.quality);
    this.setGroupActive('shadow-select', 'data-shadow', this.prefs.shadowQuality);
    this.setGroupActive('particle-select', 'data-particles', this.prefs.particleQuality);
    this.setGroupActive('res-select', 'data-res', String(this.prefs.renderScale));
    this.setGroupActive('camera-view-select', 'data-cam', String(this.cameraPresetIndex));
    this.setGroupActive('style-select', 'data-style', this.prefs.cinematicCam ? 'cinematic' : 'action');
    this.setGroupActive('ending-cinematic-select', 'data-ending', this.prefs.endingCinematic);
    this.setGroupActive('pace-select', 'data-pace', this.prefs.animationPace);
    this.setGroupActive('orbit-feel-select', 'data-orbit', this.prefs.orbitFeel);

    const bloomPct = Math.round((this.prefs.bloomIntensity / 0.65) * 100);
    this.bloomSlider.setValue(bloomPct, false);

    this.masterVolSlider.setValue(Math.round(this.prefs.masterVolume * 100), false);
    this.musicVolSlider.setValue(Math.round(this.prefs.musicVolume * 100), false);
    this.sfxVolSlider.setValue(Math.round(this.prefs.sfxVolume * 100), false);
    this.ambientVolSlider.setValue(Math.round(this.prefs.ambientVolume * 100), false);

    this.setSwitchState('toggle-perf-overlay', this.prefs.showPerfOverlay);
    this.setSwitchState('toggle-mute-audio', this.prefs.muted);
    this.setSwitchState('toggle-invert', this.controls.invertVertical);
    this.setSwitchState('toggle-cinematic-hud', this.prefs.autoHideHud);
    this.setSwitchState('toggle-board-hints', this.prefs.boardHints);
    this.setSwitchState('toggle-premove', this.prefs.premove);
    for (const key of ['voiceConfirm', 'voiceWake'] as const) this.setSwitchState('toggle-' + key, this.prefs[key]);
    this.setSwitchState('toggle-reduced-motion', this.prefs.reducedMotion);
  }

  private setCinematicHudActive(active: boolean, caption?: string): void {
    if (caption) {
      this.cinematicCaptionEl.textContent = caption;
    }
    const show = active && (this.prefs.autoHideHud || this.isEndingCinematic);
    this.appEl.setAttribute('data-cinematic-hud', show ? 'true' : 'false');
  }

  private hasResumableMatch(): boolean {
    if (!this.matchStarted || this.matchEnded || this.clockExpired || this.chess.isGameOver()) {
      return false;
    }
    const baseMs = this.prefs.timeControlSec * 1000;
    const clockMoved = this.prefs.timeControlSec > 0 && (this.whiteTimeMs < baseMs || this.blackTimeMs < baseMs);
    return this.chess.history().length > 0 || clockMoved;
  }

  private hasActiveInProgressMatch(): boolean {
    return this.matchStarted && !this.matchEnded && !this.clockExpired && !this.chess.isGameOver() && this.chess.history().length > 0;
  }

  private openMainMenu(playSound = true): void {
    this.clearPremove();
    this.clearDragState();
    this.inkMotion?.cancel();
    this.inkScenes?.cancel();
    this.aiGeneration++;
    this.engine.cancelSearch();
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }

    this.voice?.close();
    if (this.viewLocked) this.lockView(false);
    this.mainMenuOpen = true;
    this.updateMatchClock();
    if (this.pendingAutoTier && this.prefs.quality === 'auto' && (!this.matchStarted || this.matchEnded) && !this.online?.state) {
      const next = this.pendingAutoTier;
      this.pendingAutoTier = undefined;
      const previousScale = this.prefs.renderScale;
      this.applyTierPresetDefaults(next);
      this.prefs.renderScale = Math.min(previousScale, this.prefs.renderScale);
      this.applyGraphicsSettings();
      this.syncSettingsUIFromState();
    }
    this.appEl.setAttribute('data-menu-open', 'true');
    this.mainMenuEl.classList.remove('hidden');
    this.controls.enabled = false;

    const canResume = this.hasResumableMatch();
    this.btnContinueEl.classList.toggle('hidden', !canResume);
    if (canResume) {
      const turnSide = this.chess.turn() === 'w' ? 'Marble' : 'Obsidian';
      const ply = this.chess.history().length;
      const vs = this.gameMode === 'ai' ? `${this.prefs.aiElo} Elo` : '2P Local';
      this.menuContinueMetaEl.textContent = `Move ${Math.floor(ply / 2) + 1} · ${turnSide} · ${vs}`;
    }

    this.handleEngineStatus(this.engine.getStatus());
    this.syncClockVisuals();
    if (playSound) this.audio.playMenuOpen();
  }

  private closeMainMenuToGameplay(): void {
    this.mainMenuOpen = false;
    this.updateMatchClock();
    this.appEl.setAttribute('data-menu-open', 'false');
    this.mainMenuEl.classList.add('hidden');
    this.controls.enabled = true;
    this.setCameraPreset(this.cameraPresetIndex);
    this.syncClockVisuals();
    this.handleEngineStatus(this.engine.getStatus());
  }

  private openSettingsTab(tabName: 'match' | 'graphics' | 'audio' | 'camera' | 'showcase'): void {
    if (this.isAnimating || this.isEndingCinematic || this.pendingPromotion || this.isDraggingPiece) return;
    if (this.gameMode === 'online') tabName = 'graphics';
    this.syncSettingsUIFromState();
    const tabs = this.settingsModalEl.querySelectorAll('.tab-btn');
    const panels = this.settingsModalEl.querySelectorAll('.tab-panel');
    tabs.forEach((t) => {
      const active = t.getAttribute('data-tab') === tabName;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    panels.forEach((p) => {
      p.classList.toggle('active', p.getAttribute('data-panel') === tabName);
    });
    this.setClockModalVisible(this.settingsModalEl, true);
    this.audio.playMenuOpen();
  }

  private bindEvents(): void {
    const unlockAudio = () => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('touchend', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);

    // Subtle UI hover/click audio polish
    document.addEventListener(
      'pointerenter',
      (e) => {
        if (!(e.target instanceof Element)) return;
        if (e.target.closest('.menu-item, .hud-btn, .tab-btn, .opponent-card, .faction-card, .choice-tile')) {
          this.audio.playUiHover();
        }
      },
      true
    );

    document.getElementById('ai-retry')!.onclick = () => {
      if (this.gameMode !== 'ai' || this.arOpening || this.engine.getStatus() !== 'error') return;
      this.engine.dispose();
      void this.engine.ensureReady();
      if (this.aiTurnPending() && !this.isAnimating) this.scheduleAIMove();
    };

    document.addEventListener('visibilitychange', () => {
      if (!this.arOpening && this.aiTurnPending() && !this.isAnimating) {
        if (document.hidden) {
          this.aiGeneration++;
          this.engine.cancelSearch();
        } else if (this.newMatchModalEl.classList.contains('hidden')) this.scheduleAIMove();
      }
      if (document.hidden) this.controls.cancelWheelZoom();
      else this.audio.resumeIfNeeded();
      this.updateMatchClock();
      this.resetArenaSamples();
    });

    const handleViewportResize = () => {
      if (this.arActive) return;
      this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.configureCamera();
      if (this.assetsReady && !this.isAnimating && !this.isEndingCinematic && !this.mainMenuOpen) {
        this.setCameraPreset(this.cameraPresetIndex);
      }
      this.resizeRenderer(this.effectiveQuality);
    };
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', handleViewportResize);
    window.visualViewport?.addEventListener('resize', handleViewportResize);

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.voice?.close();
      this.inkMotion?.cancel();
      this.inkScenes?.cancel();
      this.animator.skipCapture();
      this.resetArenaSamples();
    });

    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.arenaTimer = new ArenaGpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
      this.renderer.info.autoReset = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.warmedVariant = '';
      this.shadowDirty = true;
      this.skipFrameSample = true;
      if (this.portraits) {
        this.inkMotion?.cancel();
        this.inkScenes?.cancel();
        this.portraits.dispose();
        this.portraits = new InkPortraits(this.renderer);
        this.inkMotion = new InkMotion(this.canvas, this.portraits);
        this.inkScenes = new InkScenes(this.canvas, this.portraits);
      }
      this.applyGraphicsSettings(true);
      this.controls.update();
      this.syncClockVisuals();
    });

    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (this.heldPointer !== null && performance.now() - this.heldAt > 5000) {
          this.clearDragState();
        }
        if (e.button !== 0 || this.heldPointer !== null || this.mainMenuOpen || this.reviewActive) return;
        this.pointerDownPos.set(e.clientX, e.clientY);
        this.dragOriginSquare = null;
        this.isDraggingPiece = false;

        const color = this.boardInputColor();
        if (color) {
          const sq = this.pickSquare(e);
          const rig = sq ? this.pieceRigs.get(sq) : undefined;
          if (sq && rig && rig.color === color && this.chess.get(sq as Square)?.color === color) {
            this.voice?.moving();
            this.holdPiece(sq, e.pointerId);
          }
        }
      },
      { capture: true }
    );

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.heldPointer !== null && e.pointerId !== this.heldPointer) return;
      const color = this.boardInputColor();
      if (!color && !this.dragOriginSquare) {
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
        ((color && this.chess.get(sq as Square)?.color === color) ||
          this.legalMovesForSelected.some((m) => m.to === sq));
      this.canvas.classList.toggle('pointer', isSelectable);
    });

    const endPointer = (e: PointerEvent, isCancel = false) => {
      if (this.isDraggingPiece) {
        const fromSq = this.dragOriginSquare;
        const targetSq = isCancel ? null : (this.pickBoardTileOnly(e) ?? this.dragHoverSquare);
        this.clearDragState();

        if (fromSq && targetSq && this.chooseBoardMove(fromSq, targetSq)) return;
        this.clearSelection();
        return;
      }

      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      const click = !isCancel && e.button === 0 && dist <= 6;
      const square = click ? this.pickSquare(e) : null;
      this.clearDragState();
      if (click) this.handleBoardClick(square);
    };

    window.addEventListener('pointerup', (e) => {
      if (this.heldPointer !== null && e.pointerId !== this.heldPointer) return;
      if (this.dragOriginSquare || this.isDraggingPiece) {
        endPointer(e, false);
        this.voice?.resume();
      } else if (e.target === this.canvas) {
        endPointer(e, false);
      }
      this.playPremove();
    });
    window.addEventListener('pointercancel', (e) => {
      if (this.heldPointer !== null && e.pointerId !== this.heldPointer) return;
      const held = !!this.dragOriginSquare || this.isDraggingPiece;
      endPointer(e, true);
      if (held) this.voice?.resume();
      this.playPremove();
    });
    window.addEventListener('blur', () => {
      this.clearDragState();
      this.playPremove();
    });
    this.canvas.addEventListener('contextmenu', (e) => {
      if (!this.premove && !this.pendingPromotion?.premove) return;
      e.preventDefault();
      this.clearPremove();
      this.clearSelection();
    });

    document.getElementById('btn-menu-ar')!.addEventListener('click', () => void this.enterTabletop(true));
    this.viewingMode.addEventListener('change', () => {
      this.requestView(this.viewingMode.value);
    });
    this.viewingModeTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = this.viewingModeMenu.classList.contains('hidden');
      this.setViewingModeMenuOpen(open);
    });
    this.viewingModeMenu.querySelectorAll<HTMLElement>('[role="option"]').forEach((opt) => {
      opt.addEventListener('click', () => {
        const val = opt.dataset.value ?? 'classic';
        this.setViewingModeMenuOpen(false);
        this.viewingMode.value = val;
        this.requestView(val);
      });
    });
    document.addEventListener('click', (e) => {
      if (!this.viewingModeMenu.classList.contains('hidden') &&
          !this.viewingModeMenu.contains(e.target as Node) &&
          e.target !== this.viewingModeTrigger &&
          !this.viewingModeTrigger.contains(e.target as Node)) {
        this.setViewingModeMenuOpen(false);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.viewingModeMenu.classList.contains('hidden')) {
        this.setViewingModeMenuOpen(false);
        this.viewingModeTrigger.focus();
      }
    });
    document.getElementById('btn-showcase-reset')!.addEventListener('click', () => {
      if (!this.showcaseSandbox || this.isAnimating) return;
      this.audio.playUiSelect();
      this.populateShowcaseTargets();
    });
    document.getElementById('btn-showcase-exit')!.addEventListener('click', () => {
      if (!this.showcaseSandbox || this.isAnimating) return;
      this.audio.playUiSelect();
      this.exitShowcaseSandbox();
    });

    // Main Menu Actions
    document.getElementById('btn-menu-play')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.openNewMatchModal();
    });
    document.getElementById('btn-menu-puzzles')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      void this.openPuzzles();
    });
    this.btnContinueEl.addEventListener('click', () => {
      if (!this.hasResumableMatch()) return;
      this.audio.playUiConfirm();
      this.closeMainMenuToGameplay();
      if (this.gameMode === 'ai' && this.chess.turn() !== this.humanColor) {
        this.scheduleAIMove();
      }
    });
    document.getElementById('btn-menu-settings')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.openSettingsTab('match');
    });
    document.getElementById('btn-menu-showcase')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.openSettingsTab('showcase');
    });
    document.getElementById('btn-menu-credits')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.setClockModalVisible(this.creditsModalEl, true);
    });
    document.getElementById('btn-close-credits')!.addEventListener('click', () => {
      this.audio.playMenuClose();
      this.setClockModalVisible(this.creditsModalEl, false);
    });
    document.getElementById('btn-credits-done')!.addEventListener('click', () => {
      this.audio.playMenuClose();
      this.setClockModalVisible(this.creditsModalEl, false);
    });
    this.creditsModalEl.addEventListener('click', (e) => {
      if (e.target === this.creditsModalEl) {
        this.setClockModalVisible(this.creditsModalEl, false);
      }
    });

    // Top HUD buttons
    document.getElementById('btn-new-game')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.openNewMatchModal();
    });
    document.getElementById('btn-open-menu')!.addEventListener('click', () => {
      if (this.isAnimating || this.isEndingCinematic) return;
      this.openMainMenu(true);
    });
    document.getElementById('btn-rematch')!.addEventListener('click', () => {
      if (this.gameMode === 'online') {
        this.online.send({type:'rematch',ready:!this.online.me?.ready});
        return;
      }
      this.audio.playMatchStart();
      this.setClockModalVisible(this.gameOverModalEl, false);
      void this.startConfiguredMatch(this.gameMode, this.humanColor, this.prefs.timeControlSec, this.prefs.timeIncrementSec);
    });
    document.getElementById('btn-play-again')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.setClockModalVisible(this.gameOverModalEl, false);
      this.openNewMatchModal();
    });
    document.getElementById('btn-review-battle')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.enterBattleReview();
    });
    document.getElementById('btn-result-menu')!.addEventListener('click', () => {
      if (this.gameMode === 'online') return this.online.leave();
      this.setClockModalVisible(this.gameOverModalEl, false);
      this.openMainMenu(true);
    });
    document.getElementById('btn-inspect-board')!.addEventListener('click', () => {
      this.audio.playMenuClose();
      this.setClockModalVisible(this.gameOverModalEl, false);
    });

    // Skip ending cinematic
    this.skipCinematicBtnEl.addEventListener('click', () => {
      if (this.animator.capturing) this.animator.skipCapture();
      else this.skipEndingCinematic();
    });

    // Read-only battle review controls
    document.getElementById('btn-rev-start')!.addEventListener('click', () => this.stepBattleReview(0));
    document.getElementById('btn-rev-prev')!.addEventListener('click', () => this.stepBattleReview(this.reviewPly - 1));
    document.getElementById('btn-rev-next')!.addEventListener('click', () => this.stepBattleReview(this.reviewPly + 1));
    document.getElementById('btn-rev-end')!.addEventListener('click', () => this.stepBattleReview(this.reviewSans.length));
    document.getElementById('btn-rev-exit')!.addEventListener('click', () => this.exitBattleReview());

    document.getElementById('btn-close-new-match')!.addEventListener('click', () => {
      this.audio.playMenuClose();
      this.cancelNewMatch();
    });
    document.getElementById('btn-cancel-new-match')!.addEventListener('click', () => {
      this.audio.playMenuClose();
      this.cancelNewMatch();
    });
    this.newMatchModalEl.addEventListener('click', (e) => {
      if (e.target === this.newMatchModalEl) {
        this.cancelNewMatch();
      }
    });

    document.getElementById('btn-lock')!.onclick = () => this.lockView(!this.viewLocked);
    document.getElementById('btn-voice')!.addEventListener('click', async () => {
      const { VoicePanel } = await import('../voice/panel');
      if (!this.matchStarted || this.mainMenuOpen || this.matchEnded ||
          this.reviewActive || document.querySelector('.modal-backdrop:not(.hidden)')) return;
      this.voice ??= new VoicePanel({
        settings: () => this.prefs,
        performanceTier: () => this.effectiveQuality,
        position: () => {
          const r = this.gameMode === 'online' ? this.online.state : undefined;
          return {
            chess: this.chess,
            matchId: r ? `online:${r.code}:${r.round}` : String(this.voiceMatch),
            revision: r ? this.voiceRevision * 1000 + r.moves.length : this.voiceRevision,
            canMove: this.matchStarted && !this.appEl.inert && !document.hidden &&
              !this.contextLost && !this.isAnimating && !this.pendingPromotion && !this.isDraggingPiece &&
              !this.dragOriginSquare && !document.querySelector('.modal-backdrop:not(.hidden)') && this.isHumanTurn(),
          };
        },
        silence: active => this.audio.setMicrophoneActive(active),
        onReleaseInput: () => this.clearDragState(),
        play: move => {
          if (this.gameMode === 'online') {
            if (!this.isHumanTurn()) return false;
            this.voiceRevision++;
            this.voice?.moving();
            this.online.send({ type: 'move', uci: move.from + move.to + (move.promotion || '') });
            return this.online.pending;
          }
          void this.performMove(move.from, move.to, move.promotion);
          return this.chess.history().at(-1) === move.san;
        },
      });
      this.voice.toggle();
    });
    document.getElementById('btn-undo')!.addEventListener('click', () => this.undoMove());
    document.getElementById('btn-camera')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.cycleCameraView();
    });
    document.getElementById('btn-sound')!.addEventListener('click', () => this.toggleMute());
    document.getElementById('btn-fullscreen')!.addEventListener('click', () => this.toggleFullscreen());

    document.getElementById('btn-settings')!.addEventListener('click', () => {
      this.openSettingsTab('match');
    });
    document.getElementById('btn-close-settings')!.addEventListener('click', () => {
      this.audio.playMenuClose();
      this.setClockModalVisible(this.settingsModalEl, false);
    });
    this.settingsModalEl.addEventListener('click', (e) => {
      if (e.target === this.settingsModalEl) {
        this.setClockModalVisible(this.settingsModalEl, false);
      }
    });

    // Wing collapse & mobile drawers
    document.getElementById('btn-toggle-history')!.addEventListener('click', (e) => {
      const panel = document.getElementById('panel-history')!;
      const collapsed = panel.classList.toggle('is-collapsed');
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
        chronicleWing.classList.remove('is-collapsed');
        document.getElementById('btn-toggle-history')!.setAttribute('aria-expanded', 'true');
        ledgerWing.classList.remove('drawer-open');
        btnLedgerDrawer.classList.remove('active');
      }
    });

    this.settingsModalEl.querySelectorAll('.switch-btn').forEach((button) => {
      const label = button.closest('.rpg-row')?.querySelector('strong');
      if (label) {
        label.id ||= button.id + '-label';
        button.setAttribute('aria-labelledby', label.id);
      }
    });

    // Settings Tabs
    const tabs = this.settingsModalEl.querySelectorAll('.tab-btn');
    const panels = this.settingsModalEl.querySelectorAll('.tab-panel');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        this.audio.playUiSelect();
        const target = tab.getAttribute('data-tab');
        this.settingsModalEl.querySelector('.rpg-scroll-area')!.scrollTo({top: 0, behavior: 'instant'});
        tab.scrollIntoView({block: 'nearest', inline: 'nearest'});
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

    document.getElementById('promotion-ar')!.onclick = () => {
      if (this.pendingPromotion && !this.pendingPromotion.premove) void this.enterTabletop(false);
    };
    // Promotion buttons
    this.promoModalEl.querySelectorAll('.promo-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiConfirm();
        const piece = (btn as HTMLElement).dataset.piece as 'q' | 'r' | 'b' | 'n';
        if (this.pendingPromotion) {
          const { from, to, premove } = this.pendingPromotion;
          this.pendingPromotion = null;
          this.setClockModalVisible(this.promoModalEl, false);
          if (premove) {
            this.queuePremove({ from, to, promotion: piece });
            this.playPremove();
          } else if (this.puzzles?.isActive) {
            void this.puzzles.submitMove(from, to, piece);
          } else void this.performMove(from, to, piece);
        }
      });
    });

    // Reusable group selector helper
    const bindGroup = (id: string, selector: string, onPick: (btn: HTMLElement) => void) => {
      const group = document.getElementById(id);
      if (!group) return;
      group.querySelectorAll(selector).forEach((btn) => {
        btn.addEventListener('click', () => {
          this.audio.playUiSelect();
          group.querySelectorAll(selector).forEach((b) => {
            b.classList.toggle('active', b === btn);
            b.setAttribute('aria-pressed', String(b === btn));
          });
          onPick(btn as HTMLElement);
        });
      });
    };

    // Match tab selectors (synchronized with Prepare New Match)
    bindGroup('mode-select', '.opponent-card', (btn) => {
      const mode = btn.dataset.mode === 'local' ? 'local' : 'ai';
      document.getElementById('ai-options')!.classList.toggle('hidden', mode !== 'ai');
      document.getElementById('side-options')!.classList.toggle('hidden', mode !== 'ai');
    });
    bindGroup('side-select', '.faction-card', () => {});
    bindGroup('time-select', '.time-btn', () => {});

    const readSettingsMatchDraft = () => {
      const mode = (document.querySelector('#mode-select .opponent-card.active')?.getAttribute('data-mode') || 'ai') as GameMode;
      const side = (document.querySelector('#side-select .faction-card.active')?.getAttribute('data-side') || 'w') as PieceColor;
      const activeTimeBtn = document.querySelector('#time-select .time-btn.active');
      const timeRaw = Number(activeTimeBtn?.getAttribute('data-time') ?? 300);
      const incRaw = Number(activeTimeBtn?.getAttribute('data-inc') ?? 0);
      const timeSec = Number.isFinite(timeRaw) && timeRaw >= 0 ? timeRaw : 300;
      const incSec = timeSec > 0 && Number.isFinite(incRaw) && incRaw >= 0 ? incRaw : 0;
      return { mode, side, timeSec, incSec, elo: this.settingsEloSlider.getValue() };
    };

    const applyDraftAndRestart = () => {
      const d = readSettingsMatchDraft();
      this.prefs.aiElo = d.elo;
      this.savePreferences();
      this.matchConfirmBoxEl.classList.add('hidden');
      this.setClockModalVisible(this.settingsModalEl, false);
      void this.startConfiguredMatch(d.mode, d.side, d.timeSec, d.incSec);
    };

    document.getElementById('btn-apply-settings')!.addEventListener('click', () => {
      if (this.hasActiveInProgressMatch()) {
        this.matchConfirmBoxEl.classList.remove('hidden');
        return;
      }
      applyDraftAndRestart();
    });
    document.getElementById('btn-cancel-match-confirm')!.addEventListener('click', () => {
      this.matchConfirmBoxEl.classList.add('hidden');
    });
    document.getElementById('btn-confirm-match-apply')!.addEventListener('click', () => {
      applyDraftAndRestart();
    });

    bindGroup('nm-mode-select', '.opponent-card', (btn) => {
      const local = btn.dataset.mode === 'local';
      document.getElementById('nm-ai-options')!.classList.toggle('hidden', local);
      document.getElementById('nm-side-options')!.classList.toggle('hidden', local);
    });
    bindGroup('nm-side-select', '.faction-card', () => {});
    bindGroup('nm-time-select', '.time-btn', () => {});

    // Prevent wheel events inside modals from affecting the 3D chessboard camera
    document.querySelectorAll<HTMLElement>('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    });

    document.getElementById('btn-confirm-new-match')!.addEventListener('click', () => {
      const mode = (document.querySelector('#nm-mode-select .opponent-card.active')?.getAttribute('data-mode') || 'ai') as GameMode;
      const side = (document.querySelector('#nm-side-select .faction-card.active')?.getAttribute('data-side') || 'w') as PieceColor;
      const activeTimeBtn = document.querySelector('#nm-time-select .time-btn.active');
      const timeRaw = Number(activeTimeBtn?.getAttribute('data-time') ?? 300);
      const incRaw = Number(activeTimeBtn?.getAttribute('data-inc') ?? 0);
      const timeSec = Number.isFinite(timeRaw) && timeRaw >= 0 ? timeRaw : 300;
      const incSec = timeSec > 0 && Number.isFinite(incRaw) && incRaw >= 0 ? incRaw : 0;
      if (this.isAnimating || this.isEndingCinematic) return;
      const environment = environmentId(this.newMatchModalEl.querySelector<HTMLInputElement>('input[name="arena"]:checked')?.value);
      this.prefs.aiElo = this.nmEloSlider.getValue();
      this.savePreferences();
      this.setClockModalVisible(this.newMatchModalEl, false);
      void this.startConfiguredMatch(mode, side, timeSec, incSec, environment);
    });

    // Graphics tab live controls
    bindGroup('visual-style', '.seg-btn', btn => {
      this.selectStyle(btn.dataset.look === 'manhwa' ? 'manhwa' : 'classic');
    });
    bindGroup('quality-select', '.seg-btn', (btn) => {
      this.setGraphicsQuality((btn.dataset.quality || 'high') as GraphicsQuality);
    });
    bindGroup('shadow-select', '.seg-btn', (btn) => {
      this.markGraphicsOverride('shadowQuality');
      this.prefs.shadowQuality = (btn.dataset.shadow || 'high') as ShadowQuality;
      this.applyGraphicsSettings();
      this.savePreferences();
    });
    bindGroup('particle-select', '.seg-btn', (btn) => {
      this.markGraphicsOverride('particleQuality');
      this.prefs.particleQuality = (btn.dataset.particles || 'high') as ParticleQuality;
      this.applyGraphicsSettings();
      this.savePreferences();
    });
    bindGroup('res-select', '.seg-btn', (btn) => {
      this.markGraphicsOverride('renderScale');
      this.prefs.renderScale = Number(btn.dataset.res || 1);
      this.applyGraphicsSettings();
      this.savePreferences();
    });

    document.getElementById('toggle-perf-overlay')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.prefs.showPerfOverlay = !this.prefs.showPerfOverlay;
      this.setSwitchState('toggle-perf-overlay', this.prefs.showPerfOverlay);
      this.perfOverlayEl.classList.toggle('hidden', !this.prefs.showPerfOverlay);
      this.savePreferences();
    });

    document.getElementById('btn-reset-graphics')!.addEventListener('click', () => {
      this.audio.playUiConfirm();
      Object.assign(this.prefs, DEFAULT_GRAPHICS);
      this.applyVisualStyle();
      this.setGraphicsQuality('high');
      this.syncSettingsUIFromState();
      this.savePreferences();
    });

    // Audio tab live controls
    document.getElementById('toggle-mute-audio')!.addEventListener('click', () => this.toggleMute());
    document.getElementById('btn-reset-audio')!.addEventListener('click', () => {
      this.audio.playUiConfirm();
      Object.assign(this.prefs, DEFAULT_AUDIO);
      this.applyAllPreferencesToRuntime();
      this.syncSettingsUIFromState();
      this.savePreferences();
    });

    // Camera & Showcase tab live controls
    bindGroup('camera-view-select', '.seg-btn', (btn) => {
      const idx = Number(btn.dataset.cam || 0);
      this.setCameraPreset(idx);
    });
    bindGroup('style-select', '.seg-btn', (btn) => {
      this.prefs.cinematicCam = btn.dataset.style === 'cinematic';
      this.savePreferences();
    });
    bindGroup('ending-cinematic-select', '.seg-btn', (btn) => {
      this.prefs.endingCinematic = (btn.dataset.ending || 'full') as EndingCinematicMode;
      this.savePreferences();
    });
    bindGroup('pace-select', '.seg-btn', (btn) => {
      this.prefs.animationPace = (btn.dataset.pace || 'cinematic') as AnimationPace;
      this.animator.speedMultiplier = this.prefs.animationPace === 'fast' ? 1.75 : 1.0;
      this.savePreferences();
    });
    bindGroup('orbit-feel-select', '.seg-btn', (btn) => {
      this.prefs.orbitFeel = (btn.dataset.orbit || 'smooth') as OrbitFeel;
      this.controls.dampingFactor = this.prefs.orbitFeel === 'snappy' ? 0.16 : 0.07;
      this.savePreferences();
    });

    document.getElementById('toggle-invert')!.addEventListener('click', () => {
      this.prefs.invertVertical = this.controls.invertVertical = !this.controls.invertVertical;
      this.setSwitchState('toggle-invert', this.controls.invertVertical);
      this.savePreferences();
    });

    document.getElementById('toggle-cinematic-hud')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.prefs.autoHideHud = !this.prefs.autoHideHud;
      this.setSwitchState('toggle-cinematic-hud', this.prefs.autoHideHud);
      this.savePreferences();
    });
    for (const key of ['voiceConfirm', 'voiceWake'] as const) {
      document.getElementById('toggle-' + key)!.onclick = () => {
        this.prefs[key] = !this.prefs[key];
        this.setSwitchState('toggle-' + key, this.prefs[key]);
        this.savePreferences();
      };
    }
    document.getElementById('toggle-board-hints')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.prefs.boardHints = !this.prefs.boardHints;
      this.setSwitchState('toggle-board-hints', this.prefs.boardHints);
      this.board.setBoardHintsVisible(this.prefs.boardHints);
      this.hudHintEl.classList.toggle('hidden', !this.prefs.boardHints);
      this.savePreferences();
    });
    document.getElementById('toggle-premove')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.prefs.premove = !this.prefs.premove;
      if (!this.prefs.premove) {
        this.clearPremove();
        this.clearSelection();
      }
      this.setSwitchState('toggle-premove', this.prefs.premove);
      this.savePreferences();
    });
    document.getElementById('toggle-reduced-motion')!.addEventListener('click', () => {
      this.audio.playUiSelect();
      this.prefs.reducedMotion = !this.prefs.reducedMotion;
      this.setSwitchState('toggle-reduced-motion', this.prefs.reducedMotion);
      this.applyGraphicsSettings();
      this.appEl.setAttribute('data-reduced-motion', String(this.prefs.reducedMotion));
      this.savePreferences();
    });

    bindGroup('showcase-side', '.seg-btn', (btn) => {
      this.showcaseSide = btn.dataset.team === 'b' ? 'b' : 'w';
      document.querySelectorAll('#showcase-side [data-team]').forEach((side) => {
        side.setAttribute('aria-pressed', String(side === btn));
      });
    });
    const replay = document.getElementById('btn-replay')!;
    let lastAttack: HTMLElement | undefined;
    replay.addEventListener('click', () => lastAttack?.click());
    this.settingsModalEl.querySelectorAll<HTMLElement>('.showcase-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiConfirm();
        if (this.isAnimating || this.isEndingCinematic || this.pendingPromotion) return;
        const piece = (btn as HTMLElement).dataset.attack as PieceType;
        this.setClockModalVisible(this.settingsModalEl, false);
        lastAttack = btn;
        replay.textContent = 'Replay ' + btn.getAttribute('aria-label')!.split(' ')[1];
        replay.classList.remove('hidden');
        this.enterShowcaseSandbox(piece, this.showcaseSide, this.finish ? this.showcaseVariant : undefined);
      });
    });
    this.mountManhwaShowcaseControls();

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (this.appEl.inert || document.querySelector('#friends[open], .ar-dialog[open]')) return;
      if (e.key === 'Escape' && this.viewLocked && !document.querySelector('.modal-backdrop:not(.hidden)')) {
        this.lockView(false);
        return;
      }
      if (e.key === 'Escape' && !document.getElementById('voice-panel')!.hidden) {
        this.voice?.close();
        e.preventDefault();
        return;
      }
      if (e.target instanceof HTMLSelectElement) return;
      const dialog = document.querySelector<HTMLElement>('.modal-backdrop:not(.hidden)');
      if (dialog && e.key === 'Tab') {
        const items = Array.from(dialog.querySelectorAll<HTMLElement>(
          'button:enabled, input:enabled:not([type=radio]), input:checked, a[href], [tabindex="0"]'
        )).filter(el => el.getClientRects().length);
        const first = items[0], last = items[items.length - 1];
        if (document.activeElement === (e.shiftKey ? first : last) || !dialog.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
        return;
      }
      if (e.target instanceof HTMLElement && e.target.matches('.tab-btn') && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1;
        const visible = Array.from(tabs).filter(tab=>tab.getClientRects().length);
        const next = visible[(visible.indexOf(e.target) + step + visible.length) % visible.length] as HTMLElement;
        next.focus();
        next.click();
        return;
      }
      if (e.key !== 'Escape' && e.target instanceof HTMLElement && e.target.matches('input, textarea, [role="slider"]')) return;

      if (this.animator.capturing && (e.key === 'Escape' || e.key === ' ')) {
        e.preventDefault();
        this.animator.skipCapture();
        return;
      }

      if (this.isEndingCinematic && (e.key === 'Escape' || e.key === ' ')) {
        e.preventDefault();
        this.skipEndingCinematic();
        return;
      }

      if (e.code === 'Space' && !dialog && this.matchStarted &&
          !this.isAnimating && !this.isDraggingPiece && this.isHumanTurn() &&
          !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
          !(e.target instanceof HTMLElement && (e.target.isContentEditable ||
            (e.target.closest('button, a') && !e.target.closest('#voice-panel, #btn-voice, #btn-lock'))))) {
        e.preventDefault();
        if (!e.repeat) {
          if (this.voice) this.voice.holdSpace();
          else document.getElementById('btn-voice')!.click();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (!this.creditsModalEl.classList.contains('hidden')) {
          this.setClockModalVisible(this.creditsModalEl, false);
        } else if (!this.newMatchModalEl.classList.contains('hidden')) {
          this.cancelNewMatch();
        } else if (!this.settingsModalEl.classList.contains('hidden')) {
          this.setClockModalVisible(this.settingsModalEl, false);
        } else if (!this.gameOverModalEl.classList.contains('hidden')) {
          this.setClockModalVisible(this.gameOverModalEl, false);
        } else if (this.premove || this.pendingPromotion?.premove) {
          this.clearPremove();
          this.clearSelection();
        }
        return;
      }

      if (
        this.mainMenuOpen ||
        !this.settingsModalEl.classList.contains('hidden') ||
        !this.newMatchModalEl.classList.contains('hidden') ||
        !this.creditsModalEl.classList.contains('hidden')
      ) {
        return;
      }

      if (this.reviewActive) {
        if (e.key === 'ArrowLeft') this.stepBattleReview(this.reviewPly - 1);
        else if (e.key === 'ArrowRight') this.stepBattleReview(this.reviewPly + 1);
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'l' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) this.lockView(!this.viewLocked);
      else if (k === 'u') this.undoMove();
      else if (k === 'v') this.cycleCameraView();
      else if (k === 'm') this.toggleMute();
      else if (k === 'f') this.toggleFullscreen();
      else if (e.key === ',') {
        this.openSettingsTab('match');
      }
    });
  }

  private requestView(next: string) {
    this.syncViewingMode();
    if (this.mainMenuOpen || this.reviewActive || !this.matchStarted || this.matchEnded ||
        this.isEndingCinematic || this.pendingPromotion || this.arOpening) return;
    // Hand off the shared particle pool only once presentation has settled.
    if (this.isAnimating) { this.queuedView = next; return; }
    if (next === 'ar') {
      if (this.puzzles?.isActive) void this.puzzles.openDashboard();
      else void this.enterTabletop(false);
    }
    else this.selectStyle(next === 'manhwa' ? 'manhwa' : 'classic');
  }

  private async enterTabletop(menu: boolean, puzzle?:PuzzleTraining) {
    if (this.arOpening || !this.assetsReady || this.contextLost || this.appEl.inert ||
        this.isAnimating || this.pendingPromotion?.premove || this.isEndingCinematic || this.reviewActive) return;
    const online = !puzzle && this.gameMode === 'online' ? this.online : undefined;
    if (online && (menu || online.state?.phase !== 'play')) return;
    const ongoing = !menu || this.hasResumableMatch();
    const round = online?.state?.round;
    this.arOpening = true;
    this.appEl.inert = true;
    this.updateMatchClock();
    this.voice?.close();
    this.aiGeneration++;
    this.engine.cancelSearch();
    if (this.aiTimerId !== null) window.clearTimeout(this.aiTimerId);
    this.aiTimerId = null;
    let tabletop: TableSetup | undefined;
    try {
      if (!puzzle && ongoing && (this.clockExpired || this.matchEnded)) return;
      const { openTabletop } = await import('../ar/tabletop');
      await openTabletop(this.renderer, this.mats, this.scene.environment, puzzle?.progress.prefs.reducedAnimations ?? this.prefs.reducedMotion,
        {audio: this.audio, vfx: this.vfx, tier: this.effectiveQuality,
          manhwa:(puzzle?.progress.prefs.visualStyle ?? this.prefs.visualStyle)==='manhwa'}, {
          ongoing, puzzle:!!puzzle, online: !!online, engine: this.engine, pieces: this.pieceInstances,
          begin: (elo, seconds) => {
            if (this.contextLost || this.isAnimating || this.mainMenuOpen !== menu ||
                (online && (online.state?.round !== round || online.state?.phase !== 'play'))) {
              throw Error('Match changed while opening AR');
            }
            this.voice?.releaseForXR();
            this.arActive = true;
            cancelAnimationFrame(this.arenaFrame);
            this.resetArenaSamples();
            // Immersive rendering owns its framebuffer. Release the paused
            // arena's HDR pyramid and shadow map until resizeRenderer on exit.
            if (this.useComposer) this.composer.setSize(1, 1);
            this.moonLight.shadow.map?.dispose();
            this.moonLight.shadow.map = null;
            this.clearPremove();
            this.clearDragState();
            this.clearSelection();
            this.inkMotion?.cancel();
            this.inkScenes?.cancel();
            if(puzzle) return tabletop = {chess:new Chess(puzzle.first.chess.fen()),puzzle,
              diagnostics:this.prefs.showPerfOverlay,human:puzzle.first.playerColor,elo:0,seconds:0};
            if (!ongoing) {
              // Only the menu can create a game, and only after XR permission.
              this.gameMode = elo ? 'ai' : 'local';
              this.humanColor = 'w';
              if (elo) this.prefs.aiElo = elo;
              this.prefs.timeControlSec = seconds;
              this.prefs.timeIncrementSec = 0;
              this.resetMatch();
              this.matchStarted = true;
            }
            if (menu) this.closeMainMenuToGameplay();
            const clock = {whiteMs: this.whiteTimeMs, blackMs: this.blackTimeMs,
              snapshots: this.clockSnapshots, incrementMs: this.prefs.timeIncrementSec * 1000};
            const pending = this.pendingPromotion;
            if (pending) {
              this.pendingPromotion = null;
              this.setClockModalVisible(this.promoModalEl, false);
            }
            return tabletop = {chess: this.chess, clock, diagnostics:this.prefs.showPerfOverlay,
              promotion: pending ? {from: pending.from as Square, to: pending.to as Square, fen:this.chess.fen()} : undefined, human: this.humanColor, online,
              elo: this.gameMode === 'ai' ? this.prefs.aiElo : 0,
              seconds: this.prefs.timeControlSec, engine: this.engine};
          }
        });
    } catch (error) {
      console.error('AR loading failed', error);
      window.alert('Could not load AR. Check your connection or play a regular match.');
    } finally {
      const entered = this.arActive;
      this.appEl.inert = false;
      if (entered) {
        this.arActive = false;
        this.clock.getDelta();
        this.arenaFrame = requestAnimationFrame(this.animateLoop);
        this.shadowDirty = this.skipFrameSample = true;
        if (!this.contextLost) {
          this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
          this.resizeRenderer(this.effectiveQuality);
        }
        const clock = tabletop?.clock;
        if (clock && !online) {
          this.whiteTimeMs = clock.whiteMs;
          this.blackTimeMs = clock.blackMs;
        }
        this.restorePosition();
        const pending = tabletop?.promotion;
        if (pending && pending.fen === this.chess.fen() && (!online || online.state?.fen === pending.fen)) {
          this.pendingPromotion = {from:pending.from,to:pending.to};
          this.setClockModalVisible(this.promoModalEl,true);
        }
      }
      this.arOpening = false;
      if(puzzle) return;
      if (online?.state) {
        await this.applyRoom(online.state, true, entered);
      } else if (entered && !online && this.chess.isGameOver()) {
        await this.triggerChessGameOver(true);
      } else if (entered && !online && this.prefs.timeControlSec && (!this.whiteTimeMs || !this.blackTimeMs)) {
        this.handleClockTimeout(this.whiteTimeMs ? 'b' : 'w', true);
      } else {
        this.updateMatchClock();
        this.syncClockVisuals();
        if (this.aiTurnPending()) this.scheduleAIMove();
      }
      if (!this.mainMenuOpen && !this.matchEnded && !this.pendingPromotion) this.viewingMode.focus({preventScroll:true});
    }
  }

  private restorePosition() {
    const last = this.chess.history({verbose:true}).at(-1);
    this.lastMoveSquares = last ? [last.from, last.to] : null;
    this.syncBoardFromChess();
    this.recomputeCapturedFromBoard();
    this.clearSelection();
    this.updateHUD();
  }

  private online = new Online(state => this.applyRoom(state), () => this.exitRoom(), connected => {
    if (this.gameMode !== 'online') return;
    if (!connected) {
      this.clearPremove();
      this.clearDragState();
      this.clearSelection();
    }
    if (connected && this.isHumanTurn()) this.voice?.resume();
    else this.voice?.moving();
  });
  private roomRound = 0;

  private exitRoom(): void {
    this.roomRound = 0;
    this.matchStarted = false;
    this.gameMode = 'local';
    this.pendingPromotion = null;
    this.setClockModalVisible(this.promoModalEl, false);
    this.setClockModalVisible(this.settingsModalEl, false);
    this.openMainMenu(false);
    this.resetMatch();
    this.controls.enabled = false;
    document.getElementById('btn-rematch')!.textContent = 'Rematch';
  }

  private async applyRoom(r: RoomState, restore = false, fromAR = false): Promise<void> {
    if (this.arOpening) return;
    const fresh = this.roomRound !== r.round;
    if (fresh) {
      this.roomRound = r.round;
      this.voice?.close();
      this.voiceMatch++;
      this.setClockModalVisible(this.settingsModalEl, false);
      await this.startConfiguredMatch('online',r.side,r.base,r.inc,r.hall);
      if (this.online.state?.code !== r.code) return this.exitRoom();
    }
    const ply = this.chess.history().length;
    // A live event runs the existing animation once. Restore missed history without replaying a backlog.
    if (!restore && !fresh && r.moves.length === ply + 1) {
      const u = r.moves[ply];
      await this.performMove(u.slice(0,2),u.slice(2,4),u[4] as 'q'|'r'|'b'|'n'|undefined,true);
    }
    if (this.online.state?.code !== r.code) return;
    if (this.chess.fen() !== r.fen || this.chess.history().length !== r.moves.length) {
      this.chess.reset();
      for (const u of r.moves) {
        this.chess.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});
      }
      this.restorePosition();
    }
    this.updateMatchClock();
    this.syncClockVisuals();
    if (!r.result) {
      if (this.playPremove()) return;
      if (r.phase === 'play' && this.isHumanTurn()) this.voice?.resume();
      else if (r.phase !== 'play') this.voice?.close();
      else this.voice?.moving();
      return;
    }
    this.voice?.close();
    if (this.matchEnded) return;
    this.pendingPromotion = null;
    this.setClockModalVisible(this.promoModalEl,false);
    this.setClockModalVisible(this.settingsModalEl,false);
    this.clearDragState();
    this.clearSelection();
    this.matchStartTimeMs = performance.now() - (r.result.at-r.start);
    if (this.chess.isGameOver()) return this.triggerChessGameOver(fromAR);
    const {winner,reason} = r.result;
    const won = winner === this.humanColor;
    const timeout = reason === 'timeout';
    if (timeout) this.cathedral?.setBrazierExtinguished(r.turn);
    await this.runUnifiedMatchEnding({
      kind:!winner?'draw':timeout?'timeout':'resign',
      outcome:!winner?'draw':won?'victory':'defeat',
      winner, loser:!winner?null:winner==='w'?'b':'w',
      kicker:!winner?'Draw':won?'Victory':'Defeat',
      title:!winner?'A Kingdom Undivided.':won?'Your Kingdom Prevails.':'The Crown Has Fallen.',
      reason:timeout ? (winner?'Time expired.':'Time expired with insufficient material.') :
        winner ? (won?'Your opponent resigned.':'You resigned.') : 'Draw by agreement.'
    }, fromAR);
  }

  private async startConfiguredMatch(
    mode: GameMode,
    side: PieceColor,
    timeSec: number,
    incSec: number,
    environment = this.cathedral?.id ?? this.prefs.environment
  ): Promise<void> {
    if (this.appEl.inert || this.isAnimating || this.isEndingCinematic) return;
    this.showLoading(environment);
    this.engine.cancelSearch();
    this.gameMode = mode;
    this.humanColor = side;
    if (mode !== 'online') {
      this.prefs.environment = environment;
      this.prefs.timeControlSec = timeSec;
      this.prefs.timeIncrementSec = timeSec > 0 ? incSec : 0;
      this.savePreferences();
    }

    const startingGeneration = ++this.aiGeneration;
    this.clockOwner = null;
    this.matchStarted = false;
    if (this.cathedral?.id !== environment || (environment !== 'legacy' && this.cathedral.tier !== this.effectiveQuality)) {
      await this.installArena(environment);
    }
    this.closeMainMenuToGameplay();

    if (this.gameMode === 'ai') {
      // Lazy-load Stockfish WASM worker cleanly before starting AI clock/match
      this.handleEngineStatus('loading', 'Summoning Stockfish engine…');
      await this.engine.ensureReady();
      if (startingGeneration !== this.aiGeneration) {
        await this.revealArena();
        return;
      }
    } else {
      this.aiStatusPillEl.classList.add('hidden');
    }

    this.resetMatch();
    await this.revealArena();
    this.matchStarted = true;
    this.updateMatchClock();
    this.syncClockVisuals();
    this.audio.playMatchStart();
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
    const isBlackHome = (this.puzzles?.isActive || this.gameMode !== 'local') && this.humanColor === 'b';
    const zSign = isBlackHome ? -1 : 1;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const distScale = distanceScale(aspect, this.cathedral?.id ?? this.prefs.environment);
    return [
      { pos: new THREE.Vector3(0, 10.6 * distScale, 10.8 * zSign * distScale), target: new THREE.Vector3(0, 0.4, 0) },
      { pos: new THREE.Vector3(7.4 * distScale, 8.8 * distScale, 8.8 * zSign * distScale), target: new THREE.Vector3(0, 0.4, 0) },
      { pos: new THREE.Vector3(0, 14.5 * distScale, 0.01 * zSign), target: new THREE.Vector3(0, 0, 0) },
      { pos: new THREE.Vector3(0, 10.6 * distScale, -10.8 * zSign * distScale), target: new THREE.Vector3(0, 0.4, 0) },
    ];
  }

  private setCameraPreset(index: number): void {
    if (this.viewLocked || this.dragOriginSquare) return;
    const presets = this.getCameraPresets();
    this.cameraPresetIndex = ((index % presets.length) + presets.length) % presets.length;
    const p = presets[this.cameraPresetIndex];
    const dur = this.prefs.reducedMotion ? 0.05 : this.prefs.orbitFeel === 'snappy' ? 0.32 : 0.55;
    this.orbitLift = 0;
    this.boardFov = this.presetFov();
    this.tweenCameraTo(p.pos, p.target, dur, this.boardFov);
    this.setGroupActive('camera-view-select', 'data-cam', String(this.cameraPresetIndex));
  }

  private cycleCameraView(): void {
    if (this.isAnimating || this.isEndingCinematic) return;
    this.setCameraPreset(this.cameraPresetIndex + 1);
  }

  private tweenCameraTo(toPos: THREE.Vector3, toTarget: THREE.Vector3, duration = 0.55, toFov?: number): void {
    // Interpolate presets around the court. A straight chord between opposite
    // sides crosses the polar singularity and abruptly flips the board.
    const orbit = toFov === undefined ? undefined : {
      from: new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target)),
      to: new THREE.Spherical().setFromVector3(toPos.clone().sub(toTarget)),
    };
    if (orbit) {
      const arc = orbit.to.theta - orbit.from.theta;
      orbit.to.theta = orbit.from.theta + Math.atan2(Math.sin(arc), Math.cos(arc));
    }
    this.camTween = {
      active: true,
      fromPos: this.camera.position.clone(),
      toPos: toPos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: toTarget.clone(),
      progress: 0,
      duration: Math.max(0.05, duration),
      fromFov: this.camera.fov,
      toFov: toFov ?? this.camera.fov,
      orbit,
    };
  }

  private async openPuzzles(): Promise<void> {
    if (!this.assetsReady) return;
    if (!this.puzzles) {
      const { PuzzleController } = await import('../puzzles/controller');
      const arenas = (['B', 'A', 'C', 'legacy'] as const).map((id) => ({ id, label: rooms[id].name }));
      this.puzzles = new PuzzleController({
        root: this.appEl,
        arenas,
        onEnterPuzzleMode: () => {
          this.voice?.close();
          this.engine.cancelSearch();
          this.puzzleSnapshot = {
            fen: this.chess.fen(),
            history: this.chess.history(),
            humanColor: this.humanColor,
            gameMode: this.gameMode,
            matchStarted: this.matchStarted,
            visualStyle: this.prefs.visualStyle,
            reducedMotion: this.prefs.reducedMotion,
            environment: this.cathedral?.id ?? this.prefs.environment,
            whiteTimeMs: this.whiteTimeMs,
            blackTimeMs: this.blackTimeMs,
            clockOwner: this.clockOwner,
          };
          this.clockOwner = null;
          this.appEl.setAttribute('data-puzzle-active', 'true');
          this.mainMenuOpen = false;
          this.mainMenuEl.classList.add('hidden');
          this.controls.enabled = true;
        },
        onExitPuzzleMode: () => {
          this.appEl.removeAttribute('data-puzzle-active');
          const snap = this.puzzleSnapshot;
          this.puzzleSnapshot = undefined;
          if (snap) {
            this.chess = new Chess();
            if (snap.history.length) {
              for (const san of snap.history) {
                try { this.chess.move(san); } catch { break; }
              }
            } else {
              this.chess.load(snap.fen);
            }
            this.humanColor = snap.humanColor;
            this.gameMode = snap.gameMode;
            this.matchStarted = snap.matchStarted;
            this.whiteTimeMs = snap.whiteTimeMs;
            this.blackTimeMs = snap.blackTimeMs;
            this.clockOwner = snap.clockOwner;
            this.prefs.reducedMotion = snap.reducedMotion;
            if (this.prefs.visualStyle !== snap.visualStyle) {
              this.selectStyle(snap.visualStyle);
            }
            this.syncBoardFromChess();
            if (this.cathedral?.id !== snap.environment) {
              void this.installArena(snap.environment);
            }
          }
          this.openMainMenu();
          const meta = document.getElementById('menu-puzzles-meta');
          if (meta && this.puzzles) meta.textContent = `Rating ${this.puzzles.getRatingBadge()}`;
        },
        applyPresentation: async ({ arenaId, visualStyle, reducedAnimations }) => {
          const env = (Object.hasOwn(rooms, arenaId) ? arenaId : this.prefs.environment) as Environment;
          this.prefs.reducedMotion = reducedAnimations;
          if (this.prefs.visualStyle !== visualStyle) {
            this.selectStyle(visualStyle);
          }
          if (this.cathedral?.id !== env) {
            this.showLoading(env);
            await this.installArena(env);
            await this.revealArena();
          }
        },
        loadPosition: (fen, playerColor) => {
          this.clearSelection();
          this.chess.load(fen);
          this.humanColor = playerColor;
          this.syncBoardFromChess();
          this.setCameraPreset(0);
        },
        animateMove: async (from, to, promotion, fast) => {
          this.clearSelection();
          const move = this.chess.move({ from, to, promotion });
          if (!move) {
            this.syncBoardFromChess();
            return;
          }
          const attacker = this.pieceRigs.get(from);
          const victimSq = move.flags.includes('e')
            ? `${to[0]}${move.color === 'w' ? parseInt(to[1], 10) - 1 : parseInt(to[1], 10) + 1}`
            : to;
          const victim = move.captured ? this.pieceRigs.get(victimSq) : undefined;
          if (!attacker || fast || this.prefs.reducedMotion) {
            this.syncBoardFromChess();
            if (move.captured) this.audio.playUiConfirm();
            else this.audio.playSelect();
            return;
          }
          this.isAnimating = true;
          try {
            if (victim) {
              this.pieceRigs.delete(from);
              this.pieceRigs.delete(victimSq);
              await this.presentCapture(attacker, victim, from, to, () => {
                this.piecesGroup.remove(victim.root);
              });
            } else {
              await this.movePiece(attacker, from, to, 0.16);
              this.audio.playSelect();
            }
          } finally {
            this.isAnimating = false;
            this.syncBoardFromChess();
          }
        },
        highlightSquares: (sq) => {
          this.board.clearHighlights();
          if (sq.lastFrom) this.board.setHighlight(sq.lastFrom, 'last');
          if (sq.lastTo) this.board.setHighlight(sq.lastTo, 'last');
          if (sq.from) this.board.setHighlight(sq.from, 'selected');
          if (sq.to) this.board.setHighlight(sq.to, 'move');
          if (sq.wrong) this.board.setHighlight(sq.wrong, 'capture');
        },
        clearHighlights: () => {
          this.board.clearHighlights();
        },
        playSound: (kind) => {
          if (kind === 'correct') this.audio.playUiConfirm();
          else if (kind === 'complete') this.audio.playMatchStart();
          else if (kind === 'hint') this.audio.playSelect();
          else if (kind === 'wrong') this.audio.playUiSelect();
          else this.audio.playSelect();
        },
        checkAlternative: (fen, cand, exp) => this.engine.isWinningAlternative(fen, cand, exp, 240),
        cancelAlternative:()=>this.engine.dispose(),
        openAR: training=>this.enterTabletop(false,{...training,
          checkAlternative:async(fen,candidate,expected)=>await this.engine.ensureReady() &&
            this.engine.isWinningAlternative(fen,candidate,expected,240)}),
      });
    }
    await this.puzzles.openDashboard();
    const meta = document.getElementById('menu-puzzles-meta');
    if (meta && this.puzzles) meta.textContent = `Rating ${this.puzzles.getRatingBadge()}`;
  }

  private isHumanTurn(): boolean {
    if (this.puzzles?.isActive) {
      return this.puzzles.canPlayerMove;
    }
    if (
      this.mainMenuOpen ||
      this.reviewActive ||
      this.isEndingCinematic ||
      this.matchEnded ||
      this.clockExpired ||
      this.chess.isGameOver()
    ) {
      return false;
    }
    if (this.gameMode === 'online') {
      const r = this.online.state;
      if (!r || !this.online.connected || this.online.pending || r.phase !== 'play' ||
          r.turn !== this.humanColor || r.fen !== this.chess.fen()) return false;
    }
    if (this.gameMode === 'local') return true;
    return this.chess.turn() === this.humanColor;
  }

  private boardInputColor(): PieceColor | null {
    if (this.showcaseSandbox) {
      return this.isAnimating ? null : this.showcaseSandbox.color;
    }
    if (this.puzzles?.isActive) {
      if (this.pendingPromotion || this.isAnimating || !this.puzzles.canPlayerMove) return null;
      return this.puzzles.playerColor;
    }
    if (this.pendingPromotion || this.isEndingCinematic || this.matchEnded || this.clockExpired ||
        this.mainMenuOpen || this.reviewActive || this.chess.isGameOver()) return null;
    if (!this.isAnimating && this.isHumanTurn()) return this.chess.turn();
    if (!this.prefs.premove || !this.matchStarted || this.gameMode === 'local') return null;
    if (this.gameMode === 'online' && (!this.online.connected || this.online.state?.phase !== 'play' ||
        this.online.pending)) return null;
    // During the opponent's animation chess.js may already show our turn.
    if (this.isAnimating && this.chess.turn() === this.humanColor && this.animationSide === this.humanColor) return null;
    return this.humanColor;
  }

  private queuePremove(move: MoveIntent): void {
    this.premove = move;
    this.clearSelection();
  }

  private clearPremove(): void {
    if (this.pendingPromotion?.premove) {
      this.pendingPromotion = null;
      this.setClockModalVisible(this.promoModalEl, false);
    }
    if (!this.premove) return;
    this.premove = undefined;
    this.refreshHighlights();
  }

  private playPremove(): boolean {
    if (!this.premove || this.isAnimating || this.dragOriginSquare || this.pendingPromotion ||
        !this.isHumanTurn()) return false;
    const { from, to, promotion } = this.premove;
    this.clearPremove();
    // Check the real position, including checks, pins and special moves.
    if (!this.chess.moves({ square: from as Square, verbose: true })
        .some(move => move.to === to && move.promotion === promotion)) return false;
    void this.performMove(from, to, promotion);
    return true;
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

  private holdPiece(square: string, pointerId: number): void {
    this.heldPointer = pointerId;
    this.heldAt = performance.now();
    this.dragOriginSquare = square;
    this.controls.enabled = false;
    this.controls.cancelWheelZoom();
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
    const held = this.heldPointer !== null;
    this.heldPointer = null;
    this.heldAt = 0;
    this.dragOriginSquare = null;
    this.isDraggingPiece = false;
    this.dragHoverSquare = null;
    this.ghostGroup.clear();
    this.ghostRig = null;
    this.restoreCaptureCamera?.();
    this.restoreCaptureCamera = undefined;
    if (held) this.controls.enabled = !this.mainMenuOpen && !this.viewLocked &&
      !this.animator.capturing && !this.isEndingCinematic;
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

  private handleBoardClick(sq: string | null): void {
    if (this.showcaseSandbox) {
      if (!sq || this.isAnimating) return;
      const legal = this.getShowcaseLegalMoves();
      if (legal.captures.has(sq)) {
        void this.performShowcaseCapture(sq);
      } else if (legal.moves.has(sq)) {
        void this.performShowcaseMove(sq);
      } else if (sq === this.showcaseSandbox.from) {
        this.audio.playSelect();
        this.refreshShowcaseHighlights();
      }
      return;
    }
    const color = this.boardInputColor();
    if (!color) return;
    if (!sq) {
      this.clearSelection();
      return;
    }

    if (this.selectedSquare && this.chooseBoardMove(this.selectedSquare, sq)) return;

    if (this.chess.get(sq as Square)?.color === color) {
      this.selectedSquare = sq;
      this.legalMovesForSelected = this.chess.moves({ square: sq as Square, verbose: true });
      this.audio.playSelect();
      this.refreshHighlights();
    } else {
      this.clearSelection();
    }
  }

  private chooseBoardMove(from: string, to: string): boolean {
    if (this.showcaseSandbox) {
      if (this.isAnimating || from !== this.showcaseSandbox.from) return false;
      const legal = this.getShowcaseLegalMoves();
      if (legal.captures.has(to)) {
        void this.performShowcaseCapture(to);
        return true;
      }
      if (legal.moves.has(to)) {
        void this.performShowcaseMove(to);
        return true;
      }
      return false;
    }
    const color = this.boardInputColor();
    const piece = this.chess.get(from as Square);
    if (!piece || piece.color !== color || from === to) return false;
    if (this.puzzles?.isActive) {
      const p = this.chess.get(from as Square);
      if (!p || p.color !== this.puzzles.playerColor || from === to) return false;
      if (this.chess.get(to as Square)?.color === this.puzzles.playerColor) return false;
      if (!this.chess.moves({ square: from as Square, verbose: true }).some(move => move.to === to)) return false;
      if (p.type === 'p' && to[1] === (p.color === 'w' ? '8' : '1')) {
        this.pendingPromotion = { from, to, premove: false };
        document.getElementById('promotion-ar')!.hidden = true;
        this.setClockModalVisible(this.promoModalEl, true);
        return true;
      }
      void this.puzzles.submitMove(from, to);
      return true;
    }
    const premove = this.isAnimating || !this.isHumanTurn();
    const legal = premove
      ? this.canQueueMove(from, to, piece)
      : this.chess.moves({ square: from as Square, verbose: true }).some(move => move.to === to);
    if (!legal) return false;
    if (piece.type === 'p' && to[1] === (piece.color === 'w' ? '8' : '1')) {
      this.pendingPromotion = { from, to, premove };
      document.getElementById('promotion-ar')!.hidden = premove;
      this.setClockModalVisible(this.promoModalEl, true);
    } else if (premove) {
      this.queuePremove({ from, to });
    } else {
      this.clearPremove();
      void this.performMove(from, to);
    }
    return true;
  }

  private canQueueMove(from: string, to: string, piece: { color: PieceColor; type: PieceType }): boolean {
    if (this.chess.get(to as Square)?.color === piece.color) return false;
    const file = to.charCodeAt(0) - from.charCodeAt(0);
    const rank = Number(to[1]) - Number(from[1]);
    const x = Math.abs(file);
    const y = Math.abs(rank);
    switch (piece.type) {
      case 'p': {
        const forward = piece.color === 'w' ? 1 : -1;
        // A diagonal target can become a capture or en passant after the reply.
        return (x <= 1 && rank === forward) ||
          (x === 0 && rank === 2 * forward && from[1] === (piece.color === 'w' ? '2' : '7'));
      }
      case 'k':
        return (x <= 1 && y <= 1) || (y === 0 && x === 2 && from === (piece.color === 'w' ? 'e1' : 'e8') &&
          this.chess.getCastlingRights(piece.color)[file > 0 ? 'k' : 'q']);
      case 'n':
        return x * y === 2;
      case 'b':
        return x === y;
      case 'r':
        return x === 0 || y === 0;
      case 'q':
        return x === y || x === 0 || y === 0;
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

    if (this.premove) {
      this.board.setHighlight(this.premove.from, 'premove');
      this.board.setHighlight(this.premove.to, 'premove');
    }

    if (!this.reviewActive && this.chess.inCheck()) {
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

  private get inkReduced() {
    return this.prefs.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  private async movePiece(rig: PieceRig, from: string, to: string, turnTime: number) {
    if (this.inkMotion) {
      const reduced = this.inkReduced;
      this.inkMotion.begin(rig, to, this.effectiveQuality === 'low', reduced);
      if (!reduced) this.audio.playManhwaMove(rig.type);
      await this.animator.dash(rig, squareToWorld(to), this.inkMotion, reduced);
    } else {
      await this.animator.walkTo(rig, squareToWorld(from), squareToWorld(to), false);
      await this.animator.rotateTowards(rig, rig.color === 'w' ? Math.PI : 0, turnTime);
    }
  }

  private pickAttackVariant(type: PieceType, override?: number): number {
    if (typeof override === 'number') return ((override % 3) + 3) % 3;
    const prev = this.lastStyleByPiece.get(type) ?? -1;
    const next = (prev + 1) % 3;
    this.lastStyleByPiece.set(type, next);
    return next;
  }

  private async presentCapture(
    attacker: PieceRig, victim: PieceRig, from: string, to: string, remove: () => void, overrideVariant?: number
  ): Promise<void> {
    const enabled = this.controls.enabled;
    const illustrated = !!this.portraits;
    this.inkMotion?.cancel();
    const reduced = illustrated ? this.inkReduced : this.prefs.reducedMotion;
    const moveCamera = !this.dragOriginSquare && !this.viewLocked && this.prefs.cinematicCam && !reduced;
    const position = this.camera.position.clone();
    const target = this.controls.target.clone();
    const pose = this.computeCinematicCapturePose(from, to, position, target, attacker.type);
    const pending = this.camTween;
    const frame = (weight: number, seconds = 0) => {
      if (this.charge) this.charge.time = seconds;
      if (!moveCamera || this.dragOriginSquare) return;
      this.camera.position.lerpVectors(position, pose.pos, weight);
      if (this.charge) this.camera.position.y += this.charge.recoil;
      this.controls.target.lerpVectors(target, pose.target, weight);
    };
    this.controls.enabled = false;
    // A preview can start while a preset is still easing home. Pause that
    // movement too when a spell is viewed with camera motion disabled.
    if (moveCamera || illustrated || attacker.type === 'b' || attacker.type === 'k' || attacker.type === 'q') this.camTween = null;
    this.skipCinematicBtnEl.classList.remove('hidden');
    this.setCinematicHudActive(true, `${PIECE_NAMES[attacker.type]} · ${illustrated ? attacks[attacker.type][0] : ATTACK_TITLES[attacker.type]}`);
    try {
      if (illustrated && this.portraits) {
        const styleIdx = this.pickAttackVariant(attacker.type, overrideVariant);
        this.charge = new InkCapture(this.canvas, this.portraits, attacker, victim,
          this.effectiveQuality === 'low', reduced, this.gameMode === 'online',
          this.composition++, this.animator.speedMultiplier, styleIdx);
        if (!reduced) {
          this.audio.playCombatCue('manhwa_panel_cutin', { gain: 0.78, channel: 'manhwa_panel', cooldownMs: 250 });
        }
        if (moveCamera) {
          const push = THREE.MathUtils.smoothstep(this.camera.aspect,.65,1.45);
          pose.pos.lerp(pose.target,(attacker.type === 'n' ? .21 : .11)*push);
          pose.pos.y = Math.max(pose.pos.y,3.35);
          pose.target.lerp(squareToWorld(to).setY(1.18),.28*push);
        }
      }
      // Keep the celestial source suspended inside the clear central nave.
      // The open sanctum has extra headroom. No ray extends into a ceiling.
      const height = { A: 4.2, B: 4.55, C: 3.95, legacy: 4.25 }[this.cathedral?.id ?? 'legacy'];
      if (moveCamera && this.effectiveQuality === 'high') this.pieceInstances.focusCapture(attacker, victim);
      await this.animator.executeCapture(attacker, victim, from, to, remove, frame, height, this.charge);
    } finally {
      this.pieceInstances.endCapture();
      this.charge?.close();
      this.charge = undefined;
      const restore = () => {
        frame(0);
        this.camTween = pending;
        if (moveCamera) {
          this.previousDistance = this.controls.getDistance();
          this.camera.lookAt(target);
        }
      };
      if (moveCamera && this.dragOriginSquare) this.restoreCaptureCamera = restore;
      else restore();
      this.controls.enabled = !this.dragOriginSquare && !this.viewLocked && (enabled || !this.mainMenuOpen);
      this.skipCinematicBtnEl.classList.add('hidden');
      this.setCinematicHudActive(false);
    }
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
    target.y = pieceType === 'q' ? 2.16 : pieceType === 'b' ? 1.2 : pieceType === 'k' ? 1.16 : 0.95;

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
      const profile = pieceType === 'b' || pieceType === 'q' || pieceType === 'k';
      viewDir = perp.multiplyScalar(profile ? 0.72 : 0.42).addScaledVector(camDirXZ, profile ? 0.28 : 0.58).normalize();
    }

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = Math.max(0.4, this.camera.aspect);
    const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * aspect);

    const pad = pieceType === 'q' || pieceType === 'b' ? 1.48 : 1.75;
    const needHalfW = Math.max(2.2, span * 0.5 + pad);
    const needHalfH = pieceType === 'q' ? 3.05 : 2.25;
    const distW = needHalfW / Math.max(0.2, Math.tan(hFov * 0.5));
    const distH = needHalfH / Math.max(0.2, Math.tan(vFov * 0.5));
    const zoomDist = THREE.MathUtils.clamp(Math.max(distW, distH) * 1.12, 6.2, 15.5);

    const pos = target.clone().addScaledVector(viewDir, zoomDist);
    pos.y = THREE.MathUtils.clamp(2.5 + zoomDist * 0.25, 3.2, 6.2);
    pos.x = THREE.MathUtils.clamp(pos.x, -15.2, 15.2);
    pos.z = THREE.MathUtils.clamp(pos.z, -16.2, 22.0);
    // Keep the player's side of the board. Ease the push in for very distant
    // or near-vertical views and keep both ends in frame on narrow screens.
    const offset = savedCamPos.clone().sub(savedTarget);
    const pull = THREE.MathUtils.smoothstep(offset.length(), 15, 32);
    const overhead = THREE.MathUtils.smoothstep(offset.normalize().y, 0.8, 1);
    const blend = Math.max(pull*0.68, overhead*0.84, THREE.MathUtils.smoothstep(distW, 14, 26));
    pos.lerp(savedCamPos, blend);
    target.lerp(savedTarget, blend);
    return { pos, target };
  }

  private async performMove(fromSq: string, toSq: string, promotion?: 'q' | 'r' | 'b' | 'n', approved = false): Promise<void> {
    if (this.isAnimating) return;
    if (this.gameMode === 'online' && !approved) {
      if (this.isHumanTurn()) {
        this.voiceRevision++;
        this.voice?.moving();
        this.online.send({type:'move',uci:fromSq+toSq+(promotion || '')});
      }
      return;
    }
    this.updateMatchClock();
    if (this.matchEnded || this.clockExpired) return;
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    this.aiGeneration++;
    this.engine.cancelSearch();

    const prevClocks = { whiteMs: this.whiteTimeMs, blackMs: this.blackTimeMs };
    this.voiceRevision++;
    this.voice?.moving();
    const move = this.chess.move({ from: fromSq, to: toSq, promotion });
    this.animationSide = move.color;
    this.clockOwner = null;
    this.isAnimating = true;
    if (!this.prefs.premove || move.color === this.humanColor || this.gameMode === 'local') this.clearSelection();
    this.clockSnapshots.push(prevClocks);
    if (!approved && this.prefs.timeControlSec > 0 && this.prefs.timeIncrementSec > 0) {
      const incMs = this.prefs.timeIncrementSec * 1000;
      if (move.color === 'w') this.whiteTimeMs += incMs;
      else this.blackTimeMs += incMs;
    }
    this.syncClockVisuals();

    const attacker = this.pieceRigs.get(fromSq);
    if (!attacker) {
      this.syncBoardFromChess();
      this.isAnimating = false;
      this.animationSide = undefined;
      this.updateMatchClock();
      return;
    }

    let victimSq = toSq;
    if (move.flags.includes('e')) {
      const rank = move.color === 'w' ? parseInt(toSq[1], 10) - 1 : parseInt(toSq[1], 10) + 1;
      victimSq = `${toSq[0]}${rank}`;
    }
    const victim = move.captured ? this.pieceRigs.get(victimSq) : undefined;

    try {
      if (victim) {
        this.pieceRigs.delete(fromSq);
        this.pieceRigs.delete(victimSq);
        await this.presentCapture(attacker, victim, fromSq, toSq, () => {
          this.piecesGroup.remove(victim.root);
          if (victim.color === 'w') this.capturedWhite.push(victim.type);
          else this.capturedBlack.push(victim.type);
        });
      } else {
        this.pieceRigs.delete(fromSq);
        await this.movePiece(attacker,fromSq,toSq,.16);
      }

      if (move.flags.includes('k') || move.flags.includes('q')) {
        const rank = move.color === 'w' ? '1' : '8';
        const rookFrom = move.flags.includes('k') ? `h${rank}` : `a${rank}`;
        const rookTo = move.flags.includes('k') ? `f${rank}` : `d${rank}`;
        const rookRig = this.pieceRigs.get(rookFrom);
        if (rookRig) {
          this.pieceRigs.delete(rookFrom);
          await this.movePiece(rookRig,rookFrom,rookTo,.15);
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
        if (!this.finish) {
          this.vfx.spawnShockwave(pos, 0xffd982, 2.2, 0.5);
          this.vfx.spawnSparks(pos.clone().setY(0.8), 0xffd982, 18, 3.2);
        } else {
          const pType = move.promotion as 'q' | 'r' | 'b' | 'n';
          this.inkScenes?.playPromotion(move.color, pType, this.effectiveQuality === 'low', this.inkReduced);
          this.audio.playManhwaPromotion(pType);
        }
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
    } catch (error) {
      // The chess move is committed. Rebuild visuals if presentation failed.
      console.error('Move presentation interrupted', error);
      this.syncBoardFromChess();
      this.recomputeCapturedFromBoard();
    } finally {
      this.isAnimating = false;
      this.animationSide = undefined;
      this.updateMatchClock();
      this.syncClockVisuals();
    }

    this.lastMoveSquares = [fromSq, toSq];
    this.refreshHighlights();
    this.updateHUD();

    if (this.chess.inCheck() && !this.chess.isCheckmate()) {
      if (this.inkMotion) {
        const square = this.findKingSquare(this.chess.turn());
        const opp: PieceColor = this.chess.turn() === 'w' ? 'b' : 'w';
        const doubleCheck = square ? this.chess.attackers(square as Square, opp).length >= 2 : false;
        if (!this.audio.playCombatCue('manhwa_check_banner', { gain: 0.88, rate: doubleCheck ? 1.12 : 1.0, channel: 'manhwa_check', cooldownMs: 300 })) this.audio.playCheck();
        const king = square && this.pieceRigs.get(square);
        if (king) this.inkMotion.check(king, this.effectiveQuality === 'low', this.inkReduced, doubleCheck);
      } else {
        this.audio.playCheck();
      }
    }

    if (this.queuedView) {
      const next = this.queuedView;
      this.queuedView = undefined;
      if (!this.chess.isGameOver()) queueMicrotask(() => this.requestView(next));
    }
    if (approved) return;
    if (this.chess.isGameOver()) {
      void this.triggerChessGameOver();
      return;
    }

    if (this.playPremove()) return;
    this.voice?.resume();
    if (this.gameMode === 'ai' && this.chess.turn() !== this.humanColor && !this.mainMenuOpen) {
      this.scheduleAIMove();
    }
  }

  private scheduleAIMove(): void {
    if (this.arOpening) return;
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
    }
    const scheduledGen = ++this.aiGeneration;

    this.aiTimerId = window.setTimeout(() => {
      this.aiTimerId = null;
      void (async () => {
        if (
          scheduledGen !== this.aiGeneration || document.hidden || this.arOpening ||
          this.mainMenuOpen ||
          this.reviewActive ||
          this.matchEnded ||
          this.clockExpired ||
          this.chess.isGameOver() ||
          this.isAnimating ||
          this.isEndingCinematic ||
          this.chess.turn() === this.humanColor
        ) {
          return;
        }

        const aiColor = this.chess.turn();
        const remainingMs =
          this.prefs.timeControlSec > 0 ? (aiColor === 'w' ? this.whiteTimeMs : this.blackTimeMs) : undefined;
        const snapshot = new Chess(this.chess.fen());
        const move = await this.engine.chooseMove(snapshot, this.prefs.aiElo, remainingMs);

        if (
          !move ||
          scheduledGen !== this.aiGeneration || document.hidden || this.arOpening ||
          this.mainMenuOpen ||
          this.reviewActive ||
          this.matchEnded ||
          this.clockExpired ||
          this.chess.isGameOver() ||
          this.isAnimating ||
          this.isEndingCinematic ||
          this.chess.fen() !== snapshot.fen() || this.chess.turn() !== aiColor
        ) {
          return;
        }

        void this.performMove(move.from, move.to, move.promotion);
      })();
    }, 280);
  }

  private undoMove(): void {
    if (this.gameMode === 'online') return;
    if (this.gameMode === 'ai' && this.humanColor === 'b' && this.chess.history().length <= 1) return;
    if (this.isAnimating || this.isEndingCinematic || this.reviewActive || this.mainMenuOpen) return;

    this.aiGeneration++;
    this.engine.cancelSearch();
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    if (this.chess.history().length === 0) return;

    this.clockOwner = null;
    this.voice?.close();
    this.voiceRevision++;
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
    this.matchEnded = false;
    this.cathedral?.setBrazierExtinguished(null);
    this.setClockModalVisible(this.gameOverModalEl, false);

    this.lastMoveSquares = null;
    this.recomputeCapturedFromBoard();
    this.syncBoardFromChess();
    this.clearSelection();
    this.updateHUD();
    this.syncClockVisuals();
  }

  private resetMatch(): void {
    if (this.isAnimating || this.isEndingCinematic) return;
    this.voice?.close();
    if (this.viewLocked) this.lockView(false);
    this.voiceMatch++;
    this.aiGeneration++;
    this.engine.notifyNewGame();
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }

    this.queuedView = undefined;
    this.reviewActive = false;
    this.reviewSans = [];
    this.reviewControlsEl.classList.add('hidden');
    this.clearDragState();
    this.controls.enabled = !this.mainMenuOpen && !this.viewLocked;
    this.chess.reset();
    this.resetClocks();
    this.cathedral?.setBrazierExtinguished(null);
    this.matchEnded = false;
    this.lastEndingDetails = null;
    this.matchStartTimeMs = performance.now();
    this.matchDurationSec = 0;
    this.lastMoveSquares = null;
    this.capturedWhite = [];
    this.capturedBlack = [];
    this.setClockModalVisible(this.gameOverModalEl, false);
    this.syncBoardFromChess();
    this.clearSelection();
    this.updateHUD();
    this.setCameraPreset(0);


    if (this.gameMode === 'ai' && this.humanColor === 'b' && !this.mainMenuOpen) {
      this.scheduleAIMove();
    }
  }

  private openNewMatchModal(): void {
    if (this.isAnimating || this.isEndingCinematic || this.pendingPromotion) return;
    if (this.aiTurnPending()) {
      this.aiGeneration++;
      this.engine.cancelSearch();
    }
    this.syncMatchPanelsFromState();
    this.newMatchModalEl.querySelector<HTMLInputElement>(`input[name="arena"][value="${this.prefs.environment}"]`)!.checked = true;
    document.getElementById('btn-confirm-new-match')!.textContent = this.hasResumableMatch() ? 'Replace Match' : 'Begin Match';
    this.setClockModalVisible(this.newMatchModalEl, true);
    this.audio.playMenuOpen();
  }

  private aiTurnPending() {
    return this.matchStarted && !this.mainMenuOpen && !this.matchEnded && !this.reviewActive &&
      this.gameMode === 'ai' && this.chess.turn() !== this.humanColor;
  }

  private cancelNewMatch() {
    this.setClockModalVisible(this.newMatchModalEl, false);
    if (this.aiTurnPending()) this.scheduleAIMove();
  }

  private resetClocks(): void {
    this.clockOwner = null;
    const initialMs = Math.max(0, this.prefs.timeControlSec) * 1000;
    this.whiteTimeMs = initialMs;
    this.blackTimeMs = initialMs;
    this.clockExpired = false;
    this.clockSnapshots = [];
    this.updateMatchClock();
    this.syncClockVisuals();
  }

  private setClockModalVisible(modal: HTMLElement, visible: boolean): void {
    if (visible) this.voice?.close();
    const wasHidden = modal.classList.contains('hidden');
    modal.classList.toggle('hidden', !visible);
    if (visible && wasHidden) {
      this.returnFocus = document.activeElement as HTMLElement | null;
      modal.querySelector('.rpg-scroll-area')?.scrollTo({top: 0, behavior: 'instant'});
      const focus = modal.querySelector<HTMLElement>('.tab-btn.active, input[name="arena"]:checked')
        ?? modal.querySelector<HTMLElement>('button:enabled:not(.hidden)');
      focus?.focus({preventScroll: true});
      if (focus?.matches('.tab-btn')) focus.scrollIntoView({block: 'nearest', inline: 'nearest'});
    } else if (!visible && !wasHidden) {
      this.returnFocus?.focus({preventScroll: true});
      this.returnFocus = null;
    }
    this.updateMatchClock();
  }

  private updateMatchClock(): void {
    if (this.gameMode === 'online' && this.online.state) {
      this.clockOwner = this.isClockRunning() ? this.online.state.turn : null;
      this.whiteTimeMs = this.online.time('w');
      this.blackTimeMs = this.online.time('b');
      return;
    }
    const now = performance.now();
    const elapsed = now - this.clockSampleMs;
    const owner = this.clockOwner;
    this.clockSampleMs = now;
    if (owner !== null) {
      const balance = owner === 'w' ? 'whiteTimeMs' : 'blackTimeMs';
      this[balance] = Math.max(0, this[balance] - elapsed);
      if (this[balance] === 0) {
        this.clockOwner = null;
        this.handleClockTimeout(owner);
        return;
      }
    }
    this.clockOwner = this.isClockRunning() ? this.chess.turn() : null;
  }

  private isClockRunning(): boolean {
    if (this.gameMode === 'online') return this.online.state?.phase === 'play' && !!this.online.state.base;
    if (!this.matchStarted || this.mainMenuOpen || this.reviewActive || this.matchEnded || this.isEndingCinematic) return false;
    if (this.arOpening || this.prefs.timeControlSec <= 0) return false;
    if (this.clockExpired || this.chess.isGameOver()) return false;
    if (this.isAnimating || document.hidden) return false;
    if (!this.settingsModalEl.classList.contains('hidden')) return false;
    if (!this.newMatchModalEl.classList.contains('hidden')) return false;
    if (!this.creditsModalEl.classList.contains('hidden')) return false;
    if (!this.promoModalEl.classList.contains('hidden')) return false;
    if (!this.gameOverModalEl.classList.contains('hidden')) return false;
    return true;
  }

  private syncClockVisuals(): void {
    this.shownWhite = Math.ceil(this.whiteTimeMs / 1000);
    this.shownBlack = Math.ceil(this.blackTimeMs / 1000);
    this.shownOwner = this.clockOwner;
    const state: ClockVisualState = {
      whiteMs: this.whiteTimeMs,
      blackMs: this.blackTimeMs,
      activeColor: this.gameMode === 'online' ? this.online.state!.turn : this.chess.turn(),
      running: this.isClockRunning(),
      unlimited: this.gameMode === 'online' ? !this.online.state?.base : this.prefs.timeControlSec <= 0,
    };
    this.cathedral?.setClockState(state);
    this.clockLabels?.forEach((label, index) => {
      const remaining = index === 0 ? state.whiteMs : state.blackMs;
      const time = displayTime(remaining, state.unlimited);
      if (label.textContent !== time) label.textContent = time;
      label.classList.toggle('running', state.running && state.activeColor === (index === 0 ? 'w' : 'b'));
      label.classList.toggle('urgent', !state.unlimited && remaining <= 30000);
    });
  }

  private isTimeoutInsufficientMaterial(winner: PieceColor): boolean {
    // Under standard chess rules, timeout vs. insufficient mating material results in a draw
    const board = this.chess.board();
    const winnerPieces: PieceType[] = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell && cell.color === winner && cell.type !== 'k') {
          winnerPieces.push(cell.type);
        }
      }
    }
    if (winnerPieces.length === 0) return true;
    if (winnerPieces.length === 1 && (winnerPieces[0] === 'n' || winnerPieces[0] === 'b')) return true;
    return false;
  }

  private handleClockTimeout(loser: PieceColor, fromAR = false): void {
    if (this.matchEnded || this.clockExpired || this.chess.isGameOver()) return;
    this.clockExpired = true;
    this.voice?.close();
    this.aiGeneration++;
    this.engine.cancelSearch();
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    this.clearDragState();
    this.clearSelection();
    this.cathedral?.setBrazierExtinguished(loser);
    this.syncClockVisuals();

    const winner: PieceColor = loser === 'w' ? 'b' : 'w';
    const winnerFaction = winner === 'w' ? 'Marble' : 'Obsidian';
    const loserFaction = loser === 'w' ? 'Marble' : 'Obsidian';

    if (this.isTimeoutInsufficientMaterial(winner)) {
      void this.runUnifiedMatchEnding({
        outcome: 'draw',
        winner: null,
        loser: null,
        kind: 'draw',
        kicker: 'Draw',
        title: 'A Kingdom Undivided.',
        reason: `${loserFaction} ran out of time, but ${winnerFaction} lacks sufficient mating material.`,
      }, fromAR);
      return;
    }

    const isLocal = this.gameMode === 'local';
    const humanWon = isLocal || winner === this.humanColor;
    const title = isLocal
      ? winner === 'w'
        ? 'The Marble Kingdom Prevails.'
        : 'The Obsidian Kingdom Reigns.'
      : humanWon
        ? winner === 'w'
          ? 'The Marble Kingdom Prevails.'
          : 'The Obsidian Kingdom Reigns.'
        : 'The Crown Has Fallen.';

    const timepiece = this.cathedral?.clocks ? 'clock' : 'brazier';
    void this.runUnifiedMatchEnding({
      outcome: isLocal ? 'victory' : humanWon ? 'victory' : 'defeat',
      winner,
      loser,
      kind: 'timeout',
      kicker: isLocal ? `${winnerFaction} Victory` : humanWon ? 'Victory' : 'Defeat',
      title,
      reason: `Time Expired — ${loserFaction}’s ${timepiece} has gone dark.`,
    }, fromAR);
  }

  private describeDrawReason(): string {
    if (this.chess.isStalemate()) return 'Stalemate — The side to move has no legal moves.';
    if (this.chess.isInsufficientMaterial()) return 'Draw by Insufficient Material — Neither kingdom can force checkmate.';
    if (this.chess.isThreefoldRepetition()) return 'Draw by Threefold Repetition — Position repeated three times.';
    if (this.chess.isDraw()) return 'Draw by the Fifty-Move Rule or mutual impasse.';
    return 'The battle ends in a draw.';
  }

  private async triggerChessGameOver(fromAR = false): Promise<void> {
    this.voice?.close();
    if (this.matchEnded) return;

    if (this.chess.isCheckmate()) {
      const loser: PieceColor = this.chess.turn();
      const winner: PieceColor = loser === 'w' ? 'b' : 'w';
      const winnerFaction = winner === 'w' ? 'Marble' : 'Obsidian';
      const isLocal = this.gameMode === 'local';
      const humanWon = isLocal || winner === this.humanColor;

      const title = isLocal
        ? winner === 'w'
          ? 'The Marble Kingdom Prevails.'
          : 'The Obsidian Kingdom Reigns.'
        : humanWon
          ? winner === 'w'
            ? 'The Marble Kingdom Prevails.'
            : 'The Obsidian Kingdom Reigns.'
          : 'The Crown Has Fallen.';

      await this.runUnifiedMatchEnding({
        outcome: isLocal ? 'victory' : humanWon ? 'victory' : 'defeat',
        winner,
        loser,
        kind: 'checkmate',
        kicker: isLocal ? `${winnerFaction} Victory` : humanWon ? 'Victory' : 'Defeat',
        title,
        reason: `Checkmate — The ${loser === 'w' ? 'Marble' : 'Obsidian'} Monarch has fallen.`,
      }, fromAR);
    } else {
      await this.runUnifiedMatchEnding({
        outcome: 'draw',
        winner: null,
        loser: null,
        kind: 'draw',
        kicker: 'Draw',
        title: 'A Kingdom Undivided.',
        reason: this.describeDrawReason(),
      }, fromAR);
    }
  }

  private async sleepCinematic(ms: number): Promise<void> {
    const start = performance.now();
    while (performance.now() - start < ms) {
      if (this.endingSkipped) return;
      await new Promise((r) => window.setTimeout(r, 40));
    }
  }

  private skipEndingCinematic(): void {
    if (!this.isEndingCinematic) return;
    this.endingSkipped = true;
    this.camTween = null;
    this.vfx.clearCombat();
    this.inkScenes?.cancel();
    this.animator.abortCinematic();
    this.skipCinematicBtnEl.classList.add('hidden');
  }

  /**
   * Unified Match-Ending Cinematic Sequence (runs at most once per completed match).
   */
  private async runUnifiedMatchEnding(details: MatchEndingDetails, fromAR = false): Promise<void> {
    if (this.matchEnded) return;
    this.clearPremove();
    this.clearDragState();
    this.matchEnded = true;
    this.lastEndingDetails = details;
    this.matchDurationSec = Math.max(1, Math.round((performance.now() - this.matchStartTimeMs) / 1000));
    this.completedMatchCopyInit();

    this.aiGeneration++;
    this.engine.cancelSearch();
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }

    this.syncClockVisuals();
    this.handleEngineStatus('ready');

    if (fromAR) {
      // The tabletop already presented the final move and its effects.
      this.applyEndingStandingStates(details);
      this.showGameOverOverlay(details);
      return;
    }
    const mode: EndingCinematicMode = this.prefs.reducedMotion ? 'off' : this.prefs.endingCinematic;

    if (mode === 'off') {
      if (details.kind === 'checkmate' && details.loser) {
        const kingSq = this.findKingSquare(details.loser);
        const kingRig = kingSq ? this.pieceRigs.get(kingSq) : undefined;
        if (kingRig) {
          setPieceInstancedMode(kingRig, false);
          this.animator.abortCinematic();
          await this.animator.kingCheckmateDefeat(kingRig, 0.35);
          this.animator.resetCinematicAbort();
        }
      }
      this.applyEndingStandingStates(details);
      this.playEndingAudio(details);
      this.showGameOverOverlay(details);
      return;
    }

    const scale = mode === 'short' ? 0.48 : 1.0;
    if (this.viewLocked) this.lockView(false);
    this.isEndingCinematic = true;
    this.endingSkipped = false;
    this.animator.resetCinematicAbort();
    this.controls.enabled = false;
    this.skipCinematicBtnEl.classList.remove('hidden');

    const bannerText =
      details.kind === 'checkmate'
        ? 'Checkmate — Monarch Fallen'
        : details.kind === 'timeout'
          ? (this.cathedral?.clocks ? 'Time Expired — Clock Extinguished' : 'Time Expired — Brazier Extinguished')
          : 'A Kingdom Undivided';
    this.setCinematicHudActive(true, bannerText);
    this.audio.beginCombatDuck();

    try {
      if (details.kind === 'checkmate' && details.loser && details.winner) {
        const defeatedSq = this.findKingSquare(details.loser);
        const defeatedKing = defeatedSq ? this.pieceRigs.get(defeatedSq) : undefined;
        const winnerSq = this.findKingSquare(details.winner);
        const winnerKing = winnerSq ? this.pieceRigs.get(winnerSq) : undefined;

        // 0.0–0.8s Recognition beat
        await this.sleepCinematic(550 * scale);

        if (defeatedKing && defeatedSq) {
          setPieceInstancedMode(defeatedKing, false);
          if (this.inkScenes && !this.endingSkipped) {
            const checkers = this.chess.attackers(defeatedSq as Square, details.winner)
              .map(sq => this.pieceRigs.get(sq))
              .filter((rig): rig is PieceRig => Boolean(rig))
              .map(rig => ({ color: rig.color, type: rig.type }));
            const mateMs = this.inkReduced ? 1200 : mode === 'short' ? 2100 : 3800;
            this.inkScenes.playCheckmate(
              details.winner, details.loser, checkers, defeatedSq, mateMs,
              this.effectiveQuality === 'low', this.inkReduced
            );
            this.audio.playManhwaCheckmate();
          }
          // 0.8–2.0s Smoothly frame the defeated king at low three-quarter perspective
          const kPos = squareToWorld(defeatedSq);
          const dirToCam = this.camera.position.clone().sub(this.controls.target);
          dirToCam.y = 0;
          if (dirToCam.lengthSq() < 0.01) dirToCam.set(0, 0, 1);
          dirToCam.normalize();
          const closePos = kPos.clone().addScaledVector(dirToCam, 5.4);
          closePos.y = 2.65;
          if (!this.endingSkipped && !this.viewLocked) this.tweenCameraTo(closePos, kPos.clone().setY(0.82), 0.72 * scale);

          await this.sleepCinematic(620 * scale);
          // 2.0–4.5s Royal Disarmament & King Collapse opposite the fallen sword
          await this.animator.kingCheckmateDefeat(defeatedKing, scale);
        }

        // 4.5–6.2s Shift camera toward Victorious Kingdom + restrained faction aura
        if (!this.endingSkipped && winnerKing && winnerSq) {
          this.applyEndingStandingStates(details);
          const wPos = squareToWorld(winnerSq);
          const winHex = details.winner === 'w' ? 0x5ec2e6 : 0xe4a84b;
          const dirToCam = this.camera.position.clone().sub(this.controls.target);
          dirToCam.y = 0;
          if (dirToCam.lengthSq() < 0.01) dirToCam.set(0, 0, 1);
          dirToCam.normalize();
          const winCam = wPos.clone().addScaledVector(dirToCam, 6.2);
          winCam.y = 3.25;
          this.tweenCameraTo(winCam, wPos.clone().setY(0.95), 0.75 * scale);
          this.vfx.spawnMagicCircle(wPos, winHex, 0.92, 1.35 * scale);
          this.vfx.spawnSparks(wPos.clone().setY(1.1), winHex, 18, 2.5);
          this.playEndingAudio(details);
          await this.sleepCinematic(1250 * scale);
        } else {
          this.applyEndingStandingStates(details);
          this.playEndingAudio(details);
        }
      } else if (details.kind === 'timeout' && details.loser && details.winner) {
        // Frame the extinguished side's brazier/king briefly
        const sideX = details.loser === 'b' ? -5.8 : 5.8;
        const dial = this.cathedral?.clocks?.dialPosition(details.loser);
        const brazierTarget = dial ?? new THREE.Vector3(sideX, 1.35, 0);
        const brazierCam = dial
          ? new THREE.Vector3(dial.x * 0.24, 6.4, dial.z * 0.24 + 2.2)
          : new THREE.Vector3(sideX * 0.6, 3.8, 7.6);
        this.tweenCameraTo(brazierCam, brazierTarget, 0.75 * scale);
        await this.sleepCinematic(1200 * scale);
        this.applyEndingStandingStates(details);
        this.playEndingAudio(details);
      } else {
        // Draw — peaceful camera reveal of both standing kings (never destroy either king!)
        const wSq = this.findKingSquare('w');
        const bSq = this.findKingSquare('b');
        const mid =
          wSq && bSq ? squareToWorld(wSq).add(squareToWorld(bSq)).multiplyScalar(0.5) : new THREE.Vector3(0, 0.5, 0);
        this.tweenCameraTo(new THREE.Vector3(7.2, 8.6, 8.2), mid.setY(0.55), 0.9 * scale);
        if (wSq) this.vfx.spawnDustPuff(squareToWorld(wSq), 8, 1.2);
        if (bSq) this.vfx.spawnDustPuff(squareToWorld(bSq), 8, 1.2);
        this.playEndingAudio(details);
        await this.sleepCinematic(1600 * scale);
      }

      // Finish the illustrated sequence before the opaque results dialog.
      // Use the canvas lifecycle so Short, reduced motion and Skip stay in sync.
      const scenes = this.inkScenes;
      if (scenes && !this.endingSkipped) {
        const waitForArt = async () => {
          while (scenes.isActive && !this.endingSkipped && this.inkScenes === scenes) {
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          }
        };
        await waitForArt();
        if (!this.endingSkipped && this.inkScenes === scenes) {
          scenes.playEndgame(details.outcome, details.winner, details.loser,
            this.effectiveQuality === 'low', this.inkReduced, this.inkReduced ? 1200 : 2800 * scale);
          await waitForArt();
        }
      }
    } finally {
      this.audio.endCombatDuck();
      this.animator.resetCinematicAbort();
      this.skipCinematicBtnEl.classList.add('hidden');
      this.setCinematicHudActive(false);
      this.isEndingCinematic = false;
      this.controls.enabled = !this.mainMenuOpen && !this.viewLocked;
      this.showGameOverOverlay(details);
    }
  }

  private completedMatchCopyInit(): void {
    this.reviewSans = [...this.chess.history()];
    this.reviewPly = this.reviewSans.length;
  }

  private applyEndingStandingStates(details: MatchEndingDetails): void {
    if (details.winner) {
      this.pieceRigs.forEach((rig) => {
        if (rig.color === details.winner) {
          rig.animState = 'victory';
        }
      });
    }
  }

  private playEndingAudio(details: MatchEndingDetails): void {
    if (details.outcome === 'draw') {
      this.audio.playDrawChime();
    } else {
      this.audio.playGameOver(details.outcome === 'victory');
    }
  }

  private formatDuration(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  private formatClockShort(ms: number): string {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  private showGameOverOverlay(details: MatchEndingDetails): void {
    this.gameOverCardEl.setAttribute('data-outcome', details.outcome);
    this.gameOverCardEl.setAttribute('data-faction', details.winner ?? 'none');

    document.getElementById('gameover-outcome-label')!.textContent = details.kicker;
    document.getElementById('gameover-title')!.textContent = details.title;
    document.getElementById('gameover-desc')!.textContent = details.reason;

    const info = getEloRankInfo(this.prefs.aiElo);
    document.getElementById('stat-opponent')!.textContent =
      this.gameMode === 'online' ? this.online.opponent?.name || 'Guest' :
      this.gameMode === 'ai' ? `${info.name} · ${this.prefs.aiElo} Elo` : 'Two Players (Local)';

    const plies = this.chess.history().length;
    const fullMoves = Math.ceil(plies / 2);
    document.getElementById('stat-moves')!.textContent = `${fullMoves} (${plies} ${plies === 1 ? 'ply' : 'plies'})`;
    document.getElementById('stat-duration')!.textContent = this.formatDuration(this.matchDurationSec);

    const clockCell = document.getElementById('stat-clock-cell')!;
    const clockVal = document.getElementById('stat-clock')!;
    if (this.gameMode === 'online' ? !this.online.state?.base : this.prefs.timeControlSec <= 0) {
      clockCell.classList.remove('hidden');
      clockVal.textContent = 'Unlimited';
    } else {
      clockCell.classList.remove('hidden');
      const relevantMs =
        details.winner === 'w'
          ? this.whiteTimeMs
          : details.winner === 'b'
            ? this.blackTimeMs
            : Math.min(this.whiteTimeMs, this.blackTimeMs);
      clockVal.textContent = `${this.formatClockShort(this.whiteTimeMs)} W · ${this.formatClockShort(this.blackTimeMs)} B`;
      if (details.kind === 'checkmate' && details.winner) {
        clockVal.textContent = `${this.formatClockShort(relevantMs)} (${details.winner === 'w' ? 'Marble' : 'Obsidian'})`;
      }
    }

    const reviewBtn = document.getElementById('btn-review-battle')!;
    reviewBtn.classList.toggle('hidden', this.reviewSans.length === 0);

    this.setClockModalVisible(this.gameOverModalEl, true);
  }

  /**
   * Read-only Battle Review mode: lets players step through the completed Chronicle
   * without mutating the authoritative completed match state.
   */
  private enterBattleReview(): void {
    if (this.reviewSans.length === 0) return;
    this.reviewActive = true;
    this.setClockModalVisible(this.gameOverModalEl, false);
    this.reviewControlsEl.classList.remove('hidden');
    const history = document.getElementById('panel-history')!;
    history.classList.remove('is-collapsed');
    document.getElementById('btn-toggle-history')!.setAttribute('aria-expanded', 'true');
    if (window.matchMedia('(max-width: 1040px)').matches && !history.classList.contains('drawer-open')) {
      document.getElementById('btn-toggle-chronicle-drawer')!.click();
    }
    this.stepBattleReview(this.reviewSans.length);
  }

  private stepBattleReview(targetPly: number): void {
    if (!this.reviewActive) return;
    const clamped = Math.max(0, Math.min(this.reviewSans.length, targetPly));
    this.reviewPly = clamped;

    const scratch = new Chess();
    let lastMove: Move | null = null;
    for (let i = 0; i < clamped; i++) {
      lastMove = scratch.move(this.reviewSans[i]);
    }

    this.lastMoveSquares = lastMove ? [lastMove.from, lastMove.to] : null;
    this.syncBoardFromChess(scratch);
    this.refreshHighlights();

    if (clamped === this.reviewSans.length && this.lastEndingDetails?.kind === 'checkmate' && this.lastEndingDetails.loser) {
      const kSq = this.findKingSquare(this.lastEndingDetails.loser);
      const kRig = kSq ? this.pieceRigs.get(kSq) : undefined;
      if (kRig) {
        setPieceInstancedMode(kRig, false);
        kRig.animState = 'defeat';
      }
    }

    this.reviewPlyLabelEl.textContent = `${clamped} / ${this.reviewSans.length}`;
    this.movesListEl.querySelectorAll('.move-san').forEach((el) => {
      const plyAttr = Number(el.getAttribute('data-ply') ?? -1);
      el.classList.toggle('is-review-active', plyAttr === clamped);
    });
  }

  private exitBattleReview(): void {
    if (!this.reviewActive) return;
    this.reviewActive = false;
    this.reviewControlsEl.classList.add('hidden');

    // Restore completed final board cleanly without touching this.chess
    const history = this.chess.history({ verbose: true });
    const last = history[history.length - 1];
    this.lastMoveSquares = last ? [last.from, last.to] : null;
    this.syncBoardFromChess(this.chess);
    if (this.lastEndingDetails) {
      this.applyEndingStandingStates(this.lastEndingDetails);
    }
    this.refreshHighlights();
    this.updateHUD();
    if (this.lastEndingDetails) {
      this.showGameOverOverlay(this.lastEndingDetails);
    }
  }

  private recomputeCapturedFromBoard(): void {
    // Promotions change material without capturing the promoting pawn.
    this.capturedWhite = [];
    this.capturedBlack = [];
    for (const move of this.chess.history({verbose:true})) {
      if (move.captured) (move.color === 'w' ? this.capturedBlack : this.capturedWhite).push(move.captured);
    }
  }

  private syncBoardFromChess(sourceChess: Chess = this.chess): void {
    this.clearPremove();
    this.clearDragState();
    this.inkMotion?.cancel();
    this.inkScenes?.cancel();
    this.vfx.clearCombat();
    this.piecesGroup.clear();
    this.pieceRigs.clear();
    this.shadowDirty = true;

    const board = sourceChess.board();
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
    this.turnTextEl.textContent = this.matchEnded ? 'Match Concluded' : `${sideLabel} to Move`;

    const history = this.chess.history();
    const fullMoveNum = Math.floor(history.length / 2) + 1;
    this.turnCounterEl.textContent = `Turn ${fullMoveNum}`;
    this.checkBadgeEl.classList.toggle('hidden', !this.chess.inCheck());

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

    this.moveTotalEl.textContent = `${history.length} ${history.length === 1 ? 'ply' : 'plies'}`;
    if (history.length === 0) {
      this.movesListEl.innerHTML = '<div class="empty-chronicle">Awaiting opening move</div>';
    } else {
      this.movesListEl.innerHTML = '';
      for (let i = 0; i < history.length; i += 2) {
        const row = document.createElement('div');
        row.className = 'move-row';
        const wPly = i + 1;
        const bPly = i + 2;
        row.innerHTML = `
          <span class="move-num">${i / 2 + 1}.</span>
          <span class="move-san ${this.reviewActive ? 'is-clickable' : ''}" data-ply="${wPly}">${history[i] ?? ''}</span>
          <span class="move-san ${this.reviewActive && history[i + 1] ? 'is-clickable' : ''}" data-ply="${history[i + 1] ? bPly : ''}">${history[i + 1] ?? ''}</span>
        `;
        row.querySelectorAll('.move-san[data-ply]').forEach((el) => {
          el.addEventListener('click', () => {
            const p = Number(el.getAttribute('data-ply'));
            if (this.reviewActive && p > 0) {
              this.stepBattleReview(p);
            }
          });
        });
        this.movesListEl.appendChild(row);
      }
      this.movesListEl.scrollTop = this.movesListEl.scrollHeight;
    }
  }

  private animateLoop = (): void => {
    this.arenaFrame = requestAnimationFrame(this.animateLoop);

    const frameStarted = performance.now();
    const interval = this.clock.getDelta();
    const dt = Math.min(0.05, interval);
    const elapsed = this.clock.elapsedTime;

    this.updateMatchClock();
    // The opaque loading screen covers the fallback scene. Wait for the real
    // arena before uploading geometry; revealArena still warms it for two frames.
    if (!this.assetsReady || document.hidden || this.contextLost) {
      this.skipFrameSample = true;
      return;
    }

    const blockingModalOpen =
      !this.settingsModalEl.classList.contains('hidden') ||
      !this.newMatchModalEl.classList.contains('hidden') ||
      !this.creditsModalEl.classList.contains('hidden');
    if (blockingModalOpen) {
      this.modalThrottleCounter = (this.modalThrottleCounter + 1) % 3;
      if (this.modalThrottleCounter !== 0) {
        this.skipFrameSample = true;
        return;
      }
    } else {
      this.modalThrottleCounter = 0;
    }
    if (this.clockOwner !== this.shownOwner || this.shownWhite !== Math.ceil(this.whiteTimeMs / 1000) ||
        this.shownBlack !== Math.ceil(this.blackTimeMs / 1000)) {
      this.syncClockVisuals();
    }

    this.board.update(elapsed);
    this.vfx.combat.eye.copy(this.camera.position);
    this.vfx.update(dt);
    this.updateIdleAnimations(elapsed);

    if (this.ghostRig && this.ghostRig.root.visible) {
      this.ghostRig.root.position.y = 0.08 + Math.sin(elapsed * 5.0) * 0.04;
    }

    this.piecesGroup.updateMatrixWorld(true);
    this.pieceInstances.syncFromGroup(this.piecesGroup);

    // Slow, controlled cinematic camera drift while Main Menu is open
    if (this.mainMenuOpen && (!this.camTween || !this.camTween.active) && !this.prefs.reducedMotion) {
      const angle = elapsed * 0.09;
      const radius = 12.2;
      this.camera.position.set(Math.sin(angle) * radius, 7.6 + Math.sin(elapsed * 0.18) * 0.45, Math.cos(angle) * radius);
      this.controls.target.set(-1.4, 0.75, 0);
    } else if (!this.dragOriginSquare && this.camTween?.active) {
      this.camTween.progress += dt / this.camTween.duration;
      const t = Math.min(1, this.camTween.progress);
      const ease = 1 - Math.pow(1 - t, 3);
      this.controls.target.lerpVectors(this.camTween.fromTarget, this.camTween.toTarget, ease);
      const orbit = this.camTween.orbit;
      if (orbit) {
        const { from, to } = orbit;
        this.camera.position.setFromSphericalCoords(
          THREE.MathUtils.lerp(from.radius, to.radius, ease),
          THREE.MathUtils.lerp(from.phi, to.phi, ease),
          THREE.MathUtils.lerp(from.theta, to.theta, ease)
        ).add(this.controls.target);
      } else {
        this.camera.position.lerpVectors(this.camTween.fromPos, this.camTween.toPos, ease);
      }
      if (this.camTween.fromFov !== this.camTween.toFov) {
        this.camera.fov = THREE.MathUtils.lerp(this.camTween.fromFov, this.camTween.toFov, ease);
        this.camera.updateProjectionMatrix();
      }
      if (t >= 1) {
        this.camTween.active = false;
      }
    }

    if (this.controls.enabled && !this.camTween?.active && !this.isAnimating && !this.isEndingCinematic && !this.mainMenuOpen) {
      this.controls.advanceWheelZoom(interval);
    } else {
      this.controls.cancelWheelZoom();
    }
    const distance = this.controls.getDistance();
    if (!this.dragOriginSquare && (this.cathedral?.id === 'A' || this.cathedral?.id === 'C')) {
      if (this.mainMenuOpen || this.cameraPresetIndex === 2 || this.camTween?.active && this.camTween.orbit) {
        this.appliedGalleryAngle = 0;
      } else if (!this.camTween?.active && !this.isAnimating && !this.isEndingCinematic &&
          this.controls.getPolarAngle() < 1.26 && Math.abs(distance - this.previousDistance) > 0.001) {
        const direction = this.camera.position.clone().sub(this.controls.target);
        const orbit = new THREE.Spherical().setFromVector3(direction);
        const bias = galleryAngle(distance, this.controls.maxDistance);
        const delta = THREE.MathUtils.clamp(bias - this.appliedGalleryAngle,
          this.controls.minPolarAngle - orbit.phi, 1.26 - orbit.phi);
        orbit.phi += delta;
        this.appliedGalleryAngle += delta;
        this.camera.position.setFromSpherical(orbit).add(this.controls.target);
      }
      // Keep the aim on the board. Shift the lens to include the clerestory
      // in long landscape shots, using the same projection for raycasting.
      const shift = THREE.MathUtils.smoothstep(distance, 22, this.controls.maxDistance)
        * THREE.MathUtils.smoothstep(this.camera.aspect, 1, 1.6)
        * THREE.MathUtils.smoothstep(this.controls.getPolarAngle(), 0.4, 1)
        * (1 - THREE.MathUtils.smoothstep(this.controls.getPolarAngle(), 1.26, 1.65)) * 0.14;
      if (shift > 0) {
        if (!this.camera.view?.enabled || this.camera.view.offsetY !== -shift) {
          this.camera.setViewOffset(this.camera.aspect, 1, 0, -shift, this.camera.aspect, 1);
        }
      } else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    }
    if (!this.viewLocked && !this.dragOriginSquare) this.controls.update();
    this.previousDistance = this.controls.getDistance();

    if (this.cathedral && !this.dragOriginSquare) {
      const eye = this.camera.position, aim = this.controls.target;
      const free = !this.mainMenuOpen && !this.camTween?.active && !this.animator.capturing && !this.isEndingCinematic;
      if (free && this.cathedral.id === 'legacy') {
        // Keep Legacy's two-finger pan inside the expanded shell, even at full zoom.
        const dx = THREE.MathUtils.clamp(aim.x, -1.2, 1.2) - aim.x;
        const dz = THREE.MathUtils.clamp(aim.z, -2, 2) - aim.z;
        const dy = THREE.MathUtils.clamp(aim.y, this.orbitLift, this.orbitLift + 5) - aim.y;
        eye.x += dx; aim.x += dx;
        eye.z += dz; aim.z += dz;
        eye.y += dy; aim.y += dy;
      }
      // Translate eye and target together. OrbitControls retains its radius,
      // yaw and pitch, even when the player pinches while looking up.
      const clearance = interiorClearance(eye.x, eye.z, this.cathedral.id);
      const dy = Math.max(clearance - eye.y, free ? -this.orbitLift : 0);
      eye.y += dy;
      aim.y += dy;
      const ceiling = vaultLimit(this.cathedral.id,eye.x);
      if (eye.y > ceiling) {
        this.controls.cancelWheelZoom();
        eye.y = ceiling;
        this.camera.lookAt(aim);
      }
      if (free) {
        this.orbitLift += dy;
        const tilt = THREE.MathUtils.smoothstep(this.controls.getPolarAngle(), 1.26, 2);
        const lens = THREE.MathUtils.lerp(this.boardFov, Math.max(72, this.boardFov), tilt);
        if (Math.abs(this.camera.fov - lens) > 0.001) {
          this.camera.fov = lens;
          this.camera.updateProjectionMatrix();
        }
      }
    }
    const budget = this.environmentBudget;
    const active = this.isAnimating || this.isEndingCinematic || this.isDraggingPiece || this.animator.capturing;
    budget.frame(this.camera, this.canvas.height, dt, elapsed, active, this.isDiscreteGpu,
      this.isMobileOrLowCore, this.prefs.quality === 'auto' && !this.prefs.autoOverrides?.includes('particleQuality'));
    this.cathedral?.update(elapsed, dt, this.camera, this.prefs.reducedMotion, budget);

    const renderFrame = () => {
      if (this.renderer.shadowMap.enabled && budget.refreshShadow(this.shadowDirty || active, dt, this.isDiscreteGpu)) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
      }
      this.arenaTimer.begin();
      this.renderer.info.reset();
      if (this.useComposer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this.arenaTimer.end();
      this.charge?.draw(this.camera);
      this.inkMotion?.draw(this.camera);
      this.inkScenes?.draw(this.camera);
    };

    if (!this.dragOriginSquare && !this.viewLocked && this.prefs.cinematicCam && !this.prefs.reducedMotion &&
        !this.charge && this.vfx.shakeIntensity > 0.001) {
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

    // Keep simulation clamping independent of wall-clock diagnostics.
    if (this.skipFrameSample || document.hidden || interval <= 0) {
      this.skipFrameSample = false;
      return;
    }
    budget.recordCpu(performance.now() - frameStarted);
    this.fpsAccum += interval;
    this.frameIntervals.push(interval * 1000);
    if (this.fpsAccum >= 0.5) {
      const count = this.frameIntervals.length;
      this.currentFps = Math.round(count / this.fpsAccum);
      const avgMs = (this.fpsAccum * 1000 / count).toFixed(1);
      this.frameIntervals.sort((a, b) => a - b);
      const p95Ms = this.frameIntervals[Math.ceil(count * 0.95) - 1];
      this.frameIntervals.length = 0;
      this.fpsAccum = 0;
      if (!this.appEl.inert && !this.pendingTier && !blockingModalOpen) {
        budget.sample(count, this.currentFps, p95Ms, elapsed, this.isMobileOrLowCore, this.arenaTimer.read());
      } else {
        budget.reset();
        this.arenaTimer.read();
      }
      const stats = {
        cpuMs: budget.cpuMs, gpuMs: budget.gpuMs, environmentPressure: budget.pressure,
        p95Ms,
        fps: this.currentFps,
        frameMs: Number(avgMs),
        quality: this.prefs.quality,
        effectiveQuality: this.effectiveQuality,
        geometryLevel: this.pieceInstances.level,
        pieceCount: this.pieceRigs.size,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        engineStatus: this.engine.getStatus(),
        aiElo: this.prefs.aiElo,
      };
      if (import.meta.env.DEV) {
        (window as unknown as { __WIZARD_CHESS_DEBUG__?: unknown }).__WIZARD_CHESS_DEBUG__ = stats;
      }
      this.updateAutoQuality(this.currentFps, p95Ms, elapsed);
      if (!active && !this.camTween?.active && !this.pendingTier && !this.mainMenuOpen && !this.appEl.inert) {
        const height = piecePixels(this.canvas.height, this.camera.projectionMatrix.elements[5],
          this.camera.position.distanceTo(this.controls.target));
        if (this.pieceInstances.adapt(this.effectiveQuality, height, this.currentFps, elapsed * 1000, true)) {
          this.shadowDirty = true;
          this.skipFrameSample = true;
        }
      }

      if (this.prefs.showPerfOverlay) {
        this.perfFpsEl.textContent = String(stats.fps);
        this.perfMsEl.textContent = `${avgMs} ms`;
        this.perfCallsEl.textContent = String(stats.drawCalls);
        this.perfTrisEl.textContent = `${(stats.triangles / 1000).toFixed(1)}k L${stats.geometryLevel}`;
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

  private mountManhwaShowcaseControls(): void {
    const panel = this.settingsModalEl.querySelector('.tab-panel[data-panel="showcase"] .rpg-group');
    if (!panel || document.getElementById('manhwa-showcase-extra')) return;
    const wrap = document.createElement('div');
    wrap.id = 'manhwa-showcase-extra';
    wrap.className = this.finish ? '' : 'hidden';
    wrap.style.marginTop = '12px';
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '8px';

    const varRow = document.createElement('div');
    varRow.style.display = 'flex';
    varRow.style.alignItems = 'center';
    varRow.style.justifyContent = 'space-between';
    varRow.innerHTML = `<span class="rpg-group-title" style="font-size:0.75rem">Manhwa Variant</span>
      <div class="seg-group" id="showcase-variant" role="group" aria-label="Attack variation">
        <button type="button" class="seg-btn active" data-variant="0" aria-pressed="true">I</button>
        <button type="button" class="seg-btn" data-variant="1" aria-pressed="false">II</button>
        <button type="button" class="seg-btn" data-variant="2" aria-pressed="false">III</button>
      </div>`;
    wrap.appendChild(varRow);

    const sceneRow = document.createElement('div');
    sceneRow.style.display = 'flex';
    sceneRow.style.flexWrap = 'wrap';
    sceneRow.style.gap = '6px';
    const items: Array<[string, string]> = [
      ['check', 'Check'], ['double-check', 'Double Check'], ['checkmate', 'Checkmate'],
      ['promo-q', 'Promo Q'], ['promo-r', 'Promo R'], ['promo-b', 'Promo B'], ['promo-n', 'Promo N'],
      ['victory', 'Victory'], ['defeat', 'Defeat'], ['draw', 'Draw'],
    ];
    for (const [id, label] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'showcase-preview-btn';
      b.textContent = label;
      b.dataset.scene = id;
      b.addEventListener('click', () => {
        if (!this.inkScenes || !this.inkMotion) return;
        this.audio.playUiConfirm();
        this.setClockModalVisible(this.settingsModalEl, false);
        const side = this.showcaseSide;
        const opp: PieceColor = side === 'w' ? 'b' : 'w';
        const low = this.effectiveQuality === 'low';
        const red = this.inkReduced;
        const kSq = this.findKingSquare(opp) ?? (opp === 'w' ? 'e1' : 'e8');
        const kRig = this.pieceRigs.get(kSq);
        if (id === 'check' && kRig) {
          this.audio.playCombatCue('manhwa_check_banner', { gain: 0.88, channel: 'manhwa_check', cooldownMs: 250 });
          this.inkMotion.check(kRig, low, red, false);
        } else if (id === 'double-check' && kRig) {
          this.audio.playCombatCue('manhwa_check_banner', { gain: 0.92, rate: 1.12, channel: 'manhwa_check', cooldownMs: 250 });
          this.inkMotion.check(kRig, low, red, true);
        } else if (id === 'checkmate') {
          this.audio.playManhwaCheckmate();
          this.inkScenes.playCheckmate(side, opp, [{ color: side, type: 'q' }, { color: side, type: 'n' }], kSq, red ? 1200 : 3400, low, red);
        } else if (id.startsWith('promo-')) {
          const p = id.slice(6) as 'q' | 'r' | 'b' | 'n';
          this.audio.playManhwaPromotion(p);
          this.inkScenes.playPromotion(side, p, low, red);
        } else if (id === 'victory') {
          this.audio.playGameOver(true);
          this.inkScenes.playEndgame('victory', side, opp, low, red, 2600);
        } else if (id === 'defeat') {
          this.audio.playGameOver(false);
          this.inkScenes.playEndgame('defeat', opp, side, low, red, 2600);
        } else if (id === 'draw') {
          this.audio.playDrawChime();
          this.inkScenes.playEndgame('draw', null, null, low, red, 2600);
        }
      });
      sceneRow.appendChild(b);
    }
    wrap.appendChild(sceneRow);
    panel.appendChild(wrap);

    varRow.querySelectorAll<HTMLButtonElement>('[data-variant]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.showcaseVariant = Number(btn.dataset.variant) || 0;
        varRow.querySelectorAll<HTMLButtonElement>('[data-variant]').forEach(el => {
          const active = el === btn;
          el.classList.toggle('active', active);
          el.setAttribute('aria-pressed', String(active));
        });
        this.syncShowcaseLabels();
      });
    });
  }

  private showcaseTargetSquares(type: PieceType, color: PieceColor): { from: string; targets: string[] } {
    const flip = (sq: string) =>
      color === 'w' ? sq : `${sq[0]}${9 - Number(sq[1])}`;
    const raw: Record<PieceType, { from: string; targets: string[] }> = {
      p: { from: 'd3', targets: ['c4', 'e4', 'c5', 'e5', 'b6', 'f6'] },
      n: { from: 'd4', targets: ['b3', 'b5', 'c6', 'e6', 'f5', 'f3', 'e2', 'c2'] },
      b: { from: 'd4', targets: ['b6', 'f6', 'b2', 'f2', 'a7', 'g7'] },
      r: { from: 'd4', targets: ['d7', 'd1', 'a4', 'g4', 'd8', 'h4'] },
      q: { from: 'd4', targets: ['d7', 'a4', 'g4', 'b6', 'f6', 'b2', 'f2', 'd1'] },
      k: { from: 'd4', targets: ['c5', 'd5', 'e5', 'c4', 'e4', 'c3', 'd3', 'e3'] },
    };
    const spec = raw[type];
    return { from: flip(spec.from), targets: spec.targets.map(flip) };
  }

  private enterShowcaseSandbox(type: PieceType, color: PieceColor, variant?: number): void {
    if (this.showcaseSandbox) this.exitShowcaseSandbox();
    const spec = this.showcaseTargetSquares(type, color);
    const group = new THREE.Group();
    const attacker = createWizardPiece(type, color, spec.from, this.mats);
    attacker.root.position.copy(squareToWorld(spec.from));
    group.add(attacker.root);

    const menuWasOpen = this.mainMenuOpen;
    const resumeAI = !menuWasOpen && !this.reviewActive && !this.matchEnded && this.gameMode === 'ai'
      && this.chess.turn() !== this.humanColor && !this.chess.isGameOver();
    if (resumeAI) {
      this.aiGeneration++;
      if (this.aiTimerId !== null) window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
      this.engine.cancelSearch();
    }
    if (menuWasOpen) {
      this.mainMenuOpen = false;
      this.appEl.setAttribute('data-menu-open', 'false');
      this.mainMenuEl.classList.add('hidden');
    }
    this.clockOwner = null;
    this.piecesGroup.visible = false;
    this.scene.add(group);
    this.appEl.setAttribute('data-showcase-active', 'true');
    document.getElementById('showcase-bar')!.classList.remove('hidden');

    this.showcaseSandbox = {
      type,
      color,
      variant,
      from: spec.from,
      targets: new Map(),
      group,
      attacker,
      menuWasOpen,
      resumeAI,
    };
    this.populateShowcaseTargets();
  }

  private populateShowcaseTargets(): void {
    const sb = this.showcaseSandbox;
    if (!sb) return;
    for (const rig of sb.targets.values()) {
      sb.group.remove(rig.root);
    }
    sb.targets.clear();

    const spec = this.showcaseTargetSquares(sb.type, sb.color);
    sb.from = spec.from;
    sb.attacker.root.position.copy(squareToWorld(spec.from));
    const enemyColor: PieceColor = sb.color === 'w' ? 'b' : 'w';
    const victimPool: PieceType[] = ['p', 'n', 'b', 'r', 'p', 'n', 'b', 'q'];
    spec.targets.forEach((sq, idx) => {
      const rig = createWizardPiece(victimPool[idx % victimPool.length], enemyColor, sq, this.mats);
      rig.root.position.copy(squareToWorld(sq));
      sb.group.add(rig.root);
      sb.targets.set(sq, rig);
    });
    this.shadowDirty = true;
    this.updateShowcaseBar();
    this.refreshShowcaseHighlights();
  }

  private updateShowcaseBar(): void {
    const sb = this.showcaseSandbox;
    if (!sb) return;
    const count = sb.targets.size;
    const label = document.getElementById('showcase-bar-label');
    if (label) {
      label.textContent = count > 0
        ? `${PIECE_NAMES[sb.type]} · ${count} target${count === 1 ? '' : 's'} — Click or drag to attack`
        : `${PIECE_NAMES[sb.type]} · All targets cleared!`;
    }
  }

  private getShowcaseLegalMoves(): { moves: Set<string>; captures: Set<string> } {
    const moves = new Set<string>();
    const captures = new Set<string>();
    const sb = this.showcaseSandbox;
    if (!sb) return { moves, captures };

    const f0 = sb.from.charCodeAt(0) - 97;
    const r0 = Number(sb.from[1]) - 1;
    const inBounds = (f: number, r: number) => f >= 0 && f <= 7 && r >= 0 && r <= 7;
    const toSq = (f: number, r: number) => `${String.fromCharCode(97 + f)}${r + 1}`;

    const tryStep = (f: number, r: number): boolean => {
      if (!inBounds(f, r)) return false;
      const sq = toSq(f, r);
      if (sb.targets.has(sq)) {
        captures.add(sq);
        return false; // blocked after capturing target
      }
      moves.add(sq);
      return true;
    };

    const slide = (dirs: ReadonlyArray<[number, number]>) => {
      for (const [df, dr] of dirs) {
        let f = f0 + df;
        let r = r0 + dr;
        while (inBounds(f, r) && tryStep(f, r)) {
          f += df;
          r += dr;
        }
      }
    };

    switch (sb.type) {
      case 'p': {
        const dir = sb.color === 'w' ? 1 : -1;
        const startRank = sb.color === 'w' ? 1 : 6;
        // Diagonal captures only
        for (const df of [-1, 1]) {
          if (inBounds(f0 + df, r0 + dir)) {
            const sq = toSq(f0 + df, r0 + dir);
            if (sb.targets.has(sq)) captures.add(sq);
          }
        }
        // Forward step(s) only when empty
        if (inBounds(f0, r0 + dir) && !sb.targets.has(toSq(f0, r0 + dir))) {
          moves.add(toSq(f0, r0 + dir));
          if (r0 === startRank && inBounds(f0, r0 + dir * 2) && !sb.targets.has(toSq(f0, r0 + dir * 2))) {
            moves.add(toSq(f0, r0 + dir * 2));
          }
        }
        break;
      }
      case 'n':
        for (const [df, dr] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
          tryStep(f0 + df, r0 + dr);
        }
        break;
      case 'b':
        slide([[-1,-1],[-1,1],[1,-1],[1,1]]);
        break;
      case 'r':
        slide([[-1,0],[1,0],[0,-1],[0,1]]);
        break;
      case 'q':
        slide([[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]);
        break;
      case 'k':
        for (const df of [-1, 0, 1]) {
          for (const dr of [-1, 0, 1]) {
            if (df !== 0 || dr !== 0) tryStep(f0 + df, r0 + dr);
          }
        }
        break;
    }
    return { moves, captures };
  }

  private refreshShowcaseHighlights(): void {
    const sb = this.showcaseSandbox;
    if (!sb) return;
    this.board.clearHighlights();
    this.board.setHighlight(sb.from, 'selected');
    const legal = this.getShowcaseLegalMoves();
    for (const sq of legal.moves) {
      this.board.setHighlight(sq, 'move');
    }
    for (const sq of legal.captures) {
      this.board.setHighlight(sq, 'capture');
    }
  }

  private async performShowcaseMove(to: string): Promise<void> {
    const sb = this.showcaseSandbox;
    if (!sb || this.isAnimating) return;
    const legal = this.getShowcaseLegalMoves();
    if (!legal.moves.has(to)) return;
    const from = sb.from;
    this.isAnimating = true;
    this.board.clearHighlights();
    try {
      await this.movePiece(sb.attacker, from, to, 0.2);
      sb.from = to;
      sb.attacker.root.position.copy(squareToWorld(to));
      this.shadowDirty = true;
    } finally {
      this.isAnimating = false;
      this.updateShowcaseBar();
      this.refreshShowcaseHighlights();
    }
  }

  private async performShowcaseCapture(to: string): Promise<void> {
    const sb = this.showcaseSandbox;
    if (!sb || this.isAnimating) return;
    const legal = this.getShowcaseLegalMoves();
    if (!legal.captures.has(to)) return;
    const victim = sb.targets.get(to);
    if (!victim) return;
    const from = sb.from;
    this.isAnimating = true;
    this.board.clearHighlights();
    try {
      await this.presentCapture(sb.attacker, victim, from, to, () => {
        sb.group.remove(victim.root);
        sb.targets.delete(to);
      }, sb.variant);
      sb.from = to;
      sb.attacker.root.position.copy(squareToWorld(to));
      this.shadowDirty = true;
    } finally {
      this.vfx.clearCombat();
      this.isAnimating = false;
      this.updateShowcaseBar();
      this.refreshShowcaseHighlights();
    }
  }

  private exitShowcaseSandbox(): void {
    const sb = this.showcaseSandbox;
    if (!sb) return;
    this.showcaseSandbox = null;
    this.vfx.clearCombat();
    this.scene.remove(sb.group);
    this.piecesGroup.visible = true;
    this.shadowDirty = true;
    this.appEl.removeAttribute('data-showcase-active');
    document.getElementById('showcase-bar')!.classList.add('hidden');
    if (sb.menuWasOpen) this.openMainMenu(false);
    this.updateMatchClock();
    this.refreshHighlights();
    if (sb.resumeAI) this.scheduleAIMove();
  }

}
