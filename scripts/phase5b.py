"""Production combat measurements. Run against the local Vite preview on 4185."""
import json
from pathlib import Path
import sys
from phase5 import SAMPLE, open_game, start, sync_playwright

# Keep the Phase 5A timer-query instrumentation. Measure individual interactions.
prefix = SAMPLE.split(' const start=await next()')[0]
suffix = SAMPLE[SAMPLE.index(' target.render=render'):]
BENCH = prefix + """
 const pools=Object.values(g.vfx).filter(a=>Array.isArray(a)&&a.length&&'active' in a[0])
 const groups=[g.vfx.debrisSlots,g.vfx.dustPool,g.vfx.sparkSlots]
 let particles=0, effects=0, done=false, max=0, peak='', release=null
 const start=await next()
 let last=start
 async function play(){
   if(mode==='idle')return
   if(mode==='mate'){
      await g.performMove('d8','h4')
      while(g.isEndingCinematic || !g.matchEnded)await next()
   }else if(mode.length===1)await g.previewAttack(mode)
   else await g.performMove(mode.slice(0,2),mode.slice(2))
   release=performance.now()-start
 }
 const work=play().finally(()=>done=true)
 do{
   const t=await next()
   frames.push(t-last)
   if(t-last>max){max=t-last;peak=g.isAnimating?'animation':'rest'}
   last=t
   calls.push(renderer.info.render.calls)
   tris.push(renderer.info.render.triangles)
   let p=0,e=g.vfx.beams?.length??0
   for(const pool of pools){
     let n=0
     for(const item of pool)if(item.active)n++
     if(groups.includes(pool))p+=n
     else e+=n
   }
   particles=Math.max(particles,p)
   effects=Math.max(effects,e+(g.vfx.combat?.activeCount??0))
 }while(!done || last-start<duration)
 await work
 if(g.isAnimating)throw Error('interaction still locked')
""" + suffix.replace('return {fps:', 'return {particles,effects,release,fps:')

# Starting material retained around a clear central lane. One legal capture per fixture.
ATTACKS = dict(p='e4d5', n='c3d5', b='b3e6', r='d3d6', q='b3f7', k='e4e5')
FIXTURE = """([type,move])=>{
  g.chess.reset()
  const src=move.slice(0,2), dst=move.slice(2)
  const orig={p:'e2',n:'b1',b:'f1',r:'a1',q:'d1',k:'e1'}[type]
  g.chess.remove(orig)
  g.chess.remove('d7')
  g.chess.put({type,color:'w'},src)
  g.chess.put({type:'p',color:'b'},dst)
  g.syncBoardFromChess()
  g.updateHUD()
  g.refreshHighlights()
  if(!g.chess.moves({square:src,verbose:true}).some(m=>m.to===dst&&m.captured))throw Error('invalid '+move)
}"""


def run(browser, dest, bundle=None):
    dest.mkdir(exist_ok=True,parents=True)
    page,errors=open_game(browser,bundle)
    ev=page.evaluate
    rows=[]
    def measure(action, move, minimum=0):
        row=ev(BENCH,[move,minimum])
        row={k:round(v,2) if isinstance(v,float) else v for k,v in row.items()}
        rows.append(dict(hall=hall,action=action,**row))
        (dest/'combat.json').write_text(json.dumps(rows,indent=2)+'\n')
        assert not errors,errors
        return row
    for tier in ['high','medium','low']:
        ev('q=>g.setGraphicsQuality(q)',tier)
        page.wait_for_function('!g.pendingTier')
        for hall in 'ABC':
            start(page,hall)
            measure('idle','idle',2000)
            measure('move','e2e4')
            for piece,move in ATTACKS.items():
                ev(FIXTURE,[piece,move])
                page.wait_for_timeout(500)
                measure(piece,move)
                assert ev('s=>g.pieceRigs.get(s)?.color==="w" && g.chess.get(s).color==="w"',move[2:])
                page.wait_for_timeout(550)
            print(hall,tier,[(r['action'],r['fps'],r['release']) for r in rows[-8:]],flush=True)
            if hall=='B':
                start(page,hall)
                ev("g.chess.move('f3');g.chess.move('e5');g.chess.move('g4');g.syncBoardFromChess()")
                measure('mate','mate')
                assert ev('g.chess.isCheckmate()')
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    hall='B'
    start(page,hall)
    for i in range(3):
        for p in 'pnbrqk':
            measure('preview-'+p,p)
            page.wait_for_timeout(550)
        print('Preview cycle',i+1,ev('({...g.renderer.info.memory,programs:g.renderer.info.programs.length})'),flush=True)
        assert ev('g.chess.history().length===0 && g.pieceRigs.size===32')
    start(page,hall)
    for m in ['e2e4','d7d5','e4d5','d8d5']:
        measure('sequence-'+m,m)
    assert ev('g.chess.history().length===4 && g.pieceRigs.size===30')
    assert not errors,errors


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        try:
            run(browser,Path(sys.argv[1]),Path(sys.argv[2]) if len(sys.argv)>2 else None)
        finally:
            browser.close()
