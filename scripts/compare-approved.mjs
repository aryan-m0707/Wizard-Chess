// Compare the four approved captures against the Phase 5B Git checkpoint.
// Load historical modules into Vite's test process without changing the worktree.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
import { Group } from 'three';

const vite = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false },
  plugins: [{
    name: 'approved-captures',
    enforce: 'pre',
    load(id) {
      const match = id.match(/(src\/game\/(?:combat(?:Strokes)?|attackTiming|spellArt)\.ts)\?approved$/);
      if (match) return execFileSync('git', ['show', 'a8f1597:'+match[1]], {encoding:'utf8'})
        .replace(/'\.\/(attackTiming|spellArt)'/g,"'./$1.ts?approved'");
    },
  }],
});

try {
  const load = path => vite.ssrLoadModule('/src/game/'+path);
  const {AttackEvents} = await load('attackTiming.ts');
  const {squareToWorld} = await load('types.ts');
  const versions = await Promise.all(['?approved',''].map(async suffix => ({
    Capture:(await load('combat.ts'+suffix)).Capture,
    Strokes:(await load('combatStrokes.ts'+suffix)).CombatStrokes,
  })));
  assert.notEqual(versions[0].Capture,versions[1].Capture);
  function rig(type,color,square) {
    const root = new Group();
    root.position.copy(squareToWorld(square));
    root.rotation.y = color==='w' ? Math.PI : 0;
    const result = {type,color,square,root,restPoses:new Map(),baseHeight:1.7};
    const names = ['body','torso','head','rightArm','leftArm','steed','steedNeck','frontLeftLeg',
      'frontRightLeg','backLeftLeg','backRightLeg','leftLeg','rightLeg','effectOrigin',
      'handSocketL','handSocketR','sheathSocketL','sheathSocketR','swordL','swordR','kingSword','crownOrb','crownRing'];
    for(const [i,key] of names.entries()){
      const joint = result[key] = new Group();
      joint.position.set(i%3*.2, .1*i, .05*i);
      const parent = {handSocketL:'leftArm',handSocketR:'rightArm',effectOrigin:'rightArm',
        swordL:'sheathSocketL',swordR:'sheathSocketR'}[key];
      (result[parent] ?? root).add(joint);
      result.restPoses.set(joint,{rot:joint.rotation.clone(),pos:joint.position.clone(),scale:joint.scale.clone()});
    }
    return result;
  }
  function sample({Capture,Strokes}, piece, from, to, victim, side, detail, pace) {
    const hash = createHash('sha256');
    const combat = new Strokes();
    combat.detail = detail;
    combat.eye.set(-5,8,9);
    const sink = new Proxy({combat},{get:(o,k)=>o[k]??((...args)=>{ hash.update(JSON.stringify([k,...args])); })});
    const a = rig(piece,side,from), v = rig('p',side==='w'?'b':'w',victim);
    const capture = new Capture(a,v,from,to,sink,sink,1+(pace-1)*.45,pace,()=>hash.update('remove'),new AttackEvents(),4.2);
    hash.update(String(capture.duration));
    for(let i=0;i<=90;i++){
      capture.frame(capture.duration*i/90);
      for(const actor of [a,v]){
        hash.update(actor.animState??'');
        actor.root.updateMatrixWorld(true);
        actor.root.traverse(j=>hash.update(Buffer.from(new Float64Array(j.matrixWorld.elements).buffer)));
      }
      const n = combat.mesh.geometry.drawRange.count/6*4;
      for(const key of ['position','color']){
        const attr=combat.mesh.geometry.attributes[key];
        hash.update(Buffer.from(attr.array.buffer,0,n*attr.itemSize*4));
      }
    }
    capture.finish(false);
    return hash.digest('hex');
  }
  let compared=0;
  for(const [kind,from,to,victim=to] of [['k','d4','d5'],['k','d4','e5'],['p','d4','e5'],['p','e5','d6','d5'],['n','c3','d5'],['r','d3','d5'],['r','a1','a8']]){
    for(const side of 'wb') for(const detail of [0,1,2]) for(const pace of [1,1.75]){
      const [approved,current]=versions.map(v=>sample(v,kind,from,to,victim,side,detail,pace));
      assert.equal(current,approved,[kind,from,to,side,detail,pace].join(' '));
      compared++;
    }
  }
  console.log(compared,'matching traces of 91 frames against a8f1597');
} finally {
  await vite.close();
}
