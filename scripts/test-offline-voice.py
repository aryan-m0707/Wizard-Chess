"""Production preview on 4185, Chromium browser path and synthetic WAV as arguments.
The WAV should say "Knight to F three", with silence before and after.
Only simulated audio devices are used.
"""
from pathlib import Path
import sys
from phase5 import open_game, start, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=sys.argv[1], headless=True, args=[
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--use-file-for-fake-audio-capture=' + str(Path(sys.argv[2]).resolve(strict=True)),
    ])
    try:
        page, errors = open_game(browser)
        start(page, 'A')
        requests = []
        page.on('request', lambda r: requests.append(r.url))
        page.click('#btn-voice')
        page.wait_for_selector('#voice-engine')
        assert page.is_hidden('#voice-talk')
        page.evaluate("""() => {
          window.progressSeen = false
          const bar = document.querySelector('#voice-progress')
          new MutationObserver(() => {if (bar.value > 0) window.progressSeen = true})
            .observe(bar, {attributes:true})
        }""")
        assert not any('vosk-' in u or 'india04' in u for u in requests)
        page.click('#voice-engine')
        page.wait_for_function("document.querySelector('#voice-privacy').textContent.includes('Indian English')")
        assert page.evaluate('window.progressSeen')
        page.click('#voice-auto')
        page.wait_for_function("g.chess.history().join()==='Nf3' && !g.isAnimating",timeout=14000)
        page.click('#voice-close')
        assert page.evaluate('!g.audio.microphoneActive')
        page.route('**/india04.tar.gz', lambda route: route.abort())
        page.reload()
        page.wait_for_function('window.g && g.assetsReady && !g.appEl.inert')
        start(page, 'A')
        page.keyboard.press('Space')
        page.wait_for_selector('#voice-talk:enabled')
        assert page.is_hidden('#voice-engine')
        page.keyboard.down('Space')
        page.wait_for_selector('#voice-panel[data-listening]')
        page.wait_for_timeout(3000)
        page.keyboard.up('Space')
        page.wait_for_function("g.chess.history().join()==='Nf3' && !g.isAnimating",timeout=14000)
        assert not errors,errors
        print('Knight to F three played directly via hands-free and Space.')
    finally:
        browser.close()
