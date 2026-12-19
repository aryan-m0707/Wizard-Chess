"""Optional browser regression. Run against npm run preview -- --port 4174.
Requires Python Playwright and Edge on the test machine only.
"""
import sys
from playwright.sync_api import sync_playwright


def run(browser):
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    page.set_default_timeout(45000)
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    page.on("response", lambda r: failures.append(r.url) if r.status >= 400 else None)
    port = int(sys.argv[1]) if len(sys.argv)>1 else 4174
    page.goto(f"http://127.0.0.1:{port}/")

    def ready(hall):
        page.wait_for_selector("#arena-loading", state="hidden")
        page.wait_for_selector(f'#app[data-environment="{hall}"]')
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def choose(hall, menu=False, cancel=False):
        page.tap("#btn-menu-play" if menu else "#btn-new-game")
        page.tap("#nm-mode-select [data-mode=local]")
        assert page.locator(".arena-option:visible").count() == 4
        page.tap(f'input[name=arena][value="{hall}"]')
        page.tap("#btn-cancel-new-match" if cancel else "#btn-confirm-new-match")

    ready("B")
    assert page.evaluate("window.__WIZARD_CHESS_DEBUG__ === undefined")
    choose("C", menu=True)
    ready("C")
    page.wait_for_selector("#time-white.running")
    choose("A", cancel=True)
    ready("C")
    page.reload()
    ready("C")
    page.set_viewport_size({"width": 820, "height": 720})
    choose("A", menu=True)
    ready("A")
    page.set_viewport_size({"width": 844, "height": 390})
    choose("legacy")
    ready("legacy")
    page.set_viewport_size({"width": 1280, "height": 720})
    choose("B")
    ready("B")
    page.route("**/assets/meridian-*.glb", lambda route: route.abort())
    page.reload()
    ready("legacy")
    assert "Legacy Cathedral" in page.locator("#arena-notice").text_content()
    assert not failures, failures
    print("Default, touch selection, cancel, persistence, legacy and failed asset fallback passed.")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        edge = playwright.chromium.launch(channel="msedge", headless=True)
        try:
            run(edge)
        finally:
            edge.close()
