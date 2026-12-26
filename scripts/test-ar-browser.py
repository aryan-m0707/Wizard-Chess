"""Production preview on 4185. Simulated poses only, never verifies device AR."""
import os
from phase5 import open_game
from playwright.sync_api import sync_playwright

from ar_fixture import MOCK, enter, leave

def transition_checks(page):
    # Seed legal histories without waiting for unrelated opening animations.
    def position(line):
        page.evaluate("""line=>{
          g.resetMatch()
          for (const move of line.split(' ')) g.chess.move(move)
          g.restorePosition()
        }""",line)
    page.evaluate("g.startConfiguredMatch('local','w',300,2,'B')")
    page.focus('#viewing-mode')
    page.keyboard.press('ArrowDown')
    assert page.evaluate("g.prefs.visualStyle==='manhwa'")
    position('e4 e5 Nf3 Nc6 Bc4 Bc5')
    enter(page)
    page.evaluate("tap('e1');tap('g1')")
    page.wait_for_selector('.ar-hud strong:has-text("Black to move")')
    leave(page)
    assert page.evaluate("g.chess.get('f1').type==='r' && g.pieceRigs.get('g1').type==='k'")
    position('a4 h5 a5 h4 a6 h3 axb7 hxg2')
    enter(page)
    page.evaluate("tap('b7');tap('a8')")
    page.wait_for_selector('[data-action=n]')
    page.evaluate('session.end()')
    page.wait_for_selector('#promotion-modal:not(.hidden)')
    assert page.evaluate("g.pendingPromotion.from==='b7' && g.chess.history().length===8")
    page.click('#promotion-ar')
    page.click('#ar-start')
    page.wait_for_selector('.ar-hud strong:has-text("Tap to place")')
    page.evaluate('tap()')
    page.click('[data-action=n]')
    page.wait_for_selector('.ar-hud strong:has-text("Black to move")')
    leave(page)
    assert page.evaluate("g.chess.get('a8').type==='n' && g.capturedWhite.join('')==='p' && g.capturedBlack.join('')==='pr'")
    position('e4 a6 e5 d5')
    fen=page.evaluate('g.chess.fen()')
    enter(page)
    page.click('[data-action=lock]')
    page.evaluate("space.dispatchEvent(new Event('reset'))")
    page.wait_for_selector('.ar-hud strong:has-text("Tap to place")')
    assert page.evaluate('g.chess.fen()')==fen
    page.evaluate("tap();tap('e5');tap('d6')")
    page.wait_for_function("g.chess.history().length===5")
    leave(page)
    assert page.evaluate("window.sourceCancelled && !g.chess.get('d5') && g.capturedBlack.join('')==='p'")
    position('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1')
    enter(page)
    page.evaluate("tap('f6');tap('g8')")
    page.wait_for_selector('.ar-hud strong:has-text("Draw")')
    leave(page)
    assert page.evaluate("g.chess.isThreefoldRepetition() && g.lastEndingDetails.kind==='draw'")
    position('f3 e5 g4')
    enter(page)
    page.evaluate("tap('d8');tap('h4')")
    page.wait_for_selector('.ar-hud strong:has-text("Checkmate")')
    leave(page)
    assert page.evaluate("g.lastEndingDetails?.winner==='b' && g.reviewSans.length===4 && !g.isEndingCinematic")
    page.evaluate("g.resetMatch();g.whiteTimeMs=1500;g.updateMatchClock()")
    enter(page,False)
    page.wait_for_timeout(1700)
    page.evaluate('tap()')
    page.wait_for_selector('.ar-hud strong:has-text("Time")')
    leave(page)
    assert page.evaluate("g.lastEndingDetails?.kind==='timeout' && g.lastEndingDetails.winner==='b'")
    page.evaluate("g.resetMatch();g.prefs.aiElo=1400;g.startConfiguredMatch('ai','b',300,2,'B')")
    enter(page)
    page.wait_for_selector('.ar-hud strong:has-text("Black to move")')
    leave(page)
    assert page.evaluate("g.humanColor==='b' && g.prefs.aiElo===1400 && g.chess.history().length===1")
    print('Castling, underpromotion, mate, timeout and Black AI seat passed')
    memory=[]
    resources=[]
    cdp=page.context.new_cdp_session(page)
    for cycle in range(10):
        if cycle==1:
            page.evaluate("g.prefs.showPerfOverlay=true;window.fitPreview=true")
        if cycle in (1,2):
            width,height=[(390,844),(844,390)][cycle-1]
            page.set_viewport_size(dict(width=width,height=height))
        enter(page)
        if cycle==0:
            assert page.is_hidden('.ar-perf')
        if cycle in (1,2):
            page.locator('.ar-perf:has-text("FPS")').wait_for()
            if cycle==1:
                page.evaluate('shiftViewer(4)')
                page.wait_for_function('g.renderer.info.render.calls===0')
                page.evaluate('shiftViewer(0)')
                page.wait_for_function('g.renderer.info.render.triangles>10000')
                with page.expect_download() as download:
                    page.get_by_text('Save stats',exact=True).click()
                rows=download.value.path().read_text().splitlines()
                assert len(rows)>1 and 'xrHz,supportedHz,programs,foveation' in rows[0]
                assert all(len(r.split(','))==len(rows[0].split(',')) for r in rows)
            assert page.evaluate("""()=>[...document.querySelectorAll('.ar-hud button')].filter(b=>b.offsetWidth)
                .every(b=>{let r=b.getBoundingClientRect();return r.height>=44 && r.width>=44 &&
                    r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
                    !b.dispatchEvent(new Event('beforexrselect',{bubbles:true,cancelable:true}))})""")
            if os.getenv('AR_AUDIT_DIR'):
                page.screenshot(path=os.path.join(os.environ['AR_AUDIT_DIR'],f'ar{width}.jpg'))
        page.wait_for_timeout(400)
        leave(page)
        assert page.evaluate('window.sourceCancelled && !document.querySelector(".ar-dialog")')
        page.wait_for_timeout(300)
        memory.append(page.evaluate('[g.renderer.info.memory.geometries,g.renderer.info.memory.textures,g.renderer.info.programs.length]'))
        cdp.send('HeapProfiler.collectGarbage')
        counters=cdp.send('Memory.getDOMCounters')
        resources.append([round(cdp.send('Runtime.getHeapUsage')['usedSize']/1048576,2),counters['nodes'],
                          counters['jsEventListeners'],len(page.workers)])
    print('Heap MiB, DOM nodes, listeners, workers after GC',resources)
    assert all(row[3]==1 for row in resources)
    assert resources[-1][2] <= resources[2][2], 'listener growth after warm-up'
    print('Repeated return GPU counts',memory)
    assert memory[-1]==memory[-2] and page.evaluate('g.chess.history().length===1')

    if page.evaluate("!!g.renderer.getContext().getExtension('WEBGL_lose_context')"):
        fen=page.evaluate("g.chess.fen()")
        enter(page)
        page.evaluate("g.renderer.forceContextLoss()")
        page.wait_for_function('g.contextLost')
        page.wait_for_selector('.ar-dialog p:has-text("AR stopped")')
        page.evaluate("g.renderer.forceContextRestore()")
        page.wait_for_function('!g.contextLost')
        page.click('#ar-back')
        page.wait_for_function('!g.arOpening && g.renderer.info.render.calls>0')
        assert fen==page.evaluate('g.chess.fen()')
        enter(page)
        leave(page)
        print('WebGL context restored and re-entered AR')

def room_check(OfflinePreview):
    def player(name):
        page,err = open_game(OfflinePreview())
        page.set_default_timeout(60000)
        page.click('#friends-open')
        page.fill('#guest-name',name)
        return page,err
    a,ea=player('White')
    c,ec=player('Black')
    a.select_option('#room-hall','A')
    a.click('#room-create')
    a.wait_for_function('!!g.online.state?.code')
    c.fill('#room-code',a.evaluate("g.online.state.code"))
    c.click('#room-join')
    for page in (a,c):
        page.click('#room-ready')
    for page in (a,c):
        page.wait_for_function("g.matchStarted && g.online.state?.phase==='play'")
    print('Both in room')
    for page in (a,c):
        page.evaluate(MOCK)
        page.evaluate('window.deny=false')
    enter(a)
    a.evaluate("tap('e2');tap('e4')")
    a.wait_for_selector('.ar-hud strong:has-text("Black to move")')
    leave(a)
    c.bring_to_front()
    c.wait_for_function("g.chess.history().length===1 && !g.isAnimating")
    c.select_option('#viewing-mode','manhwa')
    enter(a,False)
    before=a.evaluate("g.online.time('b')")
    c.evaluate("g.performMove('d7','d5')")
    c.wait_for_function("g.chess.history().length===2 && !g.isAnimating")
    a.wait_for_function("g.chess.history().length===2 && g.chess.fen()===g.online.state.fen")
    assert a.evaluate("g.online.time('b')") < before
    a.evaluate('tap()')
    a.wait_for_selector('.ar-hud strong:has-text("White to move")')
    a.evaluate("g.online.socket.close()")
    a.wait_for_function("!g.online.connected")
    a.wait_for_function("g.online.connected && g.online.state?.phase==='play'")
    a.wait_for_selector('.ar-hud strong:has-text("White to move")')
    a.evaluate("tap('e4');tap('d5')")
    a.wait_for_selector('.ar-hud strong:has-text("Black to move")')
    c.bring_to_front()
    c.wait_for_function("g.chess.history().length===3 && !g.isAnimating")
    enter(c)
    a.evaluate('window.lost=true')
    a.wait_for_selector('.ar-hud strong:has-text("restore tracking")')
    c.evaluate("tap('d8',Math.PI);tap('d5',Math.PI)")
    c.wait_for_selector('.ar-hud strong:has-text("White to move")')
    a.bring_to_front()
    a.wait_for_function('g.chess.history().length===4')
    a.evaluate('window.lost=false')
    a.wait_for_selector('.ar-hud strong:has-text("White to move")')
    for page,style in [(a,'classic'),(c,'manhwa')]:
        page.bring_to_front()
        leave(page)
        assert page.evaluate('[g.prefs.visualStyle,g.capturedWhite,g.capturedBlack]')==[style,['p'],['p']]
        assert page.evaluate("g.chess.fen()===g.online.state.fen && g.chess.history().length===4")
    assert a.evaluate('g.chess.fen()')==c.evaluate('g.chess.fen()')
    assert not ea and not ec,(ea,ec)
    print('AR/regular, reconnect, capture and exit FEN match passed')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
        args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'] if os.getenv('SOFTWARE_GL') else [])
    # Use local fallback fonts to make the run independent of external hosts.
    class OfflinePreview:
        def new_page(self, **options):
            page = browser.new_page(**options)
            page.route('https://fonts.googleapis.com/**',lambda route: route.fulfill(content_type='text/css',body=''))
            page.on('requestfailed',lambda req:print(req.url,req.failure))
            page.add_init_script("localStorage.setItem('wizards_chess_prefs_v3',JSON.stringify({quality:'low'}))")
            if os.getenv("AR_ROOM_TEST") and os.getenv("SOFTWARE_GL"):
                # Exercise real room traffic and both game controllers without
                # GPU drawing. Pose and render checks run in the default suite.
                page.add_init_script("""let instrument=setInterval(()=>{
                    if(window.g?.renderer){
                        g.renderer.render=()=>{};
                        g.renderer.compile=()=>{};
                        clearInterval(instrument);
                    }
                },1)""")
            return page
    if os.getenv("AR_ROOM_TEST"):
        try:
            room_check(OfflinePreview)
        finally:
            browser.close()
        raise SystemExit(0)
    page, errors = open_game(OfflinePreview())
    page.set_default_timeout(90000)
    if os.getenv('SPARSE_GL'):
        # CPU-only integration runs can skip redundant draws. The real
        # renderer still draws the AR scene and updates material programs.
        page.evaluate('''()=>{
          const render=g.renderer.render.bind(g.renderer);
          let n=0;
          g.renderer.render=(scene,cam)=>{
            if(g.renderer.xr.isPresenting && ++n%10===1) render(scene,cam);
          };
        }''')
    page.on('console',lambda m:print(m.text) if m.type=='warning' and 'tabletop' in m.text else None)
    try:
        if os.getenv('AR_TRANSITIONS'):
            page.evaluate(MOCK)
            page.evaluate('window.deny=false')
            transition_checks(page)
            assert not errors,errors
            raise SystemExit(0)
        assert not page.evaluate("performance.getEntriesByType('resource').some(r=>r.name.includes('/tabletop-'))")
        for w,h in [(1440,900),(1280,720),(820,720),(844,390),(390,844)]:
            page.set_viewport_size(dict(width=w,height=h))
            page.wait_for_timeout(450)
            assert page.evaluate("""()=>document.documentElement.scrollWidth<=innerWidth &&
                [...document.querySelectorAll('.menu-item:not(.hidden)')].every(b=>{
                  const r=b.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight
                })"""),(w,h)
        page.evaluate("Object.defineProperty(navigator,'xr',{value:undefined,configurable:true})")
        page.click('#btn-menu-ar')
        page.wait_for_selector('.ar-dialog p:has-text("Android")')
        page.click('#ar-back')
        print('Fallback passed')
        page.evaluate(MOCK)
        page.click('#btn-menu-ar')
        page.click('#ar-start')
        page.wait_for_selector('.ar-dialog p:has-text("denied")')
        print('Denial passed')
        page.evaluate("window.deny=false")
        for style in ['classic','manhwa']:
            if style=='manhwa':
                page.evaluate("g.startConfiguredMatch('local','w',300,2,'B')")
                page.select_option('#viewing-mode','manhwa')
                page.select_option('#viewing-mode','ar')
            original = page.evaluate('[g.cathedral.id,g.renderer.shadowMap.enabled,g.renderer.getClearAlpha()]')
            page.select_option('#ar-voice','browser')
            page.click('#ar-start')
            page.wait_for_selector('.ar-hud strong:has-text("Tap to place")')
            print('Simulated surface found')
            page.evaluate("tap()")
            page.click("[data-action=lock]")
            assert page.is_disabled("[data-action=adjust]")
            page.click("[data-action=lock]")
            page.click('[data-action=adjust]')
            page.click('[data-action=larger]')
            page.click('[data-action=rotate]')
            page.click('[data-action=done]')
            print('Placement and controls passed')
            if style=='classic':
                page.click('[data-action=lock]')
                page.click('[data-action=mic]')
                page.wait_for_function('!!window.mockMic')
                page.evaluate("mockMic.say('Pawn E4')")
                page.wait_for_selector('.ar-hud strong:has-text("Black to move")')
                page.click('[data-action=mic]')
                page.click('[data-action=undo]')
                page.wait_for_selector('.ar-hud strong:has-text("White to move")')
                page.click('[data-action=lock]')
                page.evaluate('window.lost=true')
                page.wait_for_selector('.ar-hud strong:has-text("restore tracking")')
                page.evaluate('window.lost=false')
                page.wait_for_selector('.ar-hud strong:has-text("White to move")')
                print('Simulated voice, locked move, undo and tracking recovery passed')
            for sq,turn in [('e2','White'),('e4','Black'),('d7','Black'),('d5','White'),('e4','White'),('d5','Black')]:
                page.evaluate("sq=>tap(sq,Math.PI/4,.52)",sq)
                page.wait_for_selector(f'.ar-hud strong:has-text("{turn} to move")')
                page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                page.wait_for_timeout(300)
            print(style, page.evaluate('[g.renderer.info.render,g.renderer.info.memory]'))
            page.click('[data-action=adjust]')
            page.click('[data-action=place]')
            page.wait_for_selector('.ar-hud strong:has-text("Tap to place")')
            page.evaluate('tap()')
            page.wait_for_selector('.ar-hud strong:has-text("Black to move")')
            if style=='classic':
                page.click('[data-action=exit]')
            else:
                page.evaluate('session.end()')
            page.wait_for_selector('.ar-hud',state='detached')
            assert page.evaluate('[g.cathedral.id,g.renderer.shadowMap.enabled,g.renderer.getClearAlpha()]')==original
            assert page.evaluate('!g.arActive && !g.renderer.xr.isPresenting && !g.appEl.inert && !g.mainMenuOpen')
            assert page.evaluate('[g.prefs.visualStyle,g.chess.history(),g.capturedBlack]')==[style,['e4','d5','exd5'],['p']]
            print('Restored',page.evaluate('g.renderer.info.memory'))
        page.evaluate("g.undoMove()")
        assert page.evaluate("g.chess.history().join(' ')")=='e4 d5'
        enter(page)
        page.click('[data-action=undo]')
        leave(page)
        assert page.evaluate("g.chess.history().join(' ')")=='e4'
        page.reload()
        page.wait_for_function('window.g && g.assetsReady && !g.appEl.inert')
        page.evaluate(MOCK)
        page.evaluate('window.deny=false')
        page.click('#btn-menu-ar')
        page.select_option('#ar-elo','600')
        page.click('#ar-start')
        page.wait_for_selector('.ar-hud strong:has-text("Tap to place")')
        page.evaluate("tap();tap('e2');tap('e4')")
        page.wait_for_selector('.ar-hud strong:has-text("White to move")')
        assert 'AI 600' in page.locator('.ar-info').inner_text()
        assert page.evaluate('window.xrScale===0.65')
        for source,target in [('d2','d4'),('g1','f3')]:
            page.evaluate("([s,t])=>{tap(s);tap(t)}",[source,target])
            page.wait_for_selector('.ar-hud strong:has-text("White to move")')
            assert 'AI 600' in page.locator('.ar-info').inner_text()
        assert page.evaluate("performance.getEntriesByType('resource').some(r=>r.name.includes('/engine/stockfish'))")
        page.click('[data-action=undo]')
        page.click('[data-action=exit]')
        page.wait_for_selector('.ar-hud',state='detached')
        assert page.evaluate('g.chess.history().length===4 && g.prefs.aiElo===600')
        enter(page)
        page.evaluate("tap('g1');tap('f3')")
        leave(page)
        page.wait_for_function("g.chess.history().length===6 && !g.isAnimating")
        assert page.evaluate("g.gameMode==='ai' && g.chess.turn()==='w' && g.prefs.aiElo===600")
        print('Stockfish 600, three turns and re-entry passed')
        enter(page)
        for ply in range(6,20,2):
            page.wait_for_selector('.ar-hud strong:has-text("White to move")')
            # Use the idle engine to pick a plausible white move, then send
            # real select events. Black is always run by TablePlay at 600.
            page.evaluate('''async()=>{
              const m=await g.engine.chooseMove(g.chess,1400)
              if (m?.source!=='stockfish') throw Error('White search failed')
              tap(m.from);tap(m.to)
              if (m.promotion) document.querySelector('[data-action='+m.promotion+']').click()
            }''')
            assert page.evaluate('g.chess.history().length') in (ply+1,ply+2), page.evaluate('g.chess.history()')
            page.wait_for_function('n=>g.chess.history().length===n',arg=ply+2,timeout=18000)
            assert 'AI 600' in page.locator('.ar-info').inner_text()
        page.wait_for_selector('.ar-hud strong:has-text("White to move")')
        leave(page)
        assert page.evaluate("g.chess.history().length===20 && !g.chess.isGameOver()")
        print('Stockfish 600, 20 live plies across XR and arena passed')
        assert not errors,errors
    finally:
        print(errors, page.evaluate("document.querySelector('.ar-hud:not([hidden]) strong')?.innerText || document.querySelector('.ar-dialog p')?.innerText"))
        browser.close()
