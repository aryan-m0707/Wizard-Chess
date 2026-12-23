"""Two independent Edge profiles, local production preview + npm run rooms."""
from phase5 import open_game, sync_playwright
from phase5b import BENCH
import sys

def run(browser):
    a,ea=open_game(browser)
    a.set_default_timeout(35000)
    a.click('#friends-open')
    a.fill('#guest-name','Ivory')
    a.select_option('#room-clock','300+5')
    if 'legacy' in sys.argv:
        a.select_option('#room-hall','legacy')
    a.click('#room-create')
    a.wait_for_function("g.online.state?.phase==='lobby' && g.online.me.name==='Ivory'")
    code=a.inner_text('#room-key')
    assert len(code)==12
    a.evaluate("navigator.clipboard.writeText=async text=>{window.invitation=text}")
    a.click('#room-copy')
    link=a.evaluate('window.invitation')
    assert link=='http://127.0.0.1:4185/#room='+code
    a.fill('#guest-name','Aurora')
    a.click('#guest-save')
    a.wait_for_function("g.online.me.name==='Aurora'")
    print('Lobby and rename passed',flush=True)
    b,eb=open_game(browser)
    b.set_default_timeout(35000)
    b.set_viewport_size(dict(width=390,height=844))
    b.goto(link)
    b.reload()
    b.wait_for_selector('#friends[open]')
    assert b.input_value('#room-code')==code
    b.fill('#guest-name','Onyx')
    b.click('#room-join')
    a.wait_for_function("g.online.opponent?.name==='Onyx'")
    for page in [a,b]:
        page.evaluate("g.prefs.endingCinematic='off'")
        page.wait_for_timeout(300)
        page.screenshot(path='node_modules/'+('host' if page==a else 'guest')+'.jpg')
        assert page.evaluate("document.querySelector('#friends').scrollWidth<=document.querySelector('#friends').clientWidth")
        page.click('#room-ready')
    for page in [a,b]:
        page.wait_for_function("g.online.state?.phase==='play' && !g.camTween?.active && g.matchStarted")
        assert page.is_visible('#btn-voice') and page.is_hidden('#voice-panel')
        assert not page.is_visible('#friends'), page.inner_text('#room-note')
        page.screenshot(path='node_modules/'+('white' if page==a else 'black')+'.jpg')
    b.set_viewport_size(dict(width=844,height=390))
    b.wait_for_timeout(450)
    assert b.evaluate("""document.querySelector('#room-status').getBoundingClientRect().right <
          document.querySelector('#turn-banner').getBoundingClientRect().left""")
    b.screenshot(path='node_modules/landscape7.jpg')
    b.set_viewport_size(dict(width=390,height=844))
    if 'legacy' in sys.argv:
        for page in [a,b]:
            assert page.evaluate("g.cathedral.id==='legacy' && g.cathedral.clocks.root.children.length===2")
            page.evaluate("""()=>{
              const text=CanvasRenderingContext2D.prototype.fillText
              window.faceValues={}
              CanvasRenderingContext2D.prototype.fillText=function(str,...args){
                if (str==='WHITE'||str==='BLACK') this.side=str
                if (this.side && str.includes(':')) faceValues[this.side]=str
                return text.call(this,str,...args)
              }
            }""")
    print('Both ready',flush=True)
    print('Idle FPS',a.evaluate(BENCH,['idle',1200])['fps'],flush=True)

    def move(page,uci,n):
        page.wait_for_function('g.isHumanTurn() && !g.isAnimating && !g.camTween?.active')
        for sq in (uci[:2],uci[2:]):
            xy=page.evaluate("""s=>{
              for(const y of (g.chess.get(s)?[.8,1,.5,.15]:[.06])){
                const p=g.camera.position.clone().set((s.charCodeAt(0)-100.5)*1.2,y,(4.5-Number(s[1]))*1.2)
                p.project(g.camera)
                const clientX=Math.round((p.x+1)*innerWidth/2),clientY=Math.round((1-p.y)*innerHeight/2)
                if(g.pickSquare({clientX,clientY})===s)return [clientX,clientY]
              }
              throw Error('could not pick '+s)
            }""",sq)
            page.mouse.click(*xy)
        for view in [a,b]:
            view.wait_for_function("n=>g.chess.history().length===n && !g.isAnimating",arg=n)
            assert view.evaluate('g.chess.fen()===g.online.state.fen')
        print('Synced',uci,flush=True)

    move(a,'e2e4',1)
    assert a.evaluate("g.online.state.ms.w") == b.evaluate("g.online.state.ms.w")
    move(b,'d7d5',2)
    move(a,'e4d5',3)
    if 'legacy' in sys.argv:
        for page in [a,b]:
            page.wait_for_function("""['white','black'].every(side=>
              faceValues[side.toUpperCase()]===document.querySelector('#time-'+side).textContent)""")
        print('Both Legacy dials match the online HUD in both sessions')
    assert all(page.evaluate('g.pieceRigs.size===31') for page in [a,b])
    b.evaluate('g.online.socket.close()')
    b.wait_for_function('!g.online.connected')
    b.wait_for_function("g.online.connected && g.isHumanTurn()")
    a.reload()
    a.wait_for_function("window.g && g.matchStarted && g.online.connected && g.chess.history().length===3")
    assert a.evaluate("g.online.me.name==='Aurora' && g.humanColor==='w'")
    a.evaluate("g.prefs.endingCinematic='off'")
    print('Recovered from disconnect and full page reload',flush=True)
    b.click('#room-status')
    b.on('dialog',lambda dialog:dialog.accept())
    b.click('#room-resign')
    for page in [a,b]:
        page.wait_for_selector('#btn-rematch')
        page.click('#btn-rematch')
    for page in [a,b]:
        page.wait_for_function('g.online.state.round===2 && g.online.state.phase==="play" && g.matchStarted')
    assert a.evaluate("g.humanColor==='b' && g.chess.history().length===0")
    for page in [b,a]:
        page.click('#room-status')
        page.click('#room-draw')
    for page in [a,b]:
        page.wait_for_selector('#btn-result-menu')
        assert page.evaluate("g.lastEndingDetails.outcome==='draw'")
        page.click('#btn-result-menu')
        assert page.is_visible('#btn-menu-play')
    assert not ea+eb,ea+eb
    print('Resignation, rematch, color swap, agreement and exit passed.')

with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
    try:
        run(browser)
    except Exception:
        for context in browser.contexts:
            for page in context.pages:
                print(page.evaluate("""()=>[document.querySelector('#room-note')?.textContent,
                 window.g?.online?.state?.phase,window.g?.online?.connected,window.g?.chess?.history(),
                 document.querySelector('dialog[open],.modal-backdrop:not(.hidden)')?.id]"""))
        raise
    finally:
        browser.close()
