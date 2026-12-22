"""UI test (headless, v2.24): local ship outlines (src/ships/assets/<CLASS>.svg) in the
shield widget, on test/fixtures/status-config.json. python test/shipOutline.render.test.py

Builds its own renderer into a temp directory, with SCDECK_SHIP_ASSETS pointing at
test/fixtures/ships, so neither dist/ nor the user's src/ships/assets is touched
(the folder is gitignored and belongs to the user). The temp directory is removed
at the end."""
import json, http.server, threading, functools, os, sys, subprocess, shutil, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
os.chdir(ROOT)
from playwright.sync_api import sync_playwright

FIXTURES = os.path.join(ROOT, "test", "fixtures", "ships")
USER_ASSETS = os.path.join(ROOT, "src", "ships", "assets")
user_files_before = sorted(os.listdir(USER_ASSETS)) if os.path.isdir(USER_ASSETS) else None

# the hull and the first detail of the fixture, as React must draw them
HULL = "M50 0 L64 40 L96 88 L96 100 L60 96 L56 120 L44 120 L40 96 L4 100 L4 88 L36 40 Z"
DETAIL = "M50 14 L50 104"

out_dir = tempfile.mkdtemp(prefix="scdeck-ship-outline-")
srv = None
try:
    npx = shutil.which("npx") or "npx"
    env = {**os.environ, "SCDECK_SHIP_ASSETS": FIXTURES}
    build = subprocess.run([npx, "vite", "build", "--outDir", out_dir, "--emptyOutDir"],
                           cwd=ROOT, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    assert build.returncode == 0, "build failed:\n" + build.stdout[-3000:] + build.stderr[-3000:]
    assert os.path.isfile(os.path.join(out_dir, "index.html")), "no index.html in the test build"

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=out_dir)
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8135), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    config = json.load(open("test/fixtures/status-config.json", encoding="utf-8"))
    V = "vehicle.state."

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 2560, "height": 720})
        page.add_init_script(f"""
          window.__tm = [];
          window.scDeck = {{
            getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
            sendHotkey: async () => ({{ ok: true }}),
            triggerAction: async () => ({{ ok: true }}),
            holdKeys: async () => ({{ ok: true }}),
            releaseKeys: async () => ({{ ok: true }}),
            quitApp: async () => {{}},
            onTelemetryEvent: (cb) => {{ window.__tm.push(cb); return () => {{}}; }},
          }};
          window.__send = (ev) => window.__tm.forEach((cb) => cb(ev));
        """)
        errors, warnings = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: warnings.append(m.text) if m.type == "warning" else None)
        page.goto("http://127.0.0.1:8135/")
        page.locator("[data-panel='power-mgmt']").wait_for()
        page.locator('[aria-label="Next page"]').dispatch_event("pointerdown")
        shield = page.locator("[data-shield]")
        shield.wait_for()

        def send(changes):
            page.evaluate("""c => { window.__send({ type: 'telemetry', changes: c, events: [] });
              return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }""", changes)

        def silhouette():
            return shield.evaluate("""r => { const e = r.hasAttribute('data-silhouette') ? r : r.querySelector('[data-silhouette]');
              return e ? e.getAttribute('data-silhouette') : null; }""")
        paths = lambda: shield.evaluate("r => [...r.querySelectorAll('path')].map(p => p.getAttribute('d'))")

        page.evaluate("window.__send({ type: 'telemetry-status', state: 'live' })")
        send({
            "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
            "actor.state.operator_mode": "ACTOR_OPERATOR_MODE_FLIGHT",
            V + "type": "VEHICLE_TYPE_SPACESHIP", V + "health": 0.8, V + "power.shield_generators": True,
            V + "shields.level": 1, V + "shields.faces.0": 1,
        })

        def ship(cls):
            send({V + "class_name": cls})
            page.wait_for_timeout(350)  # theme transition

        # the fixture outline is used for its class and for longer classes with that prefix
        for cls in ["AEGS_Gladius", "AEGS_Gladius_Valiant"]:
            ship(cls)
            assert silhouette() == "local", (cls, silhouette())
            d = paths()
            assert HULL in d, (cls, "hull of the fixture drawn as a path", d)
            assert DETAIL in d, (cls, "detail of the fixture drawn as a path", d)

        # no local file: base shape
        ship("KRIG_L21_Wolf")
        assert silhouette() == "fighter", silhouette()
        assert HULL not in paths()

        # an invalid file is skipped: no error, no script, base shape, a warning
        ship("BAD_Ship")
        assert silhouette() == "fighter", silhouette()
        assert page.evaluate("window.__badShip") is None, "the bad SVG ran"
        assert not any("javascript" in (d or "") or "X50" in (d or "") for d in paths()), paths()
        assert shield.evaluate("r => r.querySelectorAll('script, foreignObject').length") == 0
        assert warnings, "an invalid ship SVG is skipped with console.warn"

        assert not errors, errors
        browser.close()

    after = sorted(os.listdir(USER_ASSETS)) if os.path.isdir(USER_ASSETS) else None
    assert after == user_files_before, "the user's src/ships/assets was changed"
finally:
    if srv:
        srv.shutdown()
    shutil.rmtree(out_dir, ignore_errors=True)
print("ship outline render: all checks passed")
