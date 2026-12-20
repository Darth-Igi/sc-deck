"""UI test (headless, v2.24): gauges, shield, quantum widget, SCM/NAV segments,
action-only widgets and the automatic page change, on
test/fixtures/status-config.json. python test/status.render.test.py [screenshot dir]
Expects a finished build in dist/ (npm run build)."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
handler.log_message = lambda *a, **k: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8133), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

shots = sys.argv[1] if len(sys.argv) > 1 else None
config = json.load(open("test/fixtures/status-config.json", encoding="utf-8"))
V = "vehicle.state."
Q = V + "quantum_travel."
I = V + "flight.instruments."
MODE = "actor.state.operator_mode"
SHIPS = ["AEGS_Gladius", "ANVL_Hornet_F7A_Mk2", "CRUS_Spirit_A1", "DRAK_Corsair", "KRIG_L21_Wolf",
         "MISC_Starlancer_TAC", "ORIG_400i", "ORIG_m80", "RSI_Aurora_Mk2", "RSI_Constellation_Andromeda"]

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 2560, "height": 720})
    page.add_init_script(f"""
      window.__tm = []; window.__calls = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__calls.push(["keys", keys.join("+")]); return {{ ok: true }}; }},
        triggerAction: async (action, keys) => {{ window.__calls.push([action, keys]); return {{ ok: true }}; }},
        holdKeys: async (keys) => {{ window.__calls.push(["down", keys.join("+")]); return {{ ok: true }}; }},
        releaseKeys: async () => {{ window.__calls.push(["up"]); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        onTelemetryEvent: (cb) => {{ window.__tm.push(cb); return () => {{}}; }},
      }};
      window.__send = (ev) => window.__tm.forEach((cb) => cb(ev));
    """)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8133/")
    page.locator("[data-panel='power-mgmt']").wait_for()

    def send(changes):
        page.evaluate("""c => { window.__send({ type: 'telemetry', changes: c, events: [] });
          return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }""", changes)

    calls = lambda: page.evaluate("window.__calls.splice(0)")
    title = lambda: page.evaluate("document.body.innerText").upper()
    on_page = lambda pid: page.locator(f"[data-panel='{pid}']").count() == 1
    quantum = page.locator("[data-quantum]")
    phase = lambda: quantum.get_attribute("data-quantum")

    def tap(loc):
        loc.dispatch_event("pointerdown")
        loc.dispatch_event("pointerup")
        page.wait_for_timeout(50)

    page.locator('[aria-label="Next page"]').dispatch_event("pointerdown")
    quantum.wait_for()

    # everything fits: no panel content sticks out of its panel
    def check_fit(where):
        out = page.evaluate("""() => [...document.querySelectorAll('[data-panel]')].flatMap(p => {
          const b = p.getBoundingClientRect();
          return [...p.querySelectorAll('*:not([data-logo])')].filter(e => { const r = e.getBoundingClientRect();
            return r.width && (r.bottom > b.bottom + 1 || r.right > b.right + 1 || r.left < b.left - 1); })
            .slice(0, 1).map(e => p.dataset.panel + ': ' + (e.innerText || e.className)); })""")
        assert not out, (where, out)
    check_fit("no telemetry")

    # unknown without telemetry; a tap sends nothing
    assert phase() == "unknown"
    assert page.locator("[data-gauge='fuel-h2']").get_attribute("data-level") == "unknown"
    assert "--" in page.locator("[data-shield]").inner_text()
    tap(quantum)
    assert calls() == [], "no jump without data"

    # seated with values
    page.evaluate("window.__send({ type: 'telemetry-status', state: 'live' })")
    send({
        "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", MODE: "ACTOR_OPERATOR_MODE_FLIGHT",
        I + "hydrogen_fuel": 0.62, I + "quantum_fuel": 0.15, V + "health": 0.2,
        V + "shields.level": 0.7, V + "shields.faces.0": 1, V + "shields.faces.1": 0.2,
        V + "shields.faces.2": 0.8, V + "shields.faces.3": 0,
        V + "master_mode.mode": "VEHICLE_MASTER_MODE_SCM", V + "master_mode.spooled": True,
        Q + "state": "QUANTUM_TRAVEL_STATE_IDLE", Q + "spool_ratio": 0, Q + "calibration_ratio": 0,
    })
    level = lambda g: page.locator(f"[data-gauge='{g}']").get_attribute("data-level")
    assert (level("fuel-h2"), level("fuel-qt"), level("hull")) == ("ok", "low", "critical")
    assert "62 %" in page.locator("[data-gauge='fuel-h2']").inner_text()
    assert "70 %" in page.locator("[data-shield]").inner_text()
    faces = page.locator("[data-face]").evaluate_all("l => l.map(e => [e.dataset.face, e.dataset.low])")
    assert faces == [["front", "false"], ["back", "true"], ["left", "false"], ["right", "true"]], faces
    front = page.locator("[data-face='front']").bounding_box()
    back = page.locator("[data-face='back']").bounding_box()
    assert front["y"] < back["y"], "front face is on top"

    # SCM -> NAV: the action for the wanted state, no keys; pulses while spooling
    seg = page.locator("[data-segments='master-mode']")
    selected = lambda: seg.locator("[data-selected='true']").inner_text()
    assert selected() == "SCM" and phase() == "standby"
    tap(quantum)
    assert calls() == [], "standby: a tap does not jump"
    tap(seg)
    assert calls() == [["v_master_mode_set_nav", None]]
    send({V + "master_mode.mode": "VEHICLE_MASTER_MODE_NAVIGATION", V + "master_mode.spooled": False})
    assert selected() == "NAV" and seg.get_attribute("data-busy") == "true"
    send({V + "master_mode.spooled": True})
    assert seg.get_attribute("data-busy") == "false"

    # the whole jump; taps only count when ready, aligning or traveling
    def step(name, changes, jumps):
        send(changes)
        assert phase() == name, (name, phase())
        calls()
        tap(quantum)
        assert calls() == ([["v_toggle_qdrive_engagement", None]] if jumps else []), name
    step("spooling", {Q + "spool_ratio": 0.4}, False)
    step("spooled", {Q + "spool_ratio": 1}, False)
    step("calibrating", {Q + "destination.display_name": "Seraphim Station", Q + "calibration_ratio": 0.5}, False)
    assert "SERAPHIM STATION" in quantum.inner_text().upper()
    step("ready", {Q + "calibration_ratio": 1}, True)
    step("aligning", {Q + "state": "QUANTUM_TRAVEL_STATE_ALIGNING"}, True)
    step("traveling", {Q + "state": "QUANTUM_TRAVEL_STATE_TRAVELING", Q + "eta_seconds": 125, Q + "remaining_distance_m": 2e10}, True)
    assert "2:05" in quantum.inner_text() and "20.00 GM" in quantum.inner_text().upper()
    send({Q + "eta_seconds": 60, Q + "remaining_distance_m": 1e10})
    width = page.locator("[data-bar='trip'] [data-bar-fill]").evaluate("e => e.style.width || e.getBoundingClientRect().width")
    page.wait_for_function("""() => { const f = document.querySelector("[data-bar='trip'] [data-bar-fill]");
      return Math.abs(f.getBoundingClientRect().width / f.parentElement.getBoundingClientRect().width - 0.5) < 0.03; }""")
    step("cooldown", {Q + "state": "QUANTUM_TRAVEL_STATE_COOLDOWN", Q + "eta_seconds": None, Q + "remaining_distance_m": None}, False)

    # VTOL: no keys at all
    tap(page.locator('label:has-text("VTOL")'))
    assert calls() == [["v_vtol_on", None]]
    # ESP goes by key again, CPL by the toggle action
    tap(page.locator('label:has-text("ESP")'))
    tap(page.locator('label:has-text("CPL")'))
    assert calls() == [["keys", "LeftControl+E"], ["v_ifcs_vector_decoupling_toggle", ["LeftAlt", "C"]]]

    # bubble shield after a ship change
    send({V + "shields.faces.1": None, V + "shields.faces.2": None, V + "shields.faces.3": None})
    assert page.locator("[data-face]").count() == 0 and "70 %" in page.locator("[data-shield]").inner_text()
    send({V + "shields.faces.1": 0.2, V + "shields.faces.2": 0.8, V + "shields.faces.3": 0})

    # every manufacturer look: everything still fits, ready and in flight
    ready = {Q + "state": "QUANTUM_TRAVEL_STATE_IDLE", Q + "spool_ratio": 1, Q + "calibration_ratio": 1}
    busy = {Q + "state": "QUANTUM_TRAVEL_STATE_IDLE", Q + "spool_ratio": 1, Q + "calibration_ratio": 0.55}
    for ship in [None] + SHIPS:
        send({V + "class_name": ship, **busy})
        page.wait_for_timeout(350)  # theme transition
        check_fit(ship)
        if shots:
            os.makedirs(shots, exist_ok=True)
            page.screenshot(path=os.path.join(shots, f"flight-{ship or 'default'}.png"))
        send(ready)
        check_fit(f"{ship} ready")
    if shots:
        page.screenshot(path=os.path.join(shots, "flight-ready.png"))

    # on foot: locked, displays stay readable
    send({"actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"})
    calls()
    tap(quantum)
    assert calls() == [], "locked on foot"
    opacity = lambda loc: float(loc.evaluate("e => getComputedStyle(e).opacity"))
    assert opacity(quantum) < 0.5 and opacity(page.locator("[data-gauge='hull']")) == 1
    send({"actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED"})

    # mining mode opens its page, leaving it returns
    send({MODE: "ACTOR_OPERATOR_MODE_MINING"})
    assert on_page("mining"), title()
    check_fit("ops")
    if shots:
        page.screenshot(path=os.path.join(shots, "ops.png"))
    send({MODE: "ACTOR_OPERATOR_MODE_SCANNING"})
    assert on_page("scan")
    assert calls() == [], "a page change never sends anything"
    send({MODE: "ACTOR_OPERATOR_MODE_FLIGHT"})
    assert on_page("quantum")
    # paged away by hand: leaving the mode does not pull back
    send({MODE: "ACTOR_OPERATOR_MODE_MINING"})
    page.locator('[aria-label="Next page"]').dispatch_event("pointerdown")
    page.locator("[data-panel='power-mgmt']").wait_for()
    send({MODE: "ACTOR_OPERATOR_MODE_FLIGHT"})
    assert on_page("power-mgmt")

    # the page changes while BOOST is held: the key is released at once, and a
    # finger that was aiming at the old page hits nothing for a moment
    page.wait_for_timeout(500)
    calls()
    bb = page.locator("[data-boost]").bounding_box()
    page.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
    page.mouse.down()
    page.wait_for_function("() => window.__calls.length === 1")
    send({MODE: "ACTOR_OPERATOR_MODE_MINING"})
    assert on_page("mining")
    assert calls() == [["down", "LeftShift"], ["up"]]
    guard = lambda: page.locator("[data-panel='mining']").evaluate("e => getComputedStyle(e).pointerEvents")
    assert guard() == "none"
    page.mouse.up()
    page.wait_for_function("() => getComputedStyle(document.querySelector(\"[data-panel='mining']\")).pointerEvents === 'auto'")
    m1 = page.get_by_text("MODULE 1", exact=True).bounding_box()
    page.mouse.click(m1["x"] + m1["width"] / 2, m1["y"] + m1["height"] / 2)
    page.wait_for_timeout(50)
    assert calls() == [["v_mining_use_consumable1", None]]

    assert not errors, errors
    browser.close()
srv.shutdown()
print("status render: all checks passed")
