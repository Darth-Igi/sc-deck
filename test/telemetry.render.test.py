"""UI test (headless): telemetry-bound toggles. python test/telemetry.render.test.py
Expects a finished build in dist/ (npm run build). Uses its own config, so it
does not depend on the panels of the user's config.json."""
import json, http.server, threading, functools, os

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright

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
        getTelemetry: async () => ({{ status: {{ state: "connecting" }}, values: {{}} }}),
        onTelemetryEvent: (cb) => {{ window.__tm.push(cb); return () => {{}}; }},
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
    send({"type": "telemetry", "changes": {P + "powerplants": True, P + "weapons": True}})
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

    # stood up: values unknown -> assumed state, which continues from the
    # real one (POWER off, WPN remembered on)
    send({"type": "telemetry", "changes": {P + "powerplants": None, P + "weapons": None}})
    assert "TELEMETRY: LIVE" in status() and "LIVE (" not in status(), status()
    assert not checked("POWER") and not checked("WPN")
    tap("POWER")  # fallback: guessed like before, WPN comes back with POWER
    page.wait_for_timeout(100)
    assert checked("POWER") and checked("WPN"), "fallback continues from the real state"

    # unbound toggle unaffected
    tap("PTT")
    page.wait_for_timeout(100)
    assert checked("PTT")

    assert not errors, errors
    browser.close()

srv.shutdown()
print("telemetry render: all checks passed")
