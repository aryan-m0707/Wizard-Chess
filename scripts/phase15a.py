"""Matched production previews. python scripts/phase15a.py PORT OUTPUT.json [touch]"""
import json
import sys
from pathlib import Path
from phase5 import open_game, start, sync_playwright

# Measure the full arena callback and sample GPU elapsed time without waiting on the GPU.
# Attribute actual submissions, including extra passes, rather than scene inventory.
PROBE = """()=>{
  const loop=g.animateLoop, r=g.renderer, draw=r.renderBufferDirect, gl=r.getContext()
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let objects, rows, prev, pending, sample, orbit=0
  window.measure=ms=>{
    objects=new Set()
    g.cathedral.group.traverse(o=>objects.add(o))
    prev=0
    rows=[]
    orbit=ms
  }
  window.finishSample=()=>{
    const data=rows
    rows=null
    if(pending) gl.deleteQuery(pending)
    pending=null
    return {data,...r.info.memory,programs:r.info.programs.length,
      width:g.canvas.width,height:g.canvas.height,level:g.pieceInstances.level}
  }
  r.renderBufferDirect=function(c,s,geo,m,o,group){
    const n=r.info.render.triangles, calls=r.info.render.calls
    draw.call(this,c,s,geo,m,o,group)
    if(!sample)return
    const tris=r.info.render.triangles-n
    if(c===g.moonLight.shadow.camera)sample.shadow+=tris
    if(objects.has(o)){
      sample.environment+=tris
      if(m.transparent){
        sample.alphaCalls+=r.info.render.calls-calls
        sample.alphaTriangles+=tris
        sample.points+=o.isPoints?Math.min(geo.drawRange.count,geo.attributes.position.count):0
      }
    }
  }
  let start
  g.animateLoop=t=>{
    if(!rows)return loop()
    if(!prev)start=t
    if(orbit)g.camera.position.setFromSphericalCoords(g.controls.maxDistance,1.21,(t-start)*2*Math.PI/orbit).add(g.controls.target)
    sample={ms:t-prev,shadow:0,environment:0,alphaTriangles:0,alphaCalls:0,points:0}
    if(pending && gl.getQueryParameter(pending,gl.QUERY_RESULT_AVAILABLE)){
      if(!gl.getParameter(ext.GPU_DISJOINT_EXT))sample.gpu=gl.getQueryParameter(pending,gl.QUERY_RESULT)/1e6
      gl.deleteQuery(pending)
      pending=null
    }
    const query=ext && !pending && rows.length%3===0 && gl.createQuery()
    if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query)
    const ts=performance.now()
    loop()
    sample.cpu=performance.now()-ts
    if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);pending=query}
    sample.calls=r.info.render.calls
    sample.triangles=r.info.render.triangles
    if(prev)rows.push(sample)
    sample=null
    prev=t
  }
}"""


def summarize(result):
    data = result.pop('data')
    ms = sorted(r['ms'] for r in data)
    mean = lambda a: round(sum(a)/len(a), 3) if a else None
    low = ms[-((len(ms)+99)//100):]
    stats = {k: mean([r[k] for r in data if k in r]) for k in (*data[0], 'gpu')}
    return dict(result, **stats, frames=len(ms), fps=round(1000/mean(ms), 2),
                low=round(1000/mean(low), 2), p95=ms[(95*len(ms)-1)//100],
                over50=sum(v > 50 for v in ms), shadows=sum(r['shadow'] > 0 for r in data))


def run(browser, port, output, touch):
    page, errors = open_game(browser, port=port)
    page.set_viewport_size(dict(width=390, height=844) if touch else dict(width=1920, height=1080))
    ev = page.evaluate
    ev("g.setGraphicsQuality('medium')" if touch else "g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    ev(PROBE)
    ev("""()=>{window.SpeechRecognition=class {
      start(){window.mic=this;queueMicrotask(()=>this.onstart())}
      abort(){this.ended=true;this.onend()}
      stop(){this.abort()}
    }}""")
    results = []
    for style in ['classic', 'manhwa']:
        ev('style=>g.selectStyle(style)', style)
        for hall in ['A', 'B', 'C', 'legacy']:
            setup = start(page, hall)
            page.wait_for_timeout(2200)
            for phase in ['idle', 'orbit', 'moves', 'capture', 'voice']:
                if phase == 'orbit':
                    ev('g.camera.position.setFromSphericalCoords(g.controls.maxDistance,1.21,0).add(g.controls.target)')
                    page.wait_for_timeout(600)
                if phase == 'moves':
                    ev('g.setCameraPreset(0)')
                    page.wait_for_timeout(1200)
                if phase == 'voice':
                    page.click('#btn-voice')
                    page.wait_for_selector('#voice-panel')
                    if page.is_visible('#voice-browser'):
                        page.click('#voice-browser')
                    page.click('#voice-auto')
                    page.wait_for_function('g.audio.microphoneActive && !mic.ended')
                ev('ms=>measure(ms)', 5000 if phase == 'orbit' else 0)
                if phase in ['moves', 'capture', 'voice']:
                    moves = {'moves': ['e2e4', 'd7d5'], 'capture': ['e4d5'], 'voice': ['g8f6', 'g1f3']}[phase]
                    ev("""async moves=>{for(const m of moves)await g.performMove(m.slice(0,2),m.slice(2))}""", moves)
                    page.wait_for_timeout(1200 if phase != 'capture' else 200)
                else:
                    page.wait_for_timeout(5000)
                row = dict(style=style, hall=hall, phase=phase, setup=setup, **summarize(ev('finishSample()')))
                results.append(row)
                print(style, hall, phase, row['fps'], row['gpu'], row['triangles'], flush=True)
                output.write_text(json.dumps(results, indent=2)+'\n')
                assert not errors, errors
            assert ev("g.chess.history().length===5 && !g.isAnimating")
            ev('g.voice.close()')


if __name__ == '__main__':
    with sync_playwright() as pw:
        touch = 'touch' in sys.argv
        browser = pw.chromium.launch(channel='msedge', headless=True,
                                     args=['--touch-events=enabled'] if touch else [])
        run(browser, int(sys.argv[1]), Path(sys.argv[2]), touch)
