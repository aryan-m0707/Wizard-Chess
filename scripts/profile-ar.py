"""Desktop production preview with synthetic XR poses and silence.

Pass a local E four WAV as argv[1] for offline speech. AR_HIGH=1 isolates
wide and close High LODs. These measurements cannot establish device FPS.
"""
import os, base64, sys
from pathlib import Path
from ar_fixture import MOCK, enter, leave
from phase5 import open_game, sync_playwright

PROFILE = """() => {
  const r=g.renderer, gl=r.getContext(), ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let samples=[], queries=[], gpu=[], mutations=0, previous=0, cpu=0, lastHeap=0, drops=0
  const loop=r.xr.setAnimationLoop.bind(r.xr), render=r.render.bind(r)
  let switches=0, lastMaterial, arena=0, table, updates=0
  const direct=r.renderBufferDirect.bind(r)
  r.renderBufferDirect=(...args)=>{
    if(args[3]!==lastMaterial){switches++;lastMaterial=args[3]}
    return direct(...args)
  }
  r.render=(...args)=>{
    if(r.xr.isPresenting && args[0]===g.scene)arena++
    if(r.xr.isPresenting && args[0].children.length>1 && table!==args[0]){
      table=args[0]
      const root=table.children[0], update=root.updateMatrixWorld.bind(root)
      root.updateMatrixWorld=(force)=>{updates++;update(force)}
    }
    // Hide only the piece batches. Keep animation running to isolate draw cost.
    if(window.boardProbe!==undefined && table && args[0]===table)
      table.children[0].children[1].visible=!window.boardProbe
    switches=0; lastMaterial=null
    if(!r.xr.isPresenting)return render(...args)
    const t=performance.now()
    let q
    if(ext && queries.length<8){
      q=gl.createQuery()
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
    }
    render(...args)
    if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push(q)}
    cpu=performance.now()-t
  }
  r.xr.setAnimationLoop=fn=>{
    previous=0
    loop(fn && ((time,f)=>{
    while(queries.length && gl.getQueryParameter(queries[0],gl.QUERY_RESULT_AVAILABLE)){
      const q=queries.shift()
      if(!gl.getParameter(ext.GPU_DISJOINT_EXT))gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
      gl.deleteQuery(q)
    }
    const t=performance.now()
    cpu=0
    fn(time,f)
    const heap=performance.memory?.usedJSHeapSize||0
    if(heap<lastHeap) drops++
    lastHeap=heap
    if(previous) samples.push([time-previous,performance.now()-t-cpu,cpu,r.info.render.calls,r.info.render.triangles,switches])
    previous=time
    }))
  }
  new MutationObserver(rows=>mutations+=rows.length).observe(document.body,{subtree:true,childList:true,characterData:true})
  window.stats=()=>{
    const p=(a,n=.5)=>a.length?+a.sort((a,b)=>a-b)[Math.floor((a.length-1)*n)].toFixed(2):null
    const field=(i,n)=>p(samples.map(x=>x[i]),n)
    const result={frames:samples.length,arena,updates,switches:field(5),fps:+(1000*samples.length/samples.reduce((a,b)=>a+b[0],0)).toFixed(1),frameMs:field(0),p95:field(0,.95),updateMs:field(1),
      submitMs:field(2),gpuMs:p(gpu),draws:field(3,.95),triangles:field(4,.95),mutations,
      programs:r.info.programs.length,...r.info.memory,heapMB:Math.round(lastHeap/1e6),heapDrops:drops}
    samples=[];gpu=[];mutations=drops=updates=arena=0
    return result
  }
}"""

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
        args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--enable-precise-memory-info'])
    high = bool(os.getenv('AR_HIGH'))
    class Preview:
        def new_page(self, **kw):
            p=b.new_page(**kw)
            p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(content_type='text/css',body=''))
            quality = 'high' if high else 'low'
            p.add_init_script("localStorage.setItem('wizards_chess_prefs_v3',JSON.stringify({quality:'"+quality+"'}))")
            return p
    page,errors=open_game(Preview())
    page.set_viewport_size(dict(width=390,height=844))
    page.set_default_timeout(60000)
    page.evaluate(MOCK)
    page.evaluate(PROFILE)
    page.evaluate('window.deny=false')
    def mark(name):
        print(name,page.evaluate('stats()'),flush=True)
    page.evaluate("""async ()=>{
      const ctx=new AudioContext({sampleRate:16000})
      await ctx.resume()
      let dest
      navigator.mediaDevices.getUserMedia=async()=> (dest=ctx.createMediaStreamDestination()).stream
      window.speak=async data=>{
        const source=ctx.createBufferSource()
        source.buffer=await ctx.decodeAudioData(Uint8Array.from(atob(data),x=>x.charCodeAt(0)).buffer)
        source.connect(dest);source.start()
      }
    }""")
    def mic():
        page.click('[data-action=mic]')
        page.wait_for_selector('[data-action=mic]:has-text("Tap to speak")')
        page.click('[data-action=mic]')
        page.wait_for_selector('[data-action=mic]:has-text("Listening")')
        mark('model load')
        page.wait_for_timeout(3000)
        mark('silent')
        if len(sys.argv)>1:
            page.evaluate('data=>speak(data)',base64.b64encode(Path(sys.argv[1]).read_bytes()).decode())
            page.wait_for_timeout(2600)
            mark('speech')
            print(page.locator('.ar-speech').text_content())
    def start(line):
        page.evaluate("""async line=>{
          await g.startConfiguredMatch('local','w',0,0,'B')
          for(const m of line.split(' ').filter(Boolean))g.chess.move(m)
          g.syncBoardFromChess()
        }""",line)
        if high:
            page.select_option('#viewing-mode','ar')
            page.select_option('#ar-quality','high')
            page.click('#ar-start')
            page.wait_for_selector('.ar-hud strong:has-text("Tap to place")')
        else:
            enter(page,False)
        page.wait_for_timeout(2000)
        mark('scan')
        page.evaluate('tap()')
        page.wait_for_selector('.ar-hud footer')
        page.wait_for_timeout(700)
        mark('placement')
        page.wait_for_timeout(800)
        page.evaluate('stats()')
    def move(uci, status, name):
        page.evaluate('u=>{tap(u.slice(0,2));tap(u.slice(2))}',uci)
        page.wait_for_selector('.ar-hud strong:has-text("'+status+'")')
        mark(name)
    start('')
    if high:
        for scale in [1,.18]:
            page.evaluate('s=>shiftViewer(0,s)',scale)
            page.wait_for_timeout(7500)
            mark('warm')
            page.wait_for_timeout(3000)
            mark('high wide' if scale==1 else 'high close')
        leave(page)
        assert not errors,errors
        b.close()
        raise SystemExit()
    page.evaluate('window.boardProbe=true')
    page.wait_for_timeout(2000)
    mark('board draw only')
    page.evaluate('window.boardProbe=false;stats()')
    page.wait_for_timeout(3000)
    mark('idle')
    move('e2e4','Black to move','move')
    move('d7d5','White to move','move')
    move('e4d5','Black to move','capture')
    leave(page)
    start('f3 e5 g4')
    move('d8h4','Checkmate','mate')
    leave(page)
    page.evaluate("g.resetMatch();g.prefs.aiElo=600;g.startConfiguredMatch('ai','w',0,0,'B')")
    enter(page)
    page.wait_for_timeout(1200)
    mark('AI setup')
    page.wait_for_timeout(3000)
    mark('AI idle')
    mic()
    if page.evaluate("g.chess.history().length===0"):
        page.evaluate("tap('e2');tap('e4')")
    page.wait_for_function("g.chess.history().length>=2")
    page.wait_for_selector('[data-action=mic]:has-text("Listening")')
    mark('AI reply')
    leave(page)
    page.evaluate('g.openPuzzles()')
    page.evaluate("""()=>{
      g.puzzles.progress.prefs.visualStyle='manhwa'
      // Pin one record for comparable GPU submissions across runs.
      g.puzzles.store.pickNext=async()=>({id:'probe',fen:'6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1',
        moves:['g7g6','d1d8','g8g7','d8g8'],rating:1100,themes:['mate'],category:'checkmate',
        tier:'beginner',opening:'',playerColor:'w'})
    }""")
    page.click('#pz-ar-btn')
    page.click('#ar-start')
    page.wait_for_selector('.ar-hud strong:has-text("Tap to place")')
    page.evaluate('tap()')
    page.wait_for_timeout(2800)
    mark('puzzle setup')
    page.wait_for_timeout(3000)
    mark('puzzle idle')
    mic()
    page.click('[data-action=mic]')
    page.evaluate("tap('d1');tap('d8')")
    page.wait_for_function("document.querySelector('.ar-info').textContent.includes('2/2')")
    mark('puzzle touch and reply')
    page.click('[data-action=exit]')
    page.wait_for_function('!g.arActive && !g.renderer.xr.isPresenting')
    assert not errors,errors
    b.close()
