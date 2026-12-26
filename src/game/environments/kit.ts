/// <reference types="vite/client" />
import * as T from 'three';
import { reliefReady, reliefView, type Relief } from './relief';
import { ArenaVisibility } from './visibility';
import { createRenderBatch } from '../renderBatch';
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
    names.push(base + '_opt');
  }
  return names;
}

// Three immutable stone maps are common to A/B/C at every tier. Hand them
// directly to the replacement hall, including overlapping async selections.
// The final owner (including a stale load) releases the GPU copies.
let sharedStone: { maps: Promise<T.Texture[]>; owners: number } | undefined;

async function loadStoneMaps() {
  const textureLoader = new T.TextureLoader();
  return Promise.all(
    ['cathedral_ashlar', 'monastery_floor', 'dark_marble'].map(async (name) => {
      const map = await textureLoader.loadAsync('/assets/textures/environment/' + name + '_albedo.jpg');
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      return map;
    })
  );
}

async function acquireStoneMaps() {
  const current = sharedStone ??= { maps: loadStoneMaps(), owners: 0 };
  current.owners++;
  const maps = await current.maps.catch(error => {
    if (--current.owners === 0) sharedStone = undefined;
    throw error;
  });
  return {
    maps,
    release() {
      if (--current.owners === 0) {
        sharedStone = undefined;
        maps.forEach(map => map.dispose());
      }
    },
  };
}

export async function loadKit(concept?: Concept, tier?: Quality, multiDraw = false) {
  const loader = new GLTFLoader();
  const library = new Map<string, T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]>();
  await Promise.all(
    modelNames(concept, tier).map(async (name) => {
      const url = urls[name];
      if (!url) throw new Error('Missing model ' + name);
      const gltf = await loader.loadAsync(url).catch(error => {
        // A missing optional variant must never take down a High arena.
        if (tier === 'high' && name.endsWith('_opt')) return;
        throw error;
      });
      if (!gltf) return;
      const { scene } = gltf;
      const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
      scene.traverse((node) => {
        if (node instanceof T.Mesh) meshes.push(node);
      });
      if (!meshes.length) throw new Error('Empty model ' + name);
      library.set(name, meshes);
    })
  );

  const [stoneMaps, simplify] = await Promise.all([acquireStoneMaps(), reliefReady]);
  const [ashlar, slate, marble] = stoneMaps.maps;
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
        #elif defined(USE_BATCHING)
          hallPoint = batchingMatrix * hallPoint;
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
  return { library, simplify, materials, stoneMaps, lightField, fieldWidth, illumination, time, perimeter, concept, multiDraw };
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

export class Hall extends ArenaVisibility {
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
  constructor(public kit: Library, public quality: Quality) { super(); }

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
    // The flame shader derives its phase from the transform, independent of section.
    const key = [finish === 'flame' ? 'Fire' : this.section, shape.uuid, finish].join('/');
    if (!this.batches.has(key))
      this.batches.set(key, {
        shape,
        material: this.kit.materials[finish],
        matrices: [],
        label: this.section,
      });
    this.batches.get(key)!.matrices.push(this.frame.clone().multiply(transform(at, size, angles)));
  }

  private readonly reliefs = new Map<T.BufferGeometry, Relief>();

  // Resolve once per source primitive, before packing. Match finishes by name:
  // the two authored exports need not have the same primitive ordering.
  private modelDetail(file: string, mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>) {
    const shape = mesh.geometry;
    if (!this.kit.concept || this.quality === 'low' || this.reliefs.has(shape)) return;
    const name = mesh.material.name;
    let far: T.BufferGeometry | undefined;
    let restore = 0;
    if (file.endsWith('_high')) {
      far = this.kit.library.get(file.replace('_high', '_opt'))?.find(m => m.material.name === name)?.geometry;
      if (!far || !far.index || !shape.index || far.index.count >= shape.index.count) return;
      restore = file.startsWith('cathedral') ? 470 : file.startsWith('gothic') ? 360 : 135;
    } else if (this.kit.simplify && (file === 'vesper' || file === 'meridian' && name === 'ormolu')) {
      restore = file === 'vesper' ? 310 : 410;
      far = reliefView(shape, 1.05 / restore);
      if (far) this.shapes.set('relief/' + shape.id, far);
    }
    if (far) this.reliefs.set(shape, { shapes: [shape, far, far], restore });
  }

  model(name: string, at: XYZ, size: XYZ = unit, angles: XYZ = origin) {
    if (name === 'cathedral_pillar' || name === 'royal_brazier' || name === 'shrine') {
      const { x, z } = new T.Vector3(...at).applyMatrix4(this.frame);
      const width = new T.Vector3().setFromMatrixScale(this.frame).x * size[0];
      this.footings.push({ x, z, radius: Math.max(2.2, width * (name === 'shrine' ? 3.3 : 1.85)) });
    }
    const file = name.includes('_') ? name + (this.quality === 'high' ? '_high' : '_opt') : name;
    for (const mesh of this.kit.library.get(file)!) {
      this.modelDetail(file, mesh);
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

  private ornamentShapes({ shape, label, material }: Batch) {
    const relief = this.reliefs.get(shape);
    if (relief) return relief.shapes;
    if (!this.kit.concept || this.quality === 'low') return;
    if (shape instanceof T.TorusGeometry && material === this.kit.materials.honey) {
      const { radius, tube } = shape.parameters;
      return [shape, ...[40, 24].map(n => this.shape('lantern/' + radius + '/' + n,
        () => new T.TorusGeometry(radius, tube, 6, n)))];
    }
    if (shape instanceof T.TorusGeometry && shape.parameters.radius < 8) {
      const { radius, tube } = shape.parameters;
      const far = this.shape('band/' + shape.id, () => new T.TorusGeometry(radius, tube, 6, 40));
      this.reliefs.set(shape, { shapes: [shape, far, far], restore: 270 });
      return this.reliefs.get(shape)!.shapes;
    }
    if (shape instanceof T.TubeGeometry) {
      const { path, radius } = shape.parameters;
      const far = this.shape('rib/' + shape.id, () => new T.TubeGeometry(path, 16, radius, 6));
      this.reliefs.set(shape, { shapes: [shape, far, far], restore: 390 });
      return this.reliefs.get(shape)!.shapes;
    }
    if (label === 'Armillary' && shape instanceof T.SphereGeometry && material !== this.kit.materials.eclipse) {
      return [shape, this.quality === 'high' ? this.shape('satellite', () => new T.SphereGeometry(1, 20, 12)) : shape,
        this.shape('satellite far', () => new T.SphereGeometry(1, 12, 8))];
    }
  }

  // Only combine opaque static sections with identical order and lighting.
  private packArchitecture() {
    const packed = new Set<Batch>();
    if (!this.kit.concept || !this.kit.multiDraw) return packed;
    const groups = new Map<string, Batch[]>();
    for (const batch of this.batches.values()) {
      const { material, label } = batch;
      if (material.transparent || material === this.kit.materials.flame || material === this.kit.materials.dial ||
          label === 'Armillary' || label === 'Enclosure') continue;
      const key = material.id + '/' + (label === 'Dais');
      const group = groups.get(key) ?? [];
      group.push(batch);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      const { material, label } = group[0];
      if (group.length < 2) continue;
      const count = group.reduce((n, b) => n + b.matrices.length, 0);
      const levels = group.map(b => this.ornamentShapes(b) ?? [b.shape]);
      const { mesh, ids } = createRenderBatch(material, levels.flat(), count);
      const bounds: T.Box3[] = [];
      for (const [index, batch] of group.entries()) {
        const { shape, matrices } = batch;
        const variants = levels[index].map(g => ids.get(g)!);
        if (!shape.boundingBox) shape.computeBoundingBox();
        for (const matrix of matrices) {
          const id = mesh.addInstance(ids.get(shape)!);
          mesh.setMatrixAt(id, matrix);
          if (variants.length > 1) this.trackOrnament(shape, [matrix], level => {
            // r174 rebuilds the indirect draw list on visibility changes only.
            // The following cull restores this instance if it is still in view.
            mesh.setVisibleAt(id, false);
            mesh.setGeometryIdAt(id, variants[level]);
          }, this.reliefs.get(shape)?.restore);
          bounds[id] = shape.boundingBox!.clone().applyMatrix4(matrix).expandByScalar(.35);
        }
        packed.add(batch);
      }
      mesh.receiveShadow = label === 'Dais';
      mesh.name = mesh.receiveShadow ? label : material.name;
      if (material === this.kit.materials.floor) mesh.renderOrder = 3;
      else if (material === this.kit.materials.wall || material === this.kit.materials.limestone) mesh.renderOrder = 2;
      this.packed.push({ mesh, bounds });
      this.root.add(mesh);
    }
    return packed;
  }

  finish() {
    const packed = this.packArchitecture();
    for (const batch of this.batches.values()) {
      const { shape, material, matrices, label } = batch;
      this.triangles += ((shape.index?.count ?? shape.attributes.position.count) * matrices.length) / 3;
      if (packed.has(batch)) continue;
      const mesh = new T.InstancedMesh(shape, material, matrices.length);
      matrices.forEach((v, i) => mesh.setMatrixAt(i, v));
      mesh.name = label;
      // Shade the broad stone surfaces after their opaque occluders.
      if (label === 'Enclosure' || material === this.kit.materials.floor) mesh.renderOrder = 3;
      else if (material === this.kit.materials.wall || material === this.kit.materials.limestone) mesh.renderOrder = 2;
      mesh.receiveShadow = label === 'Dais';
      this.root.add(mesh);
      // Keep every transform in the static source. Three culls an entire
      // InstancedMesh as one sphere, which rarely rejects a ring of columns.
      const variants = this.ornamentShapes(batch);
      if (variants) this.trackOrnament(shape, matrices, level => { mesh.geometry = variants[level]; }, this.reliefs.get(shape)?.restore);
      if (this.kit.concept && (label !== 'Armillary' || shape instanceof T.SphereGeometry) && matrices.length > 1) {
        this.trackInstances(mesh, matrices);
      }
      // Only the standalone prototype viewer still requests manual cutaways.
      if (!this.kit.concept && label !== 'Dais' && label !== 'Groin vault' && label !== 'Enclosure') {
        mesh.computeBoundingSphere();
        this.cutawayBatches.push({ mesh, matrices });
      }
    }
    // Static fallback batches retain their own source matrices. Packed
    // transforms now live in the batch texture, so drop the construction lists.
    if (this.kit.concept) this.batches.clear();
    this.reliefs.clear();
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
      if (o instanceof T.InstancedMesh || o instanceof T.BatchedMesh) o.dispose();
    });
    this.shapes.forEach((s) => s.dispose());
    this.glow.dispose();
    this.glowMaterial.dispose();
    this.moonMaterial.dispose();
    this.lightMap?.dispose();
  }
}
