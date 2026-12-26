"""Run against npm run preview on 4185. Synthetic final events only, no microphone."""
from pathlib import Path
from tempfile import gettempdir
from phase5 import open_game, start, sync_playwright
from phase5b import BENCH

FAKE = """() => {
  window.sessions = [];
  window.SpeechRecognition = class {
    static async install({langs}) { this.installed = langs[0]; return true }
    static async available({langs,processLocally}) {
      if (!processLocally) throw Error('must check local only')
      return langs[0] === 'en-IN' && !this.installed ? 'downloadable' : 'available'
    }
    get processLocally() { return !!this.local }
    set processLocally(value) { this.local = value }
    start() {
      if (window.mic && !mic.ended) throw Error('overlap')
      window.mic = this
      sessions.push(this)
      queueMicrotask(() => this.onstart())
    }
    stop() { this.stopped = true }
    abort() { this.aborted = true; this.end() }
    end() { this.ended = true; this.onend() }
    say(text, final=true) {
      const readings = [].concat(text).map(transcript=>({transcript}))
      readings.isFinal = final
      this.onresult({results:[readings]})
    }
    finish(text) { this.say(text); this.end() }
  }
}"""


def check(browser):
    page, errors = open_game(browser)
    page.set_default_timeout(12000)
    ev, wait, click = page.evaluate, page.wait_for_function, page.click
    start(page, 'B')
    assert not ev("performance.getEntriesByType('resource').some(r=>r.name.includes('/panel-'))")
    ev(FAKE)
    page.keyboard.press('Space')
    page.wait_for_selector('#voice-engine')
    assert page.is_hidden('#voice-talk')
    click('#voice-browser')
    page.wait_for_selector('#voice-talk')
    assert ev("sessions.length===0 && !g.audio.microphoneActive")
    assert ev("!g.prefs.voiceConfirm && !g.prefs.voiceWake")
    click('#voice-auto')
    page.mouse.move(140,340)
    page.mouse.down()
    page.mouse.move(205,380,steps=4)
    page.mouse.up()
    assert page.is_visible('#voice-panel') and ev('!mic.ended')
    for _ in range(5):
        ev("mic.end()")
        wait('!mic.ended && g.audio.microphoneActive')
    for code in ['aborted','multiple']:
        ev("code=>{mic.onerror({error:code});mic.end()}",code)
        wait('!mic.ended && g.audio.microphoneActive')
    ev("mic.finish('cancel')")
    wait('!mic.ended && g.audio.microphoneActive')
    ev("mic.finish('I will see you at four')")
    wait('!mic.ended')
    assert ev('!g.chess.history().length')
    ev("mic.finish('Knight')")
    wait('!mic.ended')
    ev("mic.finish('to F three')")
    wait("!g.isAnimating && g.chess.history().join()==='Nf3'")
    wait('!mic.ended && g.audio.microphoneActive')
    assert page.is_hidden('#voice-confirm')
    click('#voice-auto')
    click('#btn-undo')
    folder = Path(gettempdir()) / 'wizard-voice'
    folder.mkdir(exist_ok=True)
    wait('!g.camTween?.active')
    click('#btn-lock')
    assert page.is_hidden('#btn-camera') and page.is_visible('#btn-lock')
    eye = 'g.camera.position.toArray().concat(g.controls.target.toArray(),g.camera.fov)'
    before = ev(eye)
    page.mouse.move(210,350)
    page.mouse.down()
    page.mouse.move(320,460,steps=6)
    page.mouse.up()
    page.mouse.wheel(0,600)
    page.keyboard.press('v')
    page.wait_for_timeout(450)
    assert before == ev(eye) and not ev('g.controls.enabled')
    page.screenshot(path=folder/'locked.jpg',quality=86)
    for move in ['e2e4','d7d5','e4d5']:
        ev('u=>g.performMove(u.slice(0,2),u.slice(2))',move)
        assert before == ev(eye)
    page.keyboard.press('Escape')
    assert ev('g.controls.enabled')
    start(page,'B')
    ev("""()=>{g.chess.load('4k3/8/8/8/8/8/4K3/R5R1 w - - 0 1');g.syncBoardFromChess()}""")
    click('#btn-voice')
    click('#btn-lock')
    assert page.is_visible('#voice-panel')
    page.keyboard.down('Space')
    wait('!mic.ended')
    page.keyboard.up('Space')
    ev("mic.finish('rook to d one')")
    wait('!mic.ended && g.audio.microphoneActive')
    choices = page.inner_text('#voice-actions')
    assert 'Rad1' in choices and 'Rgd1' in choices
    assert 'Rook from A1 or G1?' in page.inner_text('#voice-status')
    page.wait_for_timeout(500)
    page.screenshot(path=folder/'rooks.jpg',quality=85)
    ev("mic.finish('from g one')")
    wait("!g.isAnimating && g.chess.history().join()==='Rgd1'")
    click('#btn-lock')
    start(page,'A')
    click('#btn-settings')
    click('[data-tab= camera]')
    click('#toggle-voiceConfirm')
    click('#toggle-voiceWake')
    assert ev('g.prefs.voiceConfirm && g.prefs.voiceWake')
    click('#btn-close-settings')
    click('#btn-voice')
    folder = Path(gettempdir()) / 'wizard-voice'
    folder.mkdir(exist_ok=True)
    print('Screenshots', folder, flush=True)
    for w, h in [(1440,900), (1280,720), (820,720), (390,844), (320,568), (740,360)]:
        click('#voice-close')
        page.set_viewport_size(dict(width=w,height=h))
        click('#btn-voice')
        page.wait_for_timeout(420)
        page.screenshot(path=folder/f'{w}.jpg',quality=83)
        assert ev("""()=>[...document.querySelectorAll('#voice-panel,.hud-actions button')].every(el=>{
          const b=el.getBoundingClientRect()
          return b.left>=0 && b.right<=innerWidth+1 && b.bottom<=innerHeight+1
        })"""), w
    page.set_viewport_size(dict(width=1280,height=720))
    click('#voice-size')
    print('Idle', ev(BENCH, ['idle',1500]), flush=True)
    ev("document.activeElement.blur()")
    page.keyboard.down('Space')
    wait('g.audio.microphoneActive')
    page.keyboard.up('Space')
    assert ev('mic.stopped')
    ev("mic.finish('e4')")
    click('#voice-actions button:has-text("Cancel")')
    touch = page.context.new_cdp_session(page)
    box = page.locator('#voice-talk').bounding_box()
    touch.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[dict(x=box['x']+20,y=box['y']+16)]})
    wait('g.audio.microphoneActive')
    touch.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
    wait('mic.stopped')
    ev("mic.finish('e4')")
    click('#voice-actions button:has-text("Cancel")')

    def hold():
        page.locator('#voice-talk').hover()
        page.mouse.down()
        wait('g.audio.microphoneActive && !!window.mic && !mic.ended')
        assert page.locator('#voice-panel').get_attribute('data-listening') is not None
    def speak(text):
        hold()
        page.mouse.up()
        assert ev('mic.stopped')
        ev('t => mic.finish(t)',text)
        assert not ev('g.audio.microphoneActive')

    hold()
    assert ev("mic.lang==='en-IN' && !mic.continuous && !mic.interimResults && mic.maxAlternatives===3")
    ev("mic.say('e4',false)")
    page.mouse.up()
    ev('mic.end()')
    assert page.is_hidden('#voice-confirm')
    speak('what if we play e4')
    assert page.is_hidden('#voice-confirm')
    speak(['e4','d4'])
    assert page.is_hidden('#voice-confirm')
    assert page.locator('#voice-actions button').count()==0
    assert 'repeat' in page.inner_text('#voice-status').lower()
    speak('e four')
    assert ev('!g.chess.history().length')
    page.screenshot(path=folder/'preview.jpg',quality=85)
    click('#voice-confirm')
    ev("mic.finish('e4')")
    wait("!g.isAnimating && g.chess.history().join()==='e4'")
    hold()
    page.mouse.up()
    ev("mic.onerror({error:'not-allowed'});mic.end()")
    assert 'Allow microphone' in page.inner_text('#voice-status')
    page.check('#voice-local')
    assert page.is_disabled('#voice-talk') and page.is_visible('#voice-install')
    click('#voice-install')
    assert page.is_enabled('#voice-talk') and ev("SpeechRecognition.installed==='en-IN'")
    page.select_option('#voice-lang','en-GB')
    speak('e5')
    assert ev('mic.local && mic.lang==="en-GB"')
    click('#btn-undo')
    assert page.is_hidden('#voice-panel')
    click('#btn-voice')
    hold()
    page.mouse.up()
    page.keyboard.press('Escape')
    ev("mic.finish('e4')")
    assert ev('mic.aborted && !g.chess.history().length && !g.audio.microphoneActive')
    click('#btn-voice')
    page.uncheck('#voice-local')
    page.select_option('#voice-lang','en-IN')
    click('#voice-auto')
    def auto(text):
        wait('!mic.ended && g.audio.microphoneActive')
        ev('t=>mic.finish(t)', text)
    auto('e4')
    assert page.is_hidden('#voice-confirm')
    assert ev('g.audio.microphoneActive')
    auto('Wizard, d four')
    assert page.is_visible('#voice-confirm')
    auto('confirm')
    assert ev('!g.chess.history().length')
    auto('wizard confirm')
    wait("!g.isAnimating && g.chess.history().join()==='d4'")
    wait('!mic.ended')
    click('#voice-auto')
    assert ev('mic.aborted && !g.audio.microphoneActive')
    for src, to in [('d7','d5'), ('g1','f3'), ('g8','f6')]:
        ev('pair=>g.performMove(...pair)',[src,to])
    speak('Knight to d two')
    assert page.is_hidden('#voice-confirm') and page.locator('#voice-actions button').count()==3
    assert 'Knight from B1 or F3?' in page.inner_text('#voice-status')
    speak('F three')
    assert 'f3' in page.inner_text('#voice-status')
    speak('confirm')
    wait("!g.isAnimating && g.chess.history().at(-1)==='Nfd2'")
    speak('e6')
    assert page.is_visible('#voice-confirm')
    ev("g.prefs.endingCinematic='off';g.blackTimeMs=1;g.updateMatchClock()")
    wait('g.clockExpired')
    assert page.is_hidden('#voice-panel') and ev('g.chess.history().length===5')
    wait('g.matchEnded && !g.isEndingCinematic')
    ev("g.startConfiguredMatch('ai','w',300,0,'A')")
    wait('g.matchStarted && !g.appEl.inert && !g.camTween?.active')
    click('#btn-voice')
    speak('e4')
    click('#voice-confirm')
    wait('g.chess.history().length===1')
    assert page.is_disabled('#voice-talk')
    wait('g.chess.history().length===2 && !g.isAnimating')
    assert page.is_enabled('#voice-talk')
    assert not errors, errors
    print('Voice UI, turn safety, clarification, hands-free, timeout and audio passed.')


with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge',headless=True)
    try:
        check(browser)
    finally:
        browser.close()
