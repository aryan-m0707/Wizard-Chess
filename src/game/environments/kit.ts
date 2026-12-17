/// <reference types="vite/client" />
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { paint, dial, halo, lancet, rose, standard } from './art';
import { paintContacts } from './atmosphere';
import { projectGlass } from './cathedralLight';
import spur from '../../../prototype/architecture/models/spur.glb?url';
import vesper from '../../../prototype/architecture/models/vesper.glb?url';
import shrine from '../../../prototype/architecture/models/shrine.glb?url';
import meridian from '../../../prototype/architecture/models/meridian.glb?url';
import hourglass from '../../../prototype/architecture/models/hourglass.glb?url';
import cathedral_pillar_high from '../../../prototype/sculta/exports/cathedral_pillar_high.glb?url';
import cathedral_pillar_opt from '../../../prototype/sculta/exports/cathedral_pillar_opt.glb?url';
import gothic_arch_high from '../../../prototype/sculta/exports/gothic_arch_high.glb?url';
import gothic_arch_opt from '../../../prototype/sculta/exports/gothic_arch_opt.glb?url';
import royal_brazier_high from '../../../prototype/sculta/exports/royal_brazier_high.glb?url';
import royal_brazier_opt from '../../../prototype/sculta/exports/royal_brazier_opt.glb?url';

export const pi = Math.PI;
export const tau = 2 * pi;
export type XYZ = [number, number, number];
export type Concept = 'A' | 'B' | 'C';
export type Quality = 'high' | 'medium' | 'low';

// The observatory stays fully assembled. Only fragments between the eye
// and the court can obscure play. Keep the lower walkway and distant bays.
function protectCourt(material: T.Material) {
  const compile = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '/court';
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    const declaration = 'varying vec3 courtPoint;\n';
    shader.vertexShader = declaration + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       vec4 pointInHall = vec4(transformed, 1.);
       #ifdef USE_INSTANCING
         pointInHall = instanceMatrix * pointInHall;
       #endif
       courtPoint = (modelMatrix * pointInHall).xyz;`
    );
    shader.fragmentShader = declaration + shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
       if (courtPoint.y > -1.4 && dot(courtPoint,courtPoint) > 110.) {
         vec3 axis = normalize(cameraPosition);
         float depth = dot(courtPoint,axis);
         float separation = length(courtPoint - axis*depth);
         if (depth > 2. && separation < 10.5) {
           // Narrow the opening with perspective on long shots. Keep a
           // little clearance around the lens when crossing a rib.
           float width = max(2.5, 9.2 * (1. - depth / length(cameraPosition)));
           float fade = smoothstep(2.,5.,depth) * (1.-smoothstep(width,width+1.3,separation));
           float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
           if (grain < fade) discard;
         }
       }`
    );
  };
}
const gold = new T.Color(0xc69756);
// Vite emits only these binary exports. Importing URLs does not fetch the meshes.
const urls: Record<string, string> = {
  spur, vesper, shrine, meridian, hourglass,
  cathedral_pillar_high, cathedral_pillar_opt, gothic_arch_high, gothic_arch_opt,
  royal_brazier_high, royal_brazier_opt,
};

export function modelNames(concept?: Concept, tier?: Quality) {
  const names = ['spur', 'vesper', 'hourglass'];
  if (!concept || concept === 'B') names.push('meridian');
  if (concept !== 'B') names.push('shrine');
  for (const base of ['cathedral_pillar', 'royal_brazier', 'gothic_arch']) {
    if (!tier || tier === 'high') names.push(base + '_high');
    if (tier !== 'high') names.push(base + '_opt');
  }
  return names;
}

export async function loadKit(concept?: Concept, tier?: Quality) {
  const loader = new GLTFLoader();
  const library = new Map<string, T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]>();
  await Promise.all(
    modelNames(concept, tier).map(async (name) => {
      const url = urls[name];
      if (!url) throw new Error('Missing model ' + name);
      const { scene } = await loader.loadAsync(url);
      const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
      scene.traverse((node) => {
        if (node instanceof T.Mesh) meshes.push(node);
      });
      if (!meshes.length) throw new Error('Empty model ' + name);
      library.set(name, meshes);
    })
  );

  const textureLoader = new T.TextureLoader();
  const [ashlar, slate, marble] = await Promise.all(
    ['cathedral_ashlar', 'monastery_floor', 'dark_marble'].map(async (name) => {
      const map = await textureLoader.loadAsync('/assets/textures/environment/' + name + '_albedo.jpg');
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      return map;
    })
  );
  const lightField = { value: null as T.Texture | null };
  const fieldWidth = { value: concept === 'A' || concept === 'C' ? 120 : 64 };
  const illumination = { value: 1 };
  const perimeter = { value: 0 };
  const time = { value: 0 };
  const fire = new T.MeshBasicMaterial({ color: 0xffb733 });
  fire.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader =
      'uniform float time; varying float heat;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      heat = position.y+.5;
      float phase = time*4.6;
      #ifdef USE_INSTANCING
        phase += dot(instanceMatrix[3].xz,vec2(7.1,2.3));
      #endif
      transformed.x += heat*heat*(.54*sin(phase+heat*4.)+.27*cos(phase*2.3));
      transformed.z += heat*.21*cos(phase+heat*6.);
      transformed.y += heat*(.09*cos(phase*2.)+.08*sin(phase*3.));
    `
      );
    shader.fragmentShader =
      'varying float heat;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      outgoingLight = mix(vec3(5.,2.8,.66),vec3(1.75,.16,.008),smoothstep(.26,.96,heat));
      #include <opaque_fragment>
    `
      );
  };
  function stone(map: T.Texture, tint: number, roughness: number) {
    const material = new T.MeshStandardMaterial({ map, color: tint, roughness, side: T.DoubleSide });
    // Metric projection keeps mortar courses continuous across scaled instances.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.lightField = lightField;
      shader.uniforms.fieldWidth = fieldWidth;
      shader.uniforms.perimeter = perimeter;
      shader.uniforms.illumination = illumination;
      shader.vertexShader =
        'varying vec3 hallPosition;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        vec4 hallPoint = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          hallPoint = instanceMatrix * hallPoint;
        #endif
        hallPosition = (modelMatrix * hallPoint).xyz;
      `
        );
      shader.fragmentShader =
        'uniform sampler2D lightField; uniform float fieldWidth; uniform float illumination; uniform float perimeter; varying vec3 hallPosition;\n' +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `
          vec3 n = abs(normalize(cross(dFdx(hallPosition), dFdy(hallPosition))));
          vec2 tile = n.y > .69 ? hallPosition.xz : vec2(n.x > n.z ? hallPosition.z : hallPosition.x,hallPosition.y);
          vec3 stoneTex = texture2D(map,tile*.205).rgb;
          diffuseColor.rgb *= min(stoneTex,vec3(.135))*.77 + vec3(.012,.014,.022);
        `
          )
          .replace(
            '#include <opaque_fragment>',
            `
          vec4 field = texture2D(lightField,hallPosition.xz/fieldWidth+.5);
          vec3 wash = field.rgb;
          float falloff = 1. / (1. + .19 * pow(abs(hallPosition.y-.3),2.));
          falloff = mix(falloff,.77, smoothstep(.01,.24,wash.b-wash.r));
          float pavement = 1.-smoothstep(-.2,1.2,hallPosition.y);
          outgoingLight += (diffuseColor.rgb*4. + .068*pavement) * wash * falloff * illumination;
          outgoingLight *= mix(1.,field.a,pavement);
          outgoingLight *= 1. - perimeter * smoothstep(12.,27.,length(hallPosition.xz));
          #include <opaque_fragment>
        `
          );
    };
    return material;
  }
  const basic = (map: T.Texture, intensity: number) =>
    new T.MeshBasicMaterial({
      map,
      color: new T.Color().setScalar(intensity),
      side: T.DoubleSide,
      alphaTest: 0.1,
    });
  const eclipse = new T.MeshStandardMaterial({ color: 0x11162d, metalness: 0.48, roughness: 0.4 });
  eclipse.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float edge = 1. - max(dot(normal,normalize(vViewPosition)),0.);
      outgoingLight *= .52;
      outgoingLight += vec3(.31,.28,1.31)*pow(edge,2.35)+vec3(.75,2.3,4.)*pow(edge,6.);
      outgoingLight += vec3(2.4,1.28,.38)*pow(edge,3.)*smoothstep(.43,1.,normal.y);
      #include <opaque_fragment>
    `
    );
  };
  const materials = {
    eclipse,
    wall: stone(ashlar, 0x9995a1, 0.85),
    limestone: stone(marble, 0xb4bbd2, 0.68),
    floor: stone(slate, 0x676978, 0.61),
    bronze: new T.MeshStandardMaterial({ color: gold, metalness: 0.69, roughness: 0.39 }),
    iron: new T.MeshStandardMaterial({ color: 0x30303d, metalness: 0.58, roughness: 0.46 }),
    recess: new T.MeshStandardMaterial({ color: 0x131424, roughness: 0.94 }),
    velvet: new T.MeshStandardMaterial({ map: paint(standard, 512), side: T.DoubleSide }),
    rose: basic(paint(rose), 1.48),
    glass: basic(paint(lancet), 0.87),
    dial: basic(paint(dial), 0.69),
    astral: new T.MeshBasicMaterial({ color: 0x99d7ff }),
    flame: fire,
    honey: new T.MeshBasicMaterial({ color: new T.Color(2.3, 0.81, 0.21) }),
    wax: new T.MeshStandardMaterial({ color: 0xffc98a }),
    amethyst: new T.MeshStandardMaterial({
      color: 0x6c64bf,
      emissive: 0x392285,
      metalness: 0.3,
      roughness: 0.18,
      flatShading: true,
    }),
    wick: new T.MeshBasicMaterial({ color: new T.Color(5.2, 2.6, 0.71) }),
  };
  for (const [key, m] of Object.entries(materials)) m.name = key;
  if (concept === 'B') Object.values(materials).forEach(protectCourt);
  return { library, materials, lightField, fieldWidth, illumination, time, perimeter, concept };
}

export type Library = Awaited<ReturnType<typeof loadKit>>;
type Finish = keyof Library['materials'];
const finishes: Record<string, Finish> = {
  ormolu: 'bronze',
  royal_gold: 'bronze',
  dark_iron: 'iron',
  astral: 'astral',
};
type Batch = { shape: T.BufferGeometry; material: T.Material; matrices: T.Matrix4[]; label: string };
const origin: XYZ = [0, 0, 0];
const unit: XYZ = [1, 1, 1];
function transform(at: XYZ, size: XYZ, angles: XYZ) {
  const rotation = new T.Quaternion().setFromEuler(new T.Euler(...angles, 'YXZ'));
  return new T.Matrix4().compose(new T.Vector3(...at), rotation, new T.Vector3(...size));
}

export class Hall {
  root = new T.Group();
  triangles = 0;
  private cutawayBatches: { mesh: T.InstancedMesh; matrices: T.Matrix4[] }[] = [];
  private bearing = new T.Vector2();
  batches = new Map<string, Batch>();
  shapes = new Map<string, T.BufferGeometry>();
  frame = new T.Matrix4();
  lamps: T.Vector3[] = [];
  footings: { x: number; z: number; radius: number }[] = [];
  windows: T.Vector3[] = [];
  lightMap?: T.CanvasTexture;
  flares = new T.Group();
  private glow = paint(halo, 128);
  glowMaterial = new T.SpriteMaterial({
    map: this.glow,
    color: 0xff8430,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  moonMaterial = new T.SpriteMaterial({
    map: this.glow,
    color: 0x498dff,
    opacity: 0.54,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  section = 'Foundation';
  constructor(public kit: Library, public quality: Quality) {}

  local(at: XYZ, yaw: number, build: () => void) {
    const saved = this.frame;
    this.frame = saved.clone().multiply(transform(at, unit, [0, yaw, 0]));
    build();
    this.frame = saved;
  }

  shape(key: string, create: () => T.BufferGeometry) {
    if (!this.shapes.has(key)) this.shapes.set(key, create());
    return this.shapes.get(key)!;
  }

  add(shape: T.BufferGeometry, finish: Finish, at: XYZ = origin, size: XYZ = unit, angles: XYZ = origin) {
    const key = [this.section, shape.uuid, finish].join('/');
    if (!this.batches.has(key))
      this.batches.set(key, {
        shape,
        material: this.kit.materials[finish],
        matrices: [],
        label: this.section,
      });
    this.batches.get(key)!.matrices.push(this.frame.clone().multiply(transform(at, size, angles)));
  }

  model(name: string, at: XYZ, size: XYZ = unit, angles: XYZ = origin) {
    if (name === 'cathedral_pillar' || name === 'royal_brazier' || name === 'shrine') {
      const { x, z } = new T.Vector3(...at).applyMatrix4(this.frame);
      const width = new T.Vector3().setFromMatrixScale(this.frame).x * size[0];
      this.footings.push({ x, z, radius: Math.max(2.2, width * (name === 'shrine' ? 3.3 : 1.85)) });
    }
    const file = name.includes('_') ? name + (this.quality === 'high' ? '_high' : '_opt') : name;
    for (const mesh of this.kit.library.get(file)!) {
      this.add(mesh.geometry, finishes[mesh.material.name] ?? 'limestone', at, size, angles);
    }
  }

  box(m: Finish, at: XYZ, size: XYZ, angles: XYZ = origin) {
    this.add(
      this.shape('block', () => new T.BoxGeometry()),
      m,
      at,
      size,
      angles
    );
  }

  plane(m: Finish, at: XYZ, w: number, h: number, angles: XYZ = origin) {
    this.add(
      this.shape('plane', () => new T.PlaneGeometry()),
      m,
      at,
      [w, h, 1],
      angles
    );
  }

  drum(m: Finish, at: XYZ, r: number, height: number, sides = 48, taper = 1, angles: XYZ = origin) {
    const shape = this.shape('drum' + sides + '/' + taper, () => new T.CylinderGeometry(taper, 1, 1, sides));
    this.add(shape, m, at, [r, height, r], angles);
  }

  ring(m: Finish, at: XYZ, radius: number, thickness: number, angles: XYZ = origin) {
    const shape = this.shape(
      'ring' + radius + '/' + thickness,
      () => new T.TorusGeometry(radius, thickness, 6, this.quality === 'low' ? 40 : 80)
    );
    this.add(shape, m, at, unit, angles);
  }

  rib(key: string, points: XYZ[], width: number, m: Finish = 'limestone', at: XYZ = origin, yaw = 0) {
    const shape = this.shape(
      key,
      () =>
        new T.TubeGeometry(
          new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
          this.quality === 'low' ? 12 : 24,
          width,
          6
        )
    );
    this.add(shape, m, at, unit, [0, yaw, 0]);
  }

  radiance(at: XYZ, diameter: number) {
    this.windows.push(new T.Vector3(...at).applyMatrix4(this.frame));
    const sprite = new T.Sprite(this.moonMaterial);
    sprite.position.set(...at).applyMatrix4(this.frame);
    sprite.scale.setScalar(diameter);
    this.flares.add(sprite);
  }

  lampGlow(at: XYZ, diameter: number) {
    const flare = new T.Sprite(this.glowMaterial);
    flare.position.set(...at).applyMatrix4(this.frame);
    flare.scale.setScalar(diameter);
    this.flares.add(flare);
  }

  lamp(at: XYZ, scale = 1) {
    const [x, y, z] = at;
    this.model('royal_brazier', at, [scale, scale, scale]);
    const fire = new T.Vector3(x, y + 1.59 * scale, z);
    this.lamps.push(fire.clone().applyMatrix4(this.frame));
    for (let i = -1; i <= 1; i++) {
      const tongue = this.shape(
        'tongue',
        () =>
          new T.LatheGeometry(
            [
              new T.Vector2(0, -0.5),
              new T.Vector2(0.85, -0.39),
              new T.Vector2(1, -0.23),
              new T.Vector2(0.63, -0.06),
              new T.Vector2(0.38, 0.14),
              new T.Vector2(0.16, 0.33),
              new T.Vector2(0, 0.5),
            ],
            7
          )
      );
      this.add(
        tongue,
        'flame',
        [x + 0.19 * i * scale, fire.y - 0.11 * Math.abs(i) * scale, z],
        [0.21 * scale, (1.1 - 0.36 * Math.abs(i)) * scale, 0.23 * scale],
        [0, 0, 0.22 * i - 0.11]
      );
    }
    this.lampGlow([x, fire.y, z], 4.6 * scale);
  }

  finish() {
    for (const { shape, material, matrices, label } of this.batches.values()) {
      this.triangles += ((shape.index?.count ?? shape.attributes.position.count) * matrices.length) / 3;
      const mesh = new T.InstancedMesh(shape, material, matrices.length);
      matrices.forEach((v, i) => mesh.setMatrixAt(i, v));
      mesh.name = label;
      // Shade the broad stone surfaces after their opaque occluders.
      if (label === 'Enclosure' || material === this.kit.materials.floor) mesh.renderOrder = 3;
      else if (material === this.kit.materials.wall || material === this.kit.materials.limestone) mesh.renderOrder = 2;
      mesh.receiveShadow = label === 'Dais';
      this.root.add(mesh);
      if (label !== 'Dais' && label !== 'Groin vault' && label !== 'Enclosure') {
        mesh.computeBoundingSphere();
        this.cutawayBatches.push({ mesh, matrices });
      }
    }
    this.root.add(this.flares);
    this.lightMap = paint((c) => {
      c.fillStyle = '#000';
      c.fillRect(0, 0, 1024, 1024);
      c.globalCompositeOperation = 'lighter';
      const pixels = 1024 / this.kit.fieldWidth.value;
      for (const { x, y, z } of this.windows) {
        const u = 512 + pixels * x,
          v = 512 - pixels * z;
        const pool = c.createRadialGradient(u, v, 0, u, v, 165);
        pool.addColorStop(0, this.kit.concept === 'C' && y < 12 ? '#984bd9' : '#4268cd');
        pool.addColorStop(1, '#000');
        c.fillStyle = pool;
        c.fillRect(u - 166, v - 166, 332, 332);
      }
      for (const { x, z } of this.lamps) {
        const u = 512 + pixels * x,
          v = 512 - pixels * z;
        const pool = c.createRadialGradient(u, v, 0, u, v, 99 * pixels / 16);
        pool.addColorStop(0, '#ffb15b');
        pool.addColorStop(0.36, '#a34a17');
        pool.addColorStop(1, '#000');
        c.fillStyle = pool;
        c.fillRect(u - 100, v - 100, 200, 200);
      }
      if (this.kit.concept === 'A') projectGlass(c, this, pixels);
      paintContacts(c, this, pixels);
    }, 512);
    this.kit.lightField.value = this.lightMap;
    return this;
  }

  // Keep whole columns and recesses on the far side. Slicing through them
  // with the near plane exposed hollow surfaces and clipped the pavement.
  cutaway(x: number, z: number) {
    if (Math.abs(x - this.bearing.x) + Math.abs(z - this.bearing.y) < 0.001) return;
    this.bearing.set(x, z);
    // Remove camera-side spans before their projecting ribs cross the
    // board. Keep the returns of the two far aisles for peripheral depth.
    const edge = Math.abs(x * z) > 0.2 ? 0.1 : 5.9;
    for (const { mesh, matrices } of this.cutawayBatches) {
      let count = 0;
      for (const matrix of matrices) {
        const e = matrix.elements;
        if (e[12] * x + e[14] * z <= edge) mesh.setMatrixAt(count++, matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const sprite of this.flares.children) {
      sprite.visible = sprite.position.x * x + sprite.position.z * z <= edge;
    }
  }

  dispose() {
    this.root.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    this.shapes.forEach((s) => s.dispose());
    this.glow.dispose();
    this.glowMaterial.dispose();
    this.moonMaterial.dispose();
    this.lightMap?.dispose();
  }
}
