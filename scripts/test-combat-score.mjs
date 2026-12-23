import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';
import { Vector3 } from 'three';

const vite = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false },
});
after(() => vite.close());
const load = name => vite.ssrLoadModule('/src/game/' + name + '.ts');
const { attackTiming, AttackEvents } = await load('attackTiming');
const { CombatStrokes } = await load('combatStrokes');
const { Capture } = await load('combat');

test('approved physical attacks keep their original contact and lock durations', () => {
  for (const distance of [1.2, 1.2*Math.sqrt(2), 2.4, 3.6, 8.4]) {
    for (const [kind, contact, recovery] of [['p', .65, .66], ['n', .74, .54], ['r', .84, .81]]) {
      const hit = contact + (kind === 'r' ? Math.max(0, distance-2.4)*.087 : 0);
      const score = attackTiming(kind, distance);
      assert.equal(score.impact, hit);
      assert.equal(score.recovered, hit+recovery);
    }
  }
});

test('only lightning travel extends with distance, while celestial invocation stays on its beat', () => {
  for (const step of [1.2,1.2*Math.SQRT2]) {
    let previous = 0;
    for (let i=1; i<=7; i++) {
      const queen = attackTiming('q',step*i);
      assert.equal(queen.impact,1.09);
      assert.equal(queen.invocation,.46);
      assert.equal(queen.shockwave,queen.impact+.095);
      const score = attackTiming('b',step*i);
      assert.equal(score.impact,.74+(.08+.012*(step*i)));
      assert.equal(score.release, score.travel);
      assert.ok(score.impact > previous);
      assert.equal(score.shockwave, score.impact + .075);
      assert.equal(score.defeat, score.impact + .24);
      assert.equal(score.residual, score.impact + .28);
      assert.ok(score.recovered < 2.81);
      previous = score.impact;
    }
  }
});

// Render all branches into the actual dynamic attributes, without a GPU.
function fixture(type, detail, color='w', from='d4', to=type==='k'?'d5':'h8', inkReduced) {
  const rig = (type, color, square) => ({
    type, color, square, root: {position:new Vector3(),rotation:{y:0}},
    body: {getWorldPosition: v=>v.set(0,1.7,0),scale:new Vector3()},
    restPoses:new Map(), baseHeight:1.4,
  });
  const combat = new CombatStrokes();
  combat.eye.set(2,5,9);
  combat.detail = detail;
  const events = new AttackEvents(), log = [];
  events.subscribe(e=>log.push(e));
  const nop = ()=>{};
  const calls = [];
  const vfx = new Proxy({combat},{get:(target,key)=>target[key]??(()=>calls.push(key))});
  const audio = new Proxy({},{get:()=>nop});
  const a = rig(type,color,from), v = rig('p',color==='w'?'b':'w',to);
  let removed = 0;
  const ink = inkReduced === undefined ? undefined : {reduced: inkReduced};
  const capture = new Capture(a, v, a.square, v.square, vfx, audio, 1, 1.75, ()=>removed++, events, 4.2, ink);
  return {capture, combat, log, v, calls, removed:()=>removed};
}

test('Manhwa uses the match score without calling Classic effects or removing a victim twice', () => {
  for (const type of 'pnbrqk') for (const side of 'wb') for (const reduced of [true,false]) {
    const {capture,combat,log,calls,removed} = fixture(type,2,side,'c3','d5',reduced);
    for (let t=.01;t<capture.duration;t+=.035) {
      capture.frame(t);
      assert.equal(combat.activeCount,0);
      assert.equal(removed(),Number(t>=capture.timing.defeat));
    }
    capture.frame(capture.duration);
    capture.finish(false);
    assert.deepEqual(calls,[]);
    assert.equal(removed(),1);
    assert.equal(log.filter(e=>e.phase==='impact').length,1);
    assert.equal(capture.art,undefined);
  }
});

test('both factions and all tiers emit once, land on contact, and stay within the stroke pool', () => {
  for (const type of 'kqb') for (const color of 'wb') for (const tier of [0,1,2]) {
    const {capture,combat,log,v} = fixture(type,tier,color);
    const capacity = combat.mesh.geometry.attributes.position.count/4;
    const score = capture.timing;
    for (let t = .011; t < capture.duration; t += .011) {
      capture.frame(t);
      assert.ok(combat.count < capacity,[type,color,tier,t].join(" "));
      assert.equal(log.some(e=>e.phase==='impact'),t>=score.impact);
      assert.equal(v.animState==='defeat',t>=score.defeat);
    }
    capture.frame(capture.duration);
    assert.deepEqual(log.map(e=>e.phase),Object.keys(score));
    assert.ok(log.every(e=>e.side===color && e.impactMs===score.impact*1000 && e.pace===1.75));
    assert.ok(combat.mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.equal(combat.activeCount,0);
  }
});

test('adjacent and full diagonals keep both casts within the shared pool through impact', () => {
  for (const type of 'bq') for (const side of 'wb') for (const tier of [0,1,2]) {
    for (const distance of [1,7]) {
      const corner = side==='w' ? 'a1' : 'h8';
      const end = side==='w' ? distance : 7-distance;
      const {capture,combat,v} = fixture(type,tier,side,corner,'abcdefgh'[end]+(end+1));
      const hit = capture.timing.impact;
      for (const d of [-.2,-.06,-.001,0,.025,.075,.16,.21,.26]) {
        capture.frame(hit+d);
        assert.ok(combat.count>0 && combat.count< combat.mesh.geometry.attributes.position.count/4);
        assert.equal(v.animState==='hit',d>=0 && d<.24);
      }
      assert.equal(v.animState,'defeat');
    }
  }
});

test('a slow frame crossing several boundaries preserves event order', () => {
  const {capture,log}=fixture('q',2);
  capture.frame(.5);
  capture.frame(capture.duration);
  capture.frame(capture.duration);
  assert.deepEqual(log.map(e=>e.phase),Object.keys(capture.timing));
});

test('skipping an unfinished cast terminates its score without false contact', () => {
  const {capture,log,combat}=fixture('b',1);
  capture.frame(.45);
  capture.finish(true);
  assert.equal(log.at(-1).phase,'cancelled');
  assert.equal(combat.activeCount,0);
  assert.ok(!log.some(e=>['impact','defeat','recovered'].includes(e.phase)));
});
