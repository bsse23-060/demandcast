from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import os
ROOT=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=ROOT))
Thread(target=server.serve_forever,daemon=True).start()

def check_local_history_while_waiting(browser, base, artifact, sample=False):
    """Hold a real HTTP response open; offline forecasting must not wait for it."""
    page = browser.new_page(accept_downloads=True)
    held = []
    try:
        page.route("**/data/" + artifact, lambda route: held.append(route))
        with page.expect_request(lambda request: request.url.endswith("/data/" + artifact)):
            page.goto(base, wait_until="domcontentloaded")
        if sample:
            page.locator("#custom-sample").click()
            page.wait_for_function("document.querySelector('#custom-heading').textContent.includes('60 observations')")
            expected = ("2011-03-02", "1851,1917,", 55)
        else:
            page.locator("#custom-history").fill(
                "date,count\n" + "\n".join(f"2024-02-{21+i},{i+1}" for i in range(8)))
            page.locator("#custom-run").click()
            expected = ("2024-02-29", "8,2,5", 3)
        date, forecast, lines = expected
        assert date in page.locator("#custom-heading").text_content(), (
            f"Local forecast inactive while {artifact} response is pending")
        assert len(held) == 1
        assert page.locator("#audit-baseline").is_disabled()
        with page.expect_download() as download:
            page.locator("#custom-export").click()
        data = Path(download.value.path()).read_text().splitlines()
        assert len(data) == lines
        assert data[-1].startswith(f"{date},forecast,,{forecast}")
        # Let reference initialization finish after the calculation. Neither
        # the selected input nor its valid export should be reset on arrival.
        held[0].continue_()
        page.wait_for_function("document.querySelectorAll('#audit-months tr').length === 6")
        assert date in page.locator("#custom-heading").text_content()
        assert page.locator("#custom-export").is_enabled()
    finally:
        page.close()

try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None,channel=os.environ.get("PLAYWRIGHT_CHANNEL"),args=["--no-sandbox"])
        base = f"http://127.0.0.1:{server.server_port}/"
        check_local_history_while_waiting(browser, base, "results.json")
        check_local_history_while_waiting(browser, base, "audit.json", sample=True)
        page=browser.new_page(viewport={"width":1440,"height":1100},accept_downloads=True)
        errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        stalled=browser.new_page()
        stalled.route("**/data/results.json",lambda route: route.abort())
        stalled.goto(f"http://127.0.0.1:{server.server_port}/")
        stalled.wait_for_function("document.querySelector('#chartnote').textContent.includes('Could not load')")
        assert stalled.locator("#month").is_disabled() and stalled.locator("#download").is_disabled()
        stalled.locator("#chart").click()
        stalled.close()
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        page.wait_for_function("document.getElementById('headline').textContent === '825'")
        assert page.locator("#scores tr").count()==4
        page.wait_for_function("document.querySelectorAll('#audit-months tr').length===6")
        assert page.locator("#custom-export").is_disabled()
        page.locator("#custom-sample").click()
        page.wait_for_function("document.querySelectorAll('#custom-rows tr').length===3")
        assert "60 observations" in page.locator("#custom-heading").text_content()
        assert "2011-03-02" in page.locator("#custom-heading").text_content()
        with page.expect_download() as custom_info:page.locator("#custom-export").click()
        assert custom_info.value.suggested_filename=="demandcast-history-2011-03-02.csv"
        custom_lines=Path(custom_info.value.path()).read_text().splitlines()
        assert len(custom_lines)==55 and custom_lines[1].startswith("2011-01-08,backtest,")
        assert custom_lines[-1].startswith("2011-03-02,forecast,,1851,1917,")
        page.locator("#custom-history").fill("date,count\n2024-01-01,5")
        assert page.locator("#custom-export").is_disabled()
        page.locator("#custom-run").click()
        assert page.locator("#custom-export").is_disabled()
        assert page.locator("#custom-rows tr").count()==0
        assert "8–10,000" in page.locator("#custom-status").text_content()

        assert page.locator("#audit-delta").text_content()=="+15.15"
        assert "spans zero" in page.locator("#audit-note").text_content()
        page.select_option("#audit-baseline","lastweek")
        assert page.locator("#audit-delta").text_content()=="+304.86"
        page.get_by_role("button", name="2012-10", exact=True).click()
        assert page.locator("#month").input_value()=="2012-10"
        page.select_option("#audit-baseline","yesterday")
        page.select_option("#month","2012-10")
        assert page.locator("#day").get_attribute("max")=="30"
        page.locator("#day").evaluate("(el)=>{el.value=0;el.dispatchEvent(new Event('input'))}")
        assert page.locator("#date").text_content()=="2012-10-01"
        # A wide viewport letterboxes the SVG. Pointer selection must use actual SVG coordinates.
        page.locator("#chart").evaluate("(svg)=>{svg.style.width='900px';svg.style.maxWidth='100%';svg.style.height='120px'}")
        page.locator("#chart").scroll_into_view_if_needed()
        target = page.locator("#chart").evaluate("(svg)=>{const p=new DOMPoint(880,200).matrixTransform(svg.getScreenCTM());return {x:p.x,y:p.y}}")
        page.mouse.click(target["x"],target["y"])
        assert page.locator("#date").text_content()=="2012-10-31"
        page.locator("#chart").evaluate("svg=>svg.removeAttribute('style')")
        page.uncheck("#showband")
        assert page.locator("#chart polygon").count()==0
        page.check("#showband")
        with page.expect_download() as info:page.click("#download")
        assert info.value.suggested_filename=="demandcast-2012-10.csv"
        lines=Path(info.value.path()).read_text().splitlines()
        assert len(lines)==32 and lines[1].startswith('2012-10-01,')
        page.locator(".period-diagnostic summary").click()
        assert page.locator("#worst-days tr").count()==5
        worst=page.locator("#worst-days button").first.text_content()
        page.locator("#worst-days button").first.click()
        assert page.locator("#date").text_content()==worst
        assert "31 days" in page.locator("#diagnostic-summary").inner_text()
        page.locator(".period-diagnostic summary").click()
        page.select_option("#month","all")
        if os.getenv("UPDATE_SCREENSHOTS"):page.screenshot(path=str(ROOT/"docs/dashboard.png"),full_page=True)
        mobile=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
        mobile.goto(f"http://127.0.0.1:{server.server_port}/")
        mobile.wait_for_function("document.getElementById('headline').textContent === '825'")
        mobile.wait_for_function("document.querySelectorAll('#audit-months tr').length===6")
        assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        mobile.select_option("#audit-baseline","average")
        assert mobile.locator("#audit-delta").text_content()=="+46.63"
        mobile.select_option("#audit-baseline","yesterday")
        if os.getenv("UPDATE_SCREENSHOTS"):mobile.screenshot(path=str(ROOT/"docs/mobile.png"),full_page=True)
        assert not errors,errors
        browser.close()
finally:server.shutdown()
print("Desktop/mobile, date inspection, paired audit, baseline/envelope chart and CSV export verified.")
