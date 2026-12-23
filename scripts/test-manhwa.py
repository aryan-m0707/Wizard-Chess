"""Use the production preview on 4185. For --rooms also run npm run rooms."""
import sys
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

    for fen, source, dest, side, width, height in [
        ('4k3/8/8/8/8/8/8/R6K w - - 0 1','a1','e1','b',390,844),
        ('r6k/8/8/8/8/8/8/4K3 b - - 0 1','a8','e8','w',1440,900),
    ]:
        page.set_viewport_size(dict(width=width, height=height))
        ev("""([fen,a,b])=>{
            g.chess.load(fen)
            g.syncBoardFromChess()
            return g.performMove(a,b)
        }""", [fen,source,dest])
        wait("g.inkMotion.warning && !!g.portraits.get(g.chess.turn(),'k',true)")
        assert ev("g.inkMotion.actor?.color") == side
        assert ev("g.chess.inCheck() && !g.isAnimating && g.isClockRunning()")
        wait("!g.inkMotion.actor", timeout=2000)
        assert page.locator('.manhwa-ink').count() == 0
    assert not errors, errors
    print('Both check portraits appeared and cleared with the clock running.')


def verify_room(browser):
    host, host_errors = open_game(browser)
    host.evaluate("document.querySelector('[data-look=manhwa]').click()")
    host.click('#friends-open')
    host.fill('#guest-name', 'Marble')
    host.select_option('#room-clock', '300+5')
    host.click('#room-create')
    host.wait_for_function("g.online.state?.phase==='lobby'")
    guest, guest_errors = open_game(browser)
    guest.set_viewport_size(dict(width=820, height=720))
    guest.click('#friends-open')
    guest.fill('#guest-name', 'Onyx')
    guest.fill('#room-code', host.inner_text('#room-key'))
    guest.click('#room-join')
    host.wait_for_function("g.online.opponent?.name==='Onyx'")
    for page in [host, guest]:
        page.click('#room-ready')
    for page in [host, guest]:
        page.wait_for_function("g.online.state?.phase==='play' && !g.camTween?.active && g.matchStarted")
    host.click('#btn-lock')
    eye = '[...g.camera.position.toArray(),...g.camera.quaternion.toArray(),...g.controls.target.toArray()]'
    before = host.evaluate(eye)
    for n, move in enumerate(['e2e4','d7d5','e4d5','d8d5','f1b5'], 1):
        player = host if n % 2 else guest
        player.wait_for_function('g.isHumanTurn() && !g.isAnimating')
        player.evaluate('m=>g.performMove(m.slice(0,2),m.slice(2))', move)
        for view in [host, guest]:
            view.wait_for_function('n=>g.chess.history().length===n && !g.isAnimating', arg=n)
            assert view.evaluate('g.chess.fen()===g.online.state.fen')
            # The Classic bishop can still be walking when the warning ends.
            if view is host and move == 'f1b5':
                assert host.evaluate("g.chess.inCheck() && g.inkMotion.warning && g.inkMotion.actor?.color==='b'")
        assert host.evaluate('g.online.state.ms') == guest.evaluate('g.online.state.ms')
        assert host.evaluate(eye) == before
    assert guest.evaluate('g.chess.inCheck() && !g.inkMotion')
    assert not host_errors and not guest_errors, (host_errors, guest_errors)
    print('Mixed styles, locked camera, two captures, check and server clocks passed.')


if __name__ == '__main__':
    with sync_playwright() as p:
        test = verify_room if '--rooms' in sys.argv else verify
        test(p.chromium.launch(channel='msedge', headless=True))
