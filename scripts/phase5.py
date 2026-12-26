"""Run against the local production preview. Requires Edge and Python Playwright."""
import json
import re
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright


def open_game(browser, bundle=None, port=4185):
    page = browser.new_page(viewport=dict(width=1280, height=720))
    page.set_default_navigation_timeout(60000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)

    def instrument(route):
        # Retain the controller in this isolated test page only.
        response = route.fetch()
        source = bundle.read_text(encoding='utf-8') if bundle else response.text()
        js, count = re.subn(r'new ([\w$]+\([\w$]+\));(?=\s*(?:export\{[^}]*\};)?\s*$)', r'window.g=new \1;', source)
        assert count == 1
        route.fulfill(response=response, body=js)

    page.route('**/assets/index-*.js', instrument)
    page.goto(f'http://127.0.0.1:{port}/')
    page.wait_for_function('window.g && g.assetsReady && !g.appEl.inert')
    print(page.evaluate("""()=>{const gl=g.renderer.getContext()
        return [navigator.userAgent,gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),performance.now()]}"""))
    return page, errors


SAMPLE = """async ([mode, duration])=>{
 const renderer=g.renderer, gl=renderer.getContext(), ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
 const gpu=[], frames=[], calls=[], tris=[], pending=[]
 const target=g.useBloom ? g.composer : renderer, render=target.render
 if(ext) target.render=function(...args){
   // The arena may already be timing this frame. WebGL forbids nesting elapsed queries.
   if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return render.apply(this,args)
   while(pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)){
     const q=pending.shift()
     if(!gl.getParameter(ext.GPU_DISJOINT_EXT))gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
     gl.deleteQuery(q)
   }
   const q=gl.createQuery()
   gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
   render.apply(this,args)
   gl.endQuery(ext.TIME_ELAPSED_EXT)
   pending.push(q)
 }
 const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
 const start=await next()
 let last=start, done=false, peak='opening', max=0, phase='opening'
 async function play(){
   if(mode==='orbit')return
   for(const move of ['e2e4','d7d5','e4d5','d8d5']){
     phase=move
     await g.performMove(move.slice(0,2),move.slice(2))
   }
   if(g.chess.history().length!==4)throw Error('move sequence failed')
   for(const piece of (mode==='sustain'?'pnbrqk':'b')){
     phase=piece
     await g.previewAttack(piece)
     await new Promise(r=>setTimeout(r,600))
   }
   phase='rest'
 }
 const work=play().finally(()=>done=true)
 do{
    const t=await next()
    frames.push(t-last)
    if(t-last>max){max=t-last;peak=phase}
    last=t
    calls.push(renderer.info.render.calls)
    tris.push(renderer.info.render.triangles)
    if(mode==='orbit'){
       const a=(t-start)*Math.PI*2/duration
       g.camera.position.setFromSphericalCoords(g.controls.maxDistance,1.21,a).add(g.controls.target)
    }
 }while(last-start<duration || !done)
 await work
 target.render=render
 pending.forEach(q=>gl.deleteQuery(q))
 frames.sort((a,b)=>a-b)
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length
 return {fps:1000/avg(frames),p95:frames[Math.ceil(.95*frames.length)-1],max,peak,over50:frames.filter(x=>x>50).length,
   gpu:avg(gpu),calls:Math.round(avg(calls)),triangles:Math.round(avg(tris)),width:g.canvas.width,height:g.canvas.height,
   bloom:g.useBloom,tier:g.effectiveQuality,...renderer.info.memory,programs:renderer.info.programs.length}
}"""


def start(page, hall):
    ms = page.evaluate("""async hall=>{
        const t=performance.now()
        await g.startConfiguredMatch('local','w',300,0,hall)
        return performance.now()-t
    }""", hall)
    page.wait_for_timeout(1100)
    assert page.evaluate('hall=>g.cathedral.id===hall && g.pieceRigs.size===32', hall)
    return round(ms)


def wide(page):
    page.evaluate("""()=>{g.camera.position.setFromSphericalCoords(g.controls.maxDistance,1.21,0).add(g.controls.target)}""")
    page.wait_for_timeout(350)


def run(browser, out, short):
    out.mkdir(exist_ok=True, parents=True)
    page, errors = open_game(browser)
    results = []

    def record(mode, hall, ms, data):
        row = dict(mode=mode, hall=hall, setup=ms, **{k: round(v, 2) if type(v) is float else v for k,v in data.items()})
        results.append(row)
        print(row, flush=True)
        (out/'results.json').write_text(json.dumps(results, indent=2)+'\n')
        assert not errors, errors

    def shot(name):
        page.screenshot(path=out/(name+'.jpg'),quality=92)

    for tier in (['high'] if short else ['high','medium','low']):
        page.evaluate('tier=>g.setGraphicsQuality(tier)',tier)
        page.wait_for_function('!g.pendingTier')
        for hall in 'ABC':
            ms = start(page,hall)
            shot(hall+'-'+tier)
            if tier=='high':
                wide(page)
                shot(hall+'-gallery')
                page.evaluate('g.setCameraPreset(0)')
                page.wait_for_timeout(900)
            record('play',hall,ms,page.evaluate(SAMPLE,['play',9000]))
    if short:
        return
    page.evaluate("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    for hall in 'ABC':
        ms = start(page,hall)
        page.evaluate('g.prefs.bloomIntensity=0;g.applyGraphicsSettings()')
        page.wait_for_timeout(750)
        shot(hall+'-direct')
        record('direct',hall,ms,page.evaluate(SAMPLE,['play',9000]))
        page.evaluate("g.setGraphicsQuality('high')")
    page.set_viewport_size(dict(width=1440,height=900))
    for hall in 'ABC':
        ms = start(page,hall)
        wide(page)
        shot(hall+'-wide')
        record('orbit',hall,ms,page.evaluate(SAMPLE,['orbit',8000]))
    page.set_viewport_size(dict(width=1280,height=720))
    for hall in 'ABC':
        ms = start(page,hall)
        record('sustain',hall,ms,page.evaluate(SAMPLE,['sustain',24000]))
    for hall in 'ABC'*3:
        ms=start(page,hall)
        record('switch',hall,ms,page.evaluate('({...g.renderer.info.memory,programs:g.renderer.info.programs.length})'))
    for w,h in [(820,720),(390,844),(844,390)]:
        page.set_viewport_size(dict(width=w,height=h))
        for hall in 'ABC':
            start(page,hall)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            shot(hall+'-'+str(w))
    assert not errors, errors


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        try:
            run(browser,Path(sys.argv[1]),'--short' in sys.argv)
        finally:
            browser.close()
