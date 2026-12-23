"""Run against npm run preview -- --port 4185. Uses the existing isolated Edge harness."""
from phase5 import open_game, start, sync_playwright
from phase5b import BENCH, FIXTURE


def verify(browser):
    page, errors = open_game(browser)
    ev, wait, click = page.evaluate, page.wait_for_function, page.click
    assert ev("g.prefs.visualStyle==='classic' && !g.finish && !g.portraits")
    click('#btn-menu-settings')
    click('[data-tab=graphics]')
    click('[data-look=manhwa]')
    assert page.get_attribute('[data-look=manhwa]', 'aria-pressed') == 'true'
    page.reload()
    wait('window.g && g.assetsReady && !g.appEl.inert && !!g.finish')
    click('#btn-menu-showcase')
    click('[data-team=b]')
    click('[data-attack=n]')
    wait('g.charge?.opened && performance.now()-g.charge.opened > 150')
    assert ev("!!g.portraits.get('b','n') && !!g.portraits.get('w','p')")
    wait('g.charge?.opened && performance.now()-g.charge.opened > 1150')
    assert ev("g.charge.introducing && g.charge.time===0")
    page.keyboard.press('Escape')
    wait('!g.isAnimating && g.mainMenuOpen')
    assert page.locator('.knight-ink').count() == 0
    ev("g.setGraphicsQuality('medium')")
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

    for dest in ['c4', 'c3']:
        page.mouse.move(*square('b1'))
        page.mouse.down()
        page.mouse.move(*square(dest), steps=8)
        assert ev('g.isDraggingPiece && !g.controls.enabled')
        page.mouse.up()
        wait('!g.isAnimating && g.controls.enabled')
        assert ev('g.chess.history()') == ([] if dest == 'c4' else ['Nc3'])
    for sq in ['d7', 'd5']:
        page.mouse.click(*square(sq))
    wait('g.chess.history().length===2 && !g.isAnimating')
    click('#btn-lock')
    eye = '[...g.camera.position.toArray(),...g.camera.quaternion.toArray(),...g.controls.target.toArray(),g.camera.fov]'
    before = ev(eye)
    for sq in ['c3', 'd5']:
        page.mouse.click(*square(sq))
    wait('g.charge && g.charge.time>.3')
    assert ev(eye) == before and page.is_visible('.knight-ink')
    wait('!g.isAnimating')
    assert ev(eye) == before
    assert ev("g.viewLocked && !g.controls.enabled && !g.charge && g.capturedBlack.join()==='p'")
    assert ev("g.chess.history().join()==='Nc3,d5,Nxd5' && g.pieceRigs.size===31")
    click('#btn-lock')
    click('#btn-undo')
    assert ev('g.controls.enabled && g.pieceRigs.size===32 && g.isClockRunning()')
    print('Style persistence, skip, drag, capture, camera lock, HUD and undo passed.', flush=True)

    for tier in ['medium', 'high', 'low']:
        ev('q=>g.setGraphicsQuality(q)', tier)
        wait('!g.pendingTier')
        for look in ['classic', 'manhwa']:
            click('#btn-settings')
            click('[data-tab=graphics]')
            click(f'[data-look={look}]')
            click('#btn-close-settings')
            assert ev('!!g.finish') == (look == 'manhwa')
            ev(FIXTURE, ['n', 'c3d5'])
            page.wait_for_timeout(900)
            idle = ev(BENCH, ['idle', 3000])
            pose = ev(eye)
            hit = ev(BENCH, ['c3d5', 0])
            assert max(abs(a-b) for a, b in zip(pose, ev(eye))) < .0001
            assert ev("!g.charge && !g.isAnimating && g.chess.history().join()==='Nxd5'")
            assert page.locator('.knight-ink').count() == 0
            for mode, row in [('idle', idle), ('capture', hit)]:
                print(tier, look, mode, row['width'], row['height'], 'FPS %.2f avg %.2f ms p95 %.2f ms' %
                      (row['fps'], 1000/row['fps'], row['p95']), 'calls', row['calls'], flush=True)
            assert not errors, errors
    ev("g.setGraphicsQuality('medium')")
    wait('!g.pendingTier')
    ev("g.prefs.reducedMotion=true; g.applyGraphicsSettings()")
    before = ev(eye)
    ev("g.previewAttack('n')")
    assert ev(eye) == before
    ev("g.prefs.reducedMotion=false;g.applyGraphicsSettings()")
    for piece in 'prnbqk':
        ev("p=>g.previewAttack(p)", piece)
    memory = ev('g.renderer.info.memory')
    for _ in range(3):
        ev("g.previewAttack('n')")
    assert ev('g.renderer.info.memory') == memory
    assert not errors, errors
    print('Reduced motion and six showcases passed. Stable renderer memory', memory)


if __name__ == '__main__':
    with sync_playwright() as p:
        verify(p.chromium.launch(channel='msedge', headless=True))
