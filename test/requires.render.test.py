"""UI test (headless): a toggle with "requires" is disabled while its master toggle is off.
python test/requires.render.test.py. Expects a finished build in dist/ (npm run build). Own config."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import expect, sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import frame, on_foot, send, telemetry_js

srv = http.server.ThreadingHTTPServer(
    ("127.0.0.1", 8148), functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
expect.set_options(timeout=1500)

LIGHTS = "vehicle.state.lights_enabled"
config = {"pages": [{"id": "p", "title": "P", "panels": [{"id": "pl", "title": "SYS", "widgets": [
    {"type": "toggle", "id": "pwr", "label": "POWER", "keys": ["U"], "initial": True},
    {"type": "toggle", "id": "wpn", "label": "WPN", "keys": ["P"], "initial": True, "requires": "pwr"},
    {"type": "toggle", "id": "act", "label": "RADAR", "keys": ["R"], "action": "v_radar", "initial": True, "requires": "pwr"},
    {"type": "toggle", "id": "lamp", "label": "LAMP", "trigger": "v_lights", "actionOnly": True, "requires": "pwr",
     "telemetry": LIGHTS, "segments": ["Lights off", "Lights on"]},
]}]}]}

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 2560, "height": 720})
    page.add_init_script(f"""
      window.__calls = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__calls.push(keys.join("+")); return {{ ok: true }}; }},
        triggerAction: async (action) => {{ window.__calls.push(action); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry_js()},
      }};
    """)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8148/")

    toggle = lambda label: page.locator(f'label:has-text("{label}")')
    lamp = page.locator("[data-segments='lamp']")
    dependents = {"WPN": toggle("WPN"), "RADAR": toggle("RADAR"), "LAMP": lamp}
    is_on = lambda label: toggle(label).locator("input").is_checked()
    calls = lambda: page.evaluate("window.__calls.splice(0)")

    def press(el, ms=0):
        el.dispatch_event("pointerdown")
        page.wait_for_timeout(ms)
        el.dispatch_event("pointerup")
        page.wait_for_timeout(100)

    def all_disabled(disabled):
        for el in dependents.values():
            expect(el).to_have_attribute("aria-disabled", str(disabled).lower())
            expect(el).to_have_css("opacity", "0.35" if disabled else "1")

    toggle("WPN").wait_for()
    send(page, frame({LIGHTS: True}))
    all_disabled(False)

    # master off: a tap and a long press send nothing, the status bar says why
    press(toggle("POWER"))
    assert calls() == ["U"] and not is_on("POWER")
    all_disabled(True)
    for label, el in dependents.items():
        for ms in (0, 700):
            press(el, ms)
            assert calls() == [], f"{label} sends nothing ({ms} ms)"
            expect(page.get_by_text(f"{label}: DISABLED WHILE POWER IS OFF")).to_be_visible()

    # on again: everything as it was before, and it works
    press(toggle("POWER"))
    assert calls() == ["U"]
    all_disabled(False)
    assert is_on("WPN") and is_on("RADAR"), "neither tap nor long press changed the hidden state"
    expect(lamp.locator("[data-selected=true]")).to_have_text("Lights on")
    for el in dependents.values():
        press(el)
    assert calls() == ["P", "R", "v_lights"] and not is_on("WPN") and not is_on("RADAR")

    # on foot the lock is the reason, not the master
    press(toggle("POWER"))
    send(page, frame(on_foot()))
    calls()
    press(toggle("WPN"))
    assert calls() == []
    expect(page.get_by_text("ON FOOT - SHIP CONTROLS LOCKED")).to_be_visible()

    assert not errors, errors
    browser.close()
print("REQUIRES TEST OK")
