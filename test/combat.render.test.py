"""UI test (headless, v2.23): BOOST (hold = key down, reserve bar) and the
countermeasure buttons with counts, on test/fixtures/combat-config.json (also checks
the SHIP page layout). python test/combat.render.test.py [screenshot dir]
Expects a finished build in dist/ (npm run build)."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
handler.log_message = lambda *a, **k: None
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8129), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

shots = sys.argv[1] if len(sys.argv) > 1 else None
config = json.load(open("test/fixtures/combat-config.json", encoding="utf-8"))
B = "vehicle.state.flight.instruments.boost."
D = "weapons.countermeasures.decoy.amount"
N = "weapons.countermeasures.noise.amount"

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 2560, "height": 720})
    page.add_init_script(f"""
      window.__tm = [];
      window.__log = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
        sendHotkey: async (keys) => {{ window.__log.push("tap " + keys.join("+")); return {{ ok: true }}; }},
        holdKeys: async (keys) => {{ window.__log.push("down " + keys.join("+")); return {{ ok: true }}; }},
        releaseKeys: async () => {{ window.__log.push("up"); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        getTelemetry: async () => ({{ status: {{ state: "connecting" }}, values: {{}} }}),
        onTelemetryEvent: (cb) => {{ window.__tm.push(cb); return () => {{}}; }},
      }};
      window.__send = (ev) => window.__tm.forEach((cb) => cb(ev));
    """)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8129/")
    page.wait_for_timeout(1000)

    def send(changes):
        page.evaluate("c => window.__send({ type: 'telemetry', changes: c, events: [] })", changes)
        page.wait_for_timeout(100)

    log = lambda: page.evaluate("window.__log")
    boost = page.locator("[data-boost]")
    CM = {"FLARE": 0, "CHAFF": 1, "BOTH": 2}
    btn = lambda label: page.locator("[data-panel='countermeasures'] [data-count]").nth(CM[label]).locator("..")

    # layout: doors and lights stacked in one column, countermeasures present
    for pid in ["power-mgmt", "power-system", "doors", "lights", "countermeasures"]:
        assert page.locator(f"[data-panel='{pid}']").count() == 1, pid
    d = page.locator("[data-panel='doors']").bounding_box()
    l = page.locator("[data-panel='lights']").bounding_box()
    assert abs(d["x"] - l["x"]) < 1 and l["y"] > d["y"] + d["height"] - 1, f"lights below doors: {d} {l}"
    assert page.locator("[data-boost]").count() == 1
    assert "--" in boost.inner_text(), "unknown reserve without telemetry"

    if shots:
        os.makedirs(shots, exist_ok=True)
        page.screenshot(path=os.path.join(shots, "ship-no-telemetry.png"))

    # live values: bar width = reserve, counts on the buttons
    page.evaluate("window.__send({ type: 'telemetry-status', state: 'live' })")
    send({B + "reserves": 0.62, B + "engaged": False, B + "critical": False, D: 48, N: 5})
    assert "62 %" in boost.inner_text(), boost.inner_text()
    fill = page.locator("[data-boost-fill]").evaluate("e => e.style.width || getComputedStyle(e).width")
    bar_w = page.locator("[data-boost-bar]").bounding_box()["width"]
    fill_w = page.locator("[data-boost-fill]").bounding_box()["width"]
    assert abs(fill_w / bar_w - 0.62) < 0.03, (fill_w, bar_w)
    counts = page.locator("[data-panel='countermeasures'] [data-count]").all_inner_texts()
    assert counts == ["48", "5", "48 · 5"], counts

    if shots:
        page.screenshot(path=os.path.join(shots, "ship-live.png"))

    # hold: key down on press, up on release (real mouse = real pointer)
    bb = boost.bounding_box()
    page.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
    page.mouse.down()
    page.wait_for_timeout(150)
    assert log() == ["down LeftShift"], log()
    send({B + "engaged": True, B + "reserves": 0.4})
    if shots:
        page.screenshot(path=os.path.join(shots, "ship-boosting.png"))
    page.mouse.move(bb["x"] - 200, bb["y"])  # sliding off does not release
    page.wait_for_timeout(100)
    assert log() == ["down LeftShift"], log()
    page.mouse.up()
    page.wait_for_timeout(150)
    assert log() == ["down LeftShift", "up"], log()

    # countermeasure taps send their keys; BOTH = H+J together
    page.evaluate("window.__log = []")
    for label in ["FLARE", "CHAFF", "BOTH"]:
        btn(label).first.dispatch_event("pointerdown")
        page.wait_for_timeout(200)
    assert log() == ["tap H", "tap J", "tap H+J"], log()

    # empty chaff: dimmed with a 0, flare unaffected
    send({N: 0})
    op = lambda label: float(btn(label).first.evaluate("e => getComputedStyle(e).opacity"))
    assert op("CHAFF") < 0.6 and op("FLARE") == 1, (op("CHAFF"), op("FLARE"))
    assert op("BOTH") == 1, "BOTH still has flares"

    # standing up: telemetry unknown -> dashed bar again
    send({B + "reserves": None, B + "engaged": None, B + "critical": None, D: None, N: None})
    assert "--" in boost.inner_text()
    counts = page.locator("[data-panel='countermeasures'] [data-count]").all_inner_texts()
    assert counts == ["--", "--", "-- · --"], counts

    assert not errors, errors
    browser.close()
srv.shutdown()
print("combat render: all checks passed")
