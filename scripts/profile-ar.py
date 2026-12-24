"""Desktop production preview, synthetic poses and silent input. No device FPS claims."""
import os
from ar_fixture import MOCK, enter, leave
from phase5 import open_game, sync_playwright

PROFILE = """() => {
  const r=g.renderer, gl=r.getContext(), ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let samples=[], queries=[], gpu=[], mutations=0, previous=0, cpu=0, lastHeap=0, drops=0
  const loop=r.xr.setAnimationLoop.bind(r.xr), render=r.render.bind(r)
  r.render=(...args)=>{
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
  r.xr.setAnimationLoop=fn=>loop(fn && ((time,f)=>{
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
    if(previous) samples.push([time-previous,performance.now()-t-cpu,cpu,r.info.render.calls,r.info.render.triangles])
    previous=time
  }))
  new MutationObserver(rows=>mutations+=rows.length).observe(document.body,{subtree:true,childList:true,characterData:true})
  window.stats=()=>{
    const p=(a,n=.5)=>a.length?+a.sort((a,b)=>a-b)[Math.floor((a.length-1)*n)].toFixed(2):null
    const field=(i,n)=>p(samples.map(x=>x[i]),n)
    const result={frames:samples.length,frameMs:field(0),p95:field(0,.95),updateMs:field(1),
      submitMs:field(2),gpuMs:p(gpu),draws:field(3,.95),triangles:field(4,.95),mutations,
      programs:r.info.programs.length,...r.info.memory,heapMB:Math.round(lastHeap/1e6),heapDrops:drops}
    samples=[];gpu=[];mutations=drops=0
    return result
  }
}"""

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
        args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--enable-precise-memory-info'])
    class Preview:
        def new_page(self, **kw):
            p=b.new_page(**kw)
            p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(content_type='text/css',body=''))
            p.add_init_script("localStorage.setItem('wizards_chess_prefs_v3',JSON.stringify({quality:'low'}))")
            return p
    page,errors=open_game(Preview())
    page.set_viewport_size(dict(width=390,height=844))
    page.set_default_timeout(60000)
    page.evaluate(MOCK)
    page.evaluate(PROFILE)
    page.evaluate('window.deny=false')
    def mark(name):
        print(name,page.evaluate('stats()'),flush=True)
    def start(line):
        page.evaluate("""async line=>{
          await g.startConfiguredMatch('local','w',0,0,'B')
          for(const m of line.split(' ').filter(Boolean))g.chess.move(m)
          g.syncBoardFromChess()
        }""",line)
        enter(page)
        page.wait_for_timeout(700)
        mark('placement')
    def move(uci, status, name):
        page.evaluate('u=>{tap(u.slice(0,2));tap(u.slice(2))}',uci)
        page.wait_for_selector('.ar-hud strong:has-text("'+status+'")')
        mark(name)
    start('')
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
    page.click('[data-action=mic]')
    page.wait_for_selector('[data-action=mic]:has-text("Tap to speak")')
    mark('model load')
    page.click('[data-action=mic]')
    page.wait_for_selector('[data-action=mic]:has-text("Listening")')
    page.wait_for_timeout(2200)
    mark('mic enabled')
    move('e2e4','White to move','AI reply with hands-free enabled')
    leave(page)
    assert not errors,errors
    b.close()
