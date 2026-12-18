"""Exercise capture locks, reaction order, ending and showcase on the production preview."""
from pathlib import Path
import sys
from phase5 import open_game, start, sync_playwright

SYNC = """()=>{
 const cells=g.chess.board().flat().filter(Boolean)
 if(g.isAnimating || g.animator.capturing || !g.piecesGroup.visible ||
   g.piecesGroup.children.length!==cells.length || g.pieceRigs.size!==cells.length)return false
 return cells.every(({square:s,color,type})=>{
    const a=g.pieceRigs.get(s)
    if(!a || a.color!==color || a.type!==type || a.square!==s || !a.root.visible ||
       !a.body.visible || !g.piecesGroup.children.includes(a.root))return false
    const p=a.root.position
    return Math.abs(p.x-(s.charCodeAt(0)-100.5)*1.2)<1e-5 && Math.abs(p.y)<1e-5 &&
       Math.abs(p.z-(4.5-Number(s[1]))*1.2)<1e-5 &&
       (!a.swordR || a.swordR.parent===a.sheathSocketR && a.swordL.parent===a.sheathSocketL)
 })
}"""


def verify(browser, dest):
    page, errors = open_game(browser)
    page.set_default_timeout(45000)
    ev, wait, click = page.evaluate, page.wait_for_function, page.click
    dest.mkdir(exist_ok=True, parents=True)

    def screen(name):
        page.screenshot(path=str(dest / (name+'.jpg')), quality=92)

    def load(fen):
        ev('f=>{g.chess.load(f);g.syncBoardFromChess();g.refreshHighlights()}',fen)

    def check():
        assert ev(SYNC), ev('[g.chess.fen(),g.pieceRigs.size,g.piecesGroup.children.length]')
        assert ev('!g.vfx.combat.activeCount && !g.audio.combatDuckDepth')
        assert not errors,errors

    # Both real selectors from the menu, all twelve actual previews from a live game.
    click('#btn-menu-showcase')
    click('[data-team=b]')
    page.wait_for_timeout(350)
    screen('showcase')
    click('[data-attack=k]')
    wait('g.animator.capturing')
    click('#btn-skip-cinematic')
    wait('g.mainMenuOpen && !g.isAnimating')
    assert ev('!g.controls.enabled')
    start(page,'A')
    ev("g.chess.move('e4');g.chess.move('d5');g.syncBoardFromChess()")
    ev("""()=>{window.positionBefore=g.chess.fen();window.groupBefore=g.piecesGroup.children.slice()
      window.previewSides=[]
      const present=g.presentCapture.bind(g)
      g.presentCapture=(a,...rest)=>{previewSides.push(a.color+a.type);return present(a,...rest)}
    }""")
    for color in 'bw':
        for piece in 'pnbrqk':
            click('#btn-settings')
            click('[data-tab=showcase]')
            click(f'[data-team={color}]')
            assert page.get_attribute(f'[data-team={color}]','aria-pressed')=='true'
            click(f'[data-attack={piece}]')
            wait('g.animator.capturing')
            assert ev('!g.isClockRunning() && !g.piecesGroup.visible')
            wait('!g.isAnimating')
            check()
            assert ev('g.chess.fen()===positionBefore && groupBefore.every((v,i)=>g.piecesGroup.children[i]===v)')
            assert ev('g.controls.enabled && g.isClockRunning()')
    assert ev('previewSides')==[c+p for c in 'bw' for p in 'pnbrqk']
    print('All 12 buttons, menu skip, clock restoration and piece identity passed.')

    # Interleaved input cannot commit an extra move or interrupt a transfer between sockets.
    for delay in [220, 850]:
        ev("""()=>{window.eye=g.camera.position.clone();window.aim=g.controls.target.clone()
          window.anim=g.performMove('e4','d5')
          g.undoMove();g.resetMatch();g.previewAttack('q');g.performMove('d8','d5')
          window.bank=[g.whiteTimeMs,g.blackTimeMs]}""")
        page.wait_for_timeout(delay)
        assert ev('g.animator.capturing && g.whiteTimeMs===bank[0] && g.blackTimeMs===bank[1]')
        page.keyboard.press('Escape')
        ev('anim')
        check()
        assert ev("""g.chess.history().join()==='e4,d5,exd5' && g.capturedBlack.length===1 &&
            g.camera.position.distanceTo(eye)<.001 && g.controls.target.distanceTo(aim)<.001""")
        ev('g.undoMove()')
        check()

    load('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2')
    ev("""()=>{window.marks=[]
        const flash=g.vfx.spawnImpactFlash.bind(g.vfx)
        g.vfx.spawnImpactFlash=(p,...args)=>{marks.push(p.toArray());flash(p,...args)}
        window.anim=g.performMove('e5','d6')}""")
    ev('anim')
    check()
    assert ev("marks.length===1 && Math.abs(marks[0][2]+.6)<1e-5 && g.pieceRigs.get('d6').color==='w'")
    load('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1')
    ev("g.performMove('a7','b8','q')")
    check()
    assert ev("g.chess.inCheck() && g.pieceRigs.get('b8').type==='q'")
    ev('g.undoMove()')
    check()
    ev('g.resetMatch()')
    check()
    print('Early and late skip, rapid input, undo, en passant contact, capture promotion, check and restart passed.')

    # Fast capture from a free orbit. Force a presentation failure after the move
    # is committed and verify that the rebuilt board has exactly one victim gone.
    load('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1')
    # A user orbit interrupts resetMatch's pending preset. Simulate the same
    # OrbitControls start event before setting the exact pose for comparison.
    ev("""()=>{g.controls.dispatchEvent({type:'start'})
        g.camera.position.set(5.2,7.6,-6.7);g.controls.target.set(.14,.31,.07)
        g.controls.update();window.eye=g.camera.position.clone();window.aim=g.controls.target.clone()
        g.animator.speedMultiplier=1.75}""")
    assert ev('!g.camTween?.active')
    ev("g.performMove('e4','d5')")
    check()
    assert ev('g.camera.position.distanceTo(eye)<.001 && g.controls.target.distanceTo(aim)<.001')
    ev("g.undoMove();g.animator.speedMultiplier=1")
    ev("""async ()=>{
        const strokes=g.vfx.combat, original=strokes.flush, log=console.error
        window.recovered=false
        strokes.flush=()=>{throw Error('test-interruption')}
        console.error=(label,error,...args)=>{
          if(label==='Move presentation interrupted' && error.message==='test-interruption')window.recovered=true
          else log(label,error,...args)
        }
        try{await g.performMove('e4','d5')}
        finally{strokes.flush=original;console.error=log}
    }""")
    check()
    assert ev("recovered && g.chess.history().length===1 && g.pieceRigs.get('d5').color==='w'")
    ev('g.resetMatch()')
    print('Fast capture, free camera and forced presentation recovery passed.')

    # Headless Edge may omit visibilitychange on a CDP freeze. Simulate the visibility flag explicitly.
    ev("g.setGraphicsQuality('auto')")
    wait('!g.pendingTier')
    ev("window.quality=g.effectiveQuality;window.anim=g.previewAttack('q');void 0")
    wait('g.animator.capturing')
    ev('g.updateAutoQuality(4,240,999)')
    assert ev("g.effectiveQuality===quality")
    ev("""()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true})
        document.dispatchEvent(new Event('visibilitychange'))}""")
    ev('anim')
    assert ev('!g.isClockRunning() && g.clockOwner===null')
    ev("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}""")
    assert ev('g.isClockRunning()')
    check()
    ev("g.setGraphicsQuality('low')")
    wait('!g.pendingTier')
    ev("""()=>{g.prefs.cinematicCam=false;g.prefs.reducedMotion=true;g.applyGraphicsSettings()
      window.eye=g.camera.position.clone();window.anim=g.previewAttack('b','b')}""")
    page.wait_for_timeout(850)
    status = ev("""[g.animator.capturing,g.camera.position.distanceTo(eye),
        g.vfx.combat.detail,g.vfx.flashPool.some(s=>s.active),g.vfx.shakeIntensity]""")
    assert status[0] and status[1]<.001 and status[2:]==[0,False,0],status
    ev('anim')
    check()
    print('Auto hold, simulated hidden tab recovery and reduced effects passed.')

    # Only legal reply is Kxg8. Interrupt a scheduled AI turn with a showcase cast.
    ev("""()=>{g.prefs.reducedMotion=false;g.prefs.cinematicCam=true;g.applyGraphicsSettings()
        return g.startConfiguredMatch('ai','w',300,0,'B')}""")
    wait('!g.appEl.inert && g.matchStarted')
    load('6Rk/8/5KB1/8/8/8/P7/8 b - - 0 1')
    ev("g.scheduleAIMove();g.previewAttack('q')")
    wait('g.chess.history().length===1 && !g.isAnimating')
    assert ev("g.chess.history()[0]==='Kxg8' && g.engine.getStatus()==='ready'")
    check()
    print('AI capture after preview passed.')

    start(page,'C')
    ev("""()=>{g.prefs.endingCinematic='full'
        for(const m of ['f3','e5','g4'])g.chess.move(m)
        g.syncBoardFromChess();window.king=g.pieceRigs.get('e1')
        window.anim=g.performMove('d8','h4')}""")
    wait('g.isEndingCinematic && king.kingSword.parent===king.root')
    page.keyboard.press('Escape')
    ev('anim')
    wait('!g.isEndingCinematic && g.matchEnded')
    assert ev("king.animState==='defeat' && king.torso.rotation.x < -1 && g.chess.isCheckmate()")
    check()
    start(page,'B')
    ev("g.prefs.endingCinematic='off';g.whiteTimeMs=1;g.clockOwner='w';g.updateMatchClock()")
    wait('g.clockExpired && g.matchEnded')
    assert ev('g.chess.history().length===0')
    print('Skipped disarm, new match, timeout passed.')

    start(page,'A')
    page.set_viewport_size(dict(width=390,height=844))
    page.wait_for_timeout(800)
    ev("g.openSettingsTab('showcase')")
    page.wait_for_timeout(400)
    assert ev("document.documentElement.scrollWidth<=innerWidth")
    screen('showcase-phone')
    click('[data-team=b]')
    click('[data-attack=k]')
    wait('g.animator.capturing')
    page.wait_for_timeout(730)
    screen('king-phone')
    wait('!g.isAnimating')
    check()
    print('Portrait showcase passed.')


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        try:
            verify(browser,Path(sys.argv[1] if len(sys.argv)>1 else 'phase-5b/review'))
        finally:
            browser.close()
