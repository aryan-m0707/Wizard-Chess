"""Production preview on 4185, Chromium browser path and synthetic WAV as arguments.
The WAV should say "Knight to F three", with silence before and after.
Optional second WAV: 46 seconds silence, "Knight to F six", two seconds
silence, "Knight takes on E five", then at least four seconds silence.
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
        page.evaluate("""() => {
          const button = document.querySelector('#voice-auto')
          const panel = document.querySelector('#voice-panel')
          const move = g.chess.move.bind(g.chess)
          const times = window.voiceTimes = {}
          button.addEventListener('click', () => times.start = performance.now(), {capture:true})
          new MutationObserver(() => {
            if (panel.hasAttribute('data-listening')) times.ready ??= performance.now() - times.start
          }).observe(panel,{attributes:true,attributeFilter:['data-listening']})
          g.chess.move = (...args) => {
            const before = performance.now()
            const result = move(...args)
            times.board = performance.now() - times.start
            times.apply = performance.now() - before
            return result
          }
        }""")
        page.click('#voice-auto')
        page.wait_for_function("g.chess.history().join()==='Nf3' && !g.isAnimating",timeout=14000)
        print('Synthetic Nf3 milliseconds', page.evaluate("""() => ({
          ...voiceTimes, animated: performance.now()-voiceTimes.start
        })"""))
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

    if len(sys.argv) > 3:
        browser = p.chromium.launch(executable_path=sys.argv[1], headless=True, args=[
            '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
            '--use-file-for-fake-audio-capture=' + str(Path(sys.argv[3]).resolve(strict=True)),
        ])
        try:
            page, errors = open_game(browser)
            start(page, 'A')
            page.evaluate("""() => {
              for (const move of ['e4','e5','Nf3','Nc6']) g.chess.move(move)
              g.syncBoardFromChess()
              const devices = navigator.mediaDevices
              const original = devices.getUserMedia.bind(devices)
              window.streams = []
              devices.getUserMedia = async opts => {
                const stream = await original(opts)
                streams.push(stream)
                return stream
              }
            }""")
            page.click('#btn-voice')
            page.click('#voice-engine')
            page.click('#voice-auto:enabled')
            page.wait_for_selector('#voice-panel[data-listening]')
            page.wait_for_function("document.querySelector('#voice-status').textContent.includes('Heard')", timeout=55000)
            print(page.inner_text('#voice-status'))
            assert page.evaluate('streams.length===1 && streams[0].active && g.chess.history().length===4')
            page.wait_for_function("g.chess.history().at(-1)==='Nxe5'", timeout=10000)
            assert page.evaluate('streams.length===1 && !streams[0].active')
            assert not errors, errors
            print('Single stream survived silence and rejection, then played Nxe5 and stopped.')
        finally:
            browser.close()
