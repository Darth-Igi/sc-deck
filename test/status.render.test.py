"""UI test (headless, v2.24): gauges, shield with ship view, quantum widget, SCM/NAV
segments, action-only widgets and the automatic page change, on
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

    known = {}  # everything sent so far, for a full frame

    def send(changes, full=False):
        known.update(changes)
        for k in [k for k, v in known.items() if v is None]:
            del known[k]
        page.evaluate("""([c, full]) => { window.__send({ type: 'telemetry', changes: c, events: [], full });
          return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }""", [changes, full])

    calls = lambda: page.evaluate("window.__calls.splice(0)")
    title = lambda: page.evaluate("document.body.innerText").upper()
    on_page = lambda pid: page.locator(f"[data-panel='{pid}']").count() == 1
    quantum = page.locator("[data-quantum]")
    phase = lambda: quantum.get_attribute("data-quantum")

    def tap(loc):
        loc.dispatch_event("pointerdown")
        loc.dispatch_event("pointerup")
        page.wait_for_timeout(50)

    quantum.wait_for()

    # ship view in the shield widget (docs/adr/0018 to 0020)
    shield = page.locator("[data-shield]")
    # an attribute on the widget or its first element that has it; per-face attributes left out
    def sattr(name):
        return shield.evaluate("""(r, n) => { const e = [r, ...r.querySelectorAll('[' + n + ']')]
          .find(x => x.hasAttribute(n) && !x.hasAttribute('data-face')); return e ? e.getAttribute(n) : null; }""", name)
    active = lambda name: sattr(name) not in (None, "", "false")
    face_hits = lambda: shield.locator("[data-face]").evaluate_all(
        "l => l.map(e => [e.dataset.face, !!e.dataset.hit && e.dataset.hit !== 'false'])")
    silhouette = lambda: sattr("data-silhouette")
    animated = lambda: shield.evaluate(
        "r => [...r.querySelectorAll('*')].some(e => getComputedStyle(e).animationName !== 'none')")
    # panel lines ([data-detail]) are dashed by the hull value, they do not count here
    dashed = lambda: shield.evaluate("""r => [...r.querySelectorAll('*')].some(e => {
        if (e.hasAttribute('data-detail')) return false;
        const d = getComputedStyle(e).strokeDasharray; return !!d && d !== 'none'; })""")
    # the panel lines of the silhouette all have the wanted dash pattern, the contour never has one
    def check_lines(where, want):
        for attr, expected in (("data-contour", "none"), ("data-detail", want)):
            got = shield.locator(f"[{attr}]").evaluate_all(
                "l => l.map(e => [!!e.closest('[data-silhouette]'), getComputedStyle(e).strokeDasharray])")
            assert got, (where, f"no path with {attr}")
            assert all(g == [True, expected] for g in got), (where, attr, expected, got)
    def arc_length(side):
        return shield.locator(f"[data-face='{side}']").evaluate(
            "e => (e.getTotalLength ? e : e.querySelector('path')).getTotalLength()")
    def wait_off(name, ms=2500):
        page.wait_for_function("""([n]) => { const r = document.querySelector('[data-shield]');
          const e = [r, ...r.querySelectorAll('[' + n + ']')].find(x => x.hasAttribute(n) && !x.hasAttribute('data-face'));
          const v = e ? e.getAttribute(n) : null; return v === null || v === '' || v === 'false'; }""", arg=[name], timeout=ms)
    def wait_faces_off(ms=2500):
        page.wait_for_function("""() => [...document.querySelectorAll('[data-shield] [data-face]')]
          .every(e => !e.dataset.hit || e.dataset.hit === 'false')""", timeout=ms)
    # no text of the widget lies on the silhouette (data-silhouette wraps the drawing)
    def check_overlap(where):
        out = shield.evaluate("""r => {
          const s = r.querySelector('[data-silhouette]') || (r.hasAttribute('data-silhouette') ? r : null);
          if (!s) return ['no silhouette'];
          const ps = [...s.querySelectorAll('path')].map(p => p.getBoundingClientRect()).filter(b => b.width && b.height);
          if (!ps.length) return ['no silhouette path'];
          const box = { l: Math.min(...ps.map(b => b.left)), t: Math.min(...ps.map(b => b.top)),
                        r: Math.max(...ps.map(b => b.right)), b: Math.max(...ps.map(b => b.bottom)) };
          const out = [];
          const walk = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
          for (let n; (n = walk.nextNode());) {
            if (!n.textContent.trim()) continue;
            const range = document.createRange(); range.selectNodeContents(n);
            const t = range.getBoundingClientRect();
            if (t.width && t.left < box.r - 1 && t.right > box.l + 1 && t.top < box.b - 1 && t.bottom > box.t + 1)
              out.push(n.textContent.trim());
          }
          return out; }""")
        assert not out, (where, out)

    # the shield arcs lie on a circle: the rendered box of the arcs at ratio 1 is square
    def ring_box():
        return shield.locator("[data-face]").evaluate_all("""l => {
          const bs = l.map(e => e.getBoundingClientRect()).filter(b => b.width && b.height);
          if (!bs.length) return null;
          return { l: Math.min(...bs.map(b => b.left)), t: Math.min(...bs.map(b => b.top)),
                   r: Math.max(...bs.map(b => b.right)), b: Math.max(...bs.map(b => b.bottom)) }; }""")
    def check_circle(where):
        b = ring_box()
        assert b, (where, "no arcs")
        w, h = b["r"] - b["l"], b["b"] - b["t"]
        assert abs(w - h) <= 1, (where, "ring is no circle", w, h)
        return b
    # no text of the widget lies on the ring's disk; shield and hull text below the center, left and right
    def check_ring_text(where, b):
        cx, cy = (b["l"] + b["r"]) / 2, (b["t"] + b["b"]) / 2
        rad = max(b["r"] - b["l"], b["b"] - b["t"]) / 2
        texts = shield.evaluate("""r => { const out = [];
          const walk = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
          for (let n; (n = walk.nextNode());) {
            if (!n.textContent.trim()) continue;
            const range = document.createRange(); range.selectNodeContents(n);
            const t = range.getBoundingClientRect();
            if (t.width) out.push([n.textContent.trim(), t.left, t.top, t.right, t.bottom]);
          }
          return out; }""")
        on_ring = []
        for txt, l, t, r, bt in texts:
            nx, ny = min(max(cx, l), r), min(max(cy, t), bt)  # nearest point of the text box to the center
            if ((nx - cx) ** 2 + (ny - cy) ** 2) ** 0.5 < rad - 1:
                on_ring.append(txt)
        assert not on_ring, (where, "text on the ring", on_ring)
        pct = [(l, t, r, bt) for txt, l, t, r, bt in texts if "%" in txt]
        assert len(pct) >= 2, (where, texts)
        assert all((t + bt) / 2 > cy for l, t, r, bt in pct), (where, "texts below the center", pct)
        assert any(r < cx for l, t, r, bt in pct) and any(l > cx for l, t, r, bt in pct), (where, "left and right", pct)

    # without telemetry: "--" and no silhouette
    assert "--" in shield.inner_text()
    assert shield.evaluate("r => r.hasAttribute('data-silhouette') || !!r.querySelector('[data-silhouette]')") is False, \
        "no silhouette without data"

    # everything fits: no panel content sticks out of its panel (the invisible
    # input of a switch is wider than the switch, which clips it)
    def check_fit(where):
        out = page.evaluate("""() => [...document.querySelectorAll('[data-panel]')].flatMap(p => {
          const b = p.getBoundingClientRect();
          return [...p.querySelectorAll('*:not([data-logo]):not(.MuiSwitch-input)')].filter(e => { const r = e.getBoundingClientRect();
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
    faces = page.locator("[data-face]").evaluate_all("l => l.map(e => [e.dataset.face, e.dataset.hit])")
    assert faces == [["front", "false"], ["back", "false"], ["left", "false"], ["right", "false"]], faces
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

    # bubble shield after a ship change: one arc all around
    send({V + "shields.faces.1": None, V + "shields.faces.2": None, V + "shields.faces.3": None})
    sides = page.locator("[data-face]").evaluate_all("l => l.map(e => e.dataset.face)")
    assert sides == ["all"] and "70 %" in page.locator("[data-shield]").inner_text(), sides
    send({V + "shields.faces.1": 0.2, V + "shields.faces.2": 0.8, V + "shields.faces.3": 0})

    # ship view: Wolf with a critical hull, gear down, lights on
    DEPLOY = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_"
    GEN = V + "power.shield_generators"
    one_face = lambda x: {V + "shields.level": x, V + "shields.faces.0": x}
    send({V + "class_name": "KRIG_L21_Wolf", V + "type": "VEHICLE_TYPE_SPACESHIP", V + "health": 0.2, GEN: True,
          **one_face(1), V + "shields.faces.1": None, V + "shields.faces.2": None, V + "shields.faces.3": None,
          V + "flight.state.gear": DEPLOY + "DEPLOYED", V + "lights_enabled": True})
    page.wait_for_timeout(400)  # theme and arc transitions
    assert silhouette() == "fighter", silhouette()
    assert sattr("data-hull-level") == "critical", sattr("data-hull-level")
    assert sattr("data-shield-state") == "on", sattr("data-shield-state")
    assert "20 %" in shield.inner_text() and "HULL" in shield.inner_text().upper(), shield.inner_text()
    assert sattr("data-gear") == "down", sattr("data-gear")
    assert sattr("data-lights") == "true", sattr("data-lights")
    assert not active("data-hit"), "the first values of a ship are no hit"
    assert animated(), "critical hull: the contour pulses"
    check_lines("hull 0.2", "1.2px, 4.8px")
    full_arc = arc_length("all")
    check_ring_text("Wolf, bubble", check_circle("Wolf, bubble"))

    # shield 0.7 -> 0.6 flashes and goes out; the arc is shorter than at 1.0
    send(one_face(0.7))
    wait_off("data-hit")
    send(one_face(0.6))
    assert active("data-hit"), "shield hit"
    assert face_hits() == [["all", True]], face_hits()
    wait_off("data-hit")
    wait_faces_off()
    page.wait_for_timeout(300)
    assert "60 %" in shield.inner_text()
    short_arc = arc_length("all")
    assert 0 < short_arc < full_arc * 0.75, (short_arc, full_arc)

    # four faces: only the face that was hit flashes
    send({V + "shields.level": 1, V + "shields.faces.0": 1, V + "shields.faces.1": 1,
          V + "shields.faces.2": 1, V + "shields.faces.3": 1})
    page.wait_for_timeout(100)
    assert not active("data-hit"), "rising is no hit"
    page.wait_for_timeout(300)  # arc transitions
    check_ring_text("Wolf, four faces", check_circle("Wolf, four faces"))
    send({V + "shields.faces.2": 0.8})
    assert face_hits() == [["front", False], ["back", False], ["left", True], ["right", False]], face_hits()
    assert active("data-hit"), "the shield flashes on a face hit"
    wait_faces_off()
    wait_off("data-hit")

    # steady fire: face 0 falls in 1 % steps, every step is a hit, the flash ends ~600 ms after the last
    send({V + "shields.faces.0": 0.6})
    wait_faces_off()
    send({V + "shields.faces.0": 0.59})
    assert dict(face_hits())["front"], ("0.60 -> 0.59 is a hit", face_hits())
    page.wait_for_timeout(300)
    send({V + "shields.faces.0": 0.58})
    page.wait_for_timeout(400)  # 700 ms after the first step, 400 ms after the last
    assert dict(face_hits())["front"], ("still flashing after the last 1 % step", face_hits())
    wait_faces_off(1000)
    wait_off("data-hit")

    # generators off and a drop: no hit, "OFF", dashed circle
    send({GEN: False, V + "shields.level": 0.6, V + "shields.faces.0": 0.6, V + "shields.faces.1": 0.6,
          V + "shields.faces.2": 0.6, V + "shields.faces.3": 0.6})
    assert sattr("data-shield-state") == "off", sattr("data-shield-state")
    assert not active("data-hit") and not any(h for _, h in face_hits()), "switched off is no hit"
    page.wait_for_timeout(100)
    assert not active("data-hit"), "no late hit"
    assert "OFF" in shield.inner_text().upper(), shield.inner_text()
    assert dashed(), "switched off: dashed circle"
    send({GEN: True, **one_face(1), V + "shields.faces.1": None, V + "shields.faces.2": None, V + "shields.faces.3": None})
    assert sattr("data-shield-state") == "on"

    # hull rises: nothing; hull falls: hit and loss, both go out
    send({V + "health": 0.9})
    page.wait_for_timeout(100)
    assert not active("data-hull-hit") and not active("data-hull-loss"), "rising hull is no hit"
    assert sattr("data-hull-level") == "ok"
    page.wait_for_timeout(700)
    assert not animated(), "hull ok, gear down, no hit: nothing pulses"
    check_lines("hull 0.9", "none")
    send({V + "health": 0.6})
    assert active("data-hull-hit"), "hull hit"
    assert active("data-hull-loss"), "hull loss"
    wait_off("data-hull-hit")
    wait_off("data-hull-loss", 3000)
    check_lines("hull 0.6", "3.6px, 2.4px")
    send({V + "health": 0.4})
    assert sattr("data-hull-level") == "damaged"
    wait_off("data-hull-hit")
    wait_off("data-hull-loss", 3000)
    check_lines("hull 0.4", "2.4px, 3.6px")
    # hull unknown, shield known: solid panel lines
    send({V + "health": None})
    page.wait_for_timeout(100)
    check_lines("hull unknown", "none")
    send({V + "health": 0.4})
    page.wait_for_timeout(100)

    # gear: moving blinks, retracted shows no symbol; lights off
    send({V + "flight.state.gear": DEPLOY + "RETRACTING"})
    assert sattr("data-gear") == "moving", sattr("data-gear")
    assert animated(), "moving gear blinks"
    send({V + "flight.state.gear": DEPLOY + "RETRACTED"})
    assert sattr("data-gear") not in ("down", "moving"), sattr("data-gear")
    send({V + "lights_enabled": False})
    assert sattr("data-lights") != "true", sattr("data-lights")

    # a full frame starts a new track: a lower value is no hit
    send({**known, **one_face(0.3)}, full=True)
    assert not active("data-hit"), "full frame: new base, no hit"

    # theme outline, ground vehicle
    send({V + "class_name": "ORIG_m80"})
    page.wait_for_timeout(350)
    assert silhouette() == "custom", silhouette()
    send({V + "class_name": "XXXX_Test_Rover", V + "type": "VEHICLE_TYPE_GROUND"})
    page.wait_for_timeout(350)
    assert silhouette() == "ground", silhouette()
    send({V + "type": "VEHICLE_TYPE_SPACESHIP", V + "health": 0.2, **one_face(0.7),
          V + "flight.state.gear": DEPLOY + "DEPLOYED", V + "lights_enabled": True})

    # every manufacturer look: everything still fits, ready and in flight
    ready = {Q + "state": "QUANTUM_TRAVEL_STATE_IDLE", Q + "spool_ratio": 1, Q + "calibration_ratio": 1}
    busy = {Q + "state": "QUANTUM_TRAVEL_STATE_IDLE", Q + "spool_ratio": 1, Q + "calibration_ratio": 0.55}
    for ship in [None] + SHIPS:
        send({V + "class_name": ship, **busy})
        page.wait_for_timeout(350)  # theme transition
        check_fit(ship)
        check_overlap(ship)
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
    page.locator('[aria-label="Previous page"]').dispatch_event("pointerdown")
    page.locator("[data-panel='comms-panel']").wait_for()
    send({MODE: "ACTOR_OPERATOR_MODE_FLIGHT"})
    assert on_page("comms-panel")
    page.locator('[aria-label="Previous page"]').dispatch_event("pointerdown")
    page.locator("[data-panel='power-mgmt']").wait_for()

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
