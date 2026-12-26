import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import { Chess } from 'chess.js';
import { Matrix4, Vector3 } from 'three';
import { createServer } from 'vite';

const vite = await createServer({configFile:false, appType:'custom',
  optimizeDeps:{noDiscovery:true}, server:{middlewareMode:true, hmr:false, ws:false}});
after(() => vite.close());
const {TableMatch, Placement, localPointer} = await vite.ssrLoadModule('/src/ar/match.ts');
const {availability} = await vite.ssrLoadModule('/src/ar/tabletop.ts');
const {squareToWorld} = await vite.ssrLoadModule('/src/game/types.ts');

test('XR frequency hint respects the advertised modes and survives rejection', async () => {
  const {requestTableRate} = await vite.ssrLoadModule('/src/ar/quality.ts');
  const requests = [];
  const session = {frameRate:30,supportedFrameRates:new Float32Array([90,60,30,45]),
    updateTargetFrameRate:async rate=>{requests.push(rate);throw Error('runtime denied');}};
  await requestTableRate(session);
  await requestTableRate({...session,frameRate:60});
  await requestTableRate({...session,supportedFrameRates:new Float32Array([30,90])});
  await requestTableRate({});
  assert.deepEqual(requests,[45]);
});

test('secure context, missing XR, denied detection and support', async () => {
  assert.match(await availability(false), /HTTPS/);
  assert.match(await availability(true), /Android/);
  assert.match(await availability(true, {isSessionSupported:async()=>{throw Error()}}), /blocked/);
  assert.equal(await availability(true, {isSessionSupported:async mode=>mode==='immersive-ar'}), '');
});

test('only consecutive nearby upward hits enable placement', () => {
  const p = new Placement();
  const hit = new Matrix4();
  for(let i=0;i<3;i++) p.sample(hit.elements);
  assert.equal(p.ready,false);
  p.sample(hit.elements);
  assert.equal(p.ready,true);
  p.sample(hit.makeTranslation(1,0,0).elements);
  assert.equal(p.ready,false);
  for(let i=0;i<5;i++) p.sample(hit.makeRotationX(Math.PI/2).elements);
  assert.equal(p.ready,false);
  for(let i=0;i<4;i++) p.sample(hit.identity().elements);
  p.sample();
  assert.equal(p.ready,false);
});

test('a gap or corrupt pose invalidates placement until fresh hits arrive', () => {
  const p = new Placement(), hit = new Matrix4();
  for (let t=0;t<=60;t+=20) p.sample(hit.elements,t);
  assert.equal(p.fresh(309),true);
  assert.equal(p.fresh(310),false);
  p.sample(hit.elements,311);
  assert.equal(p.ready,false);
  for(let t=320;t<=360;t+=10) p.sample(hit.elements,t);
  assert.equal(p.ready,true);
  p.sample(hit.makeTranslation(NaN,0,0).elements,370);
  assert.equal(p.ready,false);
});

test('rotated, resized and translated boards preserve all 64 tap rays', () => {
  for(const scale of [.024,.04,.073]) for(let i=0;i<8;i++){
    const board = new Matrix4().makeRotationY(i*Math.PI/4).scale(new Vector3().setScalar(scale)).setPosition(2,.7,-1);
    for(const file of 'abcdefgh') for(let rank=1;rank<=8;rank++){
      const p = squareToWorld(file+rank);
      const pose = new Matrix4().makeRotationX(-Math.PI/2).setPosition(p.clone().applyMatrix4(board).add(new Vector3(0,.5,0)));
      const ray = localPointer(pose.elements,board).ray;
      assert.ok(ray.distanceToPoint(p)<1e-6);
    }
  }
});

function play(match,from,to) {
  match.tap(from);
  return match.tap(to);
}
test('legal highlighting, invalid input, alternating turns and captures', () => {
  const m = new TableMatch();
  m.tap('e7');
  assert.equal(m.selected,undefined);
  m.tap('e2');
  assert.deepEqual(m.moves.map(x=>x.to).sort(),['e3','e4']);
  m.tap('e5');
  assert.equal(m.chess.history().length,0);
  play(m,'e2','e4');
  play(m,'d7','d5');
  assert.equal(play(m,'e4','d5').captured,'p');
  assert.equal(m.status,'Black to move');
});
test('castling and en passant update the full board', () => {
  const m = new TableMatch(new Chess('4k3/8/8/8/8/8/8/4K2R w K - 0 1'));
  play(m,'e1','g1');
  assert.equal(m.chess.get('f1').type,'r');
  const ep = new TableMatch();
  for (const code of ['e2e4','a7a6','e4e5','d7d5','e5d6']) play(ep,code.slice(0,2),code.slice(2));
  assert.equal(ep.chess.get('d5'),undefined);
});
test('choosing a promotion is mandatory and only moves once', () => {
  for (const type of 'qrbn') {
    const m = new TableMatch(new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'));
    play(m,'a7','a8');
    assert.equal(m.promotion,'a8');
    assert.equal(m.chess.turn(),'w');
    m.tap('e1');
    m.promote(type);
    m.promote(type);
    assert.equal(m.chess.get('a8').type,type);
    assert.equal(m.chess.history().length,1);
  }
});
test('checkmate locks moves, stalemate and draws are announced', () => {
  const m = new TableMatch();
  for(const code of ['f2f3','e7e5','g2g4','d8h4']) play(m,code.slice(0,2),code.slice(2));
  assert.equal(m.status,'Checkmate · Black wins');
  m.tap('e2');
  assert.equal(m.selected,undefined);
  assert.equal(new TableMatch(new Chess('k7/8/1QK5/8/8/8/8/8 b - - 0 1')).status,'Stalemate');
  assert.equal(new TableMatch(new Chess('k7/8/2K5/8/8/8/8/8 b - - 0 1')).status,'Draw');
});

test('a transformed tabletop selects the piece and reaches the empty destination', async () => {
  const {TableScene} = await vite.ssrLoadModule('/src/ar/scene.ts');
  const {WizardBoard} = await vite.ssrLoadModule('/src/game/board.ts');
  const {Group, Mesh, MeshBasicMaterial, CylinderGeometry} = await import('three');
  const table = Object.create(TableScene.prototype);
  const root = new Group(), proxies = new Group();
  const pawn = new Group();
  pawn.position.copy(squareToWorld('e2'));
  pawn.userData.rig = {square:'e2'};
  pawn.add(new Mesh(new CylinderGeometry(.4,.4,1),new MeshBasicMaterial()));
  proxies.add(pawn);
  proxies.updateMatrixWorld(true);
  const board = new WizardBoard({}, true);
  root.add(board.group);
  root.rotation.y = Math.PI/4;
  root.scale.setScalar(.52/11.95);
  root.position.set(.38,.54,-.68);
  root.updateMatrixWorld(true);
  Object.assign(table,{root,proxies,board,match:new TableMatch(),changed(){}});
  for (const sq of ['e2','e4']) {
    const target = squareToWorld(sq).applyMatrix4(root.matrixWorld);
    const pose = new Matrix4().makeRotationX(-Math.PI/2).setPosition(target.add(new Vector3(0,.5,0)));
    table.pick(pose.elements);
  }
  assert.deepEqual(table.match.chess.history(),['e4']);
  board.dispose();
});

const { TablePlay } = await vite.ssrLoadModule('/src/ar/play.ts');
function mockTable() {
  return {match:new TableMatch(), busy:false, rebuild(){}, notify(){},
    changed(m){ if (m) this.animated = m.lan; }};
}

test('AR only animates accepted room moves and restores a reconnect backlog without replay', () => {
  const table = mockTable(), server = new Chess();
  const sent = [];
  const online = {connected:true, pending:false, state:{round:1,code:'test',side:'w',phase:'play',
    turn:'w', moves:[],fen:server.fen(),base:180}, time:()=>23000,
    send(packet){sent.push(packet);this.pending=true;}};
  const game = new TablePlay(table,{online,elo:0,seconds:0});
  game.update(true);
  assert.ok(game.human());
  table.match.tap('e2');
  assert.equal(table.match.tap('e4'),undefined);
  assert.deepEqual(sent,[{type:'move',uci:'e2e4'}]);
  assert.equal(table.match.chess.fen(),server.fen());
  assert.ok(!game.human() && !game.canUndo);
  function publish(...moves) {
    for (const move of moves) server.move(move);
    online.state = {...online.state,moves:server.history({verbose:true}).map(m=>m.lan),
      fen:server.fen(),turn:server.turn()};
    online.pending = false;
    game.frame();
    game.update(true);
  }
  publish('e4');
  assert.equal(table.animated,'e2e4');
  assert.ok(!game.human());
  online.connected = false;
  game.frame();
  assert.match(game.status,/Reconnecting/);
  online.connected = true;
  publish('d5','exd5','Qxd5');
  assert.equal(table.animated,'e2e4');
  assert.equal(table.match.chess.fen(),server.fen());
  assert.ok(game.human());
  assert.match(game.info,/0:23.*Lost W P.*B P/);
  game.dispose();
});

test('local clock only charges active turns, protects deadline, undo restores the position', () => {
  const table = mockTable();
  const game = new TablePlay(table,{elo:0,seconds:180});
  game.update(true);
  game.last -= 2100;
  table.match.submit({from:'e2',to:'e4'});
  game.update(false);
  assert.match(game.info,/2:58.*3:00/);
  game.last -= 1e6;
  game.frame();
  game.update(true);
  assert.ok(game.human());
  game.last -= 1e6;
  assert.equal(table.match.submit({from:'e7',to:'e5'}),undefined);
  assert.match(game.status,/White wins/);
  game.undo();
  assert.equal(table.match.chess.fen(),new Chess().fen());
  game.dispose();
});

test('engine replies are cancelled on undo and the AI turn cannot be played by a tap', async () => {
  const table = mockTable();
  const game = new TablePlay(table,{elo:1200,seconds:0});
  let resolve;
  game.ai.chooseMove = (_,elo) => {
    assert.equal(elo,1200);
    return new Promise(r=>{resolve=r});
  };
  game.update(true);
  table.match.submit({from:'e2',to:'e4'});
  game.update(true);
  assert.ok(!game.human());
  game.undo();
  resolve({from:'e7',to:'e5'});
  await Promise.resolve();
  assert.equal(table.match.chess.fen(),new Chess().fen());
  game.dispose();
});

test('Auto adjusts after sustained load outside combat and honours a manual tier', async () => {
  const {TableQuality} = await vite.ssrLoadModule('/src/ar/quality.ts');
  const q = new TableQuality('auto','high');
  const fixed = new TableQuality('medium','high');
  for(let i=0;i<120;i++){ q.sample(45,true); fixed.sample(45,false); }
  assert.equal(q.tier,'high');
  for(let i=0;i<120;i++) q.sample(45,false);
  assert.equal(q.tier,'low');
  for(let i=0;i<1000;i++) q.sample(16,false);
  assert.equal(q.tier,'high');
  assert.equal(fixed.tier,'medium');
});

test('six Classic captures advance on XR frames, anchor impact audio, release effects and abort cleanly',async()=>{
  const {Battle} = await vite.ssrLoadModule('/src/ar/battle.ts');
  const {WizardVFX} = await vite.ssrLoadModule('/src/game/vfx.ts');
  const {createWizardPiece} = await vite.ssrLoadModule('/src/game/pieces.ts');
  const {Group,MeshBasicMaterial} = await import('three');
  const mats = new Proxy({}, {get:()=>new MeshBasicMaterial()});
  const vfx = new WizardVFX(mats);
  const room = new Group(), root = new Group();
  room.add(vfx.group);
  root.position.set(1,.2,-1);
  root.rotation.y = .9;
  root.scale.setScalar(.05);
  const viewer = new Matrix4().makeTranslation(.1,.8,.5);
  const calls = [];
  const audio = new Proxy({}, {get:(_,k)=>(...args)=>{ calls.push([k,...args]); }});
  const battle = new Battle(root,{vfx,audio,tier:'medium'},false);
  assert.equal(vfx.group.parent,null);
  const flash = root.children.find(o=>o.isPointLight);
  assert.ok(flash);
  const warmed = [];
  battle.prepareBatches({compile(mesh,camera,scene){
    assert.ok(mesh.isInstancedMesh && scene===root);
    warmed.push(mesh);
  }},null,root);
  assert.deepEqual(warmed,vfx.group.children.filter(mesh=>mesh.isInstancedMesh));
  assert.ok(warmed.length && !vfx.group.parent);
  let t=performance.now();
  const rig = (p,color,sq) => createWizardPiece(p,color,sq,mats,true);
  battle.frame(t+=16,viewer.elements,false);
  assert.ok(!calls.some(([k])=>k==='positionTabletop'), 'idle must not write panner coordinates');
  for(const piece of 'pnbrqk') {
    root.scale.setScalar((piece==='p'?.28:piece==='k'?.88:.48)/11.95);
    root.rotation.y += Math.PI/4;
    const to=piece==='n'?'e6':piece==='r'?'d5':'e5';
    const a=rig(piece,'w','d4'), v=rig('p','b',to);
    let removed=0;
    calls.length=0;
    const play=battle.play({from:'d4',to},a,v,()=>removed++);
    for(let i=0;i<100;i++) {
      battle.frame(t+=33,viewer.elements,true);
      await Promise.resolve();
    }
    await play;
    assert.equal(vfx.group.parent,root);
    for(let i=0;i<100;i++) battle.frame(t+=33,viewer.elements,false);
    assert.equal(vfx.group.parent,null);
    assert.equal(removed,1);
    assert.equal(calls.filter(([k])=>k==='playAttackImpact'||k==='playShatter').length,1);
    const hit=squareToWorld(to).setY(.6).applyMatrix4(root.matrixWorld).applyMatrix4(viewer.clone().invert());
    assert.ok(calls.some(([k,...xyz])=>k==='positionTabletop'&&new Vector3(...xyz).distanceTo(hit)<1e-5));
  }
  const defeat=battle.defeat(rig('k','b','e8'));
  for(let i=0;i<180;i++){battle.frame(t+=40,viewer.elements,true);await Promise.resolve();}
  await defeat;
  assert.ok(calls.some(([k])=>k==='playKingCollapse'));
  const interrupted=battle.play({from:'d4',to:'d5'},rig('k','w','d4'),rig('p','b','d5'),()=>{});
  battle.dispose();
  await assert.rejects(interrupted,/Session ended/);
  assert.equal(vfx.group.parent,room);
  assert.equal(flash.parent,vfx.group);
  assert.equal(vfx.combat.activeCount,0);
});

test('AR frame watchdog recovers a silent Stockfish worker and ignores a late reply', async () => {
  const table = mockTable();
  const game = new TablePlay(table,{elo:600,seconds:0});
  let resolve;
  game.ai.chooseMove = () => new Promise(r => { resolve = r; });
  game.update(true);
  table.match.submit({from:'e2',to:'e4'});
  game.update(true);
  assert.match(game.status,/Thinking/);
  game.deadline = performance.now()-1;
  game.frame();
  assert.equal(table.match.chess.turn(),'w');
  assert.equal(table.match.chess.history().length,2);
  assert.match(game.info,/Fallback AI/);
  const fen = table.match.chess.fen();
  resolve({from:'e7',to:'e5',source:'stockfish'});
  await Promise.resolve();
  assert.equal(table.match.chess.fen(),fen);
  table.match.submit(table.match.chess.moves({verbose:true})[0]);
  game.update(true);
  game.frame();
  assert.equal(table.match.chess.turn(),'w');
  game.dispose();
});

test('XR quality lowers framebuffer pixel cost and counts severe frame stalls', async () => {
  const {framebufferScale, TableQuality} = await vite.ssrLoadModule('/src/ar/quality.ts');
  assert.equal(framebufferScale('high'),1);
  assert.ok(framebufferScale('auto')**2 < .5);
  assert.equal(framebufferScale('low')**2,.25);
  assert.equal(framebufferScale('performance'),framebufferScale('low'));
  assert.equal(new TableQuality('performance','high').tier,'low');
  const q = new TableQuality('auto','high');
  for(let i=0;i<30;i++) q.sample(300,false);
  assert.equal(q.tier,'low');
});

test('on-device mic uses explicit preparation, handles continuous speech and closes on exit', async () => {
  const {voiceControl} = await vite.ssrLoadModule('/src/ar/voice.ts');
  const oldNav = Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const oldAudio = Object.getOwnPropertyDescriptor(globalThis,'AudioWorkletNode');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia(){}}}});
  Object.defineProperty(globalThis,'AudioWorkletNode',{configurable:true,value:class {}});
  try {
    const button = Object.assign(new EventTarget(),{disabled:false,textContent:'',setAttribute(){}});
    const feedback = {textContent:''};
    const hud = {querySelector:s=>s.includes('mic') ? button : feedback};
    const table = mockTable();
    table.battle = {audio:{setMicrophoneActive(){}}};
    const abort = new AbortController();
    let capture, stopped = 0, disposed = 0, loads = 0, allowed = true;
    const voice = voiceControl(table,hud,()=>allowed,()=>voice.sync(),abort.signal,'offline',async progress=>{
      loads++;
      progress(100);
      return {supported:true,local:false,dispose(){disposed++;},listen(options,ready,finish){
        capture = finish;
        ready();
        return {abort(){stopped++;},stop(){}};
      }};
    });
    button.dispatchEvent(new Event('click'));
    await Promise.resolve();
    assert.equal(loads,1);
    assert.equal(button.textContent,'Tap to speak');
    button.dispatchEvent(new Event('click'));
    assert.match(button.textContent,/Listening/);
    capture({final:['knight c three','knight f three'],ongoing:true});
    assert.match(feedback.textContent,/repeat/i);
    capture({final:['d four'],ongoing:true,uncertain:true});
    assert.match(feedback.textContent,/repeat/i);
    capture({final:['option one'],ongoing:true});
    assert.equal(table.match.chess.history().length,0);
    capture({final:['Pawn E4'],ongoing:true,uncertain:false});
    assert.equal(table.match.chess.history()[0],'e4');
    assert.equal(stopped,1);
    const stale = capture;
    stale({final:['Pawn E5'],ongoing:true});
    assert.equal(table.match.chess.history().length,1);
    allowed=false;
    voice.sync();
    abort.abort();
    assert.equal(disposed,1);
  } finally {
    if (oldNav) Object.defineProperty(globalThis,'navigator',oldNav); else delete globalThis.navigator;
    if (oldAudio) Object.defineProperty(globalThis,'AudioWorkletNode',oldAudio); else delete globalThis.AudioWorkletNode;
  }
});

test('tabletop shares the arena clock history and increments exactly once across undo and exit', t => {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const table = mockTable();
  table.match.chess.move('e4');
  const clock = {whiteMs:182000, blackMs:179500, incrementMs:2000,
    snapshots:[{whiteMs:180000,blackMs:180000}]};
  const session = new TablePlay(table,{clock,seconds:180,elo:0});
  now += 8000;
  session.update(true);
  now += 500;
  play(table.match,'d7','d5');
  session.update(false);
  assert.equal(clock.blackMs,181000);
  assert.equal(clock.snapshots.length,2);
  now += 1500;
  session.update(true);
  now += 125;
  session.dispose();
  assert.equal(clock.whiteMs,181875);
  const second = new TablePlay(table,{clock,seconds:180,elo:0});
  second.undo();
  assert.deepEqual([clock.whiteMs,clock.blackMs],[182000,179000]);
  second.undo();
  assert.equal(table.match.chess.history().length,0);
  assert.deepEqual([clock.whiteMs,clock.blackMs],[180000,180000]);
  second.dispose();
});

test('Black player keeps the same engine, and an exit cancels the White search', async () => {
  const table = mockTable();
  let resolve, stopped=0;
  const engine = {getStatus:()=> 'ready', cancelSearch:()=>stopped++,
    chooseMove:(_,elo)=>{assert.equal(elo,1700);return new Promise(r=>resolve=r);}};
  const session = new TablePlay(table,{engine,elo:1700,human:'b',seconds:0});
  session.update(true);
  assert.equal(session.human(),false);
  session.dispose();
  resolve({from:'e2',to:'e4',source:'stockfish'});
  await Promise.resolve();
  assert.equal(table.match.chess.history().length,0);
  assert.equal(stopped,1);
});

test('a stopped UCI reply cannot satisfy the next position search', async t => {
  const { StockfishEngineController } = await vite.ssrLoadModule('/src/game/ai.ts');
  globalThis.window = {setTimeout(){}};
  t.after(()=>{delete globalThis.window;});
  const engine = new StockfishEngineController();
  const sent=[];
  engine.worker = {postMessage(msg){sent.push(msg);}};
  engine.status = 'ready';
  const first = engine.chooseMove(new Chess(),1600);
  await Promise.resolve();
  engine.cancelSearch();
  assert.equal(await first,null);
  const next = engine.chooseMove(new Chess(),1600);
  await Promise.resolve();
  assert.equal(sent.filter(msg=>msg.startsWith('go ')).length,1);
  engine.handleEngineLine('info depth 4 pv d2d4\nbestmove d2d4');
  assert.equal(sent.filter(msg=>msg.startsWith('go ')).length,2);
  assert.equal(engine.getStatus(),'thinking');
  engine.handleEngineLine('bestmove e2e4');
  assert.equal((await next).to,'e4');
});

test('Phase 12E: AR voice recovers from transient faults, respects permissions and never blocks touch', async t => {
  const {voiceControl} = await vite.ssrLoadModule('/src/ar/voice.ts');
  const oldNav = Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const oldAudio = Object.getOwnPropertyDescriptor(globalThis,'AudioWorkletNode');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia(){}}}});
  Object.defineProperty(globalThis,'AudioWorkletNode',{configurable:true,value:class {}});
  let now = 1000;
  t.mock.method(performance,'now',()=>now);
  try {
    const button = Object.assign(new EventTarget(),{disabled:false,textContent:'',setAttribute(){},blur(){}});
    const feedback = {textContent:''};
    const hud = {querySelector:s=>s.includes('mic') ? button : feedback};
    const table = mockTable();
    let micMuted = false;
    table.battle = {audio:{setMicrophoneActive(v){micMuted = v;}}};
    const abort = new AbortController();
    let finishCb, readyCb, listenCalls = 0, released = 0, allowed = true;
    const voice = voiceControl(table,hud,()=>allowed,()=>voice.sync(),abort.signal,'offline',async()=>{
      return {
        supported:true, local:false,
        releaseInput(){released++;},
        dispose(){},
        listen(_opts,ready,finish){
          listenCalls++;
          readyCb = ready;
          finishCb = finish;
          return {abort(){},stop(){}};
        },
      };
    });

    // Load & enable
    button.dispatchEvent(new Event('click'));
    await Promise.resolve();
    button.dispatchEvent(new Event('click'));
    assert.equal(listenCalls,1);
    readyCb();
    assert.equal(micMuted,true);
    assert.match(button.textContent,/Listening/);

    // Transient audio-capture recovers with backoff and resets on ready()
    finishCb({error:'audio-capture'});
    assert.equal(micMuted,false);
    assert.match(button.textContent,/Reconnecting/);
    now += 400;
    voice.frame();
    assert.equal(listenCalls,2);
    readyCb();

    // Repeated transient errors cap at 3 retries (no infinite restart loop)
    for (const wait of [400, 950, 1850]) {
      finishCb({error:'aborted'});
      now += wait;
      voice.frame();
    }
    assert.equal(listenCalls,5);
    finishCb({error:'audio-capture'});
    now += 5000;
    voice.frame();
    assert.equal(listenCalls,5);
    assert.equal(button.textContent,'Mic off');

    // Intentional disable cancels pending retry, releases input & keeps touch working
    button.dispatchEvent(new Event('click'));
    assert.equal(listenCalls,6);
    finishCb({error:'aborted'});
    const releasedBeforeOff = released;
    button.dispatchEvent(new Event('click')); // Mic off
    assert.equal(button.textContent,'Mic off');
    assert.ok(released > releasedBeforeOff);
    now += 5000;
    voice.frame();
    assert.equal(listenCalls,6);
    // Touch move still works completely independently
    assert.equal(play(table.match,'e2','e4')?.san,'e4');

    // Permission denied stops immediately without retries
    button.dispatchEvent(new Event('click'));
    assert.equal(listenCalls,7);
    finishCb({error:'not-allowed'});
    now += 5000;
    voice.frame();
    assert.equal(listenCalls,7);
    assert.match(feedback.textContent,/permission denied/i);

    // Paused turn recovers automatically via frame() without getting stuck on "Mic paused"
    allowed = false;
    button.dispatchEvent(new Event('click'));
    assert.equal(button.textContent,'Mic paused');
    allowed = true;
    voice.frame();
    now += 100;
    voice.frame();
    assert.equal(listenCalls,8);
    abort.abort();
  } finally {
    if (oldNav) Object.defineProperty(globalThis,'navigator',oldNav); else delete globalThis.navigator;
    if (oldAudio) Object.defineProperty(globalThis,'AudioWorkletNode',oldAudio); else delete globalThis.AudioWorkletNode;
  }
});

test('surface scanning stops on placement, restarts on reset and cancels a late response on exit', async () => {
  const {SurfaceScan} = await vite.ssrLoadModule('/src/ar/surfaceScan.ts');
  const controller = new AbortController();
  const viewer = {}, world = {};
  let requests = 0, cancelled = 0, samples = 0;
  const session = {requestHitTestSource({space}) {
    assert.equal(space,viewer);
    requests++;
    return Promise.resolve({cancel() { cancelled++; }});
  }};
  const frame = {getHitTestResults() {
    samples++;
    return [{getPose: space=>space}];
  }};
  const scan = new SurfaceScan(session,viewer,controller.signal);
  await Promise.all([scan.start(),scan.start()]);
  assert.equal(requests,1);
  assert.equal(scan.sample(frame,world),world);
  scan.stop();
  assert.equal(cancelled,1);
  assert.equal(scan.sample(frame,world),undefined);
  assert.equal(samples,1);
  await scan.start();
  assert.equal(scan.sample(frame,world),world);
  scan.stop();
  const late = scan.start();
  controller.abort();
  await late;
  assert.equal(requests,3);
  assert.equal(cancelled,3);
  assert.equal(scan.sample(frame,world),undefined);
});

test('AR puzzle navigation works after completion and rejects old or uncertain capture results', async t => {
  const {voiceControl} = await vite.ssrLoadModule('/src/ar/voice.ts');
  const {puzzleCommands} = await vite.ssrLoadModule('/src/ar/puzzleCommands.ts');
  t.mock.method(performance,'now',()=>now);
  let now=1000;
  const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const audio=Object.getOwnPropertyDescriptor(globalThis,'AudioWorkletNode');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia(){}}}});
  Object.defineProperty(globalThis,'AudioWorkletNode',{configurable:true,value:class {}});
  try {
    const button=Object.assign(new EventTarget(),{disabled:false,textContent:'',setAttribute(){}});
    const feedback={textContent:''};
    const hud={querySelector:s=>s.includes('mic')?button:feedback};
    const table=mockTable();
    table.battle={audio:{setMicrophoneActive(){}}};
    const abort=new AbortController();
    let finish, actions=[];
    const voice=voiceControl(table,hud,()=>true,()=>voice.sync(),abort.signal,'offline',async()=>({
      supported:true,listen(options,ready,deliver){assert.ok(options.hints.includes('next puzzle'));finish=deliver;ready();return {abort(){},pause(){}};}
    }),{phrases:puzzleCommands,canMove:()=>false,command:c=>{actions.push(c);table.match.clear();}});
    button.dispatchEvent(new Event('click'));await Promise.resolve();
    button.dispatchEvent(new Event('click'));
    finish({final:['next puzzle'],ongoing:true,uncertain:true});
    finish({final:['retry puzzle','next puzzle'],ongoing:true});
    assert.deepEqual(actions,[]);
    finish({final:['hint'],ongoing:true,confidence:[.99]});
    assert.deepEqual(actions,['hint']);
    const stale=finish;
    stale({final:['skip puzzle'],ongoing:true});
    now+=1000;voice.frame();
    finish({final:['next puzzle'],ongoing:true,confidence:[.98]});
    assert.deepEqual(actions,['hint','next puzzle']);
    abort.abort();
  } finally {
    if(nav)Object.defineProperty(globalThis,'navigator',nav);else delete globalThis.navigator;
    if(audio)Object.defineProperty(globalThis,'AudioWorkletNode',audio);else delete globalThis.AudioWorkletNode;
  }
});
