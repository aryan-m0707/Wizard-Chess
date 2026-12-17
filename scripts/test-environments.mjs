import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { Mesh, InstancedMesh, MeshStandardMaterial, PerspectiveCamera, Vector3, BoxGeometry, Texture } from 'three';

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
});
after(() => vite.close());
const load = path => vite.ssrLoadModule('/src/game/' + path + '.ts');
const { environmentId, distanceLimit, distanceScale, framePreset, galleryAngle } = await load('environments/arena');
const { createClocks } = await load('environments/clocks');
const { modelNames } = await load('environments/kit');
const { ForbiddenCathedral } = await load('cathedral');
const { WizardChessGame } = await load('WizardChessGame');

test('unrecognized saved choices default to Celestial Sanctum', () => {
  for (const value of [null, undefined, 'constructor', '__proto__', {}, '']) assert.equal(environmentId(value), 'B');
  for (const value of ['A', 'B', 'C', 'legacy']) assert.equal(environmentId(value), value);
});

test('each room fetches just one detail level and only its own ornaments', () => {
  for (const hall of ['A', 'B', 'C']) for (const tier of ['low', 'medium', 'high']) {
    const names = modelNames(hall, tier);
    assert.equal(names.length, 7);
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
  for (const [hall, limit] of [['A', 41], ['C', 38], ['B', 49], ['legacy', 21]]) {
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
    for (const mount of clocks.root.children) {
      assert.ok(mount.visible);
      if (aspect < 1) assert.ok(mount.position.z * side < 0);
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
    autoLowFpsStreak: 0, autoHighFpsStreak: 0, autoLastSwitchTime: 0,
    resizeRenderer: noop, applyGraphicsSettings: noop, updateQualityStatusUI: noop, syncSettingsUIFromState: noop,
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
  sample(28);
  assert.equal(game.prefs.renderScale,.72);
  game.isDraggingPiece = true;
  sample(37);
  assert.equal(game.effectiveQuality,'high');
  game.isDraggingPiece = false;
  sample(41);
  assert.equal(game.effectiveQuality,'medium');
  assert.equal(game.prefs.renderScale,.72);
  sample(50,14,true);
  assert.equal(game.prefs.renderScale,.72);
  sample(60,14,true);
  assert.equal(game.prefs.renderScale,.8);
  Object.assign(game.prefs, {
    autoOverrides: ['renderScale','particleQuality','bloomIntensity','shadowQuality'],
    renderScale: .85, particleQuality: 'medium', bloomIntensity: .21, shadowQuality: 'low',
  });
  const saved = { ...game.prefs };
  sample(71);
  assert.equal(game.effectiveQuality,'low');
  assert.deepEqual(game.prefs,saved);
  game.prefs.quality = 'high';
  game.applyTierPresetDefaults('high');
  sample(101,40);
  assert.equal(game.effectiveQuality,'high');
  assert.equal(game.prefs.renderScale,1);
});
