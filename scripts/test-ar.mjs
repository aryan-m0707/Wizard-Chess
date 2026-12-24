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
