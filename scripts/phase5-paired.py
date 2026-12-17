"""Alternate two production bundles with identical public assets and HTML."""
from pathlib import Path
import sys
import json
from phase5 import open_game, start, wide, SAMPLE, sync_playwright


def pause(page):
    # Invoke the game's existing hidden-page guard only on the inactive tab.
    page.evaluate("Object.defineProperty(document,'hidden',{value:true, configurable:true}); void 0")


def compare(browser, reference, out):
    pages = {}
    errors = []
    rows = []
    for name, bundle in [('before', reference), ('after', None)]:
        page, issues = open_game(browser, bundle)
        pages[name] = page
        errors.append(issues)
        page.evaluate("g.setGraphicsQuality('high')")
        page.wait_for_function('!g.pendingTier')
        pause(page)
    for mode in ['direct','orbit']:
        for i,hall in enumerate('ABC'):
            order=['before','after']
            if (i % 2 == 1) != (mode == 'orbit'):
                order.reverse()
            for key in order:
                page=pages[key]
                page.bring_to_front()
                page.evaluate('delete document.hidden')
                page.wait_for_function('!document.hidden')
                if mode=='orbit':
                    page.set_viewport_size(dict(width=1440,height=900))
                    page.evaluate("g.setGraphicsQuality('high')")
                start(page,hall)
                if mode=='direct':
                    page.evaluate('g.prefs.bloomIntensity=0;g.applyGraphicsSettings()')
                    page.wait_for_timeout(750)
                    data=page.evaluate(SAMPLE,['play',9000])
                else:
                    wide(page)
                    data=page.evaluate(SAMPLE,['orbit',8000])
                pause(page)
                assert not any(errors),errors
                row=dict(build=key,hall=hall,mode=mode,**{k:round(v,2) if type(v) is float else v for k,v in data.items()})
                rows.append(row)
                print(row,flush=True)
                out.write_text(json.dumps(rows,indent=2)+'\n')


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        try:
            compare(browser,Path(sys.argv[1]),Path(sys.argv[2]))
        finally:
            browser.close()
