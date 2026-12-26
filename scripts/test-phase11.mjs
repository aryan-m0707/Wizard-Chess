import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false },
});
after(() => vite.close());
const load = path => vite.ssrLoadModule('/src/game/' + path + '.ts');

const { attackVariants } = await load('inkStrikes');
const { PROMOTION_TITLES } = await load('inkScenes');
const { PIECE_TYPES } = { PIECE_TYPES: ['p', 'n', 'r', 'b', 'q', 'k'] };

test('all 6 pieces expose 3 distinct named Manhwa attack variations (18 total)', () => {
  let total = 0;
  for (const piece of PIECE_TYPES) {
    const list = attackVariants[piece];
    assert.equal(list.length, 3, `Expected 3 variations for ${piece}`);
    const names = new Set(list.map(v => v.name));
    assert.equal(names.size, 3, `Duplicate attack names for ${piece}`);
    for (const v of list) {
      assert.ok(v.name.length > 0 && v.description.length > 0 && v.word.length > 0);
      total++;
    }
  }
  assert.equal(total, 18);
});

test('all 4 promotion choices expose dedicated Manhwa awakening titles', () => {
  for (const p of ['q', 'r', 'b', 'n']) {
    assert.ok(PROMOTION_TITLES[p]?.title.length > 0);
    assert.ok(PROMOTION_TITLES[p]?.subtitle.length > 0);
  }
});

test('all declared Manhwa and match-end audio assets ship paired .ogg and .m4a files', () => {
  const required = [
    'main_theme',
    'match_victory',
    'match_defeat',
    'match_draw',
    'manhwa_panel_cutin',
    'manhwa_hitstop_flash',
    'manhwa_check_banner',
    'manhwa_king_windup',
    'manhwa_king_clash',
    'manhwa_queen_sweep',
    'manhwa_bishop_charge',
    'manhwa_knight_krak',
    'manhwa_rook_rush',
    'manhwa_queen_invoke',
  ];
  for (const base of required) {
    assert.ok(existsSync(`public/assets/audio/${base}.ogg`), `Missing ${base}.ogg`);
    assert.ok(existsSync(`public/assets/audio/${base}.m4a`), `Missing ${base}.m4a`);
  }
  assert.ok(!existsSync('public/assets/audio/cathedral_theme.ogg'), 'Dead cathedral_theme.ogg should be removed');
  assert.ok(!existsSync('public/assets/audio/cathedral_theme.m4a'), 'Dead cathedral_theme.m4a should be removed');
});

test('AR Manhwa shader uses the lighting variables available in Phong and Standard', async () => {
  const { ManhwaFinish } = await load('manhwa');
  const { MeshPhongMaterial, MeshStandardMaterial } = await import('three');
  const finish = new ManhwaFinish();
  for (const material of [new MeshPhongMaterial(), new MeshStandardMaterial()]) {
    finish.tabletop(material, 'white/Stone/pawn');
    const shader = { fragmentShader: '#include <opaque_fragment>' };
    material.onBeforeCompile(shader, {});
    if (material.isMeshPhongMaterial) {
      assert.doesNotMatch(shader.fragmentShader, /\btotal(?:Diffuse|Specular)\b/);
      assert.match(shader.fragmentShader, /reflectedLight\.directSpecular/);
    } else {
      assert.match(shader.fragmentShader, /totalSpecular/);
    }
  }
  finish.restore();
});
