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
  mesh: THREE.Mesh;
  baseScale: THREE.Vector3;
  phase: number;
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

  private dustInstanced: THREE.InstancedMesh | null = null;
  private readonly dustMotes: DustMote[] = [];
  private emberInstanced: THREE.InstancedMesh | null = null;
  private readonly emberMotes: EmberMote[] = [];

  private apseLight!: THREE.PointLight;
  private gateSealLight!: THREE.PointLight;
  private loaded = false;
  private currentQuality: CathedralQualityTier = 'high';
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

    // 1. Static Core Sanctuary & Cathedral Shell
    if (floorGlb) {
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
      apseGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.receiveShadow = true;
          o.castShadow = false;
        }
      });
      this.coreGroup.add(apseGlb);
    }
    if (choirGlb) {
      choirGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.receiveShadow = true;
          o.castShadow = false;
        }
      });
      this.coreGroup.add(choirGlb);
    }

    // 2. Instanced Compound Piers (12 nave piers + 2 sanctum flank piers)
    if (pierGlb) {
      const pierMatrices: THREE.Matrix4[] = [];
      for (const pz of [-18.0, -10.8, -3.6, 3.6, 10.8, 18.0]) {
        for (const px of [-16.8, 16.8]) {
          pierMatrices.push(this.composeTransform(px, 0, pz, 0, 1));
        }
      }
      // Flanking apse piers
      pierMatrices.push(this.composeTransform(-11.4, 0, -18.2, 0, 0.88));
      pierMatrices.push(this.composeTransform(11.4, 0, -18.2, 0, 0.88));
      this.addInstancedModel(this.coreGroup, pierGlb, pierMatrices, false, true);
    }

    // 3. Instanced Pointed Arcade & Clerestory Stained-Glass Bays (10 bays)
    if (bayGlb) {
      const bayMatrices: THREE.Matrix4[] = [];
      for (const bz of [-14.4, -7.2, 0.0, 7.2, 14.4]) {
        bayMatrices.push(this.composeTransform(-16.8, 0, bz, Math.PI, 1));
        bayMatrices.push(this.composeTransform(16.8, 0, bz, 0, 1));
      }
      this.addInstancedModel(this.coreGroup, bayGlb, bayMatrices, false, true);
    }

    // 4. Instanced Ribbed Vaulted Ceiling Bays (5 bays)
    if (vaultGlb) {
      const vaultMatrices = [-14.4, -7.2, 0.0, 7.2, 14.4].map((vz) =>
        this.composeTransform(0, 0, vz, 0, 1)
      );
      this.addInstancedModel(this.coreGroup, vaultGlb, vaultMatrices, false, false);
    }

    // 5. Sealed Forbidden Iron Gate (North Portal z = -25.0, y = 0.20)
    if (gateGlb) {
      gateGlb.position.set(0, 0.2, -25.0);
      gateGlb.scale.setScalar(1.88);
      gateGlb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      this.coreGroup.add(gateGlb);
    }

    // 6. Gothic Braziers (4 corner braziers replacing primitive cylinders + 4 sanctuary/choir braziers)
    if (brazierGlb) {
      const coreBraziers: THREE.Matrix4[] = [];
      for (const sx of [-6.36, 6.36]) {
        for (const sz of [-6.36, 6.36]) {
          coreBraziers.push(this.composeTransform(sx, -0.22, sz, 0, 1));
        }
      }
      this.addInstancedModel(this.coreGroup, brazierGlb, coreBraziers, true, true);
      this.onCornerBraziersReady?.();

      const outerBraziers = [
        this.composeTransform(-6.8, -0.88, -16.2, 0, 1.12),
        this.composeTransform(6.8, -0.88, -16.2, 0, 1.12),
        this.composeTransform(-6.8, -0.88, 16.2, 0, 1.12),
        this.composeTransform(6.8, -0.88, 16.2, 0, 1.12),
      ];
      this.addInstancedModel(this.mediumGroup, brazierGlb, outerBraziers, false, true);
      this.addOuterBrazierFlames([
        [-6.8, 0.56, -16.2],
        [6.8, 0.56, -16.2],
        [-6.8, 0.56, 16.2],
        [6.8, 0.56, 16.2],
      ]);
    }

    // 7. Royal Guardian Statues (2 Sanctum Guardians in Core; 4 Nave/Choir Guardians in Medium)
    if (guardianGlb) {
      const coreGuardians = [
        this.composeTransform(-9.4, 0.2, -19.2, 0.52, 1.48),
        this.composeTransform(9.4, 0.2, -19.2, -0.52, 1.48),
      ];
      this.addInstancedModel(this.coreGroup, guardianGlb, coreGuardians, false, true);

      const extraGuardians = [
        this.composeTransform(-13.8, -0.88, -3.6, Math.PI * 0.45, 1.38),
        this.composeTransform(13.8, -0.88, -3.6, -Math.PI * 0.45, 1.38),
        this.composeTransform(-9.4, -0.88, 18.8, Math.PI - 0.52, 1.4),
        this.composeTransform(9.4, -0.88, 18.8, -Math.PI + 0.52, 1.4),
      ];
      this.addInstancedModel(this.mediumGroup, guardianGlb, extraGuardians, false, true);
    }

    // 8. Forbidden Altar Props (Candelabras & Chalice)
    if (candelabraGlb) {
      const cMatrices = [
        this.composeTransform(-1.68, 1.48, -20.6, 0.12, 1.0),
        this.composeTransform(1.68, 1.48, -20.6, -0.12, 1.0),
      ];
      this.addInstancedModel(this.coreGroup, candelabraGlb, cMatrices, false, false);
    }
    if (chaliceGlb) {
      chaliceGlb.position.set(0, 1.48, -20.6);
      this.mediumGroup.add(chaliceGlb);
    }

    // 9. Hanging Chandeliers along Outer Nave Bays (Medium+)
    if (ornateChandelierGlb) {
      const chMatrices = [
        this.composeTransform(-11.4, 11.8, -10.8, 0, 1.08),
        this.composeTransform(11.4, 11.8, -10.8, 0, 1.08),
      ];
      this.addInstancedModel(this.mediumGroup, ornateChandelierGlb, chMatrices, false, false);
    }
    if (lanternChandelierGlb) {
      const lanMatrices = [
        this.composeTransform(-12.2, 10.8, -3.6, 0.4, 1.05),
        this.composeTransform(12.2, 10.8, -3.6, -0.4, 1.05),
        this.composeTransform(-12.2, 10.8, 10.8, 0.2, 1.05),
        this.composeTransform(12.2, 10.8, 10.8, -0.2, 1.05),
      ];
      this.addInstancedModel(this.mediumGroup, lanternChandelierGlb, lanMatrices, false, false);
    }

    // 10. Ancient Carved Rune Steles & Lion Medallions (Medium+)
    if (steleGlb) {
      const steleMatrices = [
        this.composeTransform(-11.6, -0.88, -12.6, 0.46, 1.0),
        this.composeTransform(11.6, -0.88, -12.6, -0.46, 1.0),
        this.composeTransform(-13.8, -0.88, 3.6, Math.PI * 0.5, 1.0),
        this.composeTransform(13.8, -0.88, 3.6, -Math.PI * 0.5, 1.0),
        this.composeTransform(-11.6, -0.88, 12.6, Math.PI - 0.46, 1.0),
        this.composeTransform(11.6, -0.88, 12.6, -Math.PI + 0.46, 1.0),
      ];
      this.addInstancedModel(this.mediumGroup, steleGlb, steleMatrices, false, true);
    }
    if (lionGlb) {
      const lionMatrices = [
        this.composeTransform(0, 6.2, -24.5, 0, 1.25),
        this.composeTransform(0, -0.66, -6.32, Math.PI, 0.65),
        this.composeTransform(0, -0.66, 6.32, 0, 0.65),
      ];
      this.addInstancedModel(this.mediumGroup, lionGlb, lionMatrices, false, false);
    }

    // 11. Weathered Swaying Banners hung on Nave Piers (Medium+)
    if (bannerGlb) {
      const bannerPositions: Array<[number, number, number, number]> = [
        [-15.35, 7.6, -10.8, 0],
        [15.35, 7.6, -10.8, Math.PI],
        [-15.35, 7.6, -3.6, 0],
        [15.35, 7.6, -3.6, Math.PI],
        [-15.35, 7.6, 3.6, 0],
        [15.35, 7.6, 3.6, Math.PI],
        [-15.35, 7.6, 10.8, 0],
        [15.35, 7.6, 10.8, Math.PI],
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

  private addOuterBrazierFlames(positions: Array<[number, number, number]>): void {
    const flameGeo = new THREE.ConeGeometry(0.18, 0.48, 7);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffa63d,
      transparent: true,
      opacity: 0.88,
    });
    this.mats.disposables.push(flameGeo, flameMat);

    positions.forEach(([x, y, z], idx) => {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(x, y, z);
      flame.raycast = NOOP_RAYCAST;
      this.mediumGroup.add(flame);
      this.flames.push({
        mesh: flame,
        baseScale: flame.scale.clone(),
        phase: idx * 1.9 + 0.8,
      });
    });
  }

  private setupAtmosphereAndLighting(): void {
    // 1. Distant Sanctum Altar Warm Candle PointLight & Sealed Gate Arcane Blue PointLight
    this.apseLight = new THREE.PointLight(0xff9244, 3.8, 16.5, 1.7);
    this.apseLight.position.set(0, 3.2, -20.6);
    this.apseLight.castShadow = false;
    this.coreGroup.add(this.apseLight);

    this.gateSealLight = new THREE.PointLight(0x4ea8ff, 2.2, 13.5, 1.8);
    this.gateSealLight.position.set(0, 2.8, -24.6);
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
      beam.position.set(-10.2, 6.8, bz);
      beam.rotation.z = -0.66;
      beam.raycast = NOOP_RAYCAST;
      this.highGroup.add(beam);
    }

    const northBeamMat = makeVolumetricBeamMaterial(0x88beff, 0.075);
    this.beamMats.push(northBeamMat);
    this.mats.disposables.push(northBeamMat);

    const northBeam = new THREE.Mesh(beamGeo, northBeamMat);
    northBeam.position.set(0, 7.6, -20.2);
    northBeam.scale.set(1.45, 1.1, 1.25);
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
      [0.0, 0.28, -21.8],
      [0.0, -0.74, 14.5],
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
      { anchor: [-3.4, 2.5, -20.2], cyan: false, rx: 0.8, ry: 0.4, rz: 0.8 },
      { anchor: [3.4, 2.5, -20.2], cyan: false, rx: 0.8, ry: 0.4, rz: 0.8 },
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
        x: (r1 - 0.5) * 30.0,
        y: 0.6 + r2 * 12.0,
        z: (r3 - 0.5) * 42.0,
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
      [-6.36, 1.05, -6.36], [6.36, 1.05, -6.36],
      [-6.36, 1.05, 6.36], [6.36, 1.05, 6.36],
      [-6.8, 0.52, -16.2], [6.8, 0.52, -16.2],
      [-6.8, 0.52, 16.2], [6.8, 0.52, 16.2],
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
      this.apseLight.intensity = 3.6 + Math.sin(elapsed * 6.4) * 0.25 + Math.sin(elapsed * 11.2) * 0.14;
    }

    if (this.currentQuality === 'low') return;

    // 2. Outer brazier flame flicker
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      const n = Math.sin(elapsed * 7.1 + f.phase) * 0.14 + Math.sin(elapsed * 13.4 + f.phase * 1.9) * 0.08;
      f.mesh.scale.set(1 + n * 0.28, 1 + n * 0.65, 1 + n * 0.28);
      f.mesh.rotation.y = elapsed * 2.3 + f.phase;
    }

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
    this.mats.disposables.forEach((d) => d.dispose());
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        m.geometry.dispose();
      }
    });
  }
}
