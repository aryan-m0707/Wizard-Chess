"""Matched production workloads for the final Phase 5B pass. Use port 4185."""
import json
import runpy
from base64 import b64decode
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


def boundaries(page, dest):
    ev=page.evaluate
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    repeats=[]
    for i in range(3):
        start(page,'C')
        ev(FIXTURE,['b',ATTACKS['b']])
        page.wait_for_timeout(500)
        sample=ev(BENCH,[ATTACKS['b'],0])
        assert ev("g.pieceRigs.get('e6')?.type==='b' && !g.isAnimating")
        repeats.append(dict(hall='C',action='b',**sample))
        print('C High repeat',i,sample['fps'],sample['max'],sample['release'],flush=True)
    (ROOT/'repeats.json').write_text(json.dumps(repeats,indent=2)+'\n')
    for hall in ['C','legacy','A']:
        start(page,hall)
        ev("""async ()=> {
          for(let i=0;i<36;i++){
            g.camera.position.setFromSphericalCoords(g.controls.maxDistance,.72,Math.PI*i/18).add(g.controls.target)
            g.controls.update()
            await new Promise(requestAnimationFrame)
            const p=g.camera.position
            if(Math.abs(p.x)>(g.cathedral.id==='legacy'?24:20.5) && p.y>18.51)
              throw Error('above aisle '+p.toArray())
          }
        }""")
        for i in [2,1,3,0]:
            ev('i=>g.setCameraPreset(i)',i)
            page.wait_for_function('!g.camTween?.active')
            assert ev('Math.abs(g.controls.target.y)<=.41 && !g.orbitLift')
    # Orbit past the first Royal nave pillar. The draw buffer must still
    # contain this column when the projected board passes behind it.
    ev("""()=>{window.pillar=()=>{
       let count=0
       g.cathedral.group.traverse(m=>{
         if(!m.isInstancedMesh)return
         const a=m.instanceMatrix.array
         for(let i=0;i<m.count*16;i+=16){
           if(Math.abs(a[i+12]-21.84)<.05 && Math.abs(a[i+14]-7.396)<.05)count++
         }
       })
       return count
    }}""")
    for i,offset in enumerate([-.2,-.12,-.065,0,.065,.12,.2]):
        ev("""offset=>{
          const yaw=Math.atan2(21.84,7.396)+offset
          g.camera.position.set(30*Math.sin(yaw),6.4,30*Math.cos(yaw))
          g.controls.update()
        }""",offset)
        page.wait_for_timeout(400)
        assert ev("pillar()>0")
        page.screenshot(path=str(dest/f'column-{i}.jpg'),quality=91)
    assert not errors,errors[:1]
    print('High orbit, four presets and retained column passed.',flush=True)
    # Simulate invalid binary responses, without a failed HTTP request.
    for asset in ['vault_bay','pier_compound','cathedral_bay','cathedral_floor']:
        page.route('**/environment/'+asset+'.glb',lambda r:r.fulfill(status=200,body=b'broken'))
    start(page,'legacy')
    assert ev("""()=>{
      let ok=false
      g.cathedral.group.traverse(m=>{if(m.isInstancedMesh&&m.geometry.type==='CylinderGeometry'&&m.count===16)ok=true})
      return ok && g.pieceRigs.size===32
    }""")
    ev("g.performMove('e2','e4')")
    assert ev("g.chess.history().join()==='e4'")
    print('Legacy fallback move passed.',flush=True)
    page.set_viewport_size(dict(width=390,height=844))
    start(page,'B')
    session=page.context.new_cdp_session(page)
    session.send('Emulation.setTouchEmulationEnabled',{'enabled':True})
    for i in range(17):
        session.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',
            touchPoints=[dict(x=70,y=200+12*i)]))
    session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
    page.wait_for_timeout(1600)
    assert ev('g.controls.getPolarAngle()>1.85 && !g.chess.history().length')
    page.screenshot(path=str(dest/'B-touch.jpg'),quality=92)


def spells(page,dest):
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
    (dest/'spells.webm').write_bytes(b64decode(ev(record,['bw','bb','qw','qb'])))
    assert ev("events.filter(e=>e.phase==='recovered').length===4 && peak<1024")
    print('Peak batch', ev('peak'),flush=True)
    (dest/'events.json').write_text(json.dumps(ev('events'),indent=2)+'\n')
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
    for hall,kind,marks in [('B','q',[.53,.79,1.038,1.18]),('C','b',[.58,.875,.954])]:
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
    for kind in 'bq':
        for move in ['b3c4','b3f7']:
            ev(FIXTURE,[kind,move])
            impact=1090 if kind=='q' else 820+12*1.2*2**.5*(1 if move=='b3c4' else 4)
            ev("""([m,stop])=>{
              window.events=[];window.stopAt=stop;window.resume=null
              window.anim=g.performMove(m.slice(0,2),m.slice(2))
            }""", [move,impact/1000+.04])
            page.wait_for_function('!!window.resume')
            page.wait_for_timeout(120)
            page.screenshot(path=str(dest/f'{kind}-{move}.jpg'),quality=94)
            ev('window.stopAt=4;window.resume()')
            ev('anim')
            actual=ev("events.find(e=>e.phase==='impact').timeMs")
            assert abs(actual-impact)<.001 and ev('events.every(e=>e.impactMs===events.find(x=>x.phase==="impact").timeMs)')
            assert ev("s=>g.pieceRigs.get(s)?.color==='w'",move[2:])
            print(kind,move,actual,flush=True)
    assert ev('peak<1024')


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge',headless=True)
        # Optional historical Vite bundle, loaded only on the isolated test page.
        bundle = Path(sys.argv[2]) if len(sys.argv) > 2 else None
        page, errors = open_game(browser,bundle)
        if sys.argv[1] in ['views','touch']:
            views(page,ROOT/'review',sys.argv[1]=='touch')
        elif sys.argv[1]=='bounds':
            boundaries(page,ROOT/'review')
        elif sys.argv[1]=='spells':
            spells(page,ROOT/'review')
        else:
            measure(page,ROOT/sys.argv[1])
        assert not errors,errors
        browser.close()
