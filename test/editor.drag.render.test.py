"""Editor window, dragging in the list and the form for new widgets (src/editor.html, headless; docs/adr/0026):
python test/editor.drag.render.test.py [check ...]
Expects a finished build in dist/ (npm run build). The main process side (window.scEditor) is mocked with its own small
implementation of the operations. The mouse is a real one (page.mouse), so Chromium creates the drag events itself.
Every check gets its own page; all of them run, the failures are listed at the end."""
import functools, http.server, json, os, re, subprocess, sys, threading, time

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import expect, sync_playwright

PORT = 8146


class Quiet(http.server.SimpleHTTPRequestHandler):
    log_message = lambda *a, **k: None


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory="dist"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
expect.set_options(timeout=1500)


def key(wid, label, **more):
    return {"type": "button", "id": wid, "label": label, "keys": ["N"], **more}


# Columns of SHIP PAGE: SYSTEMS | ENGINES over DOORS | MISC
CONFIG = {"pages": [
    {"id": "ship", "title": "SHIP PAGE", "panels": [
        {"id": "power", "title": "SYSTEMS", "widgets": [key("master", "MASTER"), key("wpn", "WEAPONS"), key("thr", "THRUSTER")]},
        {"id": "engines", "title": "ENGINES", "widgets": [key("eject", "EJECT"), key("gold", "GOLDEN")]},
        {"id": "doors", "title": "DOORS", "stack": True, "widgets": [key("hatch", "HATCH"), key("ramp", "RAMP")]},
        {"id": "misc", "title": "MISC", "widgets": [key("map", "MAP"), key("chat", "CHAT")]}]},
    {"id": "status", "title": "STATUS PAGE", "panels": [
        {"id": "flight", "title": "FLYING", "widgets": [key("vtol", "VTOL"), key("cruise", "CRUISE")]},
        {"id": "jump", "title": "JUMPING", "widgets": [key("qdrive", "QUANTUM")]}]},
    {"id": "ops", "title": "MINING OPS", "panels": [
        {"id": "beam", "title": "BEAMS", "widgets": [key("laser", "SHOOT")]}]},
]}
NODE = """
const { editorView } = require("./configEdit");
console.log(JSON.stringify(editorView(JSON.parse(process.argv[1]))));
"""
VIEW = json.loads(subprocess.run(["node", "-e", NODE, json.dumps(CONFIG)],
                                 capture_output=True, text=True, encoding="utf-8", check=True).stdout)
# list entries of every panel and page: its title first, then what is inside
BLOCKS = {}
for _page in CONFIG["pages"]:
    _inside = []
    for _panel in _page["panels"]:
        _name = f"Panel: {_panel['title']}"
        BLOCKS[_name] = [_name, *(w["label"] for w in _panel["widgets"])]
        _inside += BLOCKS[_name]
    BLOCKS[f"Page: {_page['title']}"] = [f"Page: {_page['title']}", *_inside]
ENTRIES = [name for block, names in BLOCKS.items() if block.startswith("Page: ") for name in names]

MOCK = """
  const state = { ok: true, path: "C:/deck/config.json", revision: "r1", pages: __VIEW__, errors: [],
    canReset: true, canUndo: false, isDev: false, keyNames: ["N", "U", "F5"] };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  const history = [];
  let count = 1;
  window.__calls = []; window.__pending = 0;

  // ---- structure ----
  const need = (ok, text) => { if (!ok) throw new Error("MOCK: " + text); };
  const place = (n, max) => need(Number.isInteger(n) && n >= 0 && n <= max, "bad position " + n);
  const keys = (o, ...names) => need(Object.keys(o).sort().join() === names.sort().join(), "bad keys " + JSON.stringify(o));
  const columnsOf = (page) => page.panels.reduce((all, p) => {
    if (p.stack && all.length) all.at(-1).push(p); else all.push([p]);
    return all;
  }, []);
  const setColumns = (page, cols) => {
    page.panels = cols.filter((c) => c.length).flatMap((c) => c.map((p, i) => ({ ...p, stack: i > 0 })));
  };
  const cleanUp = (pages) => {
    pages.forEach((p) => setColumns(p, columnsOf(p).map((c) => c.filter((pl) => pl.widgets.length))));
    return pages.filter((p) => p.panels.length);
  };
  const edit = (pages, op, created) => {
    const panels = pages.flatMap((p) => p.panels);
    const put = (widget) => {
      keys(op.to, "panel", "index");
      const target = panels.find((p) => p.id === op.to.panel);
      need(target, "unknown panel"); place(op.to.index, target.widgets.length);
      target.widgets.splice(op.to.index, 0, widget);
    };
    if (op.op === "addWidget") {
      const { type, label, send } = op.widget;
      need(type === "button", "only buttons here");
      created.widget = "button-1";
      put({ id: "button-1", type, label, accent: null, keys: send?.keys ?? null, trigger: null, hasHold: false,
        hasTelemetry: false, hasAction: false, fields: ["label", "accent", "keys", "trigger"], impact: {},
        options: { hold: null, count: null, action: null, onFoot: null, span: null, spaceBefore: null } });
    } else if (op.op === "moveWidget") {
      keys(op, "op", "id", "to");
      const home = panels.find((p) => p.widgets.some((w) => w.id === op.id));
      need(home, "unknown widget");
      const widget = home.widgets.find((w) => w.id === op.id);
      home.widgets = home.widgets.filter((w) => w !== widget);
      put(widget);
    } else if (op.op === "movePanel") {
      keys(op, "op", "id", "to"); keys(op.to, "page", "column", "row");
      const panel = panels.find((p) => p.id === op.id);
      need(panel, "unknown panel");
      const from = pages.find((p) => p.panels.includes(panel));
      setColumns(from, columnsOf(from).map((c) => c.filter((p) => p !== panel)));
      const target = pages.find((p) => p.id === op.to.page);
      need(target, "unknown page");
      const cols = columnsOf(target), { column, row } = op.to;
      if (row === null) { place(column, cols.length); cols.splice(column, 0, [panel]); }
      else { place(column, cols.length - 1); place(row, cols[column].length); cols[column].splice(row, 0, panel); }
      setColumns(target, cols);
    } else if (op.op === "movePage") {
      keys(op, "op", "id", "index"); place(op.index, pages.length - 1);
      const at = pages.findIndex((p) => p.id === op.id);
      need(at >= 0, "unknown page");
      pages.splice(op.index, 0, ...pages.splice(at, 1));
    } else need(false, "unknown operation " + op.op);
    return cleanUp(pages);
  };
  const withImpacts = (pages) => {
    const none = { requires: [], effects: [], autoPage: [], allowed: true };
    for (const p of pages) {
      p.impact = { ...none, panels: p.panels.length, widgets: p.panels.flatMap((pl) => pl.widgets).length };
      for (const pl of p.panels) {
        const removesPage = p.panels.length === 1, removesPanel = pl.widgets.length === 1;
        pl.impact = { ...none, widgets: pl.widgets.length, removesPage };
        for (const w of pl.widgets) w.impact = { ...none, removesPanel, removesPage: removesPanel && removesPage, shiftsRows: false };
      }
    }
    return pages;
  };

  // ---- bridge ----
  const answer = async (method, input, work) => {
    window.__calls.push({ method, input: clone(input) });
    window.__pending++;
    try {
      await later(20);
      if (input.revision !== state.revision) return { ok: false, conflict: true, errors: ["The file is different now."] };
      let created;
      try { created = work(); } catch (e) { return { ok: false, errors: [e.message] }; }
      state.revision = "r" + ++count;
      return { ok: true, revision: state.revision, ...(created && Object.keys(created).length && { created }) };
    } finally { window.__pending--; }
  };
  window.scEditor = {
    get: async () => {
      window.__pending++;
      const now = clone({ ...state, pages: withImpacts(clone(state.pages)) });
      await later(20);
      window.__pending--;
      return now;
    },
    apply: (input) => answer("apply", input, () => {
      const created = {};
      const pages = input.ops.reduce((all, op) => edit(all, op, created), clone(state.pages));
      history.push(state.pages);
      Object.assign(state, { pages, canUndo: true });
      return created;
    }),
    undo: (input) => answer("undo", input, () => { state.pages = history.pop(); state.canUndo = history.length > 0; }),
    reset: (input) => answer("reset", input, () => need(false, "no reset here")),
    onConfigChanged: () => () => {},
    showPage: async () => {},
  };
"""

browser = None
problems = []  # page and console errors of the running check
CHECKS = []


def check(fn):
    CHECKS.append(fn)
    return fn


def open_page(select=None):
    # high enough for the whole list: the mouse needs every entry in the window
    page = browser.new_page(viewport={"width": 1100, "height": 1600})
    page.set_default_timeout(1500)
    page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
    page.on("console", lambda m: problems.append(f"console: {m.text}")
            if m.type == "error" and "favicon" not in str(m.location) else None)
    page.add_init_script("{" + MOCK.replace("__VIEW__", json.dumps(VIEW)) + "}")
    page.goto(f"http://127.0.0.1:{PORT}/editor.html")
    expect(entry(page, ENTRIES[-1])).to_be_visible()
    if select:
        entry(page, select).click()
        selected(page, select)
    return page


# ---- locators ----

nav = lambda page: page.get_by_role("navigation", name="Widgets", exact=True)


def entry(page, name, scope=None):
    """list button: "Page: X", "Panel: X" or the label of a widget; more text may follow (type, "unsaved")"""
    return (scope or nav(page)).get_by_role("button", name=re.compile(rf"^{re.escape(name)}(?!\w)"))


button = lambda scope, name: scope.get_by_role("button", name=name, exact=True)
field = lambda page, name: page.get_by_role("textbox", name=re.compile(rf"^{name}\b"))
search = lambda page: page.get_by_label(re.compile(r"^Search"))
dialog = lambda page: page.get_by_role("dialog")
more_options = lambda page: page.get_by_role("button", name=re.compile(r"^More options"))
marks = lambda page: page.locator("[data-drop]")
HINT = "More options, like a long press or a dependency, appear after you create the widget."


# ---- actions and expectations ----

def same(actual, expected, what=""):
    assert actual == expected, f"{what}: got {json.dumps(actual)}, expected {json.dumps(expected)}"


def eventually(page, script, expected, what):
    """waits until the script gives the expected value"""
    end = time.monotonic() + 1.5
    while (actual := page.evaluate(script)) != expected and time.monotonic() < end:
        page.wait_for_timeout(15)
    same(actual, expected, what)


APPLIED = "window.__calls.map((c) => [c.method, c.input.revision, ...c.input.ops ?? []])"


def applied(page, *expected):
    """exactly these operations, one apply call each"""
    calls = [["apply", f"r{i + 1}", op] for i, op in enumerate(expected)]
    eventually(page, APPLIED, calls, "apply")
    for _ in range(2):  # no call is running any more and none follows
        eventually(page, "window.__pending", 0, "running calls")
        page.wait_for_timeout(50)
    same(page.evaluate(APPLIED), calls, "apply")


def moved(page):
    expect(page.locator('[role="status"]').filter(has_text="Moved.").first).to_be_visible()


def selected(page, name):
    expect(entry(page, name)).to_have_attribute("aria-current", "true")
    expect(page.locator('[aria-current="true"]')).to_have_count(1)


def grab(page, name):
    """presses the mouse on an entry and moves far enough to start dragging"""
    box = entry(page, name).bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 8, y + 2, steps=3)


def move_to(page, x, y):
    """Entering an element only gives dragenter; a real drag then repeats dragover, here a small second move does"""
    page.mouse.move(x, y, steps=6)
    page.mouse.move(x + 2, y, steps=2)


def over(page, name, part=0.5, block=False):
    """moves to a height (0 = top, 1 = bottom) of an entry or of the whole block of a panel or page"""
    boxes = [entry(page, n).bounding_box() for n in (BLOCKS[name] if block else [name])]
    top, bottom = boxes[0]["y"], max(b["y"] + b["height"] for b in boxes)
    move_to(page, boxes[0]["x"] + boxes[0]["width"] / 2, top + (bottom - top) * part)


def outside(page):
    """right of the list: no target"""
    box = nav(page).bounding_box()
    move_to(page, box["x"] + box["width"] + 200, box["y"] + box["height"] / 2)


def marked(page, name, where, block=False):
    """exactly one mark: the entry itself, or the element around all entries of a block and no others"""
    expect(marks(page)).to_have_count(1)
    expect(marks(page)).to_have_attribute("data-drop", where)
    if not block:
        expect(entry(page, name)).to_have_attribute("data-drop", where)
        return
    for other in ENTRIES:
        expect(entry(page, other, marks(page)), f"{other} in the block of {name}").to_have_count(int(other in BLOCKS[name]))


def drop(page):
    page.mouse.up()
    expect(marks(page)).to_have_count(0)


def move_widget(wid, panel, index):
    return {"op": "moveWidget", "id": wid, "to": {"panel": panel, "index": index}}


def move_panel(pid, page, column, row=None):
    return {"op": "movePanel", "id": pid, "to": {"page": page, "column": column, "row": row}}


# ---- dragging ----

@check
def entries_can_be_dragged_unless_searching():
    page = open_page()
    for name in ENTRIES:
        expect(entry(page, name)).to_have_attribute("draggable", "true")
    search(page).fill("weap")
    expect(entry(page, "WEAPONS")).to_have_attribute("draggable", "false")
    expect(nav(page).locator('[draggable="true"]')).to_have_count(0)
    search(page).fill("")
    expect(entry(page, "WEAPONS")).to_have_attribute("draggable", "true")


@check
def widget_within_its_panel():
    page = open_page()
    grab(page, "MASTER")
    over(page, "THRUSTER", 0.2)
    marked(page, "THRUSTER", "before")
    over(page, "THRUSTER", 0.8)
    marked(page, "THRUSTER", "after")
    drop(page)
    moved(page)
    applied(page, move_widget("master", "power", 2))
    selected(page, "MASTER")


@check
def widget_onto_a_widget_and_a_panel_title():
    page = open_page("MAP")
    grab(page, "EJECT")
    over(page, "CRUISE", 0.2)
    marked(page, "CRUISE", "before")
    drop(page)
    applied(page, move_widget("eject", "flight", 1))
    selected(page, "EJECT")
    grab(page, "WEAPONS")
    for part in (0.2, 0.8):
        over(page, "Panel: DOORS", part)
        marked(page, "Panel: DOORS", "into")
    drop(page)
    applied(page, move_widget("eject", "flight", 1), move_widget("wpn", "doors", 2))
    selected(page, "WEAPONS")


@check
def panel_within_its_column():
    page = open_page()
    grab(page, "Panel: DOORS")
    over(page, "Panel: ENGINES", 0.2, block=True)
    marked(page, "Panel: ENGINES", "before", block=True)
    drop(page)
    moved(page)
    applied(page, move_panel("doors", "ship", 1, 0))
    selected(page, "Panel: DOORS")


@check
def panel_beside_a_stack():
    page = open_page()
    grab(page, "Panel: JUMPING")
    over(page, "Panel: DOORS", 0.1, block=True)  # the mark is at the top of the column
    marked(page, "Panel: ENGINES", "before", block=True)
    over(page, "Panel: ENGINES", 0.9, block=True)  # over a widget of the block; the mark is at the bottom of the column
    marked(page, "Panel: DOORS", "after", block=True)
    drop(page)
    moved(page)
    applied(page, move_panel("jump", "ship", 2))
    selected(page, "Panel: JUMPING")


@check
def panel_onto_a_page_title():
    page = open_page()
    grab(page, "Panel: MISC")
    over(page, "Page: STATUS PAGE")
    marked(page, "Page: STATUS PAGE", "into")
    drop(page)
    moved(page)
    applied(page, move_panel("misc", "status", 2))
    selected(page, "Panel: MISC")


@check
def page_before_and_after_a_page():
    page = open_page()
    grab(page, "Page: MINING OPS")
    over(page, "Page: SHIP PAGE", 0.9, block=True)
    marked(page, "Page: SHIP PAGE", "after", block=True)
    over(page, "Page: SHIP PAGE", 0.1, block=True)
    marked(page, "Page: SHIP PAGE", "before", block=True)
    drop(page)
    moved(page)
    applied(page, {"op": "movePage", "id": "ops", "index": 0})
    selected(page, "Page: MINING OPS")


@check
def invalid_places_do_nothing():
    page = open_page("MAP")
    for name, valid, target in [
            ("EJECT", "CRUISE", lambda: over(page, "GOLDEN", 0.2)),  # stays where it is
            ("EJECT", "CRUISE", lambda: over(page, "Panel: ENGINES")), ("EJECT", "CRUISE", lambda: over(page, "Page: STATUS PAGE")),
            ("EJECT", "CRUISE", lambda: outside(page)), ("Panel: MISC", "SHOOT", lambda: over(page, "Page: SHIP PAGE")),
            ("Page: STATUS PAGE", "SHOOT", lambda: over(page, "Page: SHIP PAGE", 0.9, block=True))]:
        grab(page, name)
        over(page, valid, 0.8)
        expect(marks(page)).to_have_count(1)
        target()
        expect(marks(page)).to_have_count(0)
        drop(page)
    applied(page)
    selected(page, "MAP")


@check
def escape_cancels():
    page = open_page("MAP")
    grab(page, "EJECT")
    over(page, "CRUISE", 0.2)
    marked(page, "CRUISE", "before")
    page.keyboard.press("Escape")
    expect(marks(page)).to_have_count(0)
    page.mouse.up()
    applied(page)
    selected(page, "MAP")


@check
def emptied_panel_and_page_ask_first():
    page = open_page("MAP")
    for name, target, block, gone, op in [
            ("QUANTUM", "CRUISE", False, "JUMPING", move_widget("qdrive", "flight", 2)),
            ("Panel: BEAMS", "Panel: SYSTEMS", True, "MINING OPS", move_panel("beam", "ship", 1))]:
        before = page.evaluate("window.__calls.length")
        for answer in ("Cancel", "Move"):
            grab(page, name)
            over(page, target, 0.8, block=block)
            drop(page)
            expect(dialog(page)).to_contain_text(gone)
            same(page.evaluate("window.__calls.length"), before, "calls before the answer")
            button(dialog(page), answer).click()
            expect(dialog(page)).to_have_count(0)
            if answer == "Cancel":
                page.wait_for_timeout(80)
                same(page.evaluate("window.__calls.length"), before, "calls after Cancel")
        eventually(page, "window.__calls.at(-1)?.input.ops", [op], "operation")
        selected(page, name)
    applied(page, move_widget("qdrive", "flight", 2), move_panel("beam", "ship", 1))
    expect(entry(page, "Panel: JUMPING")).to_have_count(0)
    expect(entry(page, "Page: MINING OPS")).to_have_count(0)


@check
def unsaved_input_stays():
    page = open_page("GOLDEN")
    field(page, "Label").fill("SILVER")
    unsaved = nav(page).get_by_role("button", name=re.compile("unsaved", re.I))
    expect(unsaved).to_have_count(1)
    grab(page, "VTOL")
    over(page, "MASTER", 0.2)
    drop(page)
    applied(page, move_widget("vtol", "power", 0))
    selected(page, "VTOL")
    expect(unsaved).to_have_count(1)
    unsaved.click()  # a plain click still selects
    expect(unsaved).to_have_attribute("aria-current", "true")
    expect(field(page, "Label")).to_have_value("SILVER")
    applied(page, move_widget("vtol", "power", 0))


# ---- new widget ----

@check
def new_widget_opens_its_options():
    page = open_page("EJECT")
    button(page, "Add widget").click()
    expect(page.get_by_text(HINT, exact=True)).to_be_visible()
    field(page, "Label").fill("FLARE")
    combo = page.get_by_role("combobox", name="Add key", exact=True)
    combo.fill("F5")
    page.get_by_role("option", name="F5", exact=True).click()
    button(page, "Create").click()
    selected(page, "FLARE")
    expect(more_options(page)).to_have_attribute("aria-expanded", "true")
    expect(page.get_by_text(HINT, exact=True)).to_have_count(0)


# ---- run ----

names = sys.argv[1:]
unknown = set(names) - {c.__name__ for c in CHECKS}
assert not unknown, f"unknown checks: {unknown}"
failed = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for fn in CHECKS:
        if names and fn.__name__ not in names:
            continue
        problems.clear()
        reason = None
        try:
            fn()
        except Exception as e:
            # Playwright: expectation, locator and the actual value are in the first lines
            reason = " | ".join(line.strip() for line in str(e).splitlines() if line.strip())[:260] or type(e).__name__
        if problems:
            reason = " | ".join([*([reason] if reason else []), *problems])
        print(f"{'FAIL' if reason else 'ok  '} {fn.__name__}{': ' + reason if reason else ''}", flush=True)
        if reason:
            failed.append(fn.__name__)
        for context in browser.contexts:
            context.close()
    browser.close()
srv.shutdown()
if failed:
    print(f"{len(failed)} checks failed: {', '.join(failed)}")
    sys.exit(1)
print("EDITOR DRAG TEST OK")
