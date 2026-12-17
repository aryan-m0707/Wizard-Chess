"""Additional matched views and quick measurements between milestones."""
from pathlib import Path
import sys
from phase5 import open_game, start, wide, sync_playwright, SAMPLE


def capture(browser, out, halls):
    out.mkdir(exist_ok=True,parents=True)
    page, errors = open_game(browser)
    page.evaluate("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    for hall in halls:
        page.set_viewport_size(dict(width=1440,height=900))
        start(page,hall)
        wide(page)
        for name,angle in [('apse',0),('aisle',1.570796),('crossing',.46)]:
            page.evaluate("""a=>{g.camera.position.setFromSphericalCoords(g.controls.maxDistance,g.controls.maxPolarAngle,a)
                  .add(g.controls.target)}""",angle)
            page.wait_for_timeout(350)
            page.screenshot(path=out/(hall+'-'+name+'.jpg'),quality=93)
        if '--bench' in sys.argv:
            print(hall,page.evaluate(SAMPLE,['orbit',4000]),flush=True)
        page.set_viewport_size(dict(width=390,height=844))
        start(page,hall)
        page.screenshot(path=out/(hall+'-portrait.jpg'),quality=90)
        page.set_viewport_size(dict(width=1280,height=720))
        start(page,hall)
        page.evaluate('g.setCameraPreset(3)')
        page.wait_for_timeout(900)
        page.screenshot(path=out/(hall+'-reverse.jpg'),quality=90)
        assert not errors,errors


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        try:
            capture(browser,Path(sys.argv[1]),sys.argv[2])
        finally:
            browser.close()
