"""Tests the ship the player sits in (telemetry seat) together with the Game.log
events: toggle states reset / preserved / restored per ship, name, theme and logo
follow the seat only (docs/adr/0022); the Game.log adds owner, fresh, destruction,
death and the cursor. python test/gamelog.render.test.py"""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import telemetry_js, send, frame, sit, on_foot, LIVE, LEAVE_SEAT

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory="dist")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8126), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

# fixed test config (state of v2.17.2): the suites must not depend on the
# panels of the user's config.json, which changes with every setup tweak
config = json.load(open("test/fixtures/ui-config.json", encoding="utf-8"))

EXEC = os.environ.get("SCDECK_CHROMIUM")  # optional explicit browser path

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=EXEC) if EXEC else p.chromium.launch()
    pg = b.new_page(viewport={"width": 2560, "height": 720})
    pg.add_init_script(f"""
      window.__gameListeners = [];
      window.scDeck = {{
        getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
        sendHotkey: async (k) => ({{ ok: true }}),
        quitApp: async () => {{}},
        onConfigChanged: (cb) => () => {{}},
        {telemetry_js("connecting")},
        onGameEvent: (cb) => {{ window.__gameListeners.push(cb); return () => {{}}; }}
      }};
      window.__fire = (e) => window.__gameListeners.forEach(cb => cb(e));
    """)
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://127.0.0.1:8126/")
    pg.wait_for_timeout(1200)

    def ovrclk_on():
        return pg.locator('label:has-text("OVRCLK") input[type=checkbox]').is_checked()

    def tap_ovrclk():
        el = pg.locator('label:has-text("OVRCLK")')
        el.dispatch_event("pointerdown")
        pg.wait_for_timeout(80)
        el.dispatch_event("pointerup")
        pg.wait_for_timeout(200)

    def hold_ovrclk():  # correction without a key, works while locked
        el = pg.locator('label:has-text("OVRCLK")')
        el.dispatch_event("pointerdown")
        pg.wait_for_timeout(800)
        el.dispatch_event("pointerup")
        pg.wait_for_timeout(100)

    def fire(ev):
        pg.evaluate("ev => window.__fire(ev)", ev)
        pg.wait_for_timeout(200)

    # Game.log side of a ship: channel key "<class>:<owner>" and display name
    def boarded(cls, fresh=False):
        fire({"type": "vehicle-changed", "vehicleId": f"{cls}:P", "vehicleClass": cls,
              "shipName": cls.replace("_", " "), "owner": "P", "fresh": fresh})

    def left(cls):
        fire({"type": "vehicle-left", "vehicleId": f"{cls}:P", "vehicleClass": cls})

    # telemetry side: the seat (docs/adr/0021, 0022)
    seat = lambda cls: send(pg, frame(sit(cls)), wait=400)
    stand = lambda: send(pg, frame({}, LEAVE_SEAT), frame(on_foot()), wait=400)

    def body_bg():
        return pg.evaluate("getComputedStyle(document.body).backgroundColor")

    def button_radius(label):
        return pg.evaluate(
            "(l) => { const el = [...document.querySelectorAll('div')].find(d => d.textContent === l && d.children.length === 0); return getComputedStyle(el).clipPath + '|' + getComputedStyle(el).borderTopLeftRadius }",
            label,
        )

    named = lambda name: pg.get_by_text(f"SHIP: {name}").count() > 0
    default_bg = body_bg()
    default_btn = button_radius("SELF DESTRUCT")
    assert default_bg == "rgb(6, 9, 15)", f"default deck background expected, got {default_bg}"

    # Without telemetry a Game.log boarding changes nothing: no reset, no name, no theme
    assert not ovrclk_on()
    hold_ovrclk()
    assert ovrclk_on(), "correction works without telemetry"
    fire({"type": "gamelog-status", "state": "watching"})
    boarded("MISC_Starfarer", fresh=True)
    assert ovrclk_on(), "a Game.log boarding must not touch the toggles"
    assert body_bg() == default_bg, "a Game.log boarding must not change the theme"
    assert pg.get_by_text("SHIP:", exact=False).count() == 0, "a Game.log boarding must not name the ship"
    left("MISC_Starfarer")
    assert ovrclk_on(), "a Game.log exit must not touch the toggles"
    hold_ovrclk()
    assert not ovrclk_on()

    # Sit down in ship A, status bar shows the ship
    send(pg, LIVE, frame(on_foot()))
    boarded("AEGS_Gladius")
    assert not named("AEGS Gladius"), "boarded, but not seated: no name"
    seat("AEGS_Gladius")
    assert not ovrclk_on()
    assert named("AEGS Gladius"), "status bar must show the seat ship"
    tap_ovrclk()
    assert ovrclk_on()

    # Game.log boardings and exits while seated: toggles, name and theme stay
    gladius_bg = body_bg()
    for step in (lambda: boarded("ANVL_Carrack"), lambda: boarded("ANVL_Carrack", fresh=True),
                 lambda: left("ANVL_Carrack"), lambda: boarded("AEGS_Gladius"), lambda: left("AEGS_Gladius"),
                 lambda: boarded("AEGS_Gladius")):
        step()
        assert ovrclk_on(), "Game.log boarding/exit while seated must not touch the toggles"
        assert named("AEGS Gladius") and body_bg() == gladius_bg, "the seat keeps name and theme"

    # Switch to ship B -> initial
    boarded("ANVL_Carrack")
    seat("ANVL_Carrack")
    assert not ovrclk_on(), "switching ships must reset toggles"
    assert named("ANVL Carrack")

    # Back to ship A -> remembered state (ON) restored
    boarded("AEGS_Gladius")
    seat("AEGS_Gladius")
    assert ovrclk_on(), "returning to a known ship must restore its state"

    # Destruction of the current ship -> reset + memory dropped
    fire({"type": "vehicle-destroyed", "vehicleId": "AEGS_Gladius:P", "vehicleClass": "AEGS_Gladius", "isCurrent": True})
    assert not ovrclk_on(), "destruction must reset toggles"
    stand()
    boarded("AEGS_Gladius")
    seat("AEGS_Gladius")
    assert not ovrclk_on(), "destroyed ship's memory must be forgotten"

    # Death resets too
    tap_ovrclk()
    assert ovrclk_on()
    fire({"type": "player-killed"})
    assert not ovrclk_on(), "death must reset toggles"
    stand()

    # Stand up -> remember and show initial, sit down again -> restore,
    # fresh retrieval -> reset.
    boarded("RSI_Apollo_Medivac", fresh=True)
    seat("RSI_Apollo_Medivac")
    assert named("RSI Apollo Medivac"), "status bar must show the display name"
    assert not ovrclk_on()
    tap_ovrclk()
    assert ovrclk_on()
    stand()
    assert not ovrclk_on(), "standing up falls back to initial"
    assert not named("RSI Apollo Medivac"), "no ship name after standing up"
    seat("RSI_Apollo_Medivac")
    assert ovrclk_on(), "sitting down in the same ship restores its state"

    stand()
    left("RSI_Apollo_Medivac")
    boarded("RSI_Apollo_Medivac", fresh=True)
    seat("RSI_Apollo_Medivac")
    assert not ovrclk_on(), "a freshly retrieved instance starts from initial"

    # fresh reported while already seated in that ship: initial as well
    tap_ovrclk()
    assert ovrclk_on()
    boarded("RSI_Apollo_Medivac", fresh=True)
    assert not ovrclk_on(), "fresh for the seat ship resets the toggles"
    assert named("RSI Apollo Medivac")

    # Ship themes: sitting down switches the look (manufacturer fallback and
    # model theme), standing up returns to the default look.
    stand()
    assert body_bg() == default_bg
    seat("MISC_Starfarer")
    assert body_bg() == "rgb(16, 15, 10)", "MISC manufacturer theme must apply to any MISC ship"
    assert named("MISC Starfarer")

    seat("RSI_Apollo_Triage")
    assert body_bg() == "rgb(23, 29, 32)", "RSI colors must apply"
    assert "polygon" in button_radius("SELF DESTRUCT"), "RSI manufacturer theme: chamfered buttons"

    # model theme on top of the manufacturer: Constellation is round again
    seat("RSI_Constellation_Andromeda")
    assert body_bg() == "rgb(21, 22, 27)", "RSI_Constellation colors must apply"
    assert "polygon" not in button_radius("SELF DESTRUCT"), "RSI_Constellation model theme: round buttons"
    stand()
    seat("RSI_Apollo_Triage")
    assert body_bg() == "rgb(23, 29, 32)"

    stand()
    assert body_bg() == default_bg, "standing up must restore the default look"
    assert button_radius("SELF DESTRUCT") == default_btn

    # Logo watermark: only with a ship, picked by prefix from
    # src/themes/assets (gitignored - without the files: no logo, no crash)
    assert pg.locator("[data-logo]").count() == 0, "default look has no logo"
    seat("ORIG_400i")
    if os.path.exists("src/themes/assets/ORIG.svg"):
        mask = pg.evaluate("getComputedStyle(document.querySelector('[data-logo]')).maskImage")
        assert mask.startswith('url("data:image/svg+xml'), f"logo must be an inlined mask, got {mask[:60]}"
        # one logo per panel, centered in it
        offsets = pg.evaluate("""[...document.querySelectorAll('[data-logo]')].map(l => {
            const a = l.getBoundingClientRect(), b = l.parentElement.getBoundingClientRect();
            return [Math.abs((a.left + a.right) - (b.left + b.right)) / 2,
                    Math.abs((a.top + a.bottom) - (b.top + b.bottom)) / 2];
        })""")
        panels = pg.evaluate("document.querySelectorAll('[data-panel]').length")
        assert len(offsets) == panels, f"expected one logo per panel, got {len(offsets)} for {panels}"
        assert all(dx < 1 and dy < 1 for dx, dy in offsets), f"logos must be centered: {offsets}"
    else:
        assert pg.locator("[data-logo]").count() == 0
    stand()
    assert pg.locator("[data-logo]").count() == 0, "logo disappears with the ship"

    # The dev theme picker must not ship in production builds
    assert pg.get_by_text("DEV THEME", exact=False).count() == 0

    # Watcher status: missing log file is surfaced
    pg.evaluate("window.__fire({type:'gamelog-status', state:'missing', path:'X'})")
    pg.wait_for_timeout(200)
    assert pg.get_by_text("GAME.LOG NOT FOUND").count() > 0

    assert not errors, f"JS errors: {errors}"
    print("✓ seat ship: reset, per-ship restore, destruction, death, stand up/sit down, fresh, status bar, ship themes")

    # ---- Persistence: snapshot restore after an app restart ----
    # The mock replays the log the moment the renderer subscribes, while
    # getDeckState is still pending -> events must be queued, the snapshot
    # applied first, and replayed events up to its cursor skipped.
    S = "2026-09-28T18:29:21.844Z"
    snapshot = {
        "version": 1,
        "cursor": {"session": S, "line": 42},
        "currentVehicleId": "ORIG_M80:P",
        "currentVehicleClass": "ORIG_M80",
        "currentVehicleName": "Origin M80",
        "toggleStates": {"ovrclk": True},
        "vehicleMemory": {"AEGS_Sabre:P": {"ovrclk": True}},
    }
    m80 = "{type:'vehicle-changed', vehicleId:'ORIG_M80:P', vehicleClass:'ORIG_M80', shipName:'Origin M80', fresh:%s, session:'%s', line:%d}"

    def restart_app(session_of_log):
        page = b.new_page(viewport={"width": 2560, "height": 720})
        page.add_init_script(f"""
          window.__gameListeners = [];
          window.__saved = [];
          window.scDeck = {{
            getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
            sendHotkey: async (k) => ({{ ok: true }}),
            quitApp: async () => {{}},
            onConfigChanged: (cb) => () => {{}},
            {telemetry_js("connecting")},
            getDeckState: () => new Promise(r => setTimeout(() => r({json.dumps(snapshot)}), 300)),
            saveDeckState: async (s) => {{ window.__saved.push(s); return {{ ok: true }}; }},
            onGameEvent: (cb) => {{
              window.__gameListeners.push(cb);
              [{(m80 % ("true", session_of_log, 5))}].forEach(cb);
              return () => {{}};
            }}
          }};
          window.__fire = (e) => window.__gameListeners.forEach(cb => cb(e));
        """)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto("http://127.0.0.1:8126/")
        page.wait_for_timeout(1200)
        return page

    pg2 = restart_app(S)
    on2 = lambda: pg2.locator('label:has-text("OVRCLK") input[type=checkbox]').is_checked()
    assert on2(), "snapshot toggles restored; replayed fresh boarding (before cursor) skipped"
    bg2 = lambda: pg2.evaluate("getComputedStyle(document.body).backgroundColor")
    assert bg2() == "rgb(6, 9, 15)", ("restored ship: theme only after sitting down", bg2())
    send(pg2, LIVE, frame(sit("ORIG_m80", "Origin M80")), wait=400)
    assert bg2() != "rgb(6, 9, 15)", "sitting down selects the theme"
    assert on2(), "sitting down in the restored ship keeps its toggles"

    # new events after the cursor: a Game.log exit changes no toggles, standing up
    # shows initial, sitting down restores
    pg2.evaluate(f"window.__fire({{type:'vehicle-left', vehicleId:'ORIG_M80:P', session:'{S}', line:50}})")
    pg2.wait_for_timeout(200)
    assert on2(), "a Game.log exit must not touch the toggles"
    send(pg2, frame({}, LEAVE_SEAT), frame(on_foot()))
    assert not on2(), "standing up falls back to initial"
    pg2.evaluate(f"window.__fire({m80 % ('false', S, 51)})")
    pg2.wait_for_timeout(200)
    send(pg2, frame(sit("ORIG_m80", "Origin M80")))
    assert on2(), "sitting down again restores the remembered M80 state"

    # a second replay (watcher restart on config reload) changes nothing
    pg2.evaluate(f"window.__fire({m80 % ('true', S, 5)})")
    pg2.evaluate(f"window.__fire({{type:'vehicle-left', vehicleId:'ORIG_M80:P', session:'{S}', line:50}})")
    pg2.wait_for_timeout(200)
    assert on2(), "replayed events of the same session must be skipped"

    # debounced save carries the new cursor and the remembered memory
    pg2.wait_for_timeout(600)
    saved = pg2.evaluate("window.__saved[window.__saved.length - 1]")
    assert saved["cursor"] == {"session": S, "line": 51}, saved["cursor"]
    assert saved["currentVehicleId"] == "ORIG_M80:P"
    assert saved["toggleStates"]["ovrclk"] is True
    assert saved["vehicleMemory"]["AEGS_Sabre:P"] == {"ovrclk": True}

    # after the cursor the same event counts: fresh resets the seat ship
    pg2.evaluate(f"window.__fire({m80 % ('true', S, 52)})")
    pg2.wait_for_timeout(200)
    assert not on2(), "fresh after the cursor resets the seat ship"
    pg2.close()

    # Snapshot of an older game session (game restarted meanwhile): ignored
    pg3 = restart_app("2026-09-29T09:00:00.000Z")
    assert not pg3.locator('label:has-text("OVRCLK") input[type=checkbox]').is_checked(), \
        "a snapshot from another session must not be restored"
    pg3.close()

    assert not errors, f"JS errors: {errors}"
    print("✓ persistence: queued replay, snapshot restore, cursor skip, debounced save, stale session")
    b.close()
srv.shutdown()
print("GAMELOG RENDER TEST OK")
