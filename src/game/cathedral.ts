import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const NOOP_RAYCAST = () => {};

export type CathedralQualityTier = 'low' | 'medium' | 'high';

interface CathedralMaterialSet {
  ashlar: THREE.MeshStandardMaterial;
  masonry: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  marbleDark: THREE.MeshStandardMaterial;
  marblePale: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  stainedGlass: THREE.MeshStandardMaterial;
  runeBlue: THREE.MeshStandardMaterial;
  runeGold: THREE.MeshStandardMaterial;
  banner: THREE.MeshStandardMaterial;
  byName: Map<string, THREE.Material>;
  disposables: Array<{ dispose: () => void }>;
}

interface DustMote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  phase: number;
}

interface EmberMote {
  originX: number;
  originY: number;
  originZ: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  driftPhase: number;
  age: number;
  life: number;
}

interface FlameRig {
  group: THREE.Group;
  shaderMat: THREE.ShaderMaterial;
  halo: THREE.Sprite;
  light?: THREE.PointLight;
  baseIntensity: number;
  currentBoost: number;
  phase: number;
}

export interface BrazierClockDisplay {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  baseY: number;
  lastKey: string;
}

export interface ClockVisualState {
  whiteMs: number;
  blackMs: number;
  activeColor: 'w' | 'b';
  running: boolean;
  unlimited: boolean;
}

interface WispRig {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  anchor: THREE.Vector3;
  rx: number;
  ry: number;
  rz: number;
  speed: number;
  phase: number;
}

function makeSoftGlowTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.28, 'rgba(220, 238, 255, 0.55)');
  g.addColorStop(0.65, 'rgba(140, 185, 240, 0.14)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFirePlumeMaterial(seedOffset = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seedOffset },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uIntensity;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p = p * 2.08 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float t = uTime * 2.4 + uSeed;
        float y = vUv.y;
        float x = (vUv.x - 0.5) * 2.0;

        // Organic flame sway & rising turbulence
        float sway = sin(y * 4.5 - t * 2.3) * 0.14 * y;
        float n = fbm(vec2(x * 2.6 + sway * 2.0, y * 3.4 - t * 1.45));
        float n2 = fbm(vec2(x * 4.2 - sway, y * 5.2 - t * 2.1));

        // Tapered teardrop flame envelope
        float width = mix(0.88, 0.12, pow(y, 0.72));
        float dist = abs(x - sway + (n - 0.5) * 0.36 * y) / max(0.08, width);
        float shape = smoothstep(1.05, 0.14, dist) * smoothstep(0.0, 0.12, y) * smoothstep(1.0, 0.22, y);

        float body = shape * (0.68 + 0.58 * n + 0.32 * n2) * uIntensity;
        if (body < 0.04) discard;

        vec3 deepCrimson = vec3(0.76, 0.13, 0.02);
        vec3 moltenOrange = vec3(1.0, 0.44, 0.07);
        vec3 whiteGold = vec3(1.0, 0.93, 0.66);

        vec3 col = mix(deepCrimson, moltenOrange, smoothstep(0.18, 0.62, body));
        col = mix(col, whiteGold, smoothstep(0.68, 1.15, body));

        float alpha = clamp(body * 1.18, 0.0, 0.94);
        gl_FragColor = vec4(col * (1.15 + 0.25 * uIntensity), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function makeVolumetricBeamMaterial(colorHex: number, opacity = 0.075): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.75);
        float verticalFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, 1.0 - vUv.y);
        float shimmer = 0.92 + 0.08 * sin(uTime * 0.7 + vUv.x * 6.2831);
        float alpha = fresnel * verticalFade * uOpacity * shimmer;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

function createCathedralMaterials(maxAnisotropy: number): CathedralMaterialSet {
  const loader = new THREE.TextureLoader();
  const disposables: Array<{ dispose: () => void }> = [];
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  const loadTex = (path: string, srgb: boolean, repeat = true, channel = 0): THREE.Texture => {
    const tex = loader.load(path);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.flipY = false; // glTF UV orientation
    tex.anisotropy = aniso;
    tex.channel = channel;
    disposables.push(tex);
    return tex;
  };

  const loadPbrSet = (prefix: string) => ({
    albedo: loadTex(`/assets/textures/environment/${prefix}_albedo.jpg`, true),
    normal: loadTex(`/assets/textures/environment/${prefix}_normal.jpg`, false),
    orm: loadTex(`/assets/textures/environment/${prefix}_orm.jpg`, false),
  });

  const floorTex = loadPbrSet('monastery_floor');
  const floorLightmap = loadTex('/assets/textures/environment/cathedral_floor_lightmap.jpg', true, false, 1);
  const slateTex = loadPbrSet('slate_tiles');
  const ashlarTex = loadPbrSet('cathedral_ashlar');
  const masonryTex = loadPbrSet('castle_masonry');
  const darkMarbleTex = loadPbrSet('dark_marble');
  const paleMarbleTex = loadPbrSet('pale_marble');
  const ironTex = loadPbrSet('wrought_iron');
  const bannerTex = loadPbrSet('banner_velvet');

  const stainedAlbedo = loadTex('/assets/textures/environment/stained_glass_albedo.jpg', true, false);
  const stainedEmissive = loadTex('/assets/textures/environment/stained_glass_emissive.jpg', true, false);
  const runeAlbedo = loadTex('/assets/textures/environment/rune_tablet_albedo.jpg', true, true);
  const runeEmissive = loadTex('/assets/textures/environment/rune_tablet_emissive.jpg', true, true);

  const ashlar = new THREE.MeshStandardMaterial({
    name: 'Cathedral_Ashlar',
    map: ashlarTex.albedo,
    normalMap: ashlarTex.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    aoMap: ashlarTex.orm,
    aoMapIntensity: 0.78,
    roughnessMap: ashlarTex.orm,
    roughness: 0.92,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.38,
  });

  const masonry = new THREE.MeshStandardMaterial({
    name: 'Cathedral_Masonry',
    map: masonryTex.albedo,
    normalMap: masonryTex.normal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    aoMap: masonryTex.orm,
    aoMapIntensity: 0.82,
    roughnessMap: masonryTex.orm,
    roughness: 0.94,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.34,
  });

  const floor = new THREE.MeshStandardMaterial({
    name: 'Cathedral_Floor',
    map: floorTex.albedo,
    normalMap: floorTex.normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    aoMap: floorTex.orm,
    aoMapIntensity: 0.75,
    roughnessMap: floorTex.orm,
    roughness: 0.84,
    metalness: 0.05,
    lightMap: floorLightmap,
    lightMapIntensity: 1.05,
    vertexColors: true,
    envMapIntensity: 0.36,
  });

  const slate = new THREE.MeshStandardMaterial({
    name: 'Cathedral_Slate',
    map: slateTex.albedo,
    normalMap: slateTex.normal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    aoMap: slateTex.orm,
    aoMapIntensity: 0.72,
    roughnessMap: slateTex.orm,
    roughness: 0.76,
    metalness: 0.08,
    vertexColors: true,
    envMapIntensity: 0.44,
  });

  const marbleDark = new THREE.MeshStandardMaterial({
    name: 'Cathedral_MarbleDark',
    map: darkMarbleTex.albedo,
    normalMap: darkMarbleTex.normal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    aoMap: darkMarbleTex.orm,
    aoMapIntensity: 0.65,
    roughnessMap: darkMarbleTex.orm,
    roughness: 0.68,
    metalness: 0.06,
    vertexColors: true,
    envMapIntensity: 0.48,
  });

  const marblePale = new THREE.MeshStandardMaterial({
    name: 'Cathedral_MarblePale',
    map: paleMarbleTex.albedo,
    normalMap: paleMarbleTex.normal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    aoMap: paleMarbleTex.orm,
    aoMapIntensity: 0.65,
    roughnessMap: paleMarbleTex.orm,
    roughness: 0.72,
    metalness: 0.04,
    vertexColors: true,
    envMapIntensity: 0.42,
  });

  const iron = new THREE.MeshStandardMaterial({
    name: 'Cathedral_Iron',
    map: ironTex.albedo,
    normalMap: ironTex.normal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    aoMap: ironTex.orm,
    aoMapIntensity: 0.7,
    roughnessMap: ironTex.orm,
    metalnessMap: ironTex.orm,
    roughness: 0.72,
    metalness: 0.82,
    vertexColors: true,
    envMapIntensity: 0.72,
  });

  const gold = new THREE.MeshStandardMaterial({
    name: 'Cathedral_Gold',
    color: 0xb98d3c,
    roughness: 0.34,
    metalness: 0.88,
    vertexColors: true,
    envMapIntensity: 0.92,
  });

  const stainedGlass = new THREE.MeshStandardMaterial({
    name: 'Cathedral_StainedGlass',
    map: stainedAlbedo,
    emissive: new THREE.Color(0x9ecaff),
    emissiveMap: stainedEmissive,
    emissiveIntensity: 1.15,
    roughness: 0.28,
    metalness: 0.08,
    side: THREE.DoubleSide,
    envMapIntensity: 0.45,
  });

  const runeBlue = new THREE.MeshStandardMaterial({
    name: 'Cathedral_RuneBlue',
    map: runeAlbedo,
    emissive: new THREE.Color(0x3cb6ff),
    emissiveMap: runeEmissive,
    emissiveIntensity: 0.82,
    roughness: 0.55,
    metalness: 0.12,
  });

  const runeGold = new THREE.MeshStandardMaterial({
    name: 'Cathedral_RuneGold',
    map: runeAlbedo,
    emissive: new THREE.Color(0xe09634),
    emissiveMap: runeEmissive,
    emissiveIntensity: 0.88,
    roughness: 0.52,
    metalness: 0.18,
  });

  const banner = new THREE.MeshStandardMaterial({
    name: 'Cathedral_Banner',
    map: bannerTex.albedo,
    normalMap: bannerTex.normal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    aoMap: bannerTex.orm,
    aoMapIntensity: 0.7,
    roughnessMap: bannerTex.orm,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
    vertexColors: true,
  });

  const all = [
    ashlar, masonry, floor, slate, marbleDark, marblePale,
    iron, gold, stainedGlass, runeBlue, runeGold, banner,
  ];
  const byName = new Map<string, THREE.Material>();
  for (const m of all) {
    byName.set(m.name, m);
    disposables.push(m);
  }

  return {
    ashlar, masonry, floor, slate, marbleDark, marblePale,
    iron, gold, stainedGlass, runeBlue, runeGold, banner,
    byName, disposables,
  };
}

export class ForbiddenCathedral {
  public readonly group = new THREE.Group();
  private readonly coreGroup = new THREE.Group();
  private readonly mediumGroup = new THREE.Group();
  private readonly highGroup = new THREE.Group();

  private readonly mats: CathedralMaterialSet;
  private readonly loader = new GLTFLoader();
  private readonly softGlowTex: THREE.CanvasTexture;

  private readonly flames: FlameRig[] = [];
  private readonly banners: THREE.Object3D[] = [];
  private readonly wisps: WispRig[] = [];
  private readonly beamMats: THREE.ShaderMaterial[] = [];
  private readonly fogMeshes: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number; phase: number }> = [];
  private blackClockDisplay: BrazierClockDisplay | null = null;
  private whiteClockDisplay: BrazierClockDisplay | null = null;
  private clockState: ClockVisualState = {
    whiteMs: 300_000,
    blackMs: 300_000,
    activeColor: 'w',
    running: false,
    unlimited: false,
  };

  private dustInstanced: THREE.InstancedMesh | null = null;
  private readonly dustMotes: DustMote[] = [];
  private emberInstanced: THREE.InstancedMesh | null = null;
  private readonly emberMotes: EmberMote[] = [];

  private apseLight!: THREE.PointLight;
  private gateSealLight!: THREE.PointLight;
  private loaded = false;
  private currentQuality: CathedralQualityTier = 'high';
  private extinguishedSide: 'w' | 'b' | null = null;
  private onCornerBraziersReady?: () => void;

  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();

  constructor(maxAnisotropy = 4, onCornerBraziersReady?: () => void) {
    this.onCornerBraziersReady = onCornerBraziersReady;
    this.mats = createCathedralMaterials(maxAnisotropy);
    this.softGlowTex = makeSoftGlowTexture(128);
    this.mats.disposables.push(this.softGlowTex);

    this.group.add(this.coreGroup, this.mediumGroup, this.highGroup);
    this.setupAtmosphereAndLighting();
  }

  public async loadAll(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;

    const loadGLB = async (name: string): Promise<THREE.Group | null> => {
      try {
        const gltf = await this.loader.loadAsync(`/assets/models/environment/${name}.glb`);
        const root = gltf.scene;
        root.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          m.raycast = NOOP_RAYCAST;
          if (Array.isArray(m.material)) {
            m.material = m.material.map((sub) => this.resolveSharedMaterial(sub));
          } else if (m.material) {
            m.material = this.resolveSharedMaterial(m.material);
          }
        });
        return root;
      } catch (err) {
        console.warn(`[ForbiddenCathedral] Failed loading ${name}.glb:`, err);
        return null;
      }
    };

    const [
      floorGlb,
      daisGlb,
      pierGlb,
      bayGlb,
      vaultGlb,
      apseGlb,
      choirGlb,
      brazierGlb,
      bannerGlb,
      steleGlb,
      guardianGlb,
      gateGlb,
      ornateChandelierGlb,
      lanternChandelierGlb,
      candelabraGlb,
      chaliceGlb,
      lionGlb,
    ] = await Promise.all([
      loadGLB('cathedral_floor'),
      loadGLB('sanctuary_dais'),
      loadGLB('pier_compound'),
      loadGLB('cathedral_bay'),
      loadGLB('vault_bay'),
      loadGLB('forbidden_apse'),
      loadGLB('south_choir'),
      loadGLB('gothic_brazier'),
      loadGLB('hanging_banner'),
      loadGLB('rune_stele'),
      loadGLB('guardian_statue'),
      loadGLB('forbidden_gate'),
      loadGLB('chandelier_ornate'),
      loadGLB('chandelier_lantern'),
      loadGLB('altar_candelabra'),
      loadGLB('altar_chalice'),
      loadGLB('lion_medallion'),
    ]);

    // Four extra 7.2-unit nave modules. Widen only the arches, web and
    // closures. Keep the court, clock stands and prop proportions unchanged.
    const bays = [-28.8,-21.6,-14.4,-7.2,0,7.2,14.4,21.6,28.8];
    const rise = 1.45;
    const span = 1.5;
    const spring = 0.88*(rise-1);
    const extend = (group: THREE.Group, z: number) => {
      group.scale.set(span,rise,1);
      group.position.set(0,spring,z);
    };
    this.addInnerShell(!vaultGlb || !bayGlb || !pierGlb, !floorGlb);
    // 1. Static Core Sanctuary & Cathedral Shell
    if (floorGlb) {
      floorGlb.scale.set(1.29,1,1.36);
      floorGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.receiveShadow = true;
          o.castShadow = false;
        }
      });
      this.coreGroup.add(floorGlb);
    }
    if (daisGlb) {
      daisGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.receiveShadow = true;
          o.castShadow = true;
        }
      });
      this.coreGroup.add(daisGlb);
    }
    if (apseGlb) {
      extend(apseGlb,-14.4);
      apseGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.receiveShadow = true;
          o.castShadow = false;
        }
      });
      this.coreGroup.add(apseGlb);
    }
    if (choirGlb) {
      extend(choirGlb,14.4);
      choirGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.receiveShadow = true;
          o.castShadow = false;
        }
      });
      this.coreGroup.add(choirGlb);
    }

    // 2. Instanced Compound Piers (20 nave piers + 2 sanctum flank piers)
    if (pierGlb) {
      const pierMatrices: THREE.Matrix4[] = [];
      for (const pz of [-32.4, ...bays.map(center=>center+3.6)]) {
        for (const px of [-25.2, 25.2]) {
          pierMatrices.push(this.composeTransform(px, spring, pz, 0, 1).scale(new THREE.Vector3(1.2,rise,1)));
        }
      }
      // Flanking apse piers
      pierMatrices.push(this.composeTransform(-17.1, spring, -32.6, 0, 1.27));
      pierMatrices.push(this.composeTransform(17.1, spring, -32.6, 0, 1.27));
      this.addInstancedModel(this.coreGroup, pierGlb, pierMatrices, false, true);
    }

    // 3. Instanced Pointed Arcade & Clerestory Stained-Glass Bays (18 bays)
    if (bayGlb) {
      const bayMatrices: THREE.Matrix4[] = [];
      for (const bz of bays) {
        bayMatrices.push(this.composeTransform(-25.2, spring, bz, Math.PI, 1).scale(new THREE.Vector3(span,rise,1)));
        bayMatrices.push(this.composeTransform(25.2, spring, bz, 0, 1).scale(new THREE.Vector3(span,rise,1)));
      }
      this.addInstancedModel(this.coreGroup, bayGlb, bayMatrices, false, true);
    }

    // 4. Instanced Ribbed Vaulted Ceiling Bays (9 bays)
    if (vaultGlb) {
      const vaultMatrices = bays.map((vz) =>
        this.composeTransform(0, spring, vz, 0, 1).scale(new THREE.Vector3(span,rise,1))
      );
      this.addInstancedModel(this.coreGroup, vaultGlb, vaultMatrices, false, false);
    }

    // 5. Sealed Forbidden Iron Gate (North Portal north apse)
    if (gateGlb) {
      gateGlb.position.set(0, 0.69, -39.4);
      gateGlb.scale.setScalar(2.68);
      gateGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      this.coreGroup.add(gateGlb);
    }

    // 6. Royal Ceremonial Braziers: 2 flanking side clock braziers at (±6.85, -0.20, 0) + 4 sanctum/choir braziers
    if (brazierGlb) {
      const sideBraziers: THREE.Matrix4[] = [
        this.composeTransform(-6.85, -0.2, 0.0, 0, 1.06),
        this.composeTransform(6.85, -0.2, 0.0, 0, 1.06),
      ];
      this.addInstancedModel(this.coreGroup, brazierGlb, sideBraziers, true, true);
      this.onCornerBraziersReady?.();

      // Rich volumetric GLSL fire + dynamic lights on the 2 flanking side clock braziers
      this.addRichBrazierFire(this.coreGroup, -6.85, 1.12, 0.0, 0.9, 3.1, true, 0.4);
      this.addRichBrazierFire(this.coreGroup, 6.85, 1.12, 0.0, 0.9, 3.1, true, 2.7);

      // Initialize floating diegetic chess clock displays directly above Left (Black) & Right (White) braziers
      this.blackClockDisplay = this.createClockDisplay(-6.85, 2.95, 0.0);
      this.whiteClockDisplay = this.createClockDisplay(6.85, 2.95, 0.0);
      this.refreshClockDisplays();

      const outerBraziers = [
        this.composeTransform(-10.2, -0.88, -30.6, 0, 1.1),
        this.composeTransform(10.2, -0.88, -30.6, 0, 1.1),
        this.composeTransform(-10.2, -0.88, 30.6, 0, 1.1),
        this.composeTransform(10.2, -0.88, 30.6, 0, 1.1),
      ];
      this.addInstancedModel(this.mediumGroup, brazierGlb, outerBraziers, false, true);
      [
        [-10.2, 0.48, -30.6],
        [10.2, 0.48, -30.6],
        [-10.2, 0.48, 30.6],
        [10.2, 0.48, 30.6],
      ].forEach(([fx, fy, fz], idx) => {
        this.addRichBrazierFire(this.mediumGroup, fx, fy, fz, 0.85, 0, false, idx * 1.9 + 1.1);
      });
    }

    // 7. Royal Guardian Statues (2 Sanctum Guardians in Core; 4 Nave/Choir Guardians in Medium)
    if (guardianGlb) {
      const coreGuardians = [
        this.composeTransform(-14.1, 0.69, -33.6, 0.52, 1.48),
        this.composeTransform(14.1, 0.69, -33.6, -0.52, 1.48),
      ];
      this.addInstancedModel(this.coreGroup, guardianGlb, coreGuardians, false, true);

      const extraGuardians = [
        this.composeTransform(-21.6, -0.88, -3.6, Math.PI * 0.45, 1.38),
        this.composeTransform(21.6, -0.88, -3.6, -Math.PI * 0.45, 1.38),
        this.composeTransform(-14.1, -0.88, 33.2, Math.PI - 0.52, 1.4),
        this.composeTransform(14.1, -0.88, 33.2, -Math.PI + 0.52, 1.4),
      ];
      this.addInstancedModel(this.mediumGroup, guardianGlb, extraGuardians, false, true);
    }

    // 8. Forbidden Altar Props (Candelabras & Chalice)
    if (candelabraGlb) {
      const cMatrices = [
        this.composeTransform(-2.36, 2.54, -35.0, 0.12, 1.0),
        this.composeTransform(2.36, 2.54, -35.0, -0.12, 1.0),
      ];
      this.addInstancedModel(this.coreGroup, candelabraGlb, cMatrices, false, false);
    }
    if (chaliceGlb) {
      chaliceGlb.position.set(0, 2.54, -35.0);
      this.mediumGroup.add(chaliceGlb);
    }

    // 9. Hanging Chandeliers along Outer Nave Bays (Medium+)
    if (ornateChandelierGlb) {
      const chMatrices = [
        this.composeTransform(-17.1, 17.5, -10.8, 0, 1.08),
        this.composeTransform(17.1, 17.5, -10.8, 0, 1.08),
      ];
      this.addInstancedModel(this.mediumGroup, ornateChandelierGlb, chMatrices, false, false);
    }
    if (lanternChandelierGlb) {
      const lanMatrices = [
        this.composeTransform(-18.3, 16.05, -3.6, 0.4, 1.05),
        this.composeTransform(18.3, 16.05, -3.6, -0.4, 1.05),
        this.composeTransform(-18.3, 16.05, 10.8, 0.2, 1.05),
        this.composeTransform(18.3, 16.05, 10.8, -0.2, 1.05),
      ];
      this.addInstancedModel(this.mediumGroup, lanternChandelierGlb, lanMatrices, false, false);
    }

    // 10. Ancient Carved Rune Steles & Lion Medallions (Medium+)
    if (steleGlb) {
      const steleMatrices = [
        this.composeTransform(-18.2, -0.88, -12.6, 0.46, 1.0),
        this.composeTransform(18.2, -0.88, -12.6, -0.46, 1.0),
        this.composeTransform(-21.6, -0.88, 3.6, Math.PI * 0.5, 1.0),
        this.composeTransform(21.6, -0.88, 3.6, -Math.PI * 0.5, 1.0),
        this.composeTransform(-18.2, -0.88, 12.6, Math.PI - 0.46, 1.0),
        this.composeTransform(18.2, -0.88, 12.6, -Math.PI + 0.46, 1.0),
      ];
      this.addInstancedModel(this.mediumGroup, steleGlb, steleMatrices, false, true);
    }
    if (lionGlb) {
      const lionMatrices = [
        this.composeTransform(0, 9.4, -38.9, 0, 1.25),
        this.composeTransform(0, -0.66, -6.32, Math.PI, 0.65),
        this.composeTransform(0, -0.66, 6.32, 0, 0.65),
      ];
      this.addInstancedModel(this.mediumGroup, lionGlb, lionMatrices, false, false);
    }

    // 11. Weathered Swaying Banners hung on Nave Piers (Medium+)
    if (bannerGlb) {
      const bannerPositions: Array<[number, number, number, number]> = [
        [-23.55, 11.42, -10.8, 0],
        [23.55, 11.42, -10.8, Math.PI],
        [-23.55, 11.42, -3.6, 0],
        [23.55, 11.42, -3.6, Math.PI],
        [-23.55, 11.42, 3.6, 0],
        [23.55, 11.42, 3.6, Math.PI],
        [-23.55, 11.42, 10.8, 0],
        [23.55, 11.42, 10.8, Math.PI],
      ];
      bannerPositions.forEach(([bx, by, bz, ry], idx) => {
        const clone = bannerGlb.clone(true);
        clone.position.set(bx, by, bz);
        clone.rotation.y = ry;
        clone.userData.phase = idx * 1.13;
        clone.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.raycast = NOOP_RAYCAST;
        });
        this.mediumGroup.add(clone);
        this.banners.push(clone);
      });
    }

    this.applyQualityTier(this.currentQuality);
  }

  // Opaque inner lining behind the window recesses and at module seams.
  // If a core GLB is missing this also supplies a cheap enclosed fallback.
  private addInnerShell(fallback: boolean, missingFloor: boolean) {
    const lining = new THREE.MeshStandardMaterial({
      color: 0x272b39, side: THREE.BackSide, roughness: 0.94, envMapIntensity: 0.25,
    });
    lining.name = 'solidShell';
    const box = new THREE.BoxGeometry(65.4,44,88);
    const shell = new THREE.Mesh(box,lining);
    shell.position.y = 21.05;
    shell.raycast = NOOP_RAYCAST;
    shell.renderOrder = 4;
    this.coreGroup.add(shell);
    if (missingFloor) {
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(66,89), new THREE.MeshStandardMaterial({color:0x393a49}));
      floor.material.name = 'solidShell';
      floor.rotation.x = -Math.PI/2;
      floor.position.y = -0.79;
      floor.raycast = NOOP_RAYCAST;
      this.coreGroup.add(floor);
    }
    if (!fallback) return;
    const supports = new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1.38,24,8),
      new THREE.MeshStandardMaterial({color:0x696779}), 16);
    for (let i=0;i<16;i++) supports.setMatrixAt(i,new THREE.Matrix4().makeTranslation(i%2 ? 25 : -25,11,(Math.floor(i/2)-3.5)*9));
    supports.raycast = NOOP_RAYCAST;
    this.coreGroup.add(supports);
  }

  private resolveSharedMaterial(src: THREE.Material): THREE.Material {
    const cleanName = src.name.replace(/\.\d+$/, '');
    const mapped = this.mats.byName.get(cleanName);
    if (mapped) {
      src.dispose();
      return mapped;
    }
    const std = src as THREE.MeshStandardMaterial;
    if (std && std.isMeshStandardMaterial) {
      std.envMapIntensity = 0.62;
      if (std.emissive && std.emissive.getHex() > 0) {
        std.emissiveIntensity = Math.min(2.2, std.emissiveIntensity);
      }
    }
    return src;
  }

  private composeTransform(x: number, y: number, z: number, rotY: number, scale: number): THREE.Matrix4 {
    this.tmpPos.set(x, y, z);
    this.tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    this.tmpScale.setScalar(scale);
    return new THREE.Matrix4().compose(this.tmpPos, this.tmpQuat, this.tmpScale);
  }

  private addInstancedModel(
    targetGroup: THREE.Group,
    root: THREE.Group,
    matrices: THREE.Matrix4[],
    castShadow: boolean,
    receiveShadow: boolean
  ): void {
    root.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const partMatrix = new THREE.Matrix4();
    const finalMatrix = new THREE.Matrix4();

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      partMatrix.multiplyMatrices(rootInv, mesh.matrixWorld);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      // Handle multi-material meshes cleanly per material group or single material
      if (mats.length === 1 || mesh.geometry.groups.length === 0) {
        const inst = new THREE.InstancedMesh(mesh.geometry, mats[0], matrices.length);
        inst.castShadow = castShadow;
        inst.receiveShadow = receiveShadow;
        inst.raycast = NOOP_RAYCAST;
        for (let i = 0; i < matrices.length; i++) {
          finalMatrix.multiplyMatrices(matrices[i], partMatrix);
          inst.setMatrixAt(i, finalMatrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        targetGroup.add(inst);
      } else {
        const inst = new THREE.InstancedMesh(mesh.geometry, mats, matrices.length);
        inst.castShadow = castShadow;
        inst.receiveShadow = receiveShadow;
        inst.raycast = NOOP_RAYCAST;
        for (let i = 0; i < matrices.length; i++) {
          finalMatrix.multiplyMatrices(matrices[i], partMatrix);
          inst.setMatrixAt(i, finalMatrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        targetGroup.add(inst);
      }
    });
  }

  private addRichBrazierFire(
    targetGroup: THREE.Group,
    x: number,
    y: number,
    z: number,
    scale: number,
    lightBaseIntensity: number,
    withLight: boolean,
    seed: number
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const plumeGeo = new THREE.PlaneGeometry(0.84 * scale, 1.16 * scale);
    plumeGeo.translate(0, 0.54 * scale, 0);
    const shaderMat = makeFirePlumeMaterial(seed);
    this.mats.disposables.push(plumeGeo, shaderMat);

    // Crossed volumetric flame planes + 45-deg core for cohesive 360-degree silhouette
    for (const rotY of [0, Math.PI * 0.33, Math.PI * 0.67]) {
      const m = new THREE.Mesh(plumeGeo, shaderMat);
      m.rotation.y = rotY;
      m.raycast = NOOP_RAYCAST;
      g.add(m);
    }

    const haloMat = new THREE.SpriteMaterial({
      map: this.softGlowTex,
      color: 0xff8a2b,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mats.disposables.push(haloMat);
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(0, 0.46 * scale, 0);
    halo.scale.setScalar(1.45 * scale);
    halo.raycast = NOOP_RAYCAST;
    g.add(halo);

    let light: THREE.PointLight | undefined;
    if (withLight) {
      light = new THREE.PointLight(0xff923c, lightBaseIntensity, 14.5, 1.75);
      light.position.set(0, 0.88 * scale, 0);
      light.castShadow = false;
      g.add(light);
    }

    targetGroup.add(g);
    this.flames.push({
      group: g,
      shaderMat,
      halo,
      light,
      baseIntensity: lightBaseIntensity,
      currentBoost: 1.0,
      phase: seed,
    });
  }

  private createClockDisplay(x: number, y: number, z: number): BrazierClockDisplay {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 176;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.mats.disposables.push(tex, mat);

    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(2.28, 1.04, 1);
    sprite.renderOrder = 18;
    sprite.raycast = NOOP_RAYCAST;
    this.coreGroup.add(sprite);

    return { sprite, canvas, ctx, tex, baseY: y, lastKey: '' };
  }

  private formatClockText(ms: number, unlimited: boolean): string {
    if (unlimited) return '∞';
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  private drawClockCanvas(
    disp: BrazierClockDisplay,
    side: 'w' | 'b',
    timeText: string,
    isActive: boolean,
    isLowTime: boolean
  ): void {
    const key = `${side}|${timeText}|${isActive}|${isLowTime}`;
    if (disp.lastKey === key) return;
    disp.lastKey = key;

    const { ctx, canvas } = disp;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle enchanted aura backdrop when active
    if (isActive) {
      const aura = ctx.createRadialGradient(w / 2, h / 2, 18, w / 2, h / 2, w * 0.5);
      aura.addColorStop(0, isLowTime ? 'rgba(225, 65, 65, 0.34)' : side === 'w' ? 'rgba(94, 194, 230, 0.25)' : 'rgba(228, 175, 86, 0.28)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);
    }

    // Chamfered dark-iron/obsidian plaque
    const padX = 24;
    const padY = 18;
    const bw = w - padX * 2;
    const bh = h - padY * 2;
    const ch = 12;

    ctx.beginPath();
    ctx.moveTo(padX + ch, padY);
    ctx.lineTo(padX + bw - ch, padY);
    ctx.lineTo(padX + bw, padY + ch);
    ctx.lineTo(padX + bw, padY + bh - ch);
    ctx.lineTo(padX + bw - ch, padY + bh);
    ctx.lineTo(padX + ch, padY + bh);
    ctx.lineTo(padX, padY + bh - ch);
    ctx.lineTo(padX, padY + ch);
    ctx.closePath();

    ctx.fillStyle = isActive ? 'rgba(11, 14, 21, 0.98)' : 'rgba(10, 12, 18, 0.94)';
    ctx.fill();

    // Border & inner hairline
    ctx.lineWidth = isActive ? 3.2 : 1.8;
    ctx.strokeStyle = isLowTime
      ? '#ef6a6a'
      : isActive
        ? '#e4c37b'
        : 'rgba(197, 155, 73, 0.42)';
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.strokeStyle = isActive ? 'rgba(228, 195, 123, 0.35)' : 'rgba(255, 255, 255, 0.08)';
    ctx.strokeRect(padX + 8, padY + 8, bw - 16, bh - 16);

    // Top label row: Faction diamond + name
    const labelY = padY + 34;
    const crestX = w / 2 - 58;
    ctx.save();
    ctx.translate(crestX, labelY);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = side === 'w' ? '#efe7d6' : '#1b1f2a';
    ctx.fillRect(-6, -6, 12, 12);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = side === 'w' ? '#5ec2e6' : '#e4c37b';
    ctx.strokeRect(-6, -6, 12, 12);
    ctx.restore();

    ctx.font = '600 20px Cinzel, Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isActive ? '#e4c37b' : '#9c9485';
    ctx.fillText(side === 'w' ? 'WHITE' : 'BLACK', crestX + 18, labelY + 1);

    // Large crisp time readout
    ctx.font = '700 58px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = isLowTime
      ? '#ff6b6b'
      : isActive
        ? '#f5efe2'
        : 'rgba(216, 208, 194, 0.72)';
    ctx.fillText(timeText, w / 2, padY + 94);
    ctx.shadowBlur = 0;

    disp.tex.needsUpdate = true;
  }

  public setClockState(next: ClockVisualState): void {
    this.clockState = next;
    this.refreshClockDisplays();
  }

  public setBrazierExtinguished(side: 'w' | 'b' | null): void {
    this.extinguishedSide = side;
    this.refreshClockDisplays();
  }

  private refreshClockDisplays(): void {
    const { whiteMs, blackMs, activeColor, running, unlimited } = this.clockState;
    if (this.blackClockDisplay) {
      const bText = this.formatClockText(blackMs, unlimited);
      const bExpired = !unlimited && (blackMs <= 0 || this.extinguishedSide === 'b');
      const bLow = bExpired || (!unlimited && blackMs > 0 && blackMs <= 30_000);
      this.drawClockCanvas(this.blackClockDisplay, 'b', bText, (activeColor === 'b' && running) || bExpired, bLow);
    }
    if (this.whiteClockDisplay) {
      const wText = this.formatClockText(whiteMs, unlimited);
      const wExpired = !unlimited && (whiteMs <= 0 || this.extinguishedSide === 'w');
      const wLow = wExpired || (!unlimited && whiteMs > 0 && whiteMs <= 30_000);
      this.drawClockCanvas(this.whiteClockDisplay, 'w', wText, (activeColor === 'w' && running) || wExpired, wLow);
    }
  }

  private setupAtmosphereAndLighting(): void {
    // 1. Distant Sanctum Altar Warm Candle PointLight & Sealed Gate Arcane Blue PointLight
    this.apseLight = new THREE.PointLight(0xff9244, 5.3, 22, 1.7);
    this.apseLight.position.set(0, 4.7, -35);
    this.apseLight.castShadow = false;
    this.coreGroup.add(this.apseLight);

    this.gateSealLight = new THREE.PointLight(0x4ea8ff, 3.8, 19, 1.8);
    this.gateSealLight.position.set(0, 4.4, -39);
    this.gateSealLight.castShadow = false;
    this.mediumGroup.add(this.gateSealLight);

    // 2. Volumetric Moonlight Shafts from West Clerestory & North Rose Window (High preset)
    const beamGeo = new THREE.CylinderGeometry(1.15, 3.4, 21.0, 16, 1, true);
    this.mats.disposables.push(beamGeo);

    const westBeamMat = makeVolumetricBeamMaterial(0x7fb4ff, 0.062);
    this.beamMats.push(westBeamMat);
    this.mats.disposables.push(westBeamMat);

    for (const bz of [-10.8, -3.6, 3.6]) {
      const beam = new THREE.Mesh(beamGeo, westBeamMat);
      beam.position.set(-15.3, 10.2, bz);
      beam.scale.set(1.22,1.5,1.22);
      beam.rotation.z = -0.66;
      beam.raycast = NOOP_RAYCAST;
      this.highGroup.add(beam);
    }

    const northBeamMat = makeVolumetricBeamMaterial(0x88beff, 0.075);
    this.beamMats.push(northBeamMat);
    this.mats.disposables.push(northBeamMat);

    const northBeam = new THREE.Mesh(beamGeo, northBeamMat);
    northBeam.position.set(0, 11.42, -34.6);
    northBeam.scale.set(1.8, 1.6, 1.5);
    northBeam.rotation.x = 0.56;
    northBeam.raycast = NOOP_RAYCAST;
    this.highGroup.add(northBeam);

    // 3. Ground-level drifting cathedral mist planes (outside board perimeter r > 9.5)
    const fogPlaneGeo = new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2);
    const fogMat = new THREE.MeshBasicMaterial({
      map: this.softGlowTex,
      color: 0x3b4d6e,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    });
    this.mats.disposables.push(fogPlaneGeo, fogMat);

    const fogCoords: Array<[number, number, number]> = [
      [-11.5, -0.74, -12.0],
      [11.5, -0.74, -12.0],
      [-12.5, -0.74, 4.0],
      [12.5, -0.74, 4.0],
      [0.0, 0.8, -36.2],
      [0.0, -0.74, 28.9],
    ];
    fogCoords.forEach(([fx, fy, fz], idx) => {
      const m = new THREE.Mesh(fogPlaneGeo, fogMat);
      m.position.set(fx, fy, fz);
      m.raycast = NOOP_RAYCAST;
      this.highGroup.add(m);
      this.fogMeshes.push({ mesh: m, baseX: fx, baseZ: fz, speed: 0.14 + idx * 0.03, phase: idx * 1.4 });
    });

    // 4. Slow-moving Magical Wisps (4 cool arcane cyan in outer nave, 2 warm gold near Altar)
    const wispCoreGeo = new THREE.SphereGeometry(0.085, 8, 8);
    const wispHaloGeo = new THREE.PlaneGeometry(0.85, 0.85);
    const cyanCoreMat = new THREE.MeshBasicMaterial({ color: 0xa6ecff });
    const cyanHaloMat = new THREE.MeshBasicMaterial({
      map: this.softGlowTex,
      color: 0x4cc4ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const goldCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
    const goldHaloMat = new THREE.MeshBasicMaterial({
      map: this.softGlowTex,
      color: 0xffa638,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mats.disposables.push(
      wispCoreGeo, wispHaloGeo, cyanCoreMat, cyanHaloMat, goldCoreMat, goldHaloMat
    );

    const wispConfigs: Array<{ anchor: [number, number, number]; cyan: boolean; rx: number; ry: number; rz: number }> = [
      { anchor: [-12.0, 3.2, -13.5], cyan: true, rx: 1.6, ry: 0.65, rz: 2.2 },
      { anchor: [12.0, 3.6, -13.5], cyan: true, rx: 1.6, ry: 0.65, rz: 2.2 },
      { anchor: [-12.6, 2.8, 8.5], cyan: true, rx: 1.4, ry: 0.55, rz: 1.9 },
      { anchor: [12.6, 3.1, 8.5], cyan: true, rx: 1.4, ry: 0.55, rz: 1.9 },
      { anchor: [-5.1, 3.8, -34.6], cyan: false, rx: 0.8, ry: 0.4, rz: 0.8 },
      { anchor: [5.1, 3.8, -34.6], cyan: false, rx: 0.8, ry: 0.4, rz: 0.8 },
    ];
    wispConfigs.forEach((cfg, idx) => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(wispCoreGeo, cfg.cyan ? cyanCoreMat : goldCoreMat);
      const halo = new THREE.Mesh(wispHaloGeo, cfg.cyan ? cyanHaloMat : goldHaloMat);
      core.raycast = NOOP_RAYCAST;
      halo.raycast = NOOP_RAYCAST;
      g.add(core, halo);
      g.position.set(...cfg.anchor);
      this.mediumGroup.add(g);
      this.wisps.push({
        group: g,
        core,
        halo,
        anchor: new THREE.Vector3(...cfg.anchor),
        rx: cfg.rx,
        ry: cfg.ry,
        rz: cfg.rz,
        speed: 0.38 + (idx % 3) * 0.09,
        phase: idx * 1.57,
      });
    });

    // 5. Floating Moonlight Dust Motes (1 InstancedMesh)
    const dustCount = 130;
    const dustGeo = new THREE.OctahedronGeometry(0.032, 0);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xaad2ff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mats.disposables.push(dustGeo, dustMat);
    this.dustInstanced = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
    this.dustInstanced.raycast = NOOP_RAYCAST;
    this.dustInstanced.frustumCulled = false;

    for (let i = 0; i < dustCount; i++) {
      // Seed deterministic pseudo-random distribution across cathedral shafts & aisles
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin((i + 77) * 78.233) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const s3 = Math.sin((i + 131) * 41.123) * 43758.5453;
      const r3 = s3 - Math.floor(s3);
      this.dustMotes.push({
        x: (r1 - 0.5) * 46,
        y: 0.6 + r2 * 12.0,
        z: (r3 - 0.5) * 70,
        vx: (r2 - 0.5) * 0.14,
        vy: 0.06 + r1 * 0.10,
        vz: (r3 - 0.5) * 0.14,
        scale: 0.55 + r1 * 1.15,
        phase: i * 0.71,
      });
    }
    this.mediumGroup.add(this.dustInstanced);

    // 6. Floating Brazier Embers (1 InstancedMesh)
    const emberOrigins: Array<[number, number, number]> = [
      [-6.85, 1.24, 0.0], [6.85, 1.24, 0.0],
      [-10.2, 0.58, -30.6], [10.2, 0.58, -30.6],
      [-10.2, 0.58, 30.6], [10.2, 0.58, 30.6],
    ];
    const emberCount = 48;
    const emberGeo = new THREE.OctahedronGeometry(0.028, 0);
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xffaa44,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mats.disposables.push(emberGeo, emberMat);
    this.emberInstanced = new THREE.InstancedMesh(emberGeo, emberMat, emberCount);
    this.emberInstanced.raycast = NOOP_RAYCAST;
    this.emberInstanced.frustumCulled = false;

    for (let i = 0; i < emberCount; i++) {
      const orig = emberOrigins[i % emberOrigins.length];
      this.emberMotes.push({
        originX: orig[0],
        originY: orig[1],
        originZ: orig[2],
        x: orig[0],
        y: orig[1] + (i % 6) * 0.45,
        z: orig[2],
        vy: 0.55 + (i % 5) * 0.14,
        driftPhase: i * 1.17,
        age: (i % 6) * 0.45,
        life: 2.6 + (i % 4) * 0.45,
      });
    }
    this.mediumGroup.add(this.emberInstanced);
  }

  public applyQualityTier(tier: CathedralQualityTier): void {
    this.currentQuality = tier;
    this.coreGroup.visible = true;
    this.mediumGroup.visible = tier !== 'low';
    this.highGroup.visible = tier === 'high';

    if (this.dustInstanced) {
      this.dustInstanced.count = tier === 'high' ? 130 : tier === 'medium' ? 60 : 0;
    }
    if (this.emberInstanced) {
      this.emberInstanced.count = tier === 'high' ? 48 : tier === 'medium' ? 24 : 0;
    }

    // Lightmap works best on Low (when dynamic shadows are off) and stays grounded across all tiers
    this.mats.floor.lightMapIntensity = tier === 'low' ? 1.25 : tier === 'medium' ? 1.0 : 0.88;
    this.mats.stainedGlass.emissiveIntensity = tier === 'low' ? 0.95 : 1.18;
  }

  public update(elapsed: number, dt: number, cameraPos?: THREE.Vector3): void {
    // 1. Subtle animated energy pulse on ancient inscriptions
    this.mats.runeBlue.emissiveIntensity = 0.72 + Math.sin(elapsed * 1.35) * 0.24;
    this.mats.runeGold.emissiveIntensity = 0.80 + Math.sin(elapsed * 1.12 + 1.3) * 0.24;

    if (this.apseLight) {
      this.apseLight.intensity = 5.1 + Math.sin(elapsed * 6.4) * 0.25 + Math.sin(elapsed * 11.2) * 0.14;
    }

    // 2. Volumetric GLSL fire flicker & active-clock surge (runs on all quality tiers for side braziers)
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      if (this.currentQuality === 'low' && i >= 2) continue;

      const isExtinguished =
        (i === 0 && this.extinguishedSide === 'b') || (i === 1 && this.extinguishedSide === 'w');
      const isActiveSideFlame =
        !isExtinguished &&
        this.clockState.running &&
        ((i === 0 && this.clockState.activeColor === 'b') || (i === 1 && this.clockState.activeColor === 'w'));
      const targetBoost = isExtinguished ? 0.04 : i < 2 ? (isActiveSideFlame ? 1.28 : 0.78) : 0.92;
      f.currentBoost = THREE.MathUtils.lerp(f.currentBoost, targetBoost, Math.min(1, dt * 5.0));

      const n = Math.sin(elapsed * 7.1 + f.phase) * 0.14 + Math.sin(elapsed * 13.4 + f.phase * 1.9) * 0.08;
      f.shaderMat.uniforms.uTime.value = elapsed;
      f.shaderMat.uniforms.uIntensity.value = isExtinguished ? 0.0 : f.currentBoost * (1.0 + n * 0.45);
      f.group.scale.set(
        isExtinguished ? 0.01 : 0.92 + f.currentBoost * 0.12,
        isExtinguished ? 0.01 : 0.82 + f.currentBoost * 0.28 + n * 0.12,
        isExtinguished ? 0.01 : 0.92 + f.currentBoost * 0.12
      );
      f.halo.material.opacity = isExtinguished
        ? 0.02
        : THREE.MathUtils.clamp(0.28 + f.currentBoost * 0.18 + n * 0.1, 0.18, 0.65);

      if (f.light) {
        f.light.intensity = isExtinguished ? 0.12 : f.baseIntensity * f.currentBoost + n * 1.4;
      }
    }

    // Gentle floating pulse on the active player's brazier timer crest
    if (this.blackClockDisplay) {
      const active = this.clockState.running && this.clockState.activeColor === 'b';
      const bob = active ? Math.sin(elapsed * 2.4) * 0.04 : 0;
      const sc = active ? 1.04 + Math.sin(elapsed * 3.0) * 0.02 : 0.96;
      this.blackClockDisplay.sprite.position.y = this.blackClockDisplay.baseY + bob;
      this.blackClockDisplay.sprite.scale.set(2.2 * sc, 1.01 * sc, 1);
    }
    if (this.whiteClockDisplay) {
      const active = this.clockState.running && this.clockState.activeColor === 'w';
      const bob = active ? Math.sin(elapsed * 2.4) * 0.04 : 0;
      const sc = active ? 1.04 + Math.sin(elapsed * 3.0) * 0.02 : 0.96;
      this.whiteClockDisplay.sprite.position.y = this.whiteClockDisplay.baseY + bob;
      this.whiteClockDisplay.sprite.scale.set(2.2 * sc, 1.01 * sc, 1);
    }

    if (this.currentQuality === 'low') return;

    // 3. Gentle banner wind sway
    for (let i = 0; i < this.banners.length; i++) {
      const b = this.banners[i];
      const ph = (b.userData.phase as number) || 0;
      b.rotation.z = Math.sin(elapsed * 0.85 + ph) * 0.032 + Math.sin(elapsed * 1.9 + ph) * 0.012;
      b.rotation.x = Math.cos(elapsed * 0.65 + ph) * 0.018;
    }

    // 4. Slow-moving arcane wisps (billboard halo faces camera cleanly)
    for (let i = 0; i < this.wisps.length; i++) {
      const w = this.wisps[i];
      const t = elapsed * w.speed + w.phase;
      w.group.position.set(
        w.anchor.x + Math.sin(t) * w.rx,
        w.anchor.y + Math.sin(t * 1.6) * w.ry,
        w.anchor.z + Math.cos(t * 0.82) * w.rz
      );
      const pulse = 0.85 + 0.18 * Math.sin(elapsed * 2.8 + w.phase);
      w.halo.scale.setScalar(pulse);
      if (cameraPos) {
        w.halo.lookAt(cameraPos);
      }
    }

    // 5. Dust motes (Medium/High)
    if (this.dustInstanced && this.dustInstanced.count > 0) {
      const count = this.dustInstanced.count;
      this.tmpQuat.identity();
      for (let i = 0; i < count; i++) {
        const m = this.dustMotes[i];
        m.x += (m.vx + Math.sin(elapsed * 0.4 + m.phase) * 0.05) * dt;
        m.y += m.vy * dt;
        m.z += (m.vz + Math.cos(elapsed * 0.35 + m.phase) * 0.05) * dt;
        if (m.y > 13.5) m.y = 0.6;
        if (m.x > 16) m.x = -16;
        else if (m.x < -16) m.x = 16;
        if (m.z > 22) m.z = -22;
        else if (m.z < -22) m.z = 22;

        const twinkle = 0.65 + 0.35 * Math.sin(elapsed * 2.1 + m.phase);
        this.tmpPos.set(m.x, m.y, m.z);
        this.tmpScale.setScalar(m.scale * twinkle);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.dustInstanced.setMatrixAt(i, this.tmpMat);
      }
      this.dustInstanced.instanceMatrix.needsUpdate = true;
    }

    // 6. Floating Brazier Embers (Medium/High)
    if (this.emberInstanced && this.emberInstanced.count > 0) {
      const count = this.emberInstanced.count;
      this.tmpQuat.identity();
      for (let i = 0; i < count; i++) {
        const em = this.emberMotes[i];
        em.age += dt;
        if (em.age >= em.life) {
          em.age = 0;
          em.x = em.originX + Math.sin(elapsed * 3.1 + em.driftPhase) * 0.16;
          em.y = em.originY;
          em.z = em.originZ + Math.cos(elapsed * 2.7 + em.driftPhase) * 0.16;
        } else {
          em.y += em.vy * dt;
          em.x += Math.sin(elapsed * 2.4 + em.driftPhase) * 0.16 * dt;
          em.z += Math.cos(elapsed * 2.1 + em.driftPhase) * 0.16 * dt;
        }
        const t = em.age / em.life;
        const s = Math.max(0.05, Math.sin(t * Math.PI) * 1.15);
        this.tmpPos.set(em.x, em.y, em.z);
        this.tmpScale.setScalar(s);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.emberInstanced.setMatrixAt(i, this.tmpMat);
      }
      this.emberInstanced.instanceMatrix.needsUpdate = true;
    }

    // 7. Volumetric shafts & ground mist (High only)
    if (this.currentQuality === 'high') {
      for (let i = 0; i < this.beamMats.length; i++) {
        this.beamMats[i].uniforms.uTime.value = elapsed;
      }
      for (let i = 0; i < this.fogMeshes.length; i++) {
        const f = this.fogMeshes[i];
        f.mesh.position.x = f.baseX + Math.sin(elapsed * f.speed + f.phase) * 1.1;
        f.mesh.position.z = f.baseZ + Math.cos(elapsed * f.speed * 0.8 + f.phase) * 0.9;
        f.mesh.rotation.y = elapsed * 0.04 + f.phase;
      }
    }
  }

  public dispose(): void {
    const assets = new Set(this.mats.disposables);
    this.group.traverse(obj => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      if (obj instanceof THREE.Mesh) {
        assets.add(obj.geometry);
        for (const material of [obj.material].flat()) assets.add(material);
      }
    });
    // Some props retain their embedded glTF maps instead of using the stone
    // library. Material.dispose() alone leaves those textures on the GPU.
    const images = new Set<ImageBitmap>();
    for (const asset of assets) {
      if (asset instanceof THREE.Material) {
        for (const value of Object.values(asset)) {
          if (value instanceof THREE.Texture) assets.add(value);
        }
      }
      if (asset instanceof THREE.Texture && asset.image?.close) images.add(asset.image);
      asset.dispose();
    }
    images.forEach(image => image.close());
  }
}
