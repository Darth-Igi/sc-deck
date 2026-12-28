"""UI test (headless): panel option "spread" - rows spread over the panel height.
python test/spread.render.test.py   Expects a finished build in dist/ (npm run build). Own config.
Runs every check and lists the failures at the end."""
import json, http.server, threading, functools, os, sys

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import telemetry_js

PORT = 8139
INSET = 13  # p: 1.5 = 12 px plus 1 px border
TOL = 2     # bottom edge
EPS = 1     # everything else

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


handler = functools.partial(Quiet, directory="dist")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()


def btn(label, **over):
    return {"type": "button", "id": label.lower(), "label": label, "keys": ["N"], **over}


def panel(pid, widgets, **over):
    """widgets: labels, prefixed with the panel id; a "=" suffix means span 2"""
    ws = [btn(f"{pid}-{w.rstrip('=')}".upper(), **({"span": 2} if w.endswith("=") else {})) for w in widgets]
    return {"id": pid, "title": pid.upper(), "widgets": ws, **over}


TWO = ["a", "b", "c="]                      # A B / C C
THREE = ["a", "b", "c=", "d", "e"]          # A B / C C / D E
ONE = ["a", "b"]
MANY = [f"r{i}=" for i in range(12)]        # more rows than fit

PAGES = {
    "main": [
        panel("plain", TWO, columns=2, gap=4),
        panel("two", TWO, columns=2, gap=4, spread=True),
        panel("off", TWO, columns=2, gap=4, spread=False),
        panel("three", THREE, columns=2, gap=4, spread=True),
        panel("oneplain", ONE, columns=2, gap=4),
        panel("one", ONE, columns=2, gap=4, spread=True),
    ],
    # no "columns": default 3, no "gap": default 2
    "defaults": [
        panel("defplain", ["a", "b", "c", "d"]),
        panel("def", ["a", "b", "c", "d"], spread=True),
    ],
    "tight": [
        panel("tightplain", MANY, columns=2, gap=3),
        panel("tight", MANY, columns=2, gap=3, spread=True),
    ],
}

failed = []


def check(name, fn):
    try:
        fn()
        print("ok   ", name)
    except Exception as e:  # incl. AssertionError
        failed.append(name)
        print("FAIL ", name, "-", str(e).splitlines()[0] if str(e) else type(e).__name__)


def near(actual, expected, tol, what):
    assert abs(actual - expected) <= tol, f"{what}: {actual:.1f}, expected {expected:.1f} (+-{tol})"


with sync_playwright() as p:
    browser = p.chromium.launch()
    errors = []

    def open_page(name):
        config = {"pages": [{"id": name, "title": name.upper(), "panels": PAGES[name]}]}
        page = browser.new_page(viewport={"width": 2560, "height": 720})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(f"""
          window.scDeck = {{
            getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
            sendHotkey: async () => ({{ ok: true }}),
            quitApp: async () => {{}},
            {telemetry_js()},
          }};
        """)
        page.goto(f"http://127.0.0.1:{PORT}/")
        page.locator(f"[data-panel='{PAGES[name][0]['id']}']").wait_for()
        page.wait_for_timeout(300)
        return page

    def geo(page, pid):
        """panel box and the button boxes by short name, y relative to the panel"""
        panel_el = page.locator(f"[data-panel='{pid}']")
        box = panel_el.bounding_box()
        cfg = next(pl for pls in PAGES.values() for pl in pls if pl["id"] == pid)
        out = {}
        for w in cfg["widgets"]:
            b = panel_el.get_by_text(w["label"], exact=True).bounding_box()
            out[w["label"].split("-")[1].lower()] = {
                "x": b["x"] - box["x"], "top": b["y"] - box["y"], "bottom": b["y"] - box["y"] + b["height"],
                "w": b["width"], "h": b["height"]}
        return box["height"], out

    def same_boxes(a, b, keys=("x", "top", "w", "h")):
        for name in a:
            for k in keys:
                near(b[name][k], a[name][k], EPS, f"{name}.{k}")

    main = open_page("main")

    def without_spread():
        h, g = geo(main, "plain")
        near(g["c"]["top"] - g["a"]["bottom"], 32, EPS, "row distance = gap * 8")
        assert h - g["c"]["bottom"] > 100, f"test needs free height below the rows: {h - g['c']['bottom']}"

    def spread_false():
        same_boxes(geo(main, "plain")[1], geo(main, "off")[1])

    def first_row_stays():
        plain, two = geo(main, "plain")[1], geo(main, "two")[1]
        same_boxes({k: plain[k] for k in "ab"}, two)

    def last_row_at_bottom():
        h, g = geo(main, "two")
        near(h - g["c"]["bottom"], INSET, TOL, "last row to panel bottom")

    def sizes_and_x():
        plain, spread = geo(main, "plain")[1], geo(main, "two")[1]
        same_boxes(plain, spread, ("x", "w", "h"))
        near(spread["b"]["x"] - spread["a"]["x"] - spread["a"]["w"], 32, EPS, "horizontal gap")

    def three_rows():
        h, g = geo(main, "three")
        upper, lower = g["c"]["top"] - g["a"]["bottom"], g["d"]["top"] - g["c"]["bottom"]
        near(h - g["d"]["bottom"], INSET, TOL, "last row to panel bottom")
        near(upper, lower, EPS, "equal space between the rows")
        assert upper > 32 + EPS, f"free height not used: {upper}"

    def one_row():
        same_boxes(geo(main, "oneplain")[1], geo(main, "one")[1])

    check("without spread: rows on top, distance = gap * 8 px", without_spread)
    check("spread false: same layout as without", spread_false)
    check("spread: the first row stays where it is", first_row_stays)
    check("spread: the last row ends at the inner bottom edge", last_row_at_bottom)
    check("spread: widget sizes and horizontal gap unchanged", sizes_and_x)
    check("spread, three rows: free height split evenly", three_rows)
    check("spread, one row: stays on top", one_row)

    defaults = open_page("defaults")

    def default_columns():
        plain, (h, g) = geo(defaults, "defplain")[1], geo(defaults, "def")
        near(plain["d"]["top"] - plain["a"]["bottom"], 16, EPS, "default gap without spread")
        same_boxes({k: plain[k] for k in "abc"}, g)
        near(h - g["d"]["bottom"], INSET, TOL, "last row to panel bottom")

    check("spread without columns: default 3 columns spread too", default_columns)

    tight = open_page("tight")

    def min_gap():
        plain, g = geo(tight, "tightplain")[1], geo(tight, "tight")[1]
        near(g["r1"]["top"] - g["r0"]["bottom"], 24, EPS, "row distance")
        same_boxes(plain, g)

    check("spread without free height: gap is the minimum distance", min_gap)
    check("no page errors", lambda: near(len(errors), 0, 0, f"page errors {errors[:1]}"))
    browser.close()
srv.shutdown()
if failed:
    print(f"spread render: {len(failed)} failed")
    sys.exit(1)
print("spread render: all checks passed")
