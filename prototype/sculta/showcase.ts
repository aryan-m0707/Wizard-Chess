import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

type AssetKey = 'gothic_arch' | 'cathedral_pillar' | 'royal_brazier' | 'rose_window';
type LodMode = 'high' | 'opt';
type StressMode = 'single' | 'individual' | 'instanced';

const canvas = document.getElementById('showcase-canvas') as HTMLCanvasElement;
const perfEl = document.getElementById('perf-stats')!;
const geoEl = document.getElementById('geo-stats')!;
const matEl = document.getElementById('mat-stats')!;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a12);
scene.fog = new THREE.FogExp2(0x090d17, 0.014);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.48;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(5.5, 4.2, 7.8);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.target.set(0, 2.0, 0);

// Cathedral-matched lighting
scene.add(new THREE.HemisphereLight(0x7ca2dc, 0x261d17, 0.6));
const moon = new THREE.DirectionalLight(0xaecbff, 1.5);
moon.position.set(-7.5, 16.5, -5.5);
moon.castShadow = true;
moon.shadow.mapSize.set(1536, 1536);
moon.shadow.camera.left = -16;
moon.shadow.camera.right = 16;
moon.shadow.camera.top = 16;
moon.shadow.camera.bottom = -16;
scene.add(moon);

const warmRim = new THREE.DirectionalLight(0xffb86c, 0.95);
warmRim.position.set(8.5, 5.5, 9.0);
scene.add(warmRim);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x151821, roughness: 0.85, metalness: 0.05 })
);
floor.receiveShadow = true;
scene.add(floor);

const stageGroup = new THREE.Group();
scene.add(stageGroup);

const loader = new GLTFLoader();
let currentAsset: AssetKey = 'gothic_arch';
let currentLod: LodMode = 'high';
let wireframe = false;
let stressMode: StressMode = 'single';

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => mat.dispose());
    }
  });
  group.clear();
}

function inspectLoaded(root: THREE.Object3D): void {
  let triangles = 0;
  let vertices = 0;
  let meshes = 0;
  let missingNormals = 0;
  const matMap = new Map<string, THREE.Material>();

  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    meshes++;
    const geom = m.geometry;
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    if (pos) vertices += pos.count;
    if (!norm) missingNormals++;
    triangles += geom.index ? geom.index.count / 3 : (pos ? pos.count / 3 : 0);
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => matMap.set(mat.name || mat.uuid.slice(0, 6), mat));
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  geoEl.textContent = [
    `Asset: ${currentAsset} (${currentLod})`,
    `Meshes: ${meshes} | Materials: ${matMap.size}`,
    `Vertices: ${vertices.toLocaleString()} | Triangles: ${Math.round(triangles).toLocaleString()}`,
    `Bounds (m): ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)}`,
    `Pivot Y-min: ${box.min.y.toFixed(3)} m`,
    `Normals: ${missingNormals === 0 ? 'OK (all present)' : `${missingNormals} missing`}`,
  ].join('\n');

  const matLines: string[] = [];
  matMap.forEach((mat, name) => {
    const std = mat as THREE.MeshStandardMaterial;
    const col = std.color ? `#${std.color.getHexString()}` : 'n/a';
    matLines.push(
      `• ${name}: col=${col} M=${(std.metallic ?? std.metalness ?? 0).toFixed(2)} R=${(std.roughness ?? 0.5).toFixed(2)}${std.transparent ? ` alpha=${std.opacity.toFixed(2)}` : ''}`
    );
  });
  matEl.textContent = matLines.join('\n') || 'None';
}

async function rebuildStage(): Promise<void> {
  disposeGroup(stageGroup);
  const url = `/prototype/sculta/exports/${currentAsset}_${currentLod}.glb`;
  const gltf = await loader.loadAsync(url);
  const template = gltf.scene;

  template.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
    });
  });

  inspectLoaded(template);

  // Center Y base at 0
  const box = new THREE.Box3().setFromObject(template);
  const yOffset = -box.min.y;

  if (stressMode === 'single') {
    template.position.y = yOffset;
    stageGroup.add(template);
    controls.target.set(0, (box.max.y - box.min.y) * 0.45, 0);
  } else if (stressMode === 'individual') {
    for (let i = 0; i < 16; i++) {
      const gx = (i % 4 - 1.5) * 4.5;
      const gz = (Math.floor(i / 4) - 1.5) * 4.5;
      const clone = template.clone(true);
      clone.position.set(gx, yOffset, gz);
      stageGroup.add(clone);
    }
    controls.target.set(0, 1.5, 0);
  } else {
    template.updateMatrixWorld(true);
    const dummy = new THREE.Object3D();
    template.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const inst = new THREE.InstancedMesh(m.geometry, m.material, 16);
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < 16; i++) {
        const gx = (i % 4 - 1.5) * 4.5;
        const gz = (Math.floor(i / 4) - 1.5) * 4.5;
        dummy.position.set(gx, yOffset, gz);
        dummy.updateMatrix();
        dummy.matrix.multiply(m.matrixWorld);
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      stageGroup.add(inst);
    });
    controls.target.set(0, 1.5, 0);
  }
}

document.querySelectorAll('#asset-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#asset-btns button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentAsset = btn.getAttribute('data-asset') as AssetKey;
    void rebuildStage();
  });
});

document.getElementById('btn-lod-high')!.addEventListener('click', (e) => {
  currentLod = 'high';
  (e.currentTarget as HTMLElement).classList.add('active');
  document.getElementById('btn-lod-opt')!.classList.remove('active');
  void rebuildStage();
});

document.getElementById('btn-lod-opt')!.addEventListener('click', (e) => {
  currentLod = 'opt';
  (e.currentTarget as HTMLElement).classList.add('active');
  document.getElementById('btn-lod-high')!.classList.remove('active');
  void rebuildStage();
});

document.getElementById('btn-wireframe')!.addEventListener('click', (e) => {
  wireframe = !wireframe;
  (e.currentTarget as HTMLElement).classList.toggle('active', wireframe);
  stageGroup.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
    });
  });
});

document.querySelectorAll('#stress-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#stress-btns button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    stressMode = btn.getAttribute('data-stress') as StressMode;
    void rebuildStage();
  });
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let frames = 0;
let accum = 0;
let last = performance.now();

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = (now - last) / 1000;
  last = now;
  controls.update();
  renderer.info.reset();
  renderer.render(scene, camera);

  frames++;
  accum += dt;
  if (accum >= 0.5) {
    const fps = Math.round(frames / accum);
    const ms = ((accum * 1000) / frames).toFixed(1);
    const info = {
      fps,
      frameMs: Number(ms),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      asset: currentAsset,
      lod: currentLod,
      stressMode,
    };
    (window as unknown as { __SHOWCASE_DEBUG__?: unknown }).__SHOWCASE_DEBUG__ = info;
    perfEl.textContent = [
      `FPS: ${fps} (${ms} ms)`,
      `Draw calls: ${info.drawCalls} | Triangles: ${info.triangles.toLocaleString()}`,
      `Geometries: ${info.geometries} | Textures: ${info.textures}`,
    ].join('\n');
    frames = 0;
    accum = 0;
  }
}

void rebuildStage();
requestAnimationFrame(animate);
