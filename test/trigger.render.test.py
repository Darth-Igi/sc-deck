"""UI test (headless): widgets with "trigger" run game actions, never their
keys as a fallback (docs/adr/0022). python test/trigger.render.test.py
Expects a finished build in dist/ (npm run build). Own config."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import telemetry_js

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8131), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

pair = lambda name: {"on": f"{name}_on", "off": f"{name}_off"}
config = {"pages": [{"id": "p", "title": "P", "panels": [{"id": "pl", "title": "SYS", "widgets": [
    {"type": "toggle", "id": "pwr", "label": "POWER", "keys": ["U"], "trigger": pair("v_power"), "initial": True},
    {"type": "toggle", "id": "wpn", "label": "WPN", "keys": ["P"], "trigger": pair("v_wpn"), "initial": True, "requires": "pwr"},
    {"type": "toggle", "id": "lamp", "label": "LIGHTS", "keys": ["L"], "trigger": pair("v_lights"), "telemetry": "vehicle.state.lights_enabled"},
    {"type": "toggle", "id": "esp", "label": "ESP", "keys": ["LeftControl", "E"], "trigger": "v_esp", "initial": False},
    {"type": "button", "id": "map", "label": "MAP", "keys": ["F2"], "trigger": "v_map", "hold": {"holdMs": 800}},
    {"type": "toggle", "id": "ptt", "label": "PTT", "keys": ["K"]},
]}]}]}

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 2560, "height": 720})
    page.add_init_script(f"""
      window.__tm = []; window.__calls = []; window.__reply = {{ ok: true }};
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
        sendHotkey: async (keys, holdMs) => {{ window.__calls.push(["keys", keys.join("+"), holdMs ?? null]); return {{ ok: true }}; }},
        triggerAction: async (action, keys) => {{ window.__calls.push([action, keys.join("+")]); return window.__reply; }},
        quitApp: async () => {{}},
        {telemetry_js()},
      }};
    """)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8131/")
    page.locator('label:has-text("POWER")').wait_for()

    is_on = lambda label: page.locator(f'label:has-text("{label}") input').is_checked()

    def calls():
        return page.evaluate("window.__calls.splice(0)")

    def tap(selector, ms=0):
        el = page.locator(selector)
        el.dispatch_event("pointerdown")
        page.wait_for_timeout(ms)
        el.dispatch_event("pointerup")
        page.wait_for_timeout(150)

    toggle = lambda label: tap(f'label:has-text("{label}")')

    # one action per state: the shown state decides, there and back
    toggle("POWER")
    assert calls() == [["v_power_off", "U"]] and not is_on("POWER")
    # master off: WPN shows OFF, so a tap asks for "on"
    toggle("WPN")
    assert calls() == [["v_wpn_on", "P"]]
    toggle("POWER")
    assert calls() == [["v_power_on", "U"]] and is_on("POWER")
    toggle("WPN")
    assert calls() == [["v_wpn_off", "P"]] and not is_on("WPN")

    # the live value wins over the assumed one
    page.evaluate("""window.__tm.forEach(cb => cb({ type: "telemetry", changes: { "vehicle.state.lights_enabled": true }, events: [] }))""")
    page.wait_for_timeout(100)
    assert is_on("LIGHTS")
    toggle("LIGHTS")
    assert calls() == [["v_lights_off", "L"]]

    # a single action for both directions; without trigger: keys as before
    toggle("ESP")
    toggle("ESP")
    assert calls() == [["v_esp", "LeftControl+E"]] * 2
    toggle("PTT")
    assert calls() == [["keys", "K", None]] and is_on("PTT")

    # button: tap = action, long press = another function, always keys
    map_button = 'text="MAP"'
    tap(map_button)
    assert calls() == [["v_map", "F2"]]
    tap(map_button, 900)
    assert calls() == [["keys", "F2", 800]]

    # refused: no keys afterwards, the toggle keeps its state
    page.evaluate("window.__reply = { ok: false, error: 'Game refused the action (RATE_LIMITED)' }")
    toggle("POWER")
    assert calls() == [["v_power_off", "U"]] and is_on("POWER")
    assert page.get_by_text("RATE_LIMITED").count() == 1

    # not run at all (no fallback any more): the same, for toggles and buttons
    page.evaluate("window.__reply = { ok: false, error: 'Action not run (UNKNOWN_ACTION)' }")
    toggle("ESP")
    assert calls() == [["v_esp", "LeftControl+E"]] and not is_on("ESP"), "not run: ESP keeps its state, no keys"
    assert page.get_by_text("UNKNOWN_ACTION").count() == 1
    page.evaluate("window.__reply = { ok: false, error: 'Action not run (FILTERED)' }")
    tap(map_button)
    assert calls() == [["v_map", "F2"]], "not run: no keys for the button"
    assert page.get_by_text("FILTERED").count() == 1

    assert not errors, errors
    browser.close()
print("TRIGGER TEST OK")
