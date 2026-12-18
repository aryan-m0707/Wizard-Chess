"""Matched production workloads for the final Phase 5B pass. Use port 4185."""
import json
from pathlib import Path
import sys
from phase5 import SAMPLE, open_game, start, sync_playwright
from phase5b import BENCH, FIXTURE, ATTACKS

ROOT = Path("phase-5b/final-pass")
HALLS = ['A', 'B', 'C', 'legacy']


def measure(page, folder):
    rows = []
    ev = page.evaluate
    folder.mkdir(exist_ok=True, parents=True)

    def log(action, sample):
        rows.append(dict(hall=hall, action=action, **{
            k: round(v, 2) if isinstance(v, float) else v for k, v in sample.items()}))
        (folder / 'results.json').write_text(json.dumps(rows, indent=2)+'\n')

    for tier in ['high', 'medium', 'low']:
        ev('q=>g.setGraphicsQuality(q)', tier)
        page.wait_for_function('!g.pendingTier')
        for hall in HALLS:
            start(page, hall)
            if tier == 'high':
                log('idle', ev(BENCH, ['idle', 1600]))
                page.screenshot(path=str(folder / (hall+'-board.jpg')), quality=90)
                ev('g.camera.position.setFromSphericalCoords(20,1.19,0).add(g.controls.target)')
                page.wait_for_timeout(400)
                log('orbit', ev(SAMPLE.replace('g.controls.maxDistance,1.21','20,1.19'), ['orbit', 3500]))
                ev('g.setCameraPreset(0)')
                page.wait_for_timeout(910)
            for piece in 'bq':
                ev(FIXTURE, [piece, ATTACKS[piece]])
                page.wait_for_timeout(500)
                log(piece, ev(BENCH, [ATTACKS[piece],0]))
                assert ev("s=>g.pieceRigs.get(s)?.color==='w'",ATTACKS[piece][2:])
                page.wait_for_timeout(500)
            print(hall, tier, [r['fps'] for r in rows[-(4 if tier=='high' else 2):]], flush=True)
    ev("g.setGraphicsQuality('high')")
    page.wait_for_function('!g.pendingTier')
    hall = 'B'
    start(page, hall)
    for _ in range(3):
        for piece in 'bq':
            log('preview-'+piece,ev(BENCH,[piece,0]))
            assert ev('g.pieceRigs.size===32 && !g.vfx.combat.activeCount')
            page.wait_for_timeout(450)


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge',headless=True)
        page, errors = open_game(browser)
        measure(page,ROOT/sys.argv[1])
        assert not errors,errors
        browser.close()
