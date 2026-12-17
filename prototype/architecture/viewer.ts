import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Chess } from 'chess.js';
import { WizardBoard } from '../../src/game/board';
import { createWizardMaterials } from '../../src/game/materials';
import { createWizardPiece } from '../../src/game/pieces';
import { pieceAssets } from '../../src/game/assetLoader';
import { PieceInstancePool } from '../../src/game/pieceInstances';
import { squareToWorld } from '../../src/game/types';
import { loadKit, type Concept, type Quality, type XYZ } from './kit';
import { buildHall } from './halls';
import { createClocks } from './clocks';

const byId = (id: string) => document.getElementById(id)!;
const input = (id: string) => byId(id) as HTMLInputElement;
const canvas = document.querySelector('canvas')!;
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.info.autoReset = false;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(55, 1, 0.08, 160);
const controls = new OrbitControls(camera, canvas);
controls.minDistance = 0.3;
controls.maxDistance = 49;
const environment = new RoomEnvironment();
const pmrem = new T.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(environment, 0.04).texture;
environment.dispose();
pmrem.dispose();
const sky = new T.HemisphereLight(0xb4ceff, 0x5b4960, 0.74);
const key = new T.DirectionalLight(0xc6dcff, 1.74);
key.position.set(-6, 12, -6);
key.castShadow = true;
Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.1, far: 36 });
key.shadow.normalBias = 0.019;
key.shadow.bias = -0.00025;
const rim = new T.DirectionalLight(0xffc38c, 0.79);
rim.position.set(6, 6, 8);
const lights = [-1, 1].map((s) => {
  const light = new T.PointLight(0xff8336, 20, 10);
  light.position.set(s * 6.47, 1.34, -6.47);
  return light;
});
scene.add(key, sky, rim, ...lights);
const table = new T.Group();
scene.add(table);

async function loadTable() {
  await pieceAssets.preloadAll();
  const materials = createWizardMaterials();
  const board = new WizardBoard(materials);
  board.setCathedralEnvironmentActive(true);
  board.setCornerBraziersReplaced(true);
  const army = new T.Group();
  const pool = new PieceInstancePool();
  pool.initFromAssets();
  for (const cell of new Chess().board().flat()) {
    if (!cell) continue;
    if (!pieceAssets.getCached(cell.color, cell.type)) throw new Error('Missing statue ' + cell.square);
    const rig = createWizardPiece(cell.type, cell.color, cell.square, materials, true);
    rig.root.position.copy(squareToWorld(cell.square));
    rig.root.traverse((o) => {
      if (o.userData.isHitbox) o.visible = false;
    });
    army.add(rig.root);
  }
  army.updateMatrixWorld(true);
  pool.syncFromGroup(army);
  table.add(board.group, army, pool.group);
}

function nightSky() {
  const geometry = new T.BufferGeometry();
  const points: number[] = [];
  let seed = 91;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (let i = 0; i < 7200; i++) {
    const direction = new T.Vector3().setFromSphericalCoords(
      79,
      Math.acos(2 * random() - 1),
      random() * 2 * Math.PI
    );
    points.push(...direction.toArray());
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  const stars = new T.Points(geometry, new T.PointsMaterial({ color: 0xcceaff, size: 0.135, fog: false }));
  const dome = new T.Mesh(
    new T.SphereGeometry(85, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: `varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 p;
      float hash(vec2 v) {
        vec3 p3=fract(vec3(v.xyx)*.1031);
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 uv){
        vec2 a=floor(uv), t=fract(uv);
        t=t*t*(3.-2.*t);
        return mix(mix(hash(a),hash(a+vec2(1,0)),t.x),mix(hash(a+vec2(0,1)),hash(a+1.),t.x),t.y);
      }
      void main(){
        vec3 d=normalize(p);
        float belt=exp(-3.6*abs(d.y+.12+.26*d.x));
        vec3 sky=mix(vec3(.004,.006,.025),vec3(.05,.11,.32),belt);
        sky+=vec3(.073,.013,.11)*pow(max(0.,d.x*.76+d.y*.65),4.);
        vec2 uv=(d.xy+d.z*vec2(.43,.17))*8.;
        float dust=.5*noise(uv)+.28*noise(uv*2.3)+.15*noise(uv*5.7)+.07*noise(uv*13.);
        float cloud=exp(-7.*abs(d.y-.46*d.x+.39*d.z+.21*dust));
        sky+=vec3(.21,.115,.43)*cloud*pow(dust,2.)*2.5;
        sky*=.54+.64*dust;
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })
  );
  return new T.Group().add(stars, dome);
}
const cosmos = nightSky();
scene.add(cosmos);

// A single optional full-screen pass. Direct rendering needs no offscreen buffers.
const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const grade = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms: { frame: { value: null }, texel: { value: new T.Vector2() } },
    vertexShader: 'varying vec2 v;void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D frame;
    varying vec2 v;
    uniform vec2 texel;
    void main(){
      vec3 color=texture2D(frame,v).rgb;
      vec3 glow=vec3(0.);
      for(int i=0;i<12;i++){
        float a=float(i)*2.4;
        vec2 offset=vec2(sin(a),cos(a))*(1.+float(i))*texel;
        glow+=max(texture2D(frame,v+offset).rgb-vec3(1.),vec3(0.));
      }
      color=(color+.024*glow)*(1.055-.58*dot(v-.5,v-.5));
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
);
let target: T.WebGLRenderTarget | undefined;
const view = byId('view') as HTMLSelectElement;
const tier = byId('tier') as HTMLSelectElement;
tier.value = innerWidth < 700 ? 'low' : innerWidth < 1300 ? 'medium' : 'high';
if (!renderer.extensions.has('EXT_color_buffer_float')) {
  input('post').disabled = true;
  input('post').parentElement!.title = 'Requires floating-point color targets';
}
let concept: Concept = 'A';
const panel = byId('panel');
function showPanel(open: boolean) {
  panel.hidden = !open;
  byId('tools').setAttribute('aria-expanded', String(open));
}
byId('tools').onclick = () => showPanel(panel.hidden);
function clean(value: boolean) {
  document.body.classList.toggle('clean', value);
  byId('restore').hidden = !value;
}
byId('clean').onclick = () => clean(true);
byId('restore').onclick = () => clean(false);
window.onkeydown = (e) => {
  if (e.key === 'Escape') {
    clean(false);
    showPanel(false);
  }
  if (e.key.toLowerCase() === 'h') clean(byId('restore').hidden);
};

async function start() {
  const [kit] = await Promise.all([loadKit(), loadTable()]);
  const clocks = createClocks(kit);
  table.add(clocks.root);
  input('clock').onchange = () => {
    clocks.preview(input('clock').value);
    if (gameplay) preset();
  };
  let hall = buildHall(kit, concept, tier.value as Quality);
  scene.add(hall.root);
  const solo = new T.Group();
  scene.add(solo);
  let selected: T.InstancedMesh | undefined;
  let index = 0;
  let gameplay = false;

  function clearSelection() {
    solo.clear();
    table.visible = hall.root.visible = true;
    selected = undefined;
    byId('material').textContent = '';
    byId('solo').hidden = true;
    byId('solo').textContent = 'Isolate element';
    cosmos.visible = concept === 'B';
  }

  // Keep the production eye and aim. Expand only the field of view needed
  // to fit the two back ranks inside the visible area between the controls.
  function fitBoard() {
    camera.updateMatrixWorld();
    const margin = Math.min(0.46, 148 / innerHeight);
    let tangent = Math.max(clocks.fit(camera), Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    for (const x of [-4.9, 4.9])
      for (const z of [-4.9, 4.9])
        for (const y of [0, 2.3]) {
          const corner = new T.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
          tangent = Math.max(
            tangent,
            Math.abs(corner.y / corner.z) / (1 - margin),
            Math.abs(corner.x / corner.z) / camera.aspect / 0.95
          );
        }
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(tangent));
  }

  function constrainCamera() {
    if (concept === 'B' || !hall.root.visible) return;
    const chamber = concept === 'C';
    const eye = camera.position;
    if (gameplay) return;
    // Keep the orbit inside the piers and beneath the actual intersecting vaults.
    const depth = chamber ? 5.2 : 4.3;
    const limit = chamber ? 16.1 : 18.8;
    eye.x = T.MathUtils.clamp(eye.x, -9.15, 9.15);
    eye.z = T.MathUtils.clamp(eye.z, -limit, limit);
    const bay = Math.abs(eye.z - 2 * depth * Math.round(eye.z / (2 * depth)));
    const t = Math.min(Math.abs(eye.x) / (chamber ? 10.6 : 10.4), bay / depth);
    const roof = (chamber ? 3.12 : 8.2) + (chamber ? 6.58 : 10) * Math.sqrt(Math.max(0, 1 - t * t));
    eye.y = T.MathUtils.clamp(eye.y, 0.62, roof - 0.96);
    camera.lookAt(controls.target);
  }

  function cutaway() {
    kit.perimeter.value = concept !== 'B' && gameplay ? 0.94 : 0;
    if (!gameplay) hall.cutaway(0, 0);
    for (const mesh of hall.root.children) {
      if (mesh.name === 'Groin vault' || mesh.name === 'Star canopy') mesh.visible = !gameplay;
    }
  }

  function preset() {
    if (view.value === 'free') return;
    clearSelection();
    const aspect = camera.aspect;
    const scale = aspect < 0.85 ? T.MathUtils.clamp(0.84 / aspect, 1, 1.72) : 1;
    const chamber = concept === 'C';
    const poses: Record<string, [XYZ, XYZ]> = {
      white: [
        [0, 10.6 * scale, 10.8 * scale],
        [0, 0.4, 0],
      ],
      angle: [
        [7.4 * scale, 8.8 * scale, 8.8 * scale],
        [0, 0.4, 0],
      ],
      black: [
        [0, 10.6 * scale, -10.8 * scale],
        [0, 0.4, 0],
      ],
      top: [
        [0, 14.5 * scale, 0.01],
        [0, 0, 0],
      ],
      hall: [
        [0, chamber ? 5.05 : 5.95, chamber ? 13.52 : 15.18],
        [0, chamber ? 2.08 : 3.49, -2],
      ],
      wide: [
        [0, chamber ? 6.85 : 8.25, concept === 'B' ? 19 : chamber ? 16.1 : 18.8],
        [0, chamber ? 1.37 : 2.43, 0],
      ],
      aisle: [
        [8.12, 3.63, 10.57],
        [-3, 2.3, -3.61],
      ],
      ceiling: [
        [0, 1.88, 3.65],
        [0, 10, -1.64],
      ],
      altar:
        concept === 'A'
          ? [
              [3.42, 6, -11],
              [0, 9.8, -21],
            ]
          : concept === 'B'
          ? [
              [5, 5, -5.1],
              [0, 6.44, -12.92],
            ]
          : [
              [3.11, 2.17, -10.26],
              [0, 3, -18.35],
            ],
    };
    gameplay = ['white', 'angle', 'black', 'top'].includes(view.value);
    clocks.layout(view.value, aspect, gameplay);
    const interiorLimit = chamber ? 18.5 : 21.8;
    const gameplayLimit = (chamber ? 17.8 : 19.5) * scale;
    controls.maxDistance = concept === 'B' ? 49 : gameplay ? gameplayLimit : interiorLimit;
    controls.maxPolarAngle = gameplay && concept !== 'B' ? Math.PI / 3 : Math.PI;
    controls.enablePan = !gameplay || concept === 'B';
    cutaway();
    camera.fov = gameplay
      ? aspect < 1
        ? Math.min(78, 44 / aspect ** 0.66)
        : 44
      : Math.min(99, 58 / Math.min(1, aspect) ** 0.72);
    const [position, look] = poses[view.value];
    camera.position.set(...position);
    controls.target.set(...look);
    controls.update();
    constrainCamera();
    if (gameplay && input('fit').checked) fitBoard();
    camera.updateProjectionMatrix();
  }
  input('fit').onchange = preset;
  controls.addEventListener('start', () => {
    view.value = 'free';
  });
  view.onchange = preset;

  function resize() {
    const ratio = tier.value === 'low' ? 0.85 : tier.value === 'medium' ? 1 : Math.min(devicePixelRatio, 1.5);
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    if (input('post').checked) {
      target ??= new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        samples: tier.value === 'high' ? 2 : 0,
      });
      target.setSize(canvas.width, canvas.height);
      grade.material.uniforms.frame.value = target.texture;
      grade.material.uniforms.texel.value.set(1 / canvas.width, 1 / canvas.height);
    } else {
      target?.dispose();
      target = undefined;
      grade.material.uniforms.frame.value = null;
    }
  }
  input('post').onchange = resize;
  window.onresize = () => {
    resize();
    preset();
  };

  function lighting() {
    const lit = input('lit').checked;
    const low = tier.value === 'low';
    kit.illumination.value = Number(lit);
    hall.flares.visible = lit;
    sky.color.set(lit ? 0xb4ceff : 0xffffff);
    sky.groundColor.set(lit ? 0x5b4960 : 0xffffff);
    sky.intensity = lit ? (concept === 'C' ? 0.36 : 0.64) : 2.15;
    key.visible = rim.visible = lit;
    key.color.set(concept === 'B' ? 0x9ebdff : 0xc6dcff);
    rim.color.set(concept === 'C' ? 0xff9352 : 0xd8bdac);
    lights.forEach((l) => (l.visible = lit && !low));
    scene.environmentIntensity = lit ? 0.33 : 0.74;
    scene.background = new T.Color(0x090e1c);
    scene.fog = lit
      ? new T.FogExp2(concept === 'C' ? 0x161326 : 0x101d3a, concept === 'B' ? 0.014 : 0.022)
      : null;
    renderer.shadowMap.enabled = lit && !low;
    key.shadow.mapSize.setScalar(tier.value === 'high' ? 2048 : 1024);
    key.shadow.map?.dispose();
    key.shadow.map = null;
    renderer.shadowMap.needsUpdate = true;
  }
  input('lit').onchange = lighting;
  input('wire').onchange = () => {
    for (const material of Object.values(kit.materials)) material.wireframe = input('wire').checked;
  };
  input('stats').onchange = () => {
    byId('metrics').hidden = !input('stats').checked;
  };

  function rebuild() {
    scene.remove(hall.root);
    hall.dispose();
    hall = buildHall(kit, concept, tier.value as Quality);
    scene.add(hall.root);
    clearSelection();
    cutaway();
    lighting();
    preset();
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-concept]')) {
    button.onclick = () => {
      concept = button.dataset.concept as Concept;
      document
        .querySelectorAll('[data-concept]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      if (view.value === 'free') view.value = 'hall';
      rebuild();
    };
  }
  tier.onchange = () => {
    if (!hall.root.visible) view.value = 'hall';
    target?.dispose();
    target = undefined;
    resize();
    rebuild();
  };

  const ray = new T.Raycaster();
  function inspect(x: number, y: number) {
    if (!hall.root.visible) return;
    ray.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera);
    ray.near = camera.near / camera.getWorldDirection(new T.Vector3()).dot(ray.ray.direction);
    const hit = ray
      .intersectObjects(
        hall.root.children.filter((o) => o.visible),
        false
      )
      .find((h) => h.instanceId !== undefined);
    if (!hit) return;
    selected = hit.object as T.InstancedMesh;
    index = hit.instanceId!;
    const m = selected.material as T.MeshStandardMaterial;
    const faces = (selected.geometry.index?.count ?? selected.geometry.attributes.position.count) / 3;
    const surface = m.isMeshStandardMaterial
      ? 'Metal ' + m.metalness.toFixed(2) + ' · Rough ' + m.roughness.toFixed(2)
      : 'Unlit';
    byId('material').textContent = [
      selected.name,
      m.name + ' · #' + m.color.getHexString(),
      surface,
      faces + ' triangles × ' + selected.count,
    ].join('\n');
    byId('solo').hidden = false;
    showPanel(true);
  }
  let lastTap = 0;
  const tap = new T.Vector2();
  canvas.addEventListener('pointerup', (e) => {
    const point = new T.Vector2(e.clientX, e.clientY);
    if (performance.now() - lastTap < 350 && point.distanceTo(tap) < 15) inspect(point.x, point.y);
    lastTap = performance.now();
    tap.copy(point);
  });
  byId('solo').onclick = () => {
    if (!selected) return;
    if (!hall.root.visible) {
      view.value = 'hall';
      preset();
      return;
    }
    const matrix = new T.Matrix4();
    selected.getMatrixAt(index, matrix);
    for (const mesh of hall.root.children) {
      if (!(mesh instanceof T.InstancedMesh) || mesh.name !== selected.name) continue;
      const other = new T.Matrix4();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, other);
        if (!matrix.equals(other)) continue;
        const copy = new T.Mesh(mesh.geometry, mesh.material);
        copy.applyMatrix4(matrix);
        solo.add(copy);
      }
    }
    const bounds = new T.Box3().setFromObject(solo);
    const center = bounds.getCenter(new T.Vector3());
    solo.position.copy(center.negate());
    hall.root.visible = table.visible = cosmos.visible = false;
    view.value = 'free';
    gameplay = false;
    kit.perimeter.value = 0;
    controls.maxDistance = 49;
    controls.maxPolarAngle = Math.PI;
    controls.enablePan = true;
    camera.fov = 52;
    controls.target.set(0, 0, 0);
    camera.position
      .set(0.48, 0.39, 1)
      .multiplyScalar(Math.min(40, bounds.getSize(new T.Vector3()).length() * 1.17));
    controls.update();
    byId('solo').textContent = 'Return to hall';
  };

  resize();
  lighting();
  preset();
  byId('status').hidden = true;
  let frames = 0,
    startTime = performance.now();
  function render(now: number) {
    kit.time.value = now * 0.001;
    controls.update();
    constrainCamera();
    if (table.visible) clocks.update(now, camera, view.value === 'free');
    if (gameplay && concept !== 'B') {
      const bearing = controls.getAzimuthalAngle();
      hall.cutaway(Math.sin(bearing), Math.cos(bearing));
    }
    camera.near =
      gameplay && concept === 'B'
        ? Math.max(0.08, controls.getDistance() - (camera.aspect < 0.8 ? 10.7 : 8.2))
        : 0.08;
    camera.updateProjectionMatrix();
    renderer.info.reset();
    renderer.setRenderTarget(target ?? null);
    renderer.render(scene, camera);
    if (target) {
      renderer.setRenderTarget(null);
      renderer.render(grade, screen);
    }
    frames++;
    const ms = (now - startTime) / frames;
    if (now - startTime >= 600) {
      const { render, memory } = renderer.info;
      if (input('stats').checked)
        byId('metrics').textContent = [
          Math.round(1000 / ms) + ' FPS · ' + ms.toFixed(1) + ' ms',
          render.calls + ' calls · ' + render.triangles.toLocaleString('en-US') + ' tris',
          memory.geometries + ' geometries · ' + memory.textures + ' textures',
          canvas.width + ' × ' + canvas.height,
          'Hall total ' + hall.triangles.toLocaleString('en-US') + ' tris',
        ].join('\n');
      startTime = now;
      frames = 0;
    }
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}
start().catch((error) => {
  byId('status').textContent = 'Unable to load the chamber. ' + error.message;
  console.error(error);
});
