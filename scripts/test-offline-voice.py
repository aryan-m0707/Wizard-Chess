"""Production preview on 4185, Chromium browser path and synthetic WAV as arguments.
The WAV should say "Wizard move pawn to E four", with silence before and after.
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
        assert not any('vosk-' in u or 'india04' in u for u in requests)
        page.click('#voice-engine')
        page.wait_for_function("document.querySelector('#voice-privacy').textContent.includes('Indian English')")
        page.click('#voice-auto')
        page.wait_for_selector('#voice-confirm', timeout=14000)
        assert 'e4' in page.inner_text('#voice-status')
        assert page.evaluate('g.chess.history().length===0')
        page.click('#voice-confirm')
        page.wait_for_function("g.chess.history().join()==='e4' && !g.isAnimating")
        page.click('#voice-close')
        assert page.evaluate('!g.audio.microphoneActive')
        assert not errors,errors
        print('Synthetic WAV passed through local WASM, preview, confirmation and legal move.')
    finally:
        browser.close()
