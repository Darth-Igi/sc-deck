"""UI test (headless): cycle widget (v2.21). python test/cycle.render.test.py
Expects a finished build in dist/ (npm run build). Own config."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import telemetry_js, send, frame, sit, on_foot, LEAVE_SEAT

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8127), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

config = {"pages": [{"id": "p", "title": "P", "panels": [{"id": "pl", "title": "DISPLAY", "widgets": [
    {"type": "cycle", "id": "hud", "label": "HUD", "keys": ["F4"], "states": ["1ST", "3RD"], "initial": 0},
    {"type": "cycle", "id": "cam", "label": "CAM", "keys": ["F6"], "states": ["A", "B", "C"], "initial": 2},
]}]}]}

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 2560, "height": 720})
    page.add_init_script(f"""
      window.__tm = []; window.__keys = [];
      window.__cfg = {json.dumps(config)};
      window.__cfgListeners = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: window.__cfg, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__keys.push(keys.join("+")); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry_js()},
        onConfigChanged: (cb) => {{ window.__cfgListeners.push(cb); return () => {{}}; }},
      }};
    """)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8127/")
    page.wait_for_timeout(800)

    state = lambda wid: page.locator(f"[data-cycle={wid}]").get_attribute("data-state")
    active = lambda wid: page.locator(f"[data-cycle={wid}] [data-active=true]").inner_text()
    keys = lambda: page.evaluate("window.__keys.slice()")

    def tap(wid):
        el = page.locator(f"[data-cycle={wid}]")
        el.dispatch_event("pointerdown")
        el.dispatch_event("pointerup")
        page.wait_for_timeout(120)

    def hold(wid):
        el = page.locator(f"[data-cycle={wid}]")
        el.dispatch_event("pointerdown")
        page.wait_for_timeout(900)
        el.dispatch_event("pointerup")
        page.wait_for_timeout(120)

    # initial states, all labels shown, the current one lit
    assert state("hud") == "1ST" and active("hud") == "1ST"
    assert state("cam") == "C"
    assert page.locator("[data-cycle=hud] span").count() == 2

    # pointerdown alone does nothing (fires on release like the toggles)
    page.locator("[data-cycle=hud]").dispatch_event("pointerdown")
    page.wait_for_timeout(100)
    assert keys() == []
    page.locator("[data-cycle=hud]").dispatch_event("pointerup")
    page.wait_for_timeout(120)

    # that release was a tap: key sent, next state; next tap wraps around
    assert keys() == ["F4"] and state("hud") == "3RD", (keys(), state("hud"))
    tap("hud")
    assert keys() == ["F4", "F4"] and state("hud") == "1ST"
    tap("cam")
    assert state("cam") == "A", "wraps from the last state"

    # long press: next state WITHOUT a key (correction) + status message
    hold("hud")
    assert state("hud") == "3RD" and keys() == ["F4", "F4", "F6"], keys()
    assert page.get_by_text("MANUAL: HUD → 3RD").count() > 0

    # config hot reload keeps the state
    page.evaluate("window.__cfgListeners.forEach((cb) => cb())")
    page.wait_for_timeout(300)
    assert state("hud") == "3RD"
    # ... unless the state no longer exists (fewer states) -> initial
    page.evaluate("window.__cfg.pages[0].panels[0].widgets[1].states = ['A', 'B']")
    page.evaluate("window.__cfg.pages[0].panels[0].widgets[1].initial = 1")
    page.evaluate("window.__cfgListeners.forEach((cb) => cb())")
    page.wait_for_timeout(300)
    assert state("cam") == "A", "index 0 still fits"

    # on foot (telemetry): locked like all ship controls - no key, no step
    page.evaluate("window.__tm.forEach((cb) => cb({type: 'telemetry', changes: {'actor.state.locomotion': 'ACTOR_LOCOMOTION_STATE_ON_FOOT'}}))")
    page.wait_for_timeout(120)
    before = keys()
    tap("hud")
    assert keys() == before and state("hud") == "3RD", "locked on foot"
    opacity = page.evaluate("getComputedStyle(document.querySelector('[data-cycle=hud]')).opacity")
    assert opacity == "0.35", opacity

    assert not errors, errors

    # ---- the stick syncs (action), view is global ----
    cfg2 = {"gamelog": {"enabled": True}, "pages": [{"id": "p", "title": "P", "panels": [{"id": "pl", "title": "D", "widgets": [
        {"type": "cycle", "id": "hud", "label": "HUD", "keys": ["F4"], "action": "v_view_cycle_fwd",
         "global": True, "states": ["1ST", "3RD"], "initial": 0},
        {"type": "toggle", "id": "lights", "label": "LIGHTS", "keys": ["L"], "initial": False},
    ]}]}]}
    pg = browser.new_page(viewport={"width": 2560, "height": 720})
    pg.add_init_script(f"""
      window.__in = []; window.__gl = []; window.__keys = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(cfg2)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__keys.push(keys.join("+")); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry_js()},
        onInputEvent: (cb) => {{ window.__in.push(cb); return () => {{}}; }},
        onGameEvent: (cb) => {{ window.__gl.push(cb); return () => {{}}; }},
      }};
      window.__fire = (l, e) => window[l].forEach((cb) => cb(e));
    """)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://127.0.0.1:8127/")
    pg.wait_for_timeout(800)
    fire = lambda l, e: (pg.evaluate("([l, e]) => window.__fire(l, e)", [l, e]), pg.wait_for_timeout(120))
    st = lambda: pg.locator("[data-cycle=hud]").get_attribute("data-state")

    fire("__gl", {"type": "gamelog-status", "state": "watching"})
    fire("__gl", {"type": "vehicle-changed", "vehicleId": "A:P", "vehicleClass": "AEGS_Gladius", "shipName": "Gladius"})
    send(pg, frame(sit("AEGS_Gladius", "Gladius")))
    fire("__in", {"type": "input-bindings", "bindings": {"v_view_cycle_fwd": [{"product": "3201", "vendor": "231d", "button": 16}]}})
    # stick button (not from the deck) steps the deck's view
    fire("__in", {"type": "input", "source": "joystick", "product": "3201", "vendor": "231d", "button": 16, "down": True})
    fire("__in", {"type": "input", "source": "joystick", "product": "3201", "vendor": "231d", "button": 16, "down": False})
    assert st() == "3RD", st()
    # deck tap: key once, one step (no double step via the action)
    el = pg.locator("[data-cycle=hud]")
    el.dispatch_event("pointerdown"); el.dispatch_event("pointerup"); pg.wait_for_timeout(120)
    assert st() == "1ST" and pg.evaluate("window.__keys") == ["F4"]
    el.dispatch_event("pointerdown"); el.dispatch_event("pointerup"); pg.wait_for_timeout(120)
    assert st() == "3RD"
    # ship change: the game keeps the view -> so does the deck (global)
    fire("__gl", {"type": "vehicle-changed", "vehicleId": "B:P", "vehicleClass": "ORIG_M80", "shipName": "M80", "fresh": True})
    send(pg, frame(sit("ORIG_m80", "M80")))
    assert st() == "3RD", "global: view survives the ship change"
    fire("__gl", {"type": "vehicle-changed", "vehicleId": "B:P", "vehicleClass": "ORIG_M80", "shipName": "M80", "fresh": True})
    assert st() == "3RD", "global: view survives a fresh ship"
    fire("__gl", {"type": "vehicle-left", "vehicleId": "B:P"})
    send(pg, frame({}, LEAVE_SEAT), frame(on_foot()))
    assert st() == "3RD", "global: view survives standing up"
    fire("__gl", {"type": "player-killed"})
    assert st() == "1ST", "death resets the view"

    assert not errors, errors
    browser.close()

srv.shutdown()
print("cycle render: all checks passed")
