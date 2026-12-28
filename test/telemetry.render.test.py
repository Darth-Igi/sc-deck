"""UI test (headless): telemetry-bound toggles. python test/telemetry.render.test.py
Expects a finished build in dist/ (npm run build). Uses its own config, so it
does not depend on the panels of the user's config.json."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import telemetry_js, sit, status as status_event

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8126), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

P = "vehicle.state.power."
config = {
    "telemetry": {"enabled": True},
    "pages": [{"id": "p", "title": "P", "panels": [{"id": "pl", "title": "PWR", "widgets": [
        {"type": "toggle", "id": "pwr-all", "label": "POWER", "keys": ["U"], "initial": False,
         "telemetry": P + "powerplants"},
        {"type": "toggle", "id": "pwr-wpn", "label": "WPN", "keys": ["P"], "requires": "pwr-all",
         "initial": True, "telemetry": P + "weapons"},
        {"type": "toggle", "id": "ptt", "label": "PTT", "keys": ["LeftAlt", "P"], "initial": False},
    ]}]}],
}

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 2560, "height": 720})
    page.add_init_script(f"""
      window.__tm = [];
      window.__keys = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__keys.push(keys.join("+")); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry_js("connecting")},
      }};
      window.__send = (ev) => window.__tm.forEach((cb) => cb(ev));
    """)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8126/")
    page.wait_for_timeout(800)

    def checked(label):
        return page.locator(f'label:has-text("{label}") input[type=checkbox]').is_checked()

    def tap(label):
        el = page.locator(f'label:has-text("{label}")')
        el.dispatch_event("pointerdown")
        el.dispatch_event("pointerup")

    def send(ev):
        page.evaluate("ev => window.__send(ev)", ev)
        page.wait_for_timeout(80)

    status = lambda: page.locator("text=/TELEMETRY:/").first.inner_text()

    # no game yet: assumed state (POWER initial off -> WPN shows off)
    assert "TELEMETRY: NO GAME" in status(), status()
    assert not checked("POWER") and not checked("WPN")

    # seated: live values win over the assumed state
    send({"type": "telemetry-status", "state": "live"})
    send({"type": "telemetry", "changes": {**sit(), P + "powerplants": True, P + "weapons": True}})
    assert checked("POWER") and checked("WPN"), "live values shown"
    assert "TELEMETRY: LIVE (2)" in status(), status()

    # deck tap WPN, game confirms: off right away and stays off
    tap("WPN")
    page.wait_for_timeout(60)
    assert page.evaluate("window.__keys.at(-1)") == "P"
    assert not checked("WPN"), "pending: shows the expected value at once"
    send({"type": "telemetry", "changes": {P + "weapons": False}})
    page.wait_for_timeout(1200)
    assert not checked("WPN"), "confirmed by the game"

    # deck tap WPN, game ignores the key: back to the live value after ~1 s
    tap("WPN")
    page.wait_for_timeout(100)
    assert checked("WPN"), "pending on"
    page.wait_for_timeout(1200)
    assert not checked("WPN"), "reverted to live (off) without confirmation"

    # long press on a live toggle corrects nothing, only reports
    el = page.locator('label:has-text("POWER")')
    el.dispatch_event("pointerdown")
    page.wait_for_timeout(900)
    el.dispatch_event("pointerup")
    page.wait_for_timeout(100)
    assert checked("POWER")
    assert page.get_by_text("LIVE: POWER IS ON (TELEMETRY)").count() > 0

    # power off in game: WPN off (master), its remembered value survives
    send({"type": "telemetry", "changes": {P + "weapons": True}})
    send({"type": "telemetry", "changes": {P + "powerplants": False, P + "weapons": False}})
    assert not checked("POWER") and not checked("WPN")

    # seated, but the game no longer reports the values: assumed state, which
    # continues from the real one (POWER off, WPN remembered on)
    send({"type": "telemetry", "changes": {P + "powerplants": None, P + "weapons": None}})
    assert "TELEMETRY: LIVE" in status() and "LIVE (" not in status(), status()
    assert not checked("POWER") and not checked("WPN")
    tap("POWER")  # assumed state, WPN comes back with POWER
    page.wait_for_timeout(100)
    assert checked("POWER") and checked("WPN"), "the assumed state continues from the real one"

    # unbound toggle unaffected
    tap("PTT")
    page.wait_for_timeout(100)
    assert checked("PTT")

    assert not errors, errors

    # ---- Phase 2: ship/theme/seat only from telemetry (docs/adr/0022), inputs blocked on foot ----
    cfg2 = json.loads(json.dumps(config))
    cfg2["pages"][0]["panels"][0]["widgets"][1]["action"] = "v_power_toggle_weapons"
    cfg2["pages"][0]["panels"][0]["widgets"][1].pop("telemetry")  # guessed WPN, input-driven
    cfg2["gamelog"] = {"enabled": True}
    pg = browser.new_page(viewport={"width": 2560, "height": 720})
    pg.add_init_script(f"""
      window.__tm = []; window.__gl = []; window.__in = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(cfg2)}, warnings: [] }}),
        sendHotkey: async () => ({{ ok: true }}),
        quitApp: async () => {{}},
        {telemetry_js("connecting")},
        onGameEvent: (cb) => {{ window.__gl.push(cb); return () => {{}}; }},
        onInputEvent: (cb) => {{ window.__in.push(cb); return () => {{}}; }},
      }};
      window.__fire = (list, ev) => window[list].forEach((cb) => cb(ev));
    """)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://127.0.0.1:8126/")
    pg.wait_for_timeout(800)
    fire = lambda lst, ev: (pg.evaluate("([l, e]) => window.__fire(l, e)", [lst, ev]), pg.wait_for_timeout(120))
    bg = lambda: pg.evaluate("getComputedStyle(document.body).backgroundColor")
    bar = lambda: pg.locator("text=/SC DECK/").first.inner_text()
    is_on = lambda label: pg.locator(f'label:has-text("{label}") input[type=checkbox]').is_checked()
    A = "actor.state."
    V = "vehicle.state."

    default_bg = bg()
    # a Game.log boarding changes neither theme nor ship name
    fire("__gl", {"type": "gamelog-status", "state": "watching"})
    fire("__gl", {"type": "vehicle-changed", "vehicleId": "ORIG_M80:P", "vehicleClass": "ORIG_M80", "shipName": "Origin M80"})
    assert bg() == default_bg, ("Game.log ship: still the default theme", bg())
    assert "SHIP:" not in bar(), ("Game.log ship: no name", bar())

    # sat down in the m80, then in the Aurora: theme + status bar follow the seat
    fire("__tm", {"type": "telemetry-status", "state": "live"})
    fire("__tm", {"type": "telemetry", "changes": sit("ORIG_m80", "Origin M80")})
    m80_bg = bg()
    assert m80_bg != default_bg, "ORIG theme from the telemetry class"
    assert "SHIP: Origin M80" in bar(), bar()
    fire("__tm", {"type": "telemetry", "changes": {
        A + "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", A + "crew_role": "ACTOR_CREW_ROLE_PILOT",
        V + "name": "RSI_Aurora_Mk2_961670027752", V + "class_name": "RSI_Aurora_Mk2"}})
    aurora_bg = bg()
    assert aurora_bg not in (m80_bg, default_bg), "RSI theme from the telemetry class"
    assert "SHIP: RSI Aurora Mk2 · PILOT" in bar(), bar()

    # the Game.log name of the same ship resolves to the same theme
    fire("__gl", {"type": "vehicle-changed", "vehicleId": "RSI_Aurora_Mk_II:P", "vehicleClass": "RSI_Aurora_Mk_II", "shipName": "RSI Aurora Mk II"})
    assert bg() == aurora_bg

    # inputs: seated -> the stick counts (guessed WPN flips)
    fire("__in", {"type": "input-bindings", "bindings": {"v_power_toggle_weapons": [{"product": "3201", "vendor": "231d", "button": 14}]}})
    fire("__tm", {"type": "telemetry", "changes": {P + "powerplants": True}})
    before = is_on("WPN")
    fire("__in", {"type": "input", "source": "joystick", "product": "3201", "vendor": "231d", "button": 14, "down": True})
    fire("__in", {"type": "input", "source": "joystick", "product": "3201", "vendor": "231d", "button": 14, "down": False})
    assert is_on("WPN") != before, "the stick counts while seated"

    # stood up: default theme at once, although the Game.log still names the
    # ship (docs/adr/0021); the stick no longer reaches a ship
    fire("__tm", {"type": "telemetry", "changes": {
        A + "locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT", A + "crew_role": None,
        V + "name": None, V + "class_name": None, P + "powerplants": None}})
    assert bg() == default_bg, ("stood up: default theme", bg())
    # not seated: no ship name, not even the Game.log one (5.0 logs no exit)
    assert "SHIP:" not in bar(), ("stood up: no ship name", bar())
    before = is_on("WPN")
    fire("__in", {"type": "input", "source": "joystick", "product": "3201", "vendor": "231d", "button": 14, "down": True})
    fire("__in", {"type": "input", "source": "joystick", "product": "3201", "vendor": "231d", "button": 14, "down": False})
    assert is_on("WPN") == before, "the stick on foot is ignored"
    assert pg.get_by_text("INPUT: WPN").count() == 0

    assert not errors, errors

    # ---- v2.20: deck locked on foot, "onFoot" widgets stay usable ----
    cfg3 = json.loads(json.dumps(config))
    w3 = cfg3["pages"][0]["panels"][0]["widgets"]
    w3[2]["onFoot"] = True  # PTT
    w3.append({"type": "button", "id": "qdrive", "label": "QNTM", "keys": ["B"]})
    w3.append({"type": "toggle", "id": "lights", "label": "LIGHTS", "keys": ["L"], "onFoot": True,
               "telemetry": "vehicle.state.lights_enabled"})
    p3 = browser.new_page(viewport={"width": 2560, "height": 720})
    p3.add_init_script(f"""
      window.__tm = []; window.__keys = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(cfg3)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__keys.push(keys.join("+")); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry_js("connecting")},
      }};
    """)
    p3.on("pageerror", lambda e: errors.append(str(e)))
    p3.goto("http://127.0.0.1:8126/")
    p3.wait_for_timeout(800)
    tm = lambda ch: (p3.evaluate("c => window.__tm.forEach((cb) => cb({type: 'telemetry', changes: c}))", ch), p3.wait_for_timeout(120))
    keys = lambda: p3.evaluate("window.__keys.slice()")
    def tap3(label, button=False):
        el = p3.locator(f'label:has-text("{label}")') if not button else p3.get_by_text(label, exact=True)
        el.dispatch_event("pointerdown")
        el.dispatch_event("pointerup")
        p3.wait_for_timeout(120)
    opacity = lambda label: p3.evaluate(
        "l => getComputedStyle([...document.querySelectorAll('label')].find(e => e.textContent.includes(l))).opacity", label)
    on3 = lambda label: p3.locator(f'label:has-text("{label}") input[type=checkbox]').is_checked()

    # no telemetry: locked, onFoot widgets still send
    assert opacity("POWER") == "0.35" and opacity("PTT") == "1", (opacity("POWER"), opacity("PTT"))
    tap3("QNTM", button=True)
    tap3("POWER")
    assert keys() == [], f"locked without telemetry, but sent: {keys()}"
    assert not on3("POWER")
    assert p3.get_by_text("NO TELEMETRY - SHIP CONTROLS LOCKED").count() > 0
    tap3("PTT")
    tap3("PTT")
    assert keys() == ["LeftAlt+P"] * 2, keys()

    # on foot
    p3.evaluate("e => window.__tm.forEach((cb) => cb(e))", status_event("live"))
    p3.evaluate("window.__keys = []")
    tm({A + "locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"})
    assert opacity("POWER") == "0.35" and opacity("PTT") == "1", (opacity("POWER"), opacity("PTT"))
    tap3("POWER")
    tap3("QNTM", button=True)
    assert keys() == [], f"locked widgets sent keys: {keys()}"
    assert not on3("POWER")
    assert p3.get_by_text("ON FOOT - SHIP CONTROLS LOCKED").count() > 0
    tap3("PTT")
    assert keys()[-1] == "LeftAlt+P" and on3("PTT"), "onFoot toggle works and flips"
    lights_before = on3("LIGHTS")
    tap3("LIGHTS")
    assert keys()[-1] == "L", "onFoot ship toggle sends its key"
    assert on3("LIGHTS") == lights_before, "but the ship state does not change on foot"

    # indicator toggle (telemetry, no keys): not dimmed on foot, tap sends nothing
    # (checked on page 4 below with the real power panel layout)

    # sitting down unlocks at once (before the vehicle block)
    tm({A + "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED"})
    assert opacity("POWER") == "1"
    tap3("POWER")
    assert keys()[-1] == "U" and on3("POWER")

    assert not errors, errors

    # ---- v2.22: indicators (telemetry, no keys) + warning lamp row ----
    cfg4 = {"telemetry": {"enabled": True},
            "annunciators": {"enabled": True, "lamps": ["pwr", "shld", {"key": "qdrv", "label": "QT"}, "misl", "hit"]},
            "pages": [{"id": "p", "title": "P", "panels": [{"id": "pm", "title": "POWER MANAGEMENT", "rows": 3, "widgets": [
                {"type": "toggle", "id": "pwr-wpn", "label": "WPN", "keys": ["P"], "telemetry": P + "weapons"},
                {"type": "toggle", "id": "pwr-radar", "label": "RADAR", "telemetry": P + "sensors", "initial": False},
                {"type": "toggle", "id": "pwr-cool", "label": "COOLER", "telemetry": P + "coolers", "initial": False},
            ]}]}]}
    p4 = browser.new_page(viewport={"width": 2560, "height": 720})
    p4.add_init_script(f"""
      window.__tm = []; window.__keys = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(cfg4)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__keys.push(keys.join("+")); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry_js("connecting")},
      }};
    """)
    p4.on("pageerror", lambda e: errors.append(str(e)))
    p4.goto("http://127.0.0.1:8126/")
    p4.wait_for_timeout(800)
    p4.evaluate("e => window.__tm.forEach((cb) => cb(e))", status_event("live"))
    tm4 = lambda ch: (p4.evaluate("c => window.__tm.forEach((cb) => cb({type: 'telemetry', changes: c}))", ch), p4.wait_for_timeout(150))
    lamp = lambda k: p4.locator(f"[data-lamp={k}]").get_attribute("data-state")
    on4 = lambda label: p4.locator(f'label:has-text("{label}") input[type=checkbox]').is_checked()
    AN = "vehicle.state.annunciators."

    # lamp row: configured selection + custom label, unknown without data
    assert p4.locator("[data-lamp]").count() == 5
    assert p4.locator("[data-lamp=qdrv]").inner_text() == "QT"
    assert lamp("pwr") == "unknown"
    tm4({A + "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", AN + "pwr": "ANNUNCIATOR_STATE_NOMINAL",
         AN + "shld": "ANNUNCIATOR_STATE_MINOR_ON", AN + "qdrv": "ANNUNCIATOR_STATE_OFF",
         AN + "misl": "ANNUNCIATOR_STATE_MAJOR_ON", P + "sensors": True, P + "coolers": False})
    assert [lamp(k) for k in ("pwr", "shld", "qdrv", "misl")] == ["nominal", "minor", "off", "major"]
    assert p4.evaluate("getComputedStyle(document.querySelector('[data-lamp=misl]')).animationName") != "none", "major blinks"
    # 5.0 schema: flashing states are minor / major, the HIT lamp lights up
    tm4({AN + "hit": "ANNUNCIATOR_STATE_MAJOR_FLASHING", AN + "shld": "ANNUNCIATOR_STATE_MINOR_FLASHING"})
    assert lamp("hit") == "major", lamp("hit")
    assert lamp("shld") == "minor", lamp("shld")

    # indicators follow the game, a tap sends nothing and changes nothing
    assert on4("RADAR") and not on4("COOLER")
    for label in ("RADAR", "COOLER"):
        el = p4.locator(f'label:has-text("{label}")')
        el.dispatch_event("pointerdown"); el.dispatch_event("pointerup"); p4.wait_for_timeout(120)
    assert on4("RADAR") and not on4("COOLER") and p4.evaluate("window.__keys") == []
    assert p4.get_by_text("COOLER: DISPLAY ONLY (SET IN THE GAME)").count() > 0
    tm4({P + "sensors": False})
    assert not on4("RADAR"), "MFD switched radar off"

    # on foot: ship widgets dimmed, indicators not (they send nothing)
    tm4({A + "locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"})
    op = lambda l: p4.evaluate("l => getComputedStyle([...document.querySelectorAll('label')].find(e => e.textContent.includes(l))).opacity", l)
    assert op("WPN") == "0.35" and op("RADAR") == "1", (op("WPN"), op("RADAR"))

    assert not errors, errors

    # ---- docs/adr/0021: with telemetry the seat decides the ship (SC 5.0) ----
    # values as in the recording 2026-12-22 (Constellation Andromeda)
    SEAT_GS = "RSI_Constellation_GS_Pilot_SCItem_SeatDashboard_1014386072918"
    LEAVE = "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT"
    CONST_BG = "rgb(21, 22, 27)"  # RSI_Constellation model theme (see gamelog.render)
    p5 = browser.new_page(viewport={"width": 2560, "height": 720})
    p5.add_init_script(f"""
      window.__tm = []; window.__keys = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__keys.push(keys.join("+")); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry_js("connecting")},
      }};
    """)
    p5.on("pageerror", lambda e: errors.append(str(e)))
    p5.goto("http://127.0.0.1:8126/")
    p5.wait_for_timeout(800)
    def tm5(changes, events=None):
        ev = {"type": "telemetry", "changes": changes}
        if events:
            ev["events"] = events
        p5.evaluate("e => window.__tm.forEach((cb) => cb(e))", ev)
        p5.wait_for_timeout(150)
    bg5 = lambda: p5.evaluate("getComputedStyle(document.body).backgroundColor")
    bar5 = lambda: p5.locator("text=/SC DECK/").first.inner_text()
    on5 = lambda label: p5.locator(f'label:has-text("{label}") input[type=checkbox]').is_checked()
    op5 = lambda l: p5.evaluate("l => getComputedStyle([...document.querySelectorAll('label')].find(e => e.textContent.includes(l))).opacity", l)
    keys5 = lambda: p5.evaluate("window.__keys.slice()")
    def tap5(label):
        el = p5.locator(f'label:has-text("{label}")')
        el.dispatch_event("pointerdown")
        el.dispatch_event("pointerup")
        p5.wait_for_timeout(120)

    default5 = bg5()
    p5.evaluate("() => window.__tm.forEach((cb) => cb({type: 'telemetry-status', state: 'live'}))")
    tm5({A + "locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT", A + "seat_name": "", A + "crew_role": "UNSPECIFIED"})
    assert bg5() == default5
    assert not on5("PTT"), "PTT initial off"

    # 1. sat down: theme from the seat name, ship data not there yet
    tm5({A + "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", A + "seat_name": SEAT_GS})
    assert bg5() == CONST_BG, ("boarding: Constellation theme from the seat name", bg5())
    assert "Constellation" not in bar5(), bar5()

    # 2. ~7 s later: vehicle block + role -> status bar with the display name
    tm5({V + "name": "RSI Constellation Mk IV Andromeda", V + "class_name": "RSI_Constellation_Andromeda_GS",
         A + "crew_role": "ACTOR_CREW_ROLE_PILOT"})
    assert bg5() == CONST_BG, bg5()
    assert "SHIP: RSI Constellation Mk IV Andromeda · PILOT" in bar5(), bar5()

    # 3. flip a toggle without telemetry binding
    tap5("PTT")
    assert on5("PTT") and keys5()[-1] == "LeftAlt+P", keys5()

    # 4. LEAVE_SEAT (block still there, locomotion still SEATED): default at once,
    #    locked, toggles back to initial
    tm5({A + "crew_role": "UNSPECIFIED"}, [LEAVE])
    assert bg5() == default5, ("leaving: default theme at once", bg5())
    assert op5("POWER") == "0.35" and op5("PTT") == "0.35", (op5("POWER"), op5("PTT"))
    assert not on5("PTT"), "leaving: PTT shows initial (off)"
    sent = len(keys5())
    tap5("POWER")
    assert len(keys5()) == sent, f"locked widget sent keys: {keys5()}"

    # 5. block gone ~0.5 s later, ON_FOOT ~6 s later: still default
    tm5({V + "name": None, V + "class_name": None})
    assert bg5() == default5, bg5()
    assert op5("POWER") == "0.35"
    tm5({A + "locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT", A + "seat_name": ""})
    assert bg5() == default5, bg5()
    assert not on5("PTT")

    # 6. sat down again in the same ship: its toggles come back
    tm5({A + "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", A + "seat_name": SEAT_GS,
         V + "name": "RSI Constellation Mk IV Andromeda", V + "class_name": "RSI_Constellation_Andromeda_GS",
         A + "crew_role": "ACTOR_CREW_ROLE_PILOT"})
    assert bg5() == CONST_BG, bg5()
    assert op5("POWER") == "1"
    assert on5("PTT"), "remembered PTT (on) restored"

    assert not errors, errors
    browser.close()

srv.shutdown()
print("telemetry render: all checks passed")
