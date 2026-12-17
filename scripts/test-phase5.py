"""Browser smoke tests for the production preview used by phase5.py."""
from phase5 import open_game, start, wide, sync_playwright


def verify(browser):
    page, errors = open_game(browser)
    page.set_default_timeout(15000)
    ev, wait, click = page.evaluate, page.wait_for_function, page.click
    ev("g.setGraphicsQuality('high')")
    wait('!g.pendingTier')
    start(page, 'A')
    assert page.is_hidden('#perf-overlay')

    def square(name):
        return ev("""s=>{
          for(const y of (g.chess.get(s)?[.8,1,.5,.15]:[.06])){
            const p=g.camera.position.clone().set((s.charCodeAt(0)-100.5)*1.2,y,(4.5-Number(s[1]))*1.2)
            p.project(g.camera)
            const clientX=Math.round((p.x+1)*innerWidth/2),clientY=Math.round((1-p.y)*innerHeight/2)
            if(g.pickSquare({clientX,clientY})===s)return [clientX,clientY]
          }
          throw Error('could not pick '+s)
        }""", name)

    def drag(src, dest):
        eye = ev('g.camera.position.toArray()')
        page.mouse.move(*square(src))
        page.mouse.down()
        page.mouse.move(*square(dest), steps=9)
        assert ev('g.isDraggingPiece && !g.controls.enabled')
        assert ev('[g.dragOriginSquare,g.dragHoverSquare]') == [src,dest]
        page.mouse.up()
        wait('!g.isAnimating && g.controls.enabled')
        assert max(abs(a-b) for a,b in zip(eye, ev('g.camera.position.toArray()'))) < .01

    drag('e2', 'e5')
    assert ev('g.chess.history().length===0')
    drag('e2', 'e4')
    assert ev('g.chess.history().join()==="e4"')
    for s in ('d7','d5'):
        page.mouse.click(*square(s))
    wait('g.chess.history().length===2 && !g.isAnimating')
    for s in ('e4','d5'):
        page.mouse.click(*square(s))
    wait('g.isAnimating && g.appEl.dataset.cinematicHud==="true"')
    wait('!g.isAnimating && g.pieceRigs.size===31 && g.appEl.dataset.cinematicHud!=="true"')
    click('#btn-undo')
    assert ev('g.pieceRigs.size===32 && g.chess.history().length===2')
    for _ in range(2):
        click('#btn-toggle-history')
    for i in (1,2,3,0):
        click('#btn-camera')
        wait('!g.camTween?.active')
        assert ev('g.cameraPresetIndex') == i
    for _ in range(2):
        click('#btn-fullscreen')
        page.wait_for_timeout(750)
    click('#btn-settings')
    click('[data-tab=graphics]')
    for q in ['low','medium','high','auto']:
        click(f'[data-quality={q}]')
        wait('!g.pendingTier && g.cathedral.tier===g.effectiveQuality')
        assert ev('g.prefs.quality') == q
    for control, values in [('shadow',['off','low','medium','high']),('particles',['high','medium','low']),('res',['1','0.65','0.85'])]:
        for value in values:
            click(f'[data-{control}="{value}"]')
    page.locator('#slider-bloom-mount [role=slider]').press('ArrowRight')
    assert ev('g.prefs.autoOverrides.length===4')
    for _ in range(2):
        click('#toggle-perf-overlay')
    assert page.is_hidden('#perf-overlay')
    click('[data-quality=high]')
    wait('!g.pendingTier')
    click('[data-tab=audio]')
    for _ in range(2):
        click('#toggle-mute-audio')
    for control in ['master','music','sfx','ambient']:
        slider=page.locator(f'#slider-{control}-mount [role=slider]')
        slider.press('ArrowRight')
        slider.press('ArrowLeft')
    click('[data-tab=camera]')
    for control in ['cinematic-hud','board-hints','reduced-motion']:
        for _ in range(2):
            click('#toggle-'+control)
    for style in ['action','cinematic']:
        click(f'[data-style={style}]')
    click('[data-tab=showcase]')
    click('[data-attack=q]')
    wait('g.isAnimating')
    wait('!g.isAnimating && g.piecesGroup.visible')
    assert ev('g.chess.history().length===2')
    for hall in 'BCA':
        start(page,hall)
        wide(page)
        page.mouse.click(*square('b1'))
        wait('g.selectedSquare==="b1" && g.legalMovesForSelected.length===2')

    # Fixtures in the automated page exercise the real controller, including
    # the special-move animation paths. Reload the starting match before AI.
    start(page, 'C')
    ev('g.prefs.reducedMotion=true')
    for fen, move, expected in [
        ('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1', {'f1':'r','g1':'k','h1':None}),
        ('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'e5d6', {'d6':'p','d5':None}),
        ('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q', {'a8':'q','a7':None}),
    ]:
        ev("""async ([fen,move])=>{
          g.chess.load(fen)
          g.syncBoardFromChess()
          await g.performMove(move.slice(0,2),move.slice(2,4),move[4])
        }""",[fen,move])
        for sq, piece in expected.items():
            assert ev('s=>g.pieceRigs.get(s)?.type??null',sq) == piece
            assert ev('s=>g.chess.get(s)?.type??null',sq) == piece
    start(page, 'B')
    ev("""async ()=>{for(const m of ['f2f3','e7e5','g2g4','d8h4'])
          await g.performMove(m.slice(0,2),m.slice(2))}""")
    wait('g.chess.isCheckmate() && g.matchEnded && !g.isEndingCinematic')
    ev("g.prefs.reducedMotion=false;g.startConfiguredMatch('ai','w',300,0,'A')")
    wait('g.matchStarted && !g.appEl.inert && !g.camTween?.active')
    ev("g.performMove('e2','e4')")
    wait('g.chess.history().length===2 && !g.isAnimating')
    assert ev('g.engine.getStatus()') == 'ready'
    print('Castling, en passant, promotion, checkmate and AI response passed.')
    ev("""()=>{window.lose=g.renderer.getContext().getExtension('WEBGL_lose_context')
        lose.loseContext()}""")
    wait('g.contextLost')
    page.wait_for_timeout(400)
    ev('lose.restoreContext()')
    wait('!g.contextLost && g.renderer.info.render.calls>0')
    page.wait_for_timeout(700)
    assert not errors,errors
    print('Moves, capture, undo, settings, showcase, zoom picking and context restoration passed.')


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        try:
            verify(browser)
        finally:
            browser.close()
