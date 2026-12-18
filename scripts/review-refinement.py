"""Exercise production controls and capture review stills on port 4185."""
from pathlib import Path
from base64 import b64decode
import runpy
import json
import sys
from phase5 import open_game, start, sync_playwright
from phase5b import BENCH, FIXTURE

dest = Path('phase-5b/refinement/review')
dest.mkdir(parents=True, exist_ok=True)


def camera(page):
    ev = page.evaluate
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    for hall in 'AC':
        start(page, hall)
        ev("window.roofs=g.cathedral.group.children[0].children.filter(p=>p.name==='Groin vault')")
        assert ev("roofs.length>0 && roofs.every(p=>!p.visible)")
        page.mouse.move(198, 270)
        page.mouse.down()
        page.mouse.move(198, 433, steps=14)
        page.mouse.up()
        page.wait_for_timeout(1700)
        print(hall, ev('[g.camera.position.toArray(),g.controls.target.toArray(),g.camera.fov]'))
        assert ev("g.camera.position.y>0 && g.controls.target.y>g.camera.position.y+4 && roofs.every(p=>p.visible)")
        page.screenshot(path=str(dest/f'{hall}-drag.jpg'),quality=92)
        print(hall,ev(BENCH,['idle',1300]))
        for name, yaw, pitch, distance in [('nave',0,2.17,32),('aisle',1.5708,2.2,32),('high',.32,2.42,16)]:
            ev("""([theta,phi,r])=>{
              g.camera.position.setFromSphericalCoords(r,phi,theta).add(g.controls.target)
              g.controls.update()
            }""",[yaw,pitch,distance])
            page.wait_for_timeout(400)
            assert ev("g.camera.position.y>.7 && roofs.every(p=>p.visible)")
            page.screenshot(path=str(dest/f'{hall}-{name}.jpg'),quality=92)
        ev('g.setCameraPreset(0)')
        page.wait_for_timeout(950)
        assert ev('g.controls.target.y<.401 && roofs.every(p=>!p.visible)')
    for w,h in [(1440,900),(820,720),(390,844)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(900)
        assert ev('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=str(dest/f'board-{w}.jpg'), quality=90)
        ev("g.camera.position.setFromSphericalCoords(21,2.24,0).add(g.controls.target);g.controls.update()")
        page.wait_for_timeout(500)
        assert ev('roofs.every(p=>p.visible)')
        page.screenshot(path=str(dest/f'vault-{w}.jpg'), quality=90)


def spells(page):
    ev = page.evaluate
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    start(page, 'B')
    ev("""()=>{
      window.events=[]
      g.animator.attackEvents.subscribe(e=>events.push(e))
      const strokes=g.vfx.combat, flush=strokes.flush.bind(strokes)
      window.peak=0
      strokes.flush=()=>{peak=Math.max(peak,strokes.count);flush()}
    }""")
    record = runpy.run_path(str(Path(__file__).with_name('record-phase5b.py')))['RECORD']
    (dest/'spells.webm').write_bytes(b64decode(ev(record,['kw','qw','bw','kb','qb','bb'])))
    assert ev("events.filter(e=>e.phase==='recovered').length===6 && peak<1024")
    print('Peak batch', ev('peak'))
    # Step only the test page's animation clock for exact frames of short casts.
    ev("""()=>{
      const run=g.animator.runTimed.bind(g.animator)
      g.animator.runTimed=async (seconds,frame,...args)=>{
        if(!g.animator.capturing)return run(seconds,frame,...args)
        let t=0
        while(t<seconds){
          const next=Math.min(t+1/60,seconds,window.stopAt)
          frame(next/seconds,next-t)
          t=next
          if(t===window.stopAt)await new Promise(r=>window.resume=r)
        }
      }
    }""")
    for hall,kind,marks in [('B','q',[.54,.988,1.31]),('C','b',[.75,1.065]),('A','k',[.645,.88,1.072])]:
        if hall!='B':
            start(page,hall)
        for side in 'wb':
            ev("""([piece,side,t])=>{
              g.camera.position.set(-5,8,side==='w'?10:-10)
              g.controls.target.set(0,.4,0);g.controls.update()
              window.stopAt=t;window.events=[];window.resume=null
              window.anim=g.previewAttack(piece,side)
            }""",[kind,side,marks[0]])
            for i,mark in enumerate(marks):
                page.wait_for_function('!!window.resume')
                page.wait_for_timeout(100)
                page.screenshot(path=str(dest/f'{kind}{side}-{i}.jpg'),quality=94)
                ev('t=>{window.stopAt=t;const go=window.resume;window.resume=null;go()}',(marks+[4])[i+1])
            ev('anim')
            assert ev("events.at(-1).phase==='recovered' && events.filter(e=>e.phase==='impact').length===1")
    for move in ['b3c4','b3f7']:
        ev(FIXTURE,['q',move])
        ev("""m=>{window.events=[];window.stopAt=4;window.anim=g.performMove(m.slice(0,2),m.slice(2))}""", move)
        ev('anim')
        actual = ev("events.find(e=>e.phase==='impact').timeMs")
        expected = 960
        expected += 34*(1.2*2**.5*(1 if move=='b3c4' else 4)-1.2)
        assert abs(actual-expected)<.001 and ev('events.every(e=>e.impactMs===events.find(x=>x.phase==="impact").timeMs)')
        print(move,actual)


def orbit(page):
    ev = page.evaluate
    page.set_viewport_size(dict(width=390,height=844))
    session = page.context.new_cdp_session(page)
    session.send('Emulation.setTouchEmulationEnabled',{'enabled':True})
    for hall in 'AC':
        start(page,hall)
        for y in range(190,401,10):
            session.send('Input.dispatchTouchEvent',dict(
                type='touchStart' if y==190 else 'touchMove',touchPoints=[dict(x=88,y=y)]))
        session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
        page.wait_for_timeout(1600)
        assert ev("g.controls.getPolarAngle()>2 && !g.isDraggingPiece && !g.chess.history().length")
        page.screenshot(path=str(dest/f'{hall}-touch.jpg'),quality=92)
        ev('g.setCameraPreset(0)')
        page.wait_for_function('!g.camTween?.active')
        page.wait_for_timeout(200)
        assert ev('Math.abs(g.controls.target.y-.4)<.001'), ev('[g.controls.target.toArray(),g.camera.position.toArray(),g.orbitLift]')
        ev("""async ()=>{
          const roofs=g.cathedral.group.children[0].children.filter(p=>p.name==='Groin vault')
          for(const r of [3.2,12,22,g.controls.maxDistance]) {
            for(let i=0;i<24;i++){
              g.camera.position.setFromSphericalCoords(r,1.59+.83*(i%4)/3,i*Math.PI/12).add(g.controls.target)
              g.controls.update()
              await new Promise(requestAnimationFrame)
              const p=g.camera.position
              if(p.y<.77 || !roofs.every(o=>o.visible) || Math.abs(p.x)>(g.cathedral.id==='A'?42:38.3) ||
                 Math.abs(p.z)>47 || !Number.isFinite(p.length()))throw Error('unsafe orbit '+p.toArray())
            }
          }
        }""")
        ev("g.setCameraPreset(3)")
        page.wait_for_function('!g.camTween?.active')
        assert ev('g.camera.position.z<0 && !g.orbitLift')
        print(hall,'touch, near/far sweeps and Black preset passed')
    start(page,'B')
    assert ev('g.controls.maxDistance===49 && g.controls.maxPolarAngle===1.29')


def repeat(page):
    rows = []
    for quality in ['low','medium','high']:
        page.evaluate('tier=>g.setGraphicsQuality(tier)',quality)
        page.wait_for_function('!g.pendingTier')
        for _ in range(3):
            start(page,'B')
            if quality == 'low':
                sample = page.evaluate(BENCH,['e2e4',0])
                assert page.evaluate('g.chess.history().join()==="e4"')
            else:
                page.evaluate(FIXTURE,['b','b3e6'])
                page.wait_for_timeout(500)
                sample = page.evaluate(BENCH,['b3e6',0])
                assert page.evaluate("g.pieceRigs.get('e6').type==='b'")
            rows.append(dict(action='move' if quality=='low' else 'b',hall='B',**sample))
            print(quality,sample['fps'],sample['max'],sample['release'])
    (dest.parent/'final'/'repeats.json').write_text(json.dumps(rows,indent=2)+'\n')


if __name__=='__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        page, errors = open_game(browser)
        if 'spells' in sys.argv:
            spells(page)
        elif 'orbit' in sys.argv:
            orbit(page)
        elif 'repeat' in sys.argv:
            repeat(page)
        else:
            camera(page)
        assert not errors, errors
        browser.close()
