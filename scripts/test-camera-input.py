"""Real orbit, wheel and touch input against the production preview."""
from phase5 import open_game, start, sync_playwright
from phase5b import BENCH

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True)
    page, errors = open_game(browser)
    ev = page.evaluate
    # Compare the same 100 ms of travel at three different frame intervals.
    samples = ev("""()=>[30,60,120].map(fps=>{
        const controls=g.controls;
        const start=g.camera.position.clone();
        controls._handleMouseWheel({deltaY:300});
        for(let frame=0;frame<fps/10;frame++) controls.advanceWheelZoom(1/fps);
        const distance=controls.getDistance();
        g.camera.position.copy(start);
        controls.cancelWheelZoom();
        return distance;
    })""")
    assert max(samples)-min(samples)<1e-8,samples
    print('Radius at 100 ms for 30/60/120 FPS:',samples,flush=True)
    session = page.context.new_cdp_session(page)
    for hall in ['A', 'B', 'C', 'legacy']:
        page.set_viewport_size(dict(width=1280,height=720))
        start(page,hall)
        page.wait_for_function('!g.camTween?.active')
        y = ev('g.camera.position.y')
        for begin,end in [(200,245),(245,200)]:
            page.mouse.move(100,begin)
            page.mouse.down()
            page.mouse.move(100,end,steps=8)
            page.mouse.up()
            page.wait_for_timeout(1100)
            height = ev('g.camera.position.y')
            assert (height-y)*(end-begin)>0,(hall,y,height)
            y = height
        yaw = ev('g.controls.getAzimuthalAngle()')
        page.mouse.move(100,200)
        page.mouse.down()
        page.mouse.move(136,200,steps=8)
        page.mouse.up()
        page.wait_for_timeout(900)
        assert ev('g.controls.getAzimuthalAngle()') < yaw
        radius = ev('g.controls.getDistance()')
        page.mouse.wheel(0,-420)
        page.wait_for_function('g.controls.wheelRadius>0')
        assert ev('g.controls.getDistance()>g.controls.wheelRadius')
        page.wait_for_function('!g.controls.wheelRadius')
        close = ev('g.controls.getDistance()')
        assert close < radius
        for _ in range(4):
            page.mouse.wheel(0,-300)
        page.mouse.wheel(0,500)
        page.wait_for_function('g.controls.wheelDirection===1')
        assert ev('g.controls.wheelRadius>=g.controls.getDistance()')
        page.wait_for_function('!g.controls.wheelRadius')
        if hall=='B':
            stats=ev(BENCH,['idle',1500])
            print('Desktop idle FPS:',stats['fps'],flush=True)
            page.screenshot(path='node_modules/camera-wheel.jpg')
        page.set_viewport_size(dict(width=390,height=844))
        session.send('Emulation.setTouchEmulationEnabled',dict(enabled=True))
        def gesture(frames):
            for i,points in enumerate(frames):
                session.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',touchPoints=points))
            session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
            page.wait_for_timeout(1000)
        y=ev('g.camera.position.y')
        gesture([[dict(x=54,y=200+i*3)] for i in range(12)])
        assert ev('g.camera.position.y')>y
        radius=ev('g.controls.getDistance()')
        gesture([[dict(id=0,x=100-i*4,y=242),dict(id=1,x=270+i*4,y=242)] for i in range(10)])
        assert ev('g.controls.getDistance()')<radius
        if hall=='B':
            page.screenshot(path='node_modules/camera-pinch.jpg')
        assert ev('!g.isDraggingPiece && !g.chess.history().length')
        session.send('Emulation.setTouchEmulationEnabled',dict(enabled=False))
        print(hall,'mouse, wheel burst and reversal, touch and pinch passed',flush=True)
    assert not errors,errors
    browser.close()
