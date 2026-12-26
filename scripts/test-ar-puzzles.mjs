import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from 'chess.js';
import {readFileSync} from 'node:fs';
import {createServer} from 'vite';
import {PuzzleSession} from '../src/puzzles/engine.ts';
import {createDefaultProgress} from '../src/puzzles/progression.ts';
import {RigReconciler} from '../src/ar/reconcile.ts';
import {navigationCommand,puzzleCommands} from '../src/ar/puzzleCommands.ts';
import {CommandSession,positionKey} from '../src/voice/session.ts';

const vite=await createServer({configFile:false,appType:'custom',
  optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false}});
after(()=>vite.close());
const {ArPuzzlePlay}=await vite.ssrLoadModule('/src/ar/puzzlePlay.ts');
const {TableMatch}=await vite.ssrLoadModule('/src/ar/match.ts');

const multi={id:'multi',fen:'6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1',
  moves:['g7g6','d1d8','g8g7','d8g8'],rating:1100,themes:['mate'],category:'checkmate',tier:'beginner',opening:'',playerColor:'w'};
const manifest=JSON.parse(readFileSync('public/puzzles/manifest.json','utf8'));
const records=manifest.packs.flatMap(meta=>{
  const rows=JSON.parse(readFileSync('public/puzzles/'+meta.file,'utf8'));
  return rows.filter((_,i)=>i%90===0).map(([id,fen,moves,rating,themes,opening])=>({id,fen,moves:moves.split(' '),rating,themes:themes.split(' '),opening,
    category:meta.category,tier:meta.tier,playerColor:fen.split(' ')[1]==='w'?'b':'w'}));
});

test('100+ real puzzle positions reuse bounded rigs, preserve unchanged squares, and support multiple promotions',()=>{
  const pool=new RigReconciler(), attached=new Set();
  const sync=chess=>{
    const old=new Map(pool.active);
    pool.sync(chess.board(),c=>({...c}),r=>attached.add(r),r=>attached.delete(r),(r,c)=>Object.assign(r,c));
    const cells=chess.board().flat().filter(Boolean);
    assert.equal(pool.active.size,cells.length);
    assert.equal(attached.size,cells.length);
    for(const c of cells) {
      const r=pool.active.get(c.square);assert.deepEqual(r,c);
      const prior=old.get(c.square);
      if(prior && prior.color===c.color && prior.type===c.type) assert.equal(r,prior);
      assert.ok(attached.has(r));
    }
  };
  const stress=['4k3/8/8/8/8/QQQQQQQQ/Q7/4K3 w - - 0 1',
    '4k3/8/8/8/8/NNNNNNNN/NN6/4K3 w - - 0 1'];
  const positions=[...records.slice(0,120).map(r=>new PuzzleSession(r).chess),...stress.map(f=>new Chess(f))];
  const start=performance.now();
  for(const pos of positions)sync(pos);
  const plateau=pool.retained;
  for(const pos of positions)sync(pos);
  assert.equal(pool.retained,plateau);
  assert.ok(plateau<=98);
  console.log('Reconciliation stress', {transitions:positions.length*2,retained:plateau,ms:Math.round(performance.now()-start)});
});

function harness(first,sequence,checker) {
  const progress=createDefaultProgress();
  const session=new PuzzleSession(first);
  const hud={querySelector:()=>({textContent:'',hidden:false}),querySelectorAll:()=>[]};
  let cursor=0,flips=0,loads=0;
  const table={match:new TableMatch(new Chess(session.chess.fen())),busy:false,comic:'',
    battle:{audio:{playUiSelect(){},playSelect(){},playMatchStart(){}}},
    notify(){},puzzleHighlight(){},changed:async()=>{},
    loadPuzzle(fen,flip){this.match.chess.load(fen);this.match.clear();flips+=Number(flip);loads++;return true;}};
  const play=new ArPuzzlePlay(table,{first:session,progress,store:{pickNext:async()=>sequence[cursor++%sequence.length]},
    checkAlternative:checker},hud);
  play.update(true);return {table,play,progress,session,get flips(){return flips},get loads(){return loads}};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('AR replies advance through tracked frames; wrong move leaves board untouched; progression recorded once',async t=>{
  let now=1000;t.mock.method(performance,'now',()=>now);
  const h=harness(multi,records),{table,play,session,progress}=h;
  const original=table.match.chess.fen();
  table.match.submit({from:'d1',to:'d2'});await tick();
  assert.equal(table.match.chess.fen(),original);
  assert.equal(progress.attempted,0);
  play.command('hint');assert.equal(session.hintCount,1);
  table.match.submit({from:'d1',to:'d8'});await tick();
  assert.equal(table.match.chess.turn(),'b');
  play.update(false,false);now+=500;play.frame();await tick();
  assert.equal(table.match.chess.turn(),'b');
  play.update(true);play.frame();await tick();
  assert.equal(table.match.chess.turn(),'w');
  table.match.submit({from:'d8',to:'g8'});await tick();
  assert.equal(progress.attempted,1);assert.equal(progress.solved,1);
  assert.equal(play.human(),false);assert.equal(play.canNavigate(),true);
  play.command('retry puzzle');
  assert.equal(table.match.chess.fen(),original);
  play.command('show solution');await tick();
  assert.equal(progress.attempted,1);
  for(let i=0;i<5;i++){now+=1000;play.frame();await tick();}
  assert.equal(progress.attempted,1);
  assert.equal(play.canNavigate(),true);
  play.dispose();
});

test('100 consecutive AR transitions fence voice context and record each skipped attempt exactly once',async()=>{
  const {table,play,progress}=harness(multi,records);
  let prior=table.match.revision;
  for(let i=0;i<100;i++){
    assert.ok(play.canNavigate());
    const old={chess:table.match.chess,matchId:'table',revision:prior,canMove:true};
    const key=positionKey(old);
    play.command('skip puzzle');
    await tick();
    assert.ok(table.match.revision>prior);prior=table.match.revision;
    assert.equal(progress.attempted,i+1);
    const current={chess:table.match.chess,matchId:'table',revision:prior,canMove:true};
    const reply=new CommandSession().receiveSpeech(current,{sequence:1,position:key,text:'e4'});
    assert.equal(reply.kind,'stale');
  }
  play.dispose();
});

test('voice navigation is literal, rejects conflicting alternatives or uncertain audio',()=>{
  for(const phrase of puzzleCommands)assert.equal(navigationCommand(phrase.toUpperCase(),[],false),phrase);
  for(const phrase of ['next','skip','hint e4','please show solution','knight'])assert.equal(navigationCommand(phrase,[],false),undefined);
  assert.equal(navigationCommand('next puzzle',['retry puzzle'],false),undefined);
  assert.equal(navigationCommand('show solution',[],true),undefined);
});

test('exit during fetch cannot change the next board or progression',async()=>{
  const h=harness(multi,records);
  h.play.command('next puzzle');h.play.dispose();await tick();
  assert.equal(h.loads,0);assert.equal(h.progress.attempted,0);
});

test('alternative evaluation started for a tactical candidate cannot commit after AR exit',async()=>{
  let fixture,candidate;
  for(const record of records) {
    const session=new PuzzleSession(record);
    candidate=session.chess.moves({verbose:true}).find(m=>m.lan!==session.expectedUci && /[x+]/.test(m.san) && !m.san.includes('#'));
    if(candidate){fixture=record;break;}
  }
  assert.ok(fixture&&candidate);
  let settle,started=0;
  const h=harness(fixture,records,()=>{started++;return new Promise(resolve=>{settle=resolve;});});
  const fen=h.table.match.chess.fen();
  h.table.match.submit(candidate);await tick();
  assert.equal(started,1);assert.equal(h.play.searching,true);
  h.play.dispose();settle(true);await tick();
  assert.equal(h.table.match.chess.fen(),fen);
  assert.equal(h.progress.attempted,0);
});
