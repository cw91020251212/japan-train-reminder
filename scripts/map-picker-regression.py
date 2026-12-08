#!/usr/bin/env python3
"""Browser regression for the Japanese map (requires Python Playwright + Chromium).
Serve a production static export at BASE_URL before running this script.
Example: JTR_EXPORT=1 npm run build && python3 -m http.server 18762 --directory out
         python3 scripts/map-picker-regression.py http://127.0.0.1:18762/
"""
import sys
from urllib.parse import urlencode, urljoin
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:18762/'


def exact_result(frame, name):
    return frame.locator('#search-results button[data-point-id]').filter(has=frame.get_by_text(name, exact=True)).first


def choose_search(frame, name):
    frame.locator('#station-search').fill(name)
    exact_result(frame, name).click()


def assert_contains(locator, text):
    assert text in locator.inner_text(timeout=10000), (text, locator.inner_text())


def no_tiles(context):
    context.route('https://tile.openstreetmap.org/**', lambda route: route.abort())


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    for width, height in [(320, 568), (375, 667), (393, 852), (430, 932)]:
        context = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=True, has_touch=True)
        context.route('https://tile.openstreetmap.org/**', lambda route: route.abort())
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE, wait_until='domcontentloaded')
        page.get_by_role('button', name='日本', exact=True).click()
        page.locator('[data-line-picker-open]').click()
        frame = page.frame_locator('iframe[title="直接點車站的日本地圖"]')
        frame.locator('#station-search').wait_for(state='visible', timeout=30000)
        choose_search(frame, '横浜')
        assert page.locator('iframe').count() == 1
        frame.locator('#line-chooser').select_option(label='東急電鉄 · 東横線')
        choose_search(frame, '反町')
        assert page.locator('iframe').count() == 1, 'destination click must not close map'
        assert_contains(frame.locator('#selected-name'), '反町')
        assert frame.locator('#pick-destination').is_visible()
        assert frame.locator('#pick-destination').is_enabled()
        assert frame.locator('#map').bounding_box()['height'] >= 592
        frame.locator('#station-search').fill('東白楽')
        exact_result(frame, '東白楽').click()
        assert page.locator('iframe').count() == 1
        assert_contains(frame.locator('#selected-name'), '東白楽')
        frame.locator('#pick-destination').click()
        page.locator('iframe').wait_for(state='detached')
        assert_contains(page.locator('body'), '横浜')
        assert_contains(page.locator('body'), '東白楽')
        assert_contains(page.locator('body'), '東横線')
        if width == 393:
            page.get_by_role('button', name='更改上車站', exact=True).click()
            frame = page.frame_locator('iframe[title="直接點車站的日本地圖"]')
            frame.locator('#station-search').wait_for(state='visible')
            choose_search(frame, '反町')
            assert page.locator('iframe').count() == 1
            assert_contains(frame.locator('#selected-name'), '東白楽')
            assert_contains(frame.locator('#origin-label'), '反町')
            frame.locator('#pick-destination').click()
            page.locator('iframe').wait_for(state='detached')
            assert_contains(page.locator('body'), '反町')
            assert_contains(page.locator('body'), '東白楽')
        assert not errors, errors
        print(f'embedded {width}x{height}: selection remains on map, can revise, confirm and preserve identities; map >=592px OK', flush=True)
        context.close()

    # Reproduce the original standalone failure with a verified origin identity.
    context = browser.new_context(viewport={'width': 393, 'height': 852}, is_mobile=True, has_touch=True)
    no_tiles(context)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    query = urlencode({'select': 'destination', 'origin': '横浜', 'originIds': '["p1286:004628"]'})
    page.goto(urljoin(BASE, 'route-map/') + '?' + query, wait_until='domcontentloaded')
    page.locator('#line-chooser').wait_for(state='visible', timeout=30000)
    page.locator('#line-chooser').select_option(label='東急電鉄 · 東横線')
    dot = page.locator('.station-marker[data-point-id="p1286:004608"] .station-dot')
    dot.wait_for(state='visible', timeout=15000)
    dot.click()
    assert '/route-map/' in page.url, 'tapping an along-line dot must not leave standalone map'
    assert_contains(page.locator('#origin-label'), '横浜')
    assert_contains(page.locator('#selected-name'), '反町')
    assert page.locator('#pick-destination').is_visible()
    page.locator('#pick-destination').click()
    page.wait_for_url(lambda u: '/route-map/' not in u, timeout=10000)
    journey = page.locator('[data-ticket-journey="on"]')
    journey.wait_for(state='visible', timeout=15000)
    station_names = journey.locator('.journey-station-name')
    assert station_names.count() == 2
    assert station_names.nth(0).inner_text() == '横浜'
    assert station_names.nth(1).inner_text() == '反町'
    assert_contains(journey.locator('.journey-line'), '東横線')
    assert not errors, errors
    print('standalone origin→along-line dot: remains on map until confirmation, then returns exact Yokohama→Tanmachi identity', flush=True)
    context.close()

    # Test a physical rendered station dot without a label, not a search result.
    context = browser.new_context(viewport={'width': 393, 'height': 852}, is_mobile=True, has_touch=True)
    context.route('https://tile.openstreetmap.org/**', lambda route: route.abort())
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(urljoin(BASE, 'route-map/'), wait_until='domcontentloaded')
    page.locator('#station-search').wait_for(state='visible', timeout=30000)
    candidates = page.locator('.station-marker[data-point-id]').evaluate_all('els => els.filter(e => !e.querySelector(".station-name")).map(e => {const r=e.getBoundingClientRect(), d=e.querySelector(".station-dot").getBoundingClientRect(), hit=document.elementFromPoint(d.x+d.width/2,d.y+d.height/2); return {id:e.dataset.pointId,name:e.dataset.mapStation,w:r.width,h:r.height,hit:hit===e.querySelector(".station-dot"),x:d.x+d.width/2,y:d.y+d.height/2}}).filter(e=>e.hit && e.x>35 && e.x<innerWidth-20 && e.y>100 && e.y<innerHeight-100)')
    assert candidates, 'no visible unlabeled station dot available to test'
    c = candidates[0]
    assert c['w'] == 20 and c['h'] == 20, c
    page.locator(f'.station-marker[data-point-id="{c["id"]}"] .station-dot').click()
    assert_contains(page.locator('#selected-name'), c['name'])
    assert '/route-map/' in page.url, 'physical dot click must not navigate'
    assert page.locator('#pick-destination').is_visible()
    print(f'standalone: actual unlabeled dot {c["name"]} clicked exact identity; hitbox 20x20; remains on map', flush=True)
    page.locator('#pick-destination').click()
    page.wait_for_url(lambda u: '/route-map/' not in u, timeout=10000)
    journey = page.locator('[data-map-next="origin"] .journey-route')
    journey.wait_for(state='visible', timeout=15000)
    assert_contains(journey, c['name'])
    assert_contains(page.locator('body'), '日本')
    assert not errors, errors
    print('standalone: only confirmation returns to Japanese reminder, preserving selected station', flush=True)
    context.close()
    browser.close()
