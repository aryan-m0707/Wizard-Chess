"""Board input regression checks against production preview and the local room worker."""
from phase5 import open_game, start, sync_playwright


CAMERA = """[...g.camera.position.toArray(), ...g.camera.quaternion.toArray(),
  ...g.controls.target.toArray(), g.camera.fov, ...g.camera.projectionMatrix.elements]"""
SQUARE = """s => {
  for (const y of [.85, 1.25, .5, .06]) {
    const p = g.camera.position.clone().set((s.charCodeAt(0)-100.5)*1.2,y,(4.5-Number(s[1]))*1.2)
    p.project(g.camera)
    const clientX = Math.round((1+p.x)*innerWidth/2), clientY = Math.round((1-p.y)*innerHeight/2)
    if (g.pickSquare({clientX,clientY})===s) return [clientX, clientY]
  }
  throw Error('Cannot pick '+s)
}"""


def enable(page):
    page.click('#btn-settings')
    page.click('[data-tab=camera]')
    page.click('#toggle-premove')
    assert page.get_attribute('#toggle-premove', 'aria-checked') == 'true'
    page.click('#btn-close-settings')


def verify_local(browser):
    page, errors = open_game(browser)
    start(page, 'A')
    enable(page)
    # Hold while a camera preset is already easing, even with a scripted shake.
    page.mouse.move(*page.evaluate(SQUARE, 'e2'))
    page.mouse.down()
    page.evaluate("g.tweenCameraTo(g.camera.position.clone().addScalar(1), g.controls.target, .3);g.vfx.addShake(.1)")
    eye = page.evaluate(CAMERA)
    page.wait_for_timeout(270)
    assert page.evaluate(CAMERA) == eye
    page.mouse.up()
    page.wait_for_function('!g.camTween?.active && g.controls.enabled')
    page.reload()
    page.wait_for_function('window.g && g.assetsReady && !g.appEl.inert')
    assert page.evaluate('g.prefs.premove')
    start(page, 'A')

    # Inject an existing game position, then drive the opponent through the normal move path.
    page.evaluate("""() => {
      g.gameMode = 'ai'
      g.chess.load('k7/8/8/8/8/8/r6P/7K b - - 0 1')
      g.syncBoardFromChess()
    }""")
    page.mouse.click(*page.evaluate(SQUARE, 'h2'))
    page.mouse.click(*page.evaluate(SQUARE, 'h3'))
    assert page.evaluate("g.premove?.to==='h3'")
    page.keyboard.press('Escape')
    assert page.evaluate('!g.premove')
    page.mouse.click(*page.evaluate(SQUARE, 'h2'))
    page.mouse.click(*page.evaluate(SQUARE, 'h3'))
    page.evaluate("g.performMove('a2','a1')")
    assert page.evaluate("g.chess.history().join()==='Ra1+' && !g.premove && g.chess.inCheck()")

    page.evaluate("""() => {
      g.chess.load('7k/P7/8/8/8/8/8/7K b - - 0 1')
      g.syncBoardFromChess()
    }""")
    page.mouse.click(*page.evaluate(SQUARE, 'a7'))
    page.mouse.click(*page.evaluate(SQUARE, 'a8'))
    page.click('.promo-btn[data-piece=n]')
    assert page.evaluate("g.premove?.promotion==='n'")
    page.evaluate("g.performMove('h8','g7')")
    page.wait_for_function("g.chess.get('a8')?.type==='n' && !g.isAnimating")
    assert not errors, errors
    page.close()
    print('Settings persistence, preset and shake freeze, cancellation, illegal reply and underpromotion passed.')


def verify_rooms(browser):
    host, host_errors = open_game(browser)
    host.click('#friends-open')
    host.fill('#guest-name', 'Marble')
    host.select_option('#room-color', 'w')
    host.click('#room-create')
    host.wait_for_function("g.online.state?.phase==='lobby'")
    guest, guest_errors = open_game(browser)
    guest.set_viewport_size(dict(width=820, height=720))
    guest.click('#friends-open')
    guest.fill('#guest-name', 'Obsidian')
    guest.fill('#room-code', host.inner_text('#room-key'))
    guest.click('#room-join')
    host.wait_for_function("g.online.opponent?.name==='Obsidian'")
    for page in (host, guest):
        page.click('#room-ready')
    for page in (host, guest):
        page.wait_for_function("g.matchStarted && g.online.state?.phase==='play' && !g.camTween?.active")
    enable(guest)
    for ply, player, move in [(1, host, 'e2e4'), (2, guest, 'd7d5')]:
        player.evaluate("u=>g.performMove(u.slice(0,2),u.slice(2))", move)
        for page in (host, guest):
            page.wait_for_function('n=>g.chess.history().length===n && !g.isAnimating', arg=ply)

    guest.mouse.move(*guest.evaluate(SQUARE, 'g8'))
    guest.mouse.down()
    guest.mouse.move(*guest.evaluate(SQUARE, 'f6'), steps=5)
    assert guest.evaluate("g.isDraggingPiece && g.dragOriginSquare==='g8' && !g.viewLocked")
    eye = guest.evaluate(CAMERA)
    host.evaluate("g.performMove('e4','d5')")
    guest.wait_for_function('g.animator.capturing')
    guest.wait_for_timeout(420)
    assert guest.evaluate(CAMERA) == eye
    guest.mouse.up()
    # Release during the capture so the queued move waits for the legal turn.
    assert guest.evaluate("g.premove?.to==='f6' || g.chess.history().length===4")
    for page in (host, guest):
        page.wait_for_function('g.chess.history().length===4 && !g.isAnimating')
        assert page.evaluate("g.chess.history().join()==='e4,d5,exd5,Nf6' && g.chess.fen()===g.online.state.fen")
    assert guest.evaluate(CAMERA) == eye
    assert host.evaluate('g.online.state.ms') == guest.evaluate('g.online.state.ms')
    assert not host_errors and not guest_errors, (host_errors, guest_errors)
    print('Online capture while holding a piece, queued drag, matching FEN and server clocks passed.')


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        verify_local(browser)
        verify_rooms(browser)
