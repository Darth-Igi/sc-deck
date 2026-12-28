"""UI test (headless): deck without telemetry (docs/adr/0022) - warning bar, lock,
BOOST held across a drop-out, short and long gaps. Own config:
test/fixtures/notice-config.json. python test/notice.render.test.py [check ...]
Expects a finished build in dist/ (npm run build). Every check gets its own page;
all of them run, the failures are listed at the end."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import telemetry_js, status, send, frame, sit, on_foot, LIVE, LOCOMOTION

class Quiet(http.server.SimpleHTTPRequestHandler):
    log_message = lambda *a, **k: None


handler = functools.partial(Quiet, directory="dist")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8137), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

config = json.load(open("test/fixtures/notice-config.json", encoding="utf-8"))
Q = "vehicle.state.quantum_travel."
HULL = "vehicle.state.health"
RADAR = "vehicle.state.power.sensors"
READY = {Q + "state": "QUANTUM_TRAVEL_STATE_IDLE", Q + "spool_ratio": 1, Q + "calibration_ratio": 1,
         Q + "destination.display_name": "Seraphim Station"}
SEATED = {**sit("RSI_Constellation_Andromeda"), **READY, HULL: 0.62, RADAR: True}
DEFAULT_BG, SHIP_BG = "rgb(6, 9, 15)", "rgb(21, 22, 27)"  # default look, RSI_Constellation (see gamelog.render)
LOCKED = "NO TELEMETRY - SHIP CONTROLS LOCKED"
IMMEDIATE = [("off", None, "SWITCHED OFF"), ("schema-failed", None, "SCHEMA NOT READABLE"),
             ("unauthorized", "passphrase missing", "PASSPHRASE MISSING"),
             ("unauthorized", "passphrase rejected", "PASSPHRASE REJECTED"),
             ("unauthorized", None, "PASSPHRASE REJECTED")]
# "no-player" is no status: live, but the seat is unknown
DELAYED = [("schema", "READING SCHEMA"), ("connecting", "GAME NOT REACHABLE"), ("waiting", "NO DATA YET"),
           ("no-player", "NO PLAYER DATA")]
# the event(s) that cause a problem while seated
drop = lambda code: frame({LOCOMOTION: None}) if code == "no-player" else status(code)

browser = None
errors = []


def open_page(cfg=config, telemetry=None, config_delay=0):
    """page with the mocked bridge; samples the notice, theme and DOORS every frame"""
    page = browser.new_page(viewport={"width": 2560, "height": 720})
    page.add_init_script(f"""
      window.__tm = []; window.__calls = []; window.__log = [];
      window.scDeck = {{
        getConfig: () => new Promise((r) => setTimeout(() => r({{ ok: true, path: "/mock", config: {json.dumps(cfg)}, warnings: [] }}), {config_delay})),
        sendHotkey: async (keys) => {{ window.__calls.push("keys " + keys.join("+")); return {{ ok: true }}; }},
        triggerAction: async (action) => {{ window.__calls.push(action); return {{ ok: true }}; }},
        holdKeys: async (keys) => {{ window.__calls.push("down " + keys.join("+")); return {{ ok: true }}; }},
        releaseKeys: async () => {{ window.__calls.push("up"); return {{ ok: true }}; }},
        quitApp: async () => {{}},
        {telemetry or telemetry_js(values=SEATED)},
      }};
      const sample = () => {{
        const n = document.querySelector("[data-telemetry-notice]");
        const doors = [...document.querySelectorAll("label")].find((l) => l.textContent.includes("DOORS"));
        window.__log.push({{ t: performance.now(), code: n && n.dataset.telemetryNotice, text: n && n.innerText,
          lamps: document.querySelectorAll("[data-lamp]").length, ready: !!doors,
          doors: !!doors && doors.querySelector("input").checked,
          bg: document.body ? getComputedStyle(document.body).backgroundColor : null }});
        requestAnimationFrame(sample);
      }};
      requestAnimationFrame(sample);
    """)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8137/")
    page.locator("[data-panel='flight']").wait_for()
    page.wait_for_timeout(500)
    return page


def fire(page, *events, wait=0):
    """sends events, returns the page time just before them"""
    t = page.evaluate("performance.now()")
    send(page, *events, wait=wait)
    return t


samples = lambda page, since=0: page.evaluate("t => window.__log.filter((s) => s.t >= t)", since)
code = lambda page: samples(page)[-1]["code"]
calls = lambda page: page.evaluate("window.__calls.splice(0)")
toggle = lambda page, label: page.locator(f'label:has-text("{label}")')
is_on = lambda page, label: toggle(page, label).locator("input").is_checked()


def shown_after(page, t, timeout=5000):
    """ms from t until the notice is there"""
    page.wait_for_function("t => window.__log.some((s) => s.t >= t && s.code)", arg=t, timeout=timeout)
    return next(s["t"] for s in samples(page, t) if s["code"]) - t


def tap(page, loc, ms=0):
    loc.dispatch_event("pointerdown")
    page.wait_for_timeout(ms)
    loc.dispatch_event("pointerup")
    page.wait_for_timeout(120)


def boost_center(page):
    b = page.locator("[data-boost]").bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2


def poke_all(page):
    """tap, hold, cycle, quantum and BOOST once each; returns what was sent"""
    calls(page)
    tap(page, toggle(page, "DOORS"))
    tap(page, toggle(page, "WPN"))
    tap(page, page.locator('text="PIPS"'))
    tap(page, page.locator('text="PIPS"'), 800)
    tap(page, page.locator("[data-cycle=hud]"))
    tap(page, page.locator("[data-quantum]"))
    page.mouse.move(*boost_center(page))
    page.mouse.down()
    page.wait_for_timeout(100)
    page.mouse.up()
    page.wait_for_timeout(120)
    return calls(page)


ALL_SENT = ["keys RightShift+D", "v_wpn_on", "keys F5", "keys F5", "keys F4", "v_toggle_qdrive_engagement",
            "down LeftShift", "up"]


def opacity(loc):
    """what the eye sees: own opacity times that of all ancestors"""
    return loc.evaluate("e => { let o = 1; for (; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; }")


senders = lambda page: {"DOORS": toggle(page, "DOORS"), "WPN": toggle(page, "WPN"), "PIPS": page.locator('text="PIPS"'),
                        "HUD": page.locator("[data-cycle=hud]"), "QUANTUM": page.locator("[data-quantum]"),
                        "BOOST": page.locator("[data-boost]")}
displays = lambda page: {"RADAR": toggle(page, "RADAR"), "HULL": page.locator("[data-gauge='hull']")}


# ---- warning bar ----

def check_no_flash_during_start():
    slow = ("getTelemetry: () => new Promise((r) => setTimeout(() => r(%s), 700)), "
            "onTelemetryEvent: (cb) => { window.__tm.push(cb); return () => {}; }"
            % json.dumps({"status": {"state": "live"}, "values": SEATED}))
    for delay in (0, 400):
        page = open_page(telemetry=slow, config_delay=delay)
        page.wait_for_timeout(1200)
        flashed = [s for s in samples(page) if s["code"]]
        assert not flashed, (delay, flashed[:2])
        page.close()


def check_no_notice_seated_or_on_foot():
    page = open_page()
    page.wait_for_timeout(3300)
    fire(page, frame(on_foot()), wait=3300)
    assert not [s for s in samples(page) if s["code"]], "live with a known seat: no notice"
    assert samples(page)[-1]["lamps"] == 3
    page.close()


def check_shown_at_start():
    page = open_page(telemetry=telemetry_js("off"))
    assert code(page) == "off", "off: shown right after the start"
    page.close()
    page = open_page(telemetry=telemetry_js("connecting"))
    first = next(s["t"] for s in samples(page) if s["ready"])
    dt = shown_after(page, first)
    assert 2000 < dt < 4500, f"connecting at the start: after about 3 s, not {dt:.0f} ms"
    assert code(page) == "connecting"
    page.close()


def check_immediate_codes():
    for name, detail, text in IMMEDIATE:
        page = open_page()
        lamp = page.locator("[data-lamp]").first.bounding_box()
        row_y = lamp["y"] + lamp["height"] / 2
        dt = shown_after(page, fire(page, status(name, detail)), 1500)
        assert dt < 500, (name, "at once", dt)
        page.wait_for_timeout(150)
        n = page.locator("[data-telemetry-notice]")
        assert n.count() == 1 and n.get_attribute("data-telemetry-notice") == name
        assert n.get_attribute("role") == "alert"
        assert f"NO TELEMETRY · {text}" in n.inner_text().upper(), (name, detail, n.inner_text())
        assert page.locator("[data-lamp]").count() == 0, "the notice replaces the lamps"
        box = n.bounding_box()
        assert box["y"] <= row_y <= box["y"] + box["height"], ("in the place of the lamp row", row_y, box)
        page.close()


def check_delayed_codes():
    for name, text in DELAYED:
        page = open_page()
        t = fire(page, drop(name), wait=2000)
        s = samples(page)[-1]
        assert s["code"] is None and s["lamps"] == 3, (name, "not yet, lamps still there", s)
        dt = shown_after(page, t)
        assert 2900 <= dt < 4000, (name, "after 3 s", dt)
        page.wait_for_timeout(100)
        s = samples(page)[-1]
        assert s["code"] == name and f"NO TELEMETRY · {text}" in s["text"].upper(), s
        assert s["lamps"] == 0, s
        page.close()


def check_timer_not_restarted_by_status_change():
    page = open_page()
    t = fire(page, status("connecting"), wait=1000)
    fire(page, status("waiting"), wait=1000)
    fire(page, LIVE)  # live, but no player yet: still missing
    dt = shown_after(page, t)
    assert 2900 <= dt < 3900, f"3 s from the first missing status, not {dt:.0f} ms"
    page.wait_for_timeout(100)
    assert code(page) == "no-player", code(page)
    page.close()


def check_immediate_code_ends_the_wait():
    page = open_page()
    fire(page, status("connecting"), wait=800)
    assert code(page) is None
    dt = shown_after(page, fire(page, status("unauthorized", "passphrase rejected")), 1500)
    assert dt < 500 and code(page) == "unauthorized", (dt, code(page))
    page.close()


def check_timer_starts_over_after_recovery():
    page = open_page()
    t = fire(page, status("connecting"), wait=2000)
    fire(page, LIVE, frame(SEATED), wait=300)
    fire(page, status("connecting"), wait=2000)
    assert not [s for s in samples(page, t) if s["code"]], "two gaps of 2 s are no 3 s without telemetry"
    page.close()


def check_visible_notice_follows_the_reason():
    page = open_page()
    shown_after(page, fire(page, status("off")), 1500)
    for name, detail, text in [("connecting", None, "GAME NOT REACHABLE"), ("waiting", None, "NO DATA YET"),
                               ("unauthorized", "passphrase missing", "PASSPHRASE MISSING"),
                               ("unauthorized", "passphrase rejected", "PASSPHRASE REJECTED"),
                               ("schema", None, "READING SCHEMA"), ("live", None, "NO PLAYER DATA")]:
        t = fire(page, status(name, detail), wait=200)
        s = samples(page, t)
        assert all(x["code"] for x in s), (name, "the notice stays while the reason changes")
        assert s[-1]["code"] == ("no-player" if name == "live" else name), s[-1]
        assert f"NO TELEMETRY · {text}" in s[-1]["text"].upper(), s[-1]
    page.close()


def check_gone_at_once_when_telemetry_is_back():
    for changes in (SEATED, on_foot()):
        page = open_page()
        shown_after(page, fire(page, status("off")), 1500)
        fire(page, LIVE, frame(changes), wait=200)
        s = samples(page)[-1]
        assert s["code"] is None and s["lamps"] == 3, s
        page.close()


def check_notice_without_lamp_row():
    cfg = {k: v for k, v in config.items() if k != "annunciators"}
    page = open_page(cfg)
    shown_after(page, fire(page, status("off")), 1500)
    assert page.locator("[data-telemetry-notice=off]").count() == 1
    page.close()


# ---- lock ----

def check_seated_everything_sends():
    page = open_page()
    assert poke_all(page) == ALL_SENT, "counter-check: seated, every widget sends"
    assert all(opacity(l) == 1 for l in {**senders(page), **displays(page)}.values())
    page.close()


def check_locked_without_telemetry():
    for name in ("connecting", "waiting", "off", "unauthorized"):
        page = open_page()
        fire(page, status(name), wait=100)
        assert page.get_by_text(LOCKED).count() == 0
        # connecting/waiting: already before the notice appears
        tap(page, toggle(page, "DOORS"))
        assert page.get_by_text(LOCKED).count() > 0, (name, "status bar message")
        sent = poke_all(page)
        assert sent == [], (name, sent)
        assert not is_on(page, "DOORS") and not is_on(page, "WPN"), "a locked tap does not flip"
        assert page.locator("[data-cycle=hud]").get_attribute("data-state") == "1ST"
        page.close()


def check_locked_with_unknown_seat():
    page = open_page()
    fire(page, frame({LOCOMOTION: None}), wait=100)  # live, ship values (quantum: ready) still there
    sent = poke_all(page)
    assert sent == [], sent
    assert page.get_by_text(LOCKED).count() > 0
    page.close()


def check_each_widget_reports_the_lock():
    for name in ("WPN", "PIPS", "HUD", "QUANTUM", "BOOST"):
        page = open_page()
        fire(page, frame({LOCOMOTION: None}), wait=100)
        tap(page, senders(page)[name])
        assert page.get_by_text(LOCKED).count() > 0, name
        page.close()


def check_dimmed_without_telemetry():
    page = open_page()
    fire(page, status("off"), wait=400)
    dim = {k: opacity(l) for k, l in {**senders(page), **displays(page)}.items()}
    assert all(o < 0.5 for o in dim.values()), dim
    assert opacity(toggle(page, "PTT")) == 1, "onFoot widgets stay bright"
    # on foot: only what is locked, the displays stay readable
    fire(page, LIVE, frame({**SEATED, **on_foot()}), wait=400)
    assert all(opacity(l) < 0.5 for l in senders(page).values())
    assert all(opacity(l) == 1 for l in displays(page).values())
    page.close()


def check_on_foot_keeps_its_own_message():
    page = open_page()
    fire(page, frame(on_foot()), wait=100)
    assert poke_all(page) == []
    assert page.get_by_text("ON FOOT - SHIP CONTROLS LOCKED").count() > 0
    assert page.get_by_text(LOCKED).count() == 0
    page.close()


def check_on_foot_widgets_send_without_telemetry():
    page = open_page()
    fire(page, status("off"), wait=100)
    tap(page, toggle(page, "PTT"))
    assert calls(page) == ["keys LeftAlt+P"] and is_on(page, "PTT")
    page.close()


def check_long_press_corrects_without_telemetry():
    page = open_page(telemetry=telemetry_js())  # no ship: its name would hide "MANUAL: ..."
    fire(page, status("off"), wait=100)
    tap(page, toggle(page, "DOORS"), 800)
    assert is_on(page, "DOORS"), "toggle corrected"
    assert page.get_by_text("MANUAL: DOORS").count() > 0
    tap(page, page.locator("[data-cycle=hud]"), 800)
    assert page.locator("[data-cycle=hud]").get_attribute("data-state") == "3RD", "cycle corrected"
    assert calls(page) == [], "a correction sends nothing"
    page.close()


# ---- live values ----

def check_every_other_status_clears_the_values():
    for name in ("waiting", "unauthorized", "connecting", "off", "schema", "schema-failed"):
        page = open_page()
        hull = page.locator("[data-gauge='hull']")
        assert "62 %" in hull.inner_text() and is_on(page, "RADAR")
        fire(page, status(name), wait=150)
        assert "62 %" not in hull.inner_text() and hull.get_attribute("data-level") == "unknown", (name, hull.inner_text())
        assert not is_on(page, "RADAR"), (name, "no live value: initial")
        fire(page, LIVE, wait=150)
        assert hull.get_attribute("data-level") == "unknown", (name, "live again, but no frame yet")
        page.close()


# ---- BOOST held while the telemetry drops out ----

def check_boost_held_across_the_drop():
    page = open_page()
    page.evaluate("document.querySelector('[data-boost]').__same = true")
    page.mouse.move(*boost_center(page))
    page.mouse.down()
    page.wait_for_timeout(150)
    assert page.evaluate("window.__calls.slice()") == ["down LeftShift"]
    t = fire(page, status("connecting"))
    shown_after(page, t)
    page.wait_for_timeout(500)
    held = page.evaluate("window.__calls.slice()")
    assert held == ["down LeftShift"], ("the finger is still down: no release", held)
    assert page.evaluate("document.querySelector('[data-boost]').__same") is True, "the notice must not remount the panels"
    page.mouse.up()
    page.wait_for_timeout(300)
    assert page.evaluate("window.__calls.slice()") == ["down LeftShift", "up"], "exactly one release"
    # locked now: the next press sends nothing
    page.mouse.down()
    page.wait_for_timeout(100)
    page.mouse.up()
    page.wait_for_timeout(100)
    assert page.evaluate("window.__calls.slice()") == ["down LeftShift", "up"], "locked after the release"
    page.close()


# ---- theme and toggles ----

def check_short_gap_changes_nothing():
    page = open_page()
    tap(page, toggle(page, "DOORS"))
    page.wait_for_timeout(300)
    s = samples(page)[-1]
    assert s["doors"] and s["bg"] == SHIP_BG, s
    t = fire(page, status("connecting"), wait=1000)
    fire(page, status("waiting"), wait=800)
    fire(page, LIVE, wait=200)
    fire(page, frame(SEATED), wait=500)
    odd = [s for s in samples(page, t) if s["code"] or s["bg"] != SHIP_BG or not s["doors"]]
    assert not odd, ("a gap below 3 s: theme and toggles stay", odd[:1])
    page.close()


def check_notice_brings_the_default_theme():
    page = open_page()
    tap(page, toggle(page, "DOORS"))
    t = fire(page, status("connecting"))
    at = t + shown_after(page, t)
    page.wait_for_timeout(500)
    before = [s for s in samples(page, t) if s["t"] < at - 100]
    assert before and all(s["bg"] == SHIP_BG for s in before), "until the notice: ship theme"
    assert samples(page)[-1]["bg"] == DEFAULT_BG, samples(page)[-1]
    # back in the same seat: theme and toggles of the ship
    fire(page, LIVE, frame(SEATED), wait=500)
    s = samples(page)[-1]
    assert s["bg"] == SHIP_BG and s["doors"], ("back in the ship", s)
    page.close()


checks = {n[6:]: f for n, f in list(globals().items()) if n.startswith("check_")}
wanted = sys.argv[1:] or list(checks)
failed = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for name in wanted:
        try:
            checks[name]()
            assert not errors, f"JS errors: {errors}"
            print(f"✓ {name}")
        except Exception as e:  # also Playwright timeouts
            failed.append(name)
            print(f"✗ {name}: {type(e).__name__}: {str(e).splitlines()[0] if str(e) else ''}"[:400])
        errors.clear()
    browser.close()
srv.shutdown()
if failed:
    sys.exit(f"notice render: {len(failed)}/{len(wanted)} checks failed: {', '.join(failed)}")
print("notice render: all checks passed")
