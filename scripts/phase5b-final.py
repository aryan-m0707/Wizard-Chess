"""Matched production workloads for the final Phase 5B pass. Use port 4185."""
import json
from pathlib import Path
import sys
from phase5 import SAMPLE, open_game, start, sync_playwright
from phase5b import BENCH, FIXTURE, ATTACKS

ROOT = Path("phase-5b/final-pass")
HALLS = ['A', 'B', 'C', 'legacy']


def measure(page, folder):
    rows = []
    ev = page.evaluate
    folder.mkdir(exist_ok=True, parents=True)

    def log(action, sample):
        rows.append(dict(hall=hall, action=action, **{
            k: round(v, 2) if isinstance(v, float) else v for k, v in sample.items()}))
        (folder / 'results.json').write_text(json.dumps(rows, indent=2)+'\n')

    for tier in ['high', 'medium', 'low']:
        ev('q=>g.setGraphicsQuality(q)', tier)
        page.wait_for_function('!g.pendingTier')
        for hall in HALLS:
            start(page, hall)
            if tier == 'high':
                log('idle', ev(BENCH, ['idle', 1600]))
                page.screenshot(path=str(folder / (hall+'-board.jpg')), quality=90)
                ev('g.camera.position.setFromSphericalCoords(20,1.19,0).add(g.controls.target)')
                page.wait_for_timeout(400)
                log('orbit', ev(SAMPLE.replace('g.controls.maxDistance,1.21','20,1.19'), ['orbit', 3500]))
                ev('g.setCameraPreset(0)')
                page.wait_for_timeout(910)
            for piece in 'bq':
                ev(FIXTURE, [piece, ATTACKS[piece]])
                page.wait_for_timeout(500)
                log(piece, ev(BENCH, [ATTACKS[piece],0]))
                assert ev("s=>g.pieceRigs.get(s)?.color==='w'",ATTACKS[piece][2:])
                page.wait_for_timeout(500)
            print(hall, tier, [r['fps'] for r in rows[-(4 if tier=='high' else 2):]], flush=True)
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    hall = 'B'
    start(page, hall)
    for _ in range(3):
        for piece in 'bq':
            log('preview-'+piece,ev(BENCH,[piece,0]))
            assert ev('g.pieceRigs.size===32 && !g.vfx.combat.activeCount')
            page.wait_for_timeout(450)


def views(page, folder, touch=False):
    folder.mkdir(exist_ok=True,parents=True)
    ev=page.evaluate
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    if touch:
        page.set_viewport_size(dict(width=390,height=844))
        session=page.context.new_cdp_session(page)
        session.send('Emulation.setTouchEmulationEnabled',{'enabled':True})

    def drag(startY,endY):
        if touch:
            for i in range(17):
                session.send('Input.dispatchTouchEvent',dict(type='touchStart' if not i else 'touchMove',
                    touchPoints=[dict(x=70,y=startY+(endY-startY)*i/16)]))
            session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
        else:
            page.mouse.move(155,startY)
            page.mouse.down()
            page.mouse.move(155,endY,steps=16)
            page.mouse.up()
        page.wait_for_timeout(1600)

    for hall in HALLS:
        start(page,hall)
        ev("""()=>{
          window.fixed=[]
          g.cathedral.group.traverse(m=>{
            if(m.isInstancedMesh && !m.material.transparent && m.name!=='Armillary')
              fixed.push(m)
          })
          window.checkFixed=()=>fixed.every(m=>{
            if(!m.visible)return false
            const a=m.instanceMatrix.array
            for(let i=0;i<m.count*16;i+=16) {
              if(!Number.isFinite(a[i+12]+a[i+13]+a[i+14]))return false
            }
            return true
          })
        }""")
        y=ev('g.camera.position.y')
        drag(200,390 if touch else 360)
        assert ev('g.controls.getPolarAngle()>1.85 && g.controls.target.y>g.camera.position.y && !g.isDraggingPiece && !g.chess.history().length')
        assert ev('g.camera.position.y')<y
        page.screenshot(path=str(folder/(hall+('-touch' if touch else '-roof')+'.jpg')),quality=92)
        if touch:
            radius=ev('g.controls.getDistance()')
            for i in range(10):
                session.send('Input.dispatchTouchEvent',dict(type='touchStart' if not i else 'touchMove',
                    touchPoints=[dict(x=110-i*4,y=345,id=0),dict(x=280+i*4,y=345,id=1)]))
            session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
            assert ev('g.controls.getDistance()')<radius
        drag(355,190 if touch else 210)
        assert ev('g.camera.position.y>4 && g.controls.getPolarAngle()<1.4 && checkFixed()')
        if not touch:
            for label,yaw,r,phi in [('aisle',1.57,20,2.25),('vault',.18,16,2.39),('wide',.93,ev('g.controls.maxDistance'),1.21)]:
                ev("""([a,r,p])=>{g.camera.position.setFromSphericalCoords(r,p,a).add(g.controls.target);g.controls.update()}""",[yaw,r,phi])
                page.wait_for_timeout(400)
                page.screenshot(path=str(folder/(hall+'-'+label+'.jpg')),quality=92)
            ev("""async ()=>{
              for(const r of [3.2,16, g.controls.maxDistance]){
                for(let i=0;i<48;i++){
                  const phi=i%2 ? 1.19 : 2.29
                  g.camera.position.setFromSphericalCoords(r,phi,i*Math.PI/24).add(g.controls.target)
                  g.controls.update()
                  await new Promise(requestAnimationFrame)
                  const p=g.camera.position, limit={A:42.4,B:50,C:38.34,legacy:30.5}[g.cathedral.id]
                  if(!checkFixed() || p.y<.7 || Math.max(Math.abs(p.x),Math.abs(p.z))>limit)
                    throw Error('orbit '+[p.toArray(),checkFixed()])
                }
              }
            }""")
        ev('g.setCameraPreset(3)')
        page.wait_for_function('!g.camTween?.active')
        assert ev('g.camera.position.z<0 && !g.orbitLift && g.pieceRigs.size===32')
        assert not errors,errors
        print(hall,'touch' if touch else 'mouse','passed',flush=True)


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge',headless=True)
        page, errors = open_game(browser)
        if sys.argv[1] in ['views','touch']:
            views(page,ROOT/'review',sys.argv[1]=='touch')
        else:
            measure(page,ROOT/sys.argv[1])
        assert not errors,errors
        browser.close()
