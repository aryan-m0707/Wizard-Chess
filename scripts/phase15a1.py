"""Compare two Vite production previews on the same GPU. Requires Python Playwright."""
import argparse
import json
from pathlib import Path
from phase5 import open_game, start, sync_playwright
from phase15a import PROBE, summarize

# Use the original timer and draw-call attribution. Add a reversible dolly and
# record each LOD transition, including any switch inside a capture.
PATHS = """()=>{
  let distance, initial, target, changes, level, phase, started;
  const loop = g.animateLoop;
  window.runPath = name => {
    phase = name;
    started = undefined;
    initial = g.camera.position.clone();
    target = g.controls.target.clone();
    distance = initial.distanceTo(target);
    changes = [];
    level = g.pieceInstances.level;
    measure(0);
  };
  window.endPath = () => {
    const data = finishSample();
    phase = '';
    return {...data, changes, heapBytes: performance.memory?.usedJSHeapSize};
  };
  g.animateLoop = t => {
    started ??= t;
    const u = Math.min(1, (t-started)/6000);
    if (phase==='orbit') {
      g.camera.position.setFromSphericalCoords(g.controls.maxDistance,1.21,u*2*Math.PI).add(target);
    } else if (phase==='zoom') {
      const radius = distance - (distance - g.controls.minDistance)*Math.sin(Math.PI*u)**2;
      g.camera.position.copy(initial).sub(target).setLength(radius).add(target);
    }
    loop(t);
    if (phase && level!==g.pieceInstances.level) {
      level = g.pieceInstances.level;
      changes.push({ms:t-started,level,combat:g.animator.capturing});
    }
  };
}"""


def run(browser, port, out, touch, seconds):
    page, errors = open_game(browser, port=port)
    try:
        ev = page.evaluate
        width, height, tier = (390, 844, 'medium') if touch else (1920, 1080, 'high')
        page.set_viewport_size(dict(width=width, height=height))
        ev('tier=>g.setGraphicsQuality(tier)', tier)
        page.wait_for_function('!g.pendingTier')
        # Load masters for the measured tier, even if Auto chose another at boot.
        page.reload()
        page.wait_for_function('window.g && g.assetsReady && !g.appEl.inert')
        assert ev('g.effectiveQuality') == tier
        gpu = ev("""()=>{const gl=g.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
          return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'masked'}""")
        ev(PROBE)
        ev(PATHS)
        results = []
        for style in ['classic', 'manhwa']:
            ev('s=>g.selectStyle(s)', style)
            for hall in ['A', 'B', 'C', 'legacy']:
                setup = start(page, hall)
                for phase in ['idle', 'orbit', 'zoom', 'moves', 'capture', 'sustain']:
                    if phase in ('idle', 'zoom', 'moves'):
                        ev('g.setCameraPreset(0)')
                        page.wait_for_timeout(6500)
                        page.wait_for_function('!g.pieceInstances.request && !g.pieceInstances.pending')
                    if phase == 'orbit':
                        ev('g.camera.position.setFromSphericalCoords(g.controls.maxDistance,1.21,0).add(g.controls.target)')
                        page.wait_for_timeout(800)
                    ev('name=>runPath(name)', phase)
                    if phase in ('moves', 'capture', 'sustain'):
                        sequence = {'moves': ['e2e4', 'd7d5'], 'capture': ['e4d5'],
                                    'sustain': ['g8f6', 'g1f3', 'c7c6', 'd2d4', 'c6d5', 'f1d3']}[phase]
                        for move in sequence:
                            ev('m=>g.performMove(m.slice(0,2),m.slice(2))', move)
                            page.wait_for_timeout(seconds * 1000 / len(sequence) if phase == 'sustain' else 500)
                    else:
                        page.wait_for_timeout(6000)
                    sample = ev('endPath()')
                    assert not any(x['combat'] for x in sample['changes']), sample['changes']
                    assert len(sample['data']) >= 2, 'Insufficient rendered frames'
                    stats = summarize(sample)
                    if not touch:
                        assert (stats['width'], stats['height']) == (1632, 918), stats
                    assert not errors, errors
                    results.append(dict(style=style, hall=hall, phase=phase, setup=setup, **stats))
                    print(port, tier, style, hall, phase, stats['fps'], stats['low'], stats['gpu'], flush=True)
                    out.write_text(json.dumps(dict(renderer=gpu, tier=tier, samples=results), indent=2)+'\n')
                assert ev('g.chess.history().length===9 && !g.isAnimating')
    finally:
        page.close()


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('before', type=int)
    cli.add_argument('after', type=int)
    cli.add_argument('output', type=Path)
    cli.add_argument('--seconds', type=int, default=30, help='additional dwell time per sustained game')
    cli.add_argument('--channel', choices=['msedge', 'chrome'], default='msedge')
    args = cli.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        for mobile in [False, True]:
            for label, port in [('before', args.before), ('after', args.after)]:
                instance = pw.chromium.launch(channel=args.channel, headless=True,
                                              args=['--touch-events=enabled'] if mobile else [])
                try:
                    name = label + ('-touch.json' if mobile else '-high.json')
                    run(instance, port, args.output / name, mobile, args.seconds)
                finally:
                    instance.close()
