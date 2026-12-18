"""Live production captures. No image assets or browser instrumentation shipped in the game."""
from pathlib import Path
from base64 import b64decode
from phase5 import open_game, start, sync_playwright
from phase5b import FIXTURE, ATTACKS

RECORD = """async lineup=>{
 const stream=g.canvas.captureStream(30)
 const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:5000000})
 const chunks=[]
 const output=new Promise((resolve,reject)=>{
   recorder.ondataavailable=e=>chunks.push(e.data)
   recorder.onerror=reject
   recorder.onstop=()=>{
     const reader=new FileReader()
     reader.onload=()=>resolve(reader.result.split(',')[1])
     reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}))
   }
 })
 const pause=ms=>new Promise(r=>setTimeout(r,ms))
 recorder.start()
 await pause(200)
 if(lineup){
    for(const [type,team] of lineup){
      await g.previewAttack(type,team)
      await pause(180)
    }
 }else{
    await g.performMove('d8','h4')
    while(!g.matchEnded || g.isEndingCinematic)await pause(50)
 }
 recorder.stop()
 stream.getTracks().forEach(t=>t.stop())
 return await output
}"""


def record(browser, dest):
    page,errors=open_game(browser)
    ev=page.evaluate
    dest.mkdir(exist_ok=True,parents=True)
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    start(page,'B')
    lineup=['pw','nb','rw','bb','qw','kb']
    (dest/'showcase.webm').write_bytes(b64decode(ev(RECORD,lineup)))
    assert ev('!g.isAnimating && g.pieceRigs.size===32')
    print('Showcase recorded.')
    # The screenshot pass alone uses slow playback to catch the contact frame.
    ev("""()=>{const run=g.animator.runTimed.bind(g.animator)
       g.animator.runTimed=(seconds,onFrame,...rest)=>run(seconds,(f,dt)=>{
           window.time=f*seconds;onFrame(f,dt)
       },...rest)}""")
    for hall,pairs in [('B',['qw','nb']),('C',['bb','kw']),('A',['rw','pb'])]:
        if hall!='B':
            start(page,hall)
        ev("""()=>{g.camera.position.set(-6,8,9);g.controls.target.set(0,.5,0);g.controls.update()}""")
        page.wait_for_timeout(400)
        for kind,team in pairs:
            ev("""([type,team])=>{window.time=0;g.animator.speedMultiplier=.32
                window.anim=g.previewAttack(type,team)}""",[kind,team])
            mark=dict(p=.615,n=.627,q=.91,k=.79,b=.935,r=.92)[kind]
            page.wait_for_function('t=>window.time>=t',arg=mark)
            page.screenshot(path=str(dest/(kind+'.jpg')),quality=94)
            ev('anim')
            assert not errors,errors
        ev('g.animator.speedMultiplier=1')
    ev(FIXTURE,['q',ATTACKS['q']])
    ev("window.time=0;g.animator.speedMultiplier=.32;window.anim=g.performMove('b3','f7');void 0")
    page.wait_for_function('window.time>=.92')
    page.screenshot(path=str(dest/'match.jpg'),quality=94)
    ev('anim')
    ev('g.animator.speedMultiplier=1')
    start(page,'C')
    ev("g.prefs.endingCinematic='full';for(const m of ['f3','e5','g4'])g.chess.move(m);g.syncBoardFromChess()")
    (dest/'checkmate.webm').write_bytes(b64decode(ev(RECORD,None)))
    print('Checkmate recorded.')
    assert not errors,errors


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        try:
            record(browser,Path('phase-5b/review'))
        finally:
            browser.close()
