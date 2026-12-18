"""Exercise production controls and capture review stills on port 4185."""
from pathlib import Path
import sys
from phase5 import open_game, start, sync_playwright
from phase5b import BENCH

dest = Path('phase-5b/refinement/review')
dest.mkdir(parents=True, exist_ok=True)


def camera(page):
    ev = page.evaluate
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    for hall in 'AC':
        start(page, hall)
        ev("window.roofs=g.cathedral.group.children[0].children.filter(p=>p.name==='Groin vault')")
        assert ev("roofs.length>0 && roofs.every(p=>!p.visible)")
        page.mouse.move(198, 270)
        page.mouse.down()
        page.mouse.move(198, 433, steps=14)
        page.mouse.up()
        page.wait_for_timeout(1700)
        print(hall, ev('[g.camera.position.toArray(),g.controls.target.toArray(),g.camera.fov]'))
        assert ev("g.camera.position.y>0 && g.controls.target.y>g.camera.position.y+4 && roofs.every(p=>p.visible)")
        page.screenshot(path=str(dest/f'{hall}-drag.jpg'),quality=92)
        print(hall,ev(BENCH,['idle',1300]))
        for name, yaw, pitch, distance in [('nave',0,2.17,32),('aisle',1.5708,2.2,32),('high',.32,2.42,16)]:
            ev("""([theta,phi,r])=>{
              g.camera.position.setFromSphericalCoords(r,phi,theta).add(g.controls.target)
              g.controls.update()
            }""",[yaw,pitch,distance])
            page.wait_for_timeout(400)
            assert ev("g.camera.position.y>.7 && roofs.every(p=>p.visible)")
            page.screenshot(path=str(dest/f'{hall}-{name}.jpg'),quality=92)
        ev('g.setCameraPreset(0)')
        page.wait_for_timeout(950)
        assert ev('g.controls.target.y<.401 && roofs.every(p=>!p.visible)')
    for w,h in [(1440,900),(820,720),(390,844)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(900)
        assert ev('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=str(dest/f'board-{w}.jpg'), quality=90)
        ev("g.camera.position.setFromSphericalCoords(21,2.24,0).add(g.controls.target);g.controls.update()")
        page.wait_for_timeout(500)
        assert ev('roofs.every(p=>p.visible)')
        page.screenshot(path=str(dest/f'vault-{w}.jpg'), quality=90)


if __name__=='__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        page, errors = open_game(browser)
        camera(page)
        assert not errors, errors
        browser.close()
