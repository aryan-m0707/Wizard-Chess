"""Legacy Hall production render and gameplay checks. Pass 'before' for a comparison run."""
from phase5 import open_game, start, sync_playwright
from phase5b import BENCH
import sys

before = 'before' in sys.argv
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge',headless=True)
    page,errors=open_game(b)
    ev=page.evaluate
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    start(page,'legacy')
    def shot(name):
        page.wait_for_timeout(650)
        page.screenshot(path='node_modules/'+('old' if before else 'new')+name+'.jpg',quality=91)
    def view(x,y,z,h):
        ev("""([x,y,z,h])=>{g.camera.position.set(x,y,z);g.controls.target.set(0,h,0);g.controls.update()}""",[x,y,z,h])
    shot('front')
    result=ev(BENCH,['idle',1800])
    print({k:result[k] for k in ['fps','p95','calls','triangles','geometries','textures']},flush=True)
    for name,coords in [('hall',(5,5,17,5)),('apse',(0,6,13,9)),('aisle',(17,4,3,6)),('back',(0,4,-16,5)),('wide',(9,14,21,0))]:
        view(*coords)
        shot(name)
        if name=='hall' and not before:
            import base64
            from pathlib import Path
            data=page.locator('#chess-canvas').evaluate("""c=>new Promise(resolve=>requestAnimationFrame(()=>{
                const preview=document.createElement('canvas')
                preview.width=560; preview.height=315
                const ctx=preview.getContext('2d')
                ctx.imageSmoothingQuality='high'
                ctx.drawImage(c,0,0,560,315)
                resolve(preview.toDataURL('image/webp',.91).split(',')[1])
            }))""")
            Path('node_modules/legacy-preview.webp').write_bytes(base64.b64decode(data))
    for name,w,h,i in [('angle',1440,900,1),('tablet',820,720,2),('phone',390,844,0),('reverse',1280,720,3)]:
        page.set_viewport_size(dict(width=w,height=h))
        ev('i=>g.setCameraPreset(i)',i)
        page.wait_for_timeout(650)
        shot(name)
        assert ev("g.pieceRigs.size===32 && document.documentElement.scrollWidth<=innerWidth")
    if not before:
        assert ev("!!g.cathedral.clocks && g.cathedral.clocks.root.children.length===2")
        for tier in ('medium','low','high'):
            ev('q=>g.setGraphicsQuality(q)',tier)
            page.wait_for_function('!g.pendingTier')
            view(5,5,17,5)
            shot(tier)
        ev("g.setCameraPreset(0)")
        page.wait_for_timeout(1000)
        ev("""async()=>{for(const u of ['e2e4','d7d5','e4d5'])await g.performMove(u.slice(0,2),u.slice(2))}""")
        assert ev("g.chess.history().length===3 && g.pieceRigs.size===31")
        page.click('#btn-undo')
        assert ev("g.pieceRigs.size===32 && g.chess.history().length===2")
        print('Capture and undo passed')
    assert not errors,errors[:2]
    b.close()
