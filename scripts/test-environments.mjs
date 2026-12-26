import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { Color, Sphere, Mesh, InstancedMesh, MeshStandardMaterial, PerspectiveCamera, Vector3, BoxGeometry, Texture } from 'three';

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
});
after(() => vite.close());
const load = path => vite.ssrLoadModule('/src/game/' + path + '.ts');
const { environmentId, distanceLimit, distanceScale, framePreset, galleryAngle } = await load('environments/arena');
const { createClocks } = await load('environments/clocks');
const { modelNames, Hall } = await load('environments/kit');
const { ForbiddenCathedral } = await load('cathedral');
const { WizardChessGame } = await load('WizardChessGame');

const { EnvironmentBudget, ArenaGpuTimer } = await load('environments/budget');
const { SightlineFade, ArenaVisibility, ornamentLevel } = await load('environments/visibility');

test('static batches submit every in-frustum transform, including the lens and neighbouring columns', () => {
  const hall = new ArenaVisibility();
  const camera = new PerspectiveCamera(60,1,.1,100);
  const mesh = new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),4);
  const positions = [[0,0,-5],[1,0,-5],[0,0,5],[0,0,0]];
  const matrices = positions.map(p=>camera.matrix.clone().makeTranslation(...p));
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  hall.trackInstances(mesh);
  for(const [yaw,visible] of [[0,[0,1,3]],[Math.PI,[2,3]],[0,[0,1,3]]]){
    camera.rotation.y=yaw;
    hall.cullOutsideView(camera);
    assert.equal(mesh.count,visible.length);
    visible.forEach((id,i)=>{
      const m=camera.matrix.clone();
      mesh.getMatrixAt(i,m);
      assert.deepEqual(new Vector3().setFromMatrixPosition(m).toArray(),positions[id]);
    });
  }
});

test('billboard colors follow compacted transforms and motion bounds restore on reversal', () => {
  const view = new ArenaVisibility();
  const camera = new PerspectiveCamera(60,1,.1,100);
  const mesh = new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),2);
  const moving = new Mesh();
  view.trackMotion(moving,new Sphere(new Vector3(0,0,-8),2));
  for (const i of [0,1]) {
    mesh.setMatrixAt(i,camera.matrix.clone().makeTranslation(0,0,i ? -5 : 5));
    mesh.setColorAt(i,new Color(i,0,1-i));
  }
  view.trackInstances(mesh,undefined,true);
  for (const yaw of [0,Math.PI,0,Math.PI/2,0]) {
    camera.rotation.y = yaw;
    view.cullOutsideView(camera);
    assert.equal(moving.visible,yaw===0);
    assert.equal(mesh.visible,yaw!==Math.PI/2);
    assert.equal(mesh.count,Number(mesh.visible));
    if (mesh.visible) assert.equal(mesh.instanceColor.getX(0),Number(yaw===0));
    const version = mesh.instanceMatrix.version;
    view.cullOutsideView(camera);
    assert.equal(mesh.instanceMatrix.version,version);
  }
});

test('ornament LOD holds both bands, responds to lens and resolution changes', () => {
  assert.equal(ornamentLevel(48,0,1),0);
  assert.equal(ornamentLevel(48,1,1),1);
  assert.equal(ornamentLevel(17,2,1),2);
  assert.equal(ornamentLevel(17,1,1),1);
  const camera = new PerspectiveCamera(60,1,.1,100);
  const view = new ArenaVisibility(), changes = [];
  view.trackOrnament(new BoxGeometry(),[camera.matrix.clone().makeTranslation(0,0,-20)],i=>changes.push(i));
  for (const height of [100,400,400,900]) view.cullOutsideView(camera,height);
  camera.fov=100;
  camera.updateProjectionMatrix();
  view.cullOutsideView(camera,900);
  assert.deepEqual(changes,[2,1,0,1]);
});

test('ambient pressure ignores isolated spikes and recovers gradually without limiting active shadows', () => {
  const budget = new EnvironmentBudget();
  budget.sample(30,60,90,1,false);
  budget.sample(30,60,17,1.5,false);
  assert.equal(budget.pressure,0);
  for (let t=2;t<=5;t+=.5) budget.sample(30,60,17,t,false,32);
  assert.equal(budget.pressure,2);
  for (let i=0;i<5;i++) assert.equal(budget.refreshShadow(false,1/60,false),false);
  assert.ok(budget.refreshShadow(true,1/60,false));
  const camera = new PerspectiveCamera();
  for (let i=0;i<120;i++) budget.frame(camera,720,1/60,5+i/60,true,false,false,true);
  assert.equal(budget.density,.7);
  for (let t=5.5;t<=14;t+=.5) budget.sample(30,60,17,t,false);
  assert.equal(budget.pressure,1);
  for (let t=14.5;t<=22;t+=.5) budget.sample(30,60,17,t,false);
  assert.equal(budget.pressure,0);
  budget.reset();
  for (let i=0;i<3;i++) {
    budget.recordCpu(800);
    budget.sample(30,60,17,i,false);
  }
  assert.equal(budget.pressure,1);
  budget.frame(camera,720,.016,4,true,false,true,false);
  assert.equal(budget.density,1);
});

test('GPU sampling tolerates no extension, nested profiling, unavailable and disjoint queries', () => {
  const unavailable = new ArenaGpuTimer({getExtension:()=>null});
  unavailable.begin(); unavailable.end();
  assert.equal(unavailable.read(),undefined);
  let active=true, ready=false, disjoint=true, allocated=0;
  const timer = new ArenaGpuTimer({
    getExtension:()=>({}), getQuery:()=>active, createQuery:()=>{ allocated++; return {}; },
    beginQuery:()=>{ active=true; }, endQuery:()=>{ active=false; },
    getQueryParameter:(_q,key)=>key===1 ? ready : 12500000, QUERY_RESULT_AVAILABLE:1,
    getParameter:()=>disjoint, deleteQuery:()=>allocated--,
  });
  const cycle=()=>{for(let i=0;i<13;i++){ timer.begin(); timer.end(); }};
  cycle();
  assert.equal(allocated,0);
  active=false;
  cycle(); cycle();
  assert.equal(allocated,1);
  ready=true; cycle();
  assert.equal(timer.read(),undefined);
  disjoint=false; cycle();
  assert.equal(timer.read(),12.5);
  timer.reset();
  assert.equal(allocated,0);
});

test('the local obstruction guard eases out, holds in its dead band and returns without changing depth state', () => {
  const fade = new SightlineFade(), camera = new PerspectiveCamera();
  const mesh = new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),2);
  fade.install(mesh);
  const shader = {uniforms:{},vertexShader:'#include <clipping_planes_vertex>',fragmentShader:'#include <clipping_planes_fragment>'};
  mesh.material.onBeforeCompile(shader);
  const wake = shader.uniforms.lensWake.value;
  camera.position.set(0,.85,10);
  fade.update(camera,.1);
  camera.rotation.y=1;
  fade.update(camera,.016);
  assert.ok(wake.w>0 && wake.w<1);
  camera.rotation.y=.6;
  fade.update(camera,1);
  assert.ok(wake.w<.001);
  camera.rotation.y=0;
  fade.update(camera,1);
  assert.ok(wake.w>.999);
  assert.ok(mesh.material.depthWrite && !mesh.material.transparent && mesh.visible);
});

test('unrecognized saved choices default to Celestial Sanctum', () => {
  for (const value of [null, undefined, 'constructor', '__proto__', {}, '']) assert.equal(environmentId(value), 'B');
  for (const value of ['A', 'B', 'C', 'legacy']) assert.equal(environmentId(value), value);
});

test('High reuses authored architectural variants, other tiers fetch only optimized meshes', () => {
  for (const hall of ['A', 'B', 'C']) for (const tier of ['low', 'medium', 'high']) {
    const names = modelNames(hall, tier);
    assert.equal(names.length, tier === 'high' ? 10 : 7);
    assert.equal(names.filter(n => n.endsWith('_opt')).length, 3);
    assert.equal(names.includes('meridian'), hall === 'B');
    assert.equal(names.includes('shrine'), hall !== 'B');
    assert.ok(names.includes('hourglass'));
    assert.equal(names.filter(n => n.endsWith(tier === 'high' ? '_high' : '_opt')).length, 3);
  }
});

function fixture(t) {
  const times = [];
  const ctx = new Proxy({
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText(value) { if (value.includes(':') || value === '∞') times.push(value); },
  }, { get: (target, key) => target[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  const material = new MeshStandardMaterial();
  const clocks = createClocks({
    library: new Map([['hourglass', [new Mesh(new BoxGeometry(), material)]]]),
    materials: { bronze: material, iron: material, limestone: material },
  });
  return { clocks, times };
}

test('packed and fallback lanterns switch detail without losing instances or creating new shapes', t => {
  fixture(t);
  for (const multiDraw of [true, false]) {
    const honey = new MeshStandardMaterial();
    const hall = new Hall({
      concept: 'C', multiDraw, materials: { honey }, fieldWidth: { value: 64 }, lightField: {},
    }, 'high');
    hall.ring('honey',[0,0,-10],.35,.02);
    hall.ring('honey',[1,0,-10],.35,.02);
    hall.ring('honey',[0,0,-12],.4,.02);
    hall.finish();
    const camera = new PerspectiveCamera(60,1,.1,100);
    const mesh = hall.root.children[0], count = hall.shapes.size;
    const detail = () => multiDraw ? mesh.getGeometryIdAt(0) : mesh.geometry.id;
    const initial = detail();
    hall.cullOutsideView(camera,200);
    assert.notEqual(detail(),initial);
    assert.ok(mesh.visible && (!multiDraw || mesh.getVisibleAt(0)));
    camera.rotation.y = Math.PI;
    hall.cullOutsideView(camera,200);
    assert.ok(!mesh.visible);
    camera.rotation.y = 0;
    hall.cullOutsideView(camera,1440);
    assert.equal(detail(),initial);
    assert.ok(mesh.visible && (!multiDraw || mesh.getVisibleAt(0)));
    assert.equal(hall.shapes.size,count);
    hall.dispose();
    honey.dispose();
  }
});

test('production sync paints authoritative seconds, reuses textures, and handles unlimited matches', t => {
  const { clocks, times } = fixture(t);
  const game = Object.assign(Object.create(WizardChessGame.prototype), {
    cathedral: clocks, whiteTimeMs: 61001, blackTimeMs: 5000, chess: { turn: () => 'w' },
    prefs: { timeControlSec: 300 }, isClockRunning: () => true,
  });
  game.syncClockVisuals();
  assert.deepEqual(times, ['0:05', '1:02']);
  const textures = [];
  clocks.root.traverse(node => { if (node.material?.map) textures.push(node.material.map); });
  const versions = textures.map(tex => tex.version);
  for (let i = 0; i < 30; i++) {
    clocks.update(new PerspectiveCamera(), false);
    game.syncClockVisuals();
  }
  assert.equal(textures.length, 2);
  assert.deepEqual(textures.map(tex => tex.version), versions);
  assert.equal(times.length, 2);
  game.whiteTimeMs = 59000;
  game.syncClockVisuals();
  assert.equal(times.at(-1), '0:59');
  game.isClockRunning = () => false;
  game.prefs.timeControlSec = 0;
  game.syncClockVisuals();
  assert.deepEqual(times.slice(-2), ['∞', '∞']);
});

test('zoom limits and clock placement follow viewport and camera side', t => {
  const { clocks } = fixture(t);
  for (const [hall, limit] of [['A', 41], ['C', 38], ['B', 49], ['legacy', 29]]) {
    assert.equal(distanceLimit(hall, 1.6), limit);
    assert.equal(distanceLimit(hall, 0.45), hall === 'legacy' ? 28.5 : limit);
  }
  for (const id of ['A', 'B', 'C']) for (const aspect of [0.46, 1.14, 1.78]) for (const side of [-1, 1]) {
    const scale = distanceScale(aspect, id);
    const pos = new Vector3(0, 10.6, 10.8 * side).multiplyScalar(scale);
    const target = new Vector3(0, 0.4, 0);
    const fov = framePreset({ clocks }, 44, aspect, 720, pos, target, side === 1 ? 0 : 3);
    const camera = new PerspectiveCamera(fov, aspect);
    camera.position.copy(pos);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    clocks.update(camera, true);
    for (const mount of clocks.root.children.slice(0, 2)) {
      assert.ok(mount.visible);
      if (aspect < 0.85) assert.ok(mount.position.z * side < 0);
      const p = mount.children[1].getWorldPosition(new Vector3()).project(camera);
      assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1);
    }
  }
});

test('enclosed halls retain zoom travel and stay inside the nave at full orbit', () => {
  for (const [id, halfWidth, halfLength, crown] of [
    ['A', 20.21 * 2.1, 30.15 * 1.72, 19.97 * 2.28 - 1.77],
    ['C', 19.17 * 2, 29.6 * 1.62, 20.75 * 2.08 - 1.77],
  ]) {
    const limit = distanceLimit(id, 0.46);
    assert.ok(limit < halfWidth && limit < halfLength && limit + 0.4 < crown);
    assert.ok(limit > 15 * distanceScale(0.46, id) + 15);
    assert.equal(galleryAngle(20, limit), 0);
    assert.ok(galleryAngle(30, limit) > 0 && galleryAngle(30, limit) < galleryAngle(limit, limit));
  }
});

test('Legacy forwards every authoritative clock update to the physical dials', t => {
  const { clocks, times } = fixture(t);
  const legacy = Object.assign(Object.create(ForbiddenCathedral.prototype), { clocks });
  for (const blackMs of [300000, 299000, 304000, 0]) {
    legacy.setClockState({ whiteMs: 182000, blackMs, activeColor: 'b', running: true, unlimited: false });
  }
  assert.deepEqual(times, ['5:00', '3:02', '4:59', '5:04', '0:00']);
});

test('legacy instanced buffers and embedded maps are disposed once per shared resource', () => {
  const map = new Texture();
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial({ map, emissiveMap: map }), 2);
  let releases = 0;
  for (const item of [map, mesh.material, mesh.geometry, mesh]) item.addEventListener('dispose', () => releases++);
  ForbiddenCathedral.prototype.dispose.call({ group: mesh, mats: { disposables: [mesh.material] } });
  assert.equal(releases, 4);
});

test('Auto requires sustained pressure, respects cooldowns and never upscales on downgrade', t => {
  globalThis.document = { hidden: false };
  t.after(() => { delete globalThis.document; });
  const noop = () => {};
  const game = Object.assign(Object.create(WizardChessGame.prototype), {
    appEl: { inert: false }, prefs: { quality: 'auto', autoOverrides: [] },
    environmentBudget: new EnvironmentBudget(), isDiscreteGpu: true, matchStarted: false, matchEnded: false, cathedral: { id: 'B' },
    autoLowFpsStreak: 0, autoHighFpsStreak: 0, autoLastSwitchTime: 0,
    resizeRenderer: noop, resizeShadowMap: noop, applyGraphicsSettings: noop, updateQualityStatusUI: noop, syncSettingsUIFromState: noop,
  });
  const sample = (end, count = 6, good = false) => {
    for (let i = count - 1; i >= 0; i--) game.updateAutoQuality(good ? 60 : 16, good ? 17 : 65, end - i*.5);
  };
  game.applyTierPresetDefaults('high');
  sample(10,5);
  assert.equal(game.prefs.renderScale,1);
  sample(10.5,1);
  assert.equal(game.prefs.renderScale,.9);
  sample(14);
  assert.equal(game.prefs.renderScale,.9);
  sample(19);
  assert.equal(game.prefs.renderScale,.85);
  sample(28);
  assert.equal(game.prefs.renderScale,.78);
  sample(37);
  assert.equal(game.prefs.renderScale,.7);
  sample(46);
  assert.equal(game.prefs.renderScale,.62);
  // Effect step-downs before tier downgrade
  sample(55);
  assert.equal(game.prefs.bloomIntensity,0);
  sample(64);
  assert.equal(game.prefs.particleQuality,'medium');
  sample(73);
  assert.equal(game.prefs.particleQuality,'low');
  sample(82);
  assert.equal(game.prefs.shadowQuality,'medium');
  sample(91);
  assert.equal(game.prefs.shadowQuality,'low');
  sample(100);
  assert.equal(game.prefs.shadowQuality,'off');
  game.isDraggingPiece = true;
  sample(109);
  assert.equal(game.effectiveQuality,'high');
  game.isDraggingPiece = false;
  sample(113);
  assert.equal(game.effectiveQuality,'medium');
  assert.equal(game.prefs.renderScale,.62);
  sample(122,14,true);
  assert.equal(game.prefs.renderScale,.62);
  sample(132,14,true);
  assert.equal(game.prefs.renderScale,.7);
  Object.assign(game.prefs, {
    autoOverrides: ['renderScale','particleQuality','bloomIntensity','shadowQuality'],
    renderScale: .85, particleQuality: 'medium', bloomIntensity: .21, shadowQuality: 'low',
  });
  const saved = { ...game.prefs };
  sample(145);
  assert.equal(game.effectiveQuality,'low');
  assert.deepEqual(game.prefs,saved);
  game.prefs.quality = 'high';
  game.applyTierPresetDefaults('high');
  sample(175,40);
  assert.equal(game.effectiveQuality,'high');
  assert.equal(game.prefs.renderScale,1);
});

test('a near object behind the camera cannot pin visible distant instances at full detail', () => {
  const camera = new PerspectiveCamera(60,1,.1,100);
  const view = new ArenaVisibility(), changes = [];
  const at = z=>camera.matrix.clone().makeTranslation(0,0,z);
  const shape = new BoxGeometry();
  view.trackOrnament(shape,[at(2),at(-50)],i=>changes.push(i),160);
  view.cullOutsideView(camera,900);
  camera.rotation.y = Math.PI;
  view.cullOutsideView(camera,900);
  assert.deepEqual(changes,[2,0]);
  shape.dispose();
});

test('legacy detail reuses original vertices, excludes casters and releases alternate indices', async () => {
  const { legacyRelief, reliefReady } = await load('environments/relief');
  const { SphereGeometry } = await import('three');
  assert.equal(await reliefReady,true);
  const shape = new SphereGeometry(1,64,40);
  const material = new MeshStandardMaterial();
  material.name = 'lion_head';
  const mesh = new InstancedMesh(shape,material,2);
  mesh.castShadow = true;
  assert.equal(legacyRelief(mesh),undefined);
  mesh.castShadow = false;
  const relief = legacyRelief(mesh);
  const far = relief.shapes[1];
  for (const key of ['position','uv','normal']) assert.equal(far.attributes[key],shape.attributes[key]);
  assert.ok(far.index.count < .82*shape.index.count);
  const view = new ArenaVisibility(), camera = new PerspectiveCamera(60,1,.1,100);
  for (let i=0;i<2;i++) mesh.setMatrixAt(i,camera.matrix.clone().makeTranslation(0,0,-40-i));
  view.trackInstances(mesh,undefined,false,relief);
  let disposed=0;
  far.addEventListener('dispose',()=>disposed++);
  view.cullOutsideView(camera,900);
  assert.equal(mesh.geometry,far);
  camera.position.z=-37;
  view.cullOutsideView(camera,900);
  assert.equal(mesh.geometry,shape);
  camera.position.z=0;
  view.cullOutsideView(camera,900);
  assert.equal(mesh.geometry,far);
  view.restoreInstances();
  assert.equal(mesh.geometry,shape);
  assert.equal(disposed,1);
  mesh.dispose();shape.dispose();material.dispose();
});

test('single-sample High resolves once before ink, bypassing MSAA and Medium', async () => {
  const { InkOutput } = await load('manhwa');
  const { WebGLRenderTarget } = await import('three');
  const output = new InkOutput(), readBuffer = new WebGLRenderTarget(800,450);
  const configure = (ink,tier) => {
    output.configure({readBuffer},ink,tier);
    return output.material.fragmentShader;
  };
  assert.match(configure(false,'high'),/float contrast/);
  assert.equal(readBuffer.depthTexture,null);
  const shader=configure(true,'high');
  assert.ok(shader.indexOf('float contrast') < shader.indexOf('float ink'));
  assert.equal((shader.match(/float contrast/g)||[]).length,1);
  assert.ok(readBuffer.depthTexture);
  assert.doesNotMatch(configure(true,'medium'),/float contrast/);
  readBuffer.samples=2;
  assert.doesNotMatch(configure(false,'high'),/float contrast/);
  assert.equal(readBuffer.depthTexture,null);
  output.dispose();readBuffer.dispose();
});

test('a tall arch retains its silhouette at the edge of the lens and restores after a distant view', () => {
  const camera = new PerspectiveCamera(60,16/9,.1,100);
  const view = new ArenaVisibility(), changes = [];
  const arch = new BoxGeometry(3,12,.5);
  const transform = camera.matrix.clone().makeTranslation(0,16,-20);
  view.trackOrnament(arch,[transform],i=>changes.push(i),360);
  view.cullOutsideView(camera,918);
  assert.deepEqual(changes,[]);
  camera.position.set(0,16,40);
  view.cullOutsideView(camera,918);
  assert.equal(changes.length,1);
  assert.notEqual(changes[0],0);
  camera.position.z=0;
  view.cullOutsideView(camera,918);
  assert.equal(changes.at(-1),0);
  arch.dispose();
});
