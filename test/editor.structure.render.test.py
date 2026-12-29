"""Editor window, structure of the deck (src/editor.html, headless; docs/adr/0025, 0026):
python test/editor.structure.render.test.py [check ...]
Expects a finished build in dist/ (npm run build). The main process side (window.scEditor) is mocked, including the
structure operations: the mock has its own small implementation, so this suite does not depend on applyEdits. Only the
widget fields of the first state come from editorView. Every check gets its own page; all of them run, the failures
are listed at the end."""
import functools, http.server, json, os, re, subprocess, sys, threading, time

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import expect, sync_playwright

PORT = 8143


class Quiet(http.server.SimpleHTTPRequestHandler):
    log_message = lambda *a, **k: None


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory="dist"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
expect.set_options(timeout=1500)


def key(wid, label, **more):
    return {"type": "button", "id": wid, "label": label, "keys": ["N"], **more}


def toggle(wid, label, **more):
    return {"type": "toggle", "id": wid, "label": label, "keys": ["U"], **more}


# Columns of SHIP PAGE: SYSTEMS | untitled over DOORS | MISC
CONFIG = {
    "pages": [
        {"id": "ship", "title": "SHIP PAGE", "panels": [
            {"id": "power", "title": "SYSTEMS", "rows": 3, "widgets": [
                toggle("master", "MASTER"), toggle("wpn", "WEAPONS", requires="master"),
                toggle("thr", "THRUSTER", requires="master")]},
            {"id": "untitled", "columns": 2, "widgets": [
                key("eject", "EJECT"), key("gold", "GOLDEN"), key("wipe", "WIPE"), key("scan", "SCAN")]},
            {"id": "doors", "title": "DOORS", "columns": 1, "stack": True, "widgets": [
                toggle("hatch", "HATCH", requires="master"), key("ramp", "RAMP")]},
            {"id": "misc", "title": "MISC", "weight": 1.5, "widgets": [key("map", "MAP"), key("chat", "CHAT")]}]},
        {"id": "status", "title": "STATUS PAGE", "panels": [
            {"id": "flight", "title": "FLYING", "columns": 2, "widgets": [
                key("vtol", "VTOL"), key("cruise", "CRUISE"), key("brake", "BRAKE"),
                toggle("radar", "RADAR", requires="wpn")]},
            {"id": "jump", "title": "JUMPING", "columns": 1, "widgets": [key("qdrive", "QUANTUM")]}]},
        {"id": "ops", "title": "MINING OPS", "panels": [
            {"id": "beam", "title": "BEAMS", "columns": 12, "widgets": [key("laser", "SHOOT")]}]},
    ],
    "effects": {"v_flightready": {"master": True, "wpn": True}},
}
SINGLE = {"pages": [{"id": "p", "title": "ONLY PAGE", "panels": [
    {"id": "a", "title": "ALONE", "widgets": [key("last", "LAST")]}]}]}
LONG = "A VERY LONG TITLE WITH 40 CHARACTERS XYZ"  # the longest one allowed
PANELS = {"power": "SHIP PAGE → SYSTEMS", "untitled": "SHIP PAGE → untitled", "doors": "SHIP PAGE → DOORS",
          "misc": "SHIP PAGE → MISC", "flight": "STATUS PAGE → FLYING", "jump": "STATUS PAGE → JUMPING",
          "beam": "MINING OPS → BEAMS"}
NODE = """
const { editorView } = require("./configEdit");
console.log(JSON.stringify(JSON.parse(process.argv[1]).map((c) => editorView(c))));
"""


def with_structure(config, view):
    """the panel fields of spec stage 2; the impacts are computed in the mock"""
    for page, vpage in zip(config["pages"], view):
        for panel, vpanel in zip(page["panels"], vpage["panels"]):
            rows = panel.get("rows")
            vpanel.update(columns=None if rows else panel.get("columns", 3), rows=rows,
                          weight=panel.get("weight"), stack=panel.get("stack", False))
    return view


views = json.loads(subprocess.run(["node", "-e", NODE, json.dumps([CONFIG, SINGLE])],
                                  capture_output=True, text=True, encoding="utf-8", check=True).stdout)
VIEW, SINGLE_VIEW = with_structure(CONFIG, views[0]), with_structure(SINGLE, views[1])
REQUIRES = {w["id"]: w["requires"] for p in CONFIG["pages"] for pl in p["panels"] for w in pl["widgets"]
            if "requires" in w}
EFFECTS = {action: list(toggles) for action, toggles in CONFIG["effects"].items()}

# __fail[method] = { result } or { error } answers the next call of that method.
# __gate = true holds back the answers of apply until __release().
MOCK = """
  const state = { ok: true, path: "C:/deck/config.json", revision: "r1", pages: __VIEW__, errors: [],
    canReset: true, canUndo: false, isDev: false, keyNames: ["N", "U", "F5"] };
  const requires = __REQUIRES__, effects = __EFFECTS__, show = __SHOW__;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  const history = [], listeners = new Set();
  let count = 1, waiting = [];
  window.__calls = []; window.__gets = 0; window.__fail = {}; window.__notify = false;
  window.__shown = []; window.__pending = 0; window.__gate = false;
  window.__release = () => { window.__gate = false; waiting.forEach((r) => r()); waiting = []; };

  // ---- structure ----
  const need = (ok, text) => { if (!ok) throw new Error(text); };
  const place = (n, max) => need(Number.isInteger(n) && n >= 0 && n <= max, "MOCK: bad position " + n);
  const keys = (o, ...names) => need(Object.keys(o).sort().join() === names.sort().join(),
    "MOCK: bad keys " + JSON.stringify(o));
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
  const edit = (pages, op) => {
    const panels = pages.flatMap((p) => p.panels);
    const page = pages.find((p) => p.id === op.id), panel = panels.find((p) => p.id === op.id);
    const home = panels.find((p) => p.widgets.some((w) => w.id === op.id));
    const widget = home?.widgets.find((w) => w.id === op.id);
    if (op.op === "setLabel") widget.label = op.label;
    else if (op.op === "deleteWidget") home.widgets = home.widgets.filter((w) => w !== widget);
    else if (op.op === "moveWidget") {
      need(widget, "MOCK: unknown widget"); keys(op, "op", "id", "to"); keys(op.to, "panel", "index");
      home.widgets = home.widgets.filter((w) => w !== widget);
      const target = panels.find((p) => p.id === op.to.panel);
      need(target, "MOCK: unknown panel"); place(op.to.index, target.widgets.length);
      target.widgets.splice(op.to.index, 0, widget);
    } else if (op.op === "movePanel") {
      need(panel, "MOCK: unknown panel"); keys(op, "op", "id", "to"); keys(op.to, "page", "column", "row");
      const from = pages.find((p) => p.panels.includes(panel));
      setColumns(from, columnsOf(from).map((c) => c.filter((p) => p !== panel)));
      const target = pages.find((p) => p.id === op.to.page);
      need(target, "MOCK: unknown page");
      const cols = columnsOf(target), { column, row } = op.to;
      if (row === null) { place(column, cols.length); cols.splice(column, 0, [panel]); }
      else { place(column, cols.length - 1); place(row, cols[column].length); cols[column].splice(row, 0, panel); }
      setColumns(target, cols);
    } else if (op.op === "movePage") {
      need(page, "MOCK: unknown page"); keys(op, "op", "id", "index"); place(op.index, pages.length - 1);
      pages.splice(pages.indexOf(page), 1);
      pages.splice(op.index, 0, page);
    } else if (op.op === "setPageTitle") { need(page, "MOCK: unknown page"); page.title = op.title; }
    else if (op.op === "setPanel") { need(panel, "MOCK: unknown panel"); Object.assign(panel, op.values); }
    else if (op.op === "deletePanel") { need(panel, "MOCK: unknown panel"); panel.widgets = []; }
    else if (op.op === "deletePage") { need(page, "MOCK: unknown page"); page.panels = []; }
    else throw new Error("MOCK: unknown operation " + op.op);
    return cleanUp(pages);
  };
  const withImpacts = (pages) => {
    const impact = (widgets) => {
      const ids = widgets.map((w) => w.id);
      return { widgets: ids.length, autoPage: [],
        requires: pages.flatMap((p) => p.panels).flatMap((pl) => pl.widgets).map((w) => w.id)
          .filter((id) => ids.includes(requires[id]) && !ids.includes(id)),
        effects: Object.keys(effects).filter((name) => effects[name].some((id) => ids.includes(id))) };
    };
    for (const p of pages) {
      const allowed = pages.length > 1;
      p.impact = { panels: p.panels.length, ...impact(p.panels.flatMap((pl) => pl.widgets)), allowed };
      for (const pl of p.panels) {
        const removesPage = p.panels.length === 1;
        pl.impact = { ...impact(pl.widgets), removesPage, allowed: allowed || !removesPage };
        pl.widgets.forEach((w, i) => {
          const removesPanel = pl.widgets.length === 1;
          Object.assign(w.impact, { removesPanel, removesPage: removesPanel && removesPage,
            shiftsRows: !!pl.rows && i < pl.widgets.length - 1, allowed: allowed || !removesPanel || !removesPage });
        });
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
      if (window.__gate) await new Promise((r) => waiting.push(r));
      const fail = window.__fail[method];
      delete window.__fail[method];
      if (fail?.error) throw new Error(fail.error);
      if (fail) return clone(fail.result);
      if (input.revision !== state.revision) return { ok: false, conflict: true, errors: ["The file is different now."] };
      try { work(); } catch (e) { return { ok: false, errors: [e.message] }; }
      state.revision = "r" + ++count;
      if (window.__notify) setTimeout(() => listeners.forEach((l) => l()), 10);
      return { ok: true, revision: state.revision };
    } finally { window.__pending--; }
  };
  // a change from outside
  window.__external = (change, notify) => {
    change(state);
    state.revision = "r" + ++count;
    if (notify) listeners.forEach((l) => l());
  };
  window.scEditor = {
    get: async () => {
      window.__gets++;
      window.__pending++;
      const now = clone({ ...state, pages: withImpacts(clone(state.pages)) });
      await later(20);
      window.__pending--;
      return now;
    },
    apply: (input) => answer("apply", input, () => {
      const pages = input.ops.reduce(edit, clone(state.pages));
      history.push(state.pages);
      Object.assign(state, { pages, canUndo: true });
    }),
    undo: (input) => answer("undo", input, () => { state.pages = history.pop(); state.canUndo = history.length > 0; }),
    reset: (input) => answer("reset", input, () => { throw new Error("MOCK: no reset here"); }),
    onConfigChanged: (callback) => { listeners.add(callback); return () => listeners.delete(callback); },
  };
  if (show !== "missing") window.scEditor.showPage = (id) => {
    window.__shown.push(id);
    if (show === "throw") throw new Error("boom show");
    return show === "reject" ? Promise.reject(new Error("boom show")) : Promise.resolve();
  };
"""

browser = None
problems = []  # page and console errors of the running check
CHECKS = []


def check(fn):
    CHECKS.append(fn)
    return fn


def open_page(select=None, view=VIEW, show="ok"):
    page = browser.new_page(viewport={"width": 1100, "height": 800})
    page.set_default_timeout(1500)
    page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
    page.on("console", lambda m: problems.append(f"console: {m.text}")
            if m.type == "error" and "favicon" not in str(m.location) else None)
    script = MOCK
    for name, value in [("VIEW", view), ("REQUIRES", REQUIRES), ("EFFECTS", EFFECTS), ("SHOW", show)]:
        script = script.replace(f"__{name}__", json.dumps(value))
    page.add_init_script("{" + script + "}")
    page.goto(f"http://127.0.0.1:{PORT}/editor.html")
    if select:
        entry(page, select).click()
    return page


# ---- locators ----

def entry(page, name):
    """list button: "Page: X", "Panel: X" or the label of a widget; more text may follow (type, "unsaved")"""
    return page.get_by_role("button", name=re.compile(rf"^{re.escape(name)}(?!\w)"))


button = lambda scope, name: scope.get_by_role("button", name=name, exact=True)
group = lambda page, name: page.get_by_role("group", name=name, exact=True)
position = lambda page, name: button(group(page, "Position"), name)
column_button = lambda page, name: button(group(page, "Columns"), name)
field = lambda page, name: page.get_by_role("textbox", name=re.compile(rf"^{name}\b"))
# a select may add its current value to the name
select_box = lambda page, name: page.get_by_role("combobox", name=re.compile(rf"^{name}\b"))
below = lambda page: page.get_by_role("checkbox", name="Below the previous panel", exact=True)
dialog = lambda page: page.get_by_role("dialog")
unsaved = lambda page: page.get_by_role("button", name=re.compile("unsaved", re.I))
NOTHING = "Select a widget on the left"
MOVES = ["Move left", "Move right", "Move up", "Move down"]


# ---- actions and expectations ----

def same(actual, expected, what=""):
    assert actual == expected, f"{what}: got {json.dumps(actual)}, expected {json.dumps(expected)}"


def eventually(page, script, expected, what):
    """waits until the script gives the expected value"""
    end = time.monotonic() + 1.5
    while (actual := page.evaluate(script)) != expected and time.monotonic() < end:
        page.wait_for_timeout(15)
    same(actual, expected, what)


def settle(page):
    """no call is running any more and none follows"""
    eventually(page, "window.__pending", 0, "running calls")
    page.wait_for_timeout(60)
    eventually(page, "window.__pending", 0, "running calls")


APPLIED = "window.__calls.filter((c) => c.method === 'apply').map((c) => [c.input.revision, ...c.input.ops])"


def applied(page, *expected):
    """exactly these apply calls: (revision, operation); anything besides revision and ops is wrong"""
    eventually(page, APPLIED, [list(e) for e in expected], "apply")
    settle(page)
    same(page.evaluate(APPLIED), [list(e) for e in expected], "apply")
    extra = page.evaluate("window.__calls.flatMap((c) => Object.keys(c.input))")
    assert set(extra) <= {"revision", "ops"}, f"keys of the input: {extra}"


def message(page, role, text):
    expect(page.locator(f'[role="{role}"]').filter(has_text=text).first).to_be_visible()


def no_alert(page):
    """an empty alert element is allowed"""
    expect(page.locator('[role="alert"]').filter(has_text=re.compile(r"\S"))).to_have_count(0)


def selected(page, name):
    expect(entry(page, name)).to_have_attribute("aria-current", "true")
    expect(page.locator('[aria-current="true"]')).to_have_count(1)


def order(page, names, expected):
    """names of the list from top to bottom, only those given"""
    eventually(page, f"""[...document.querySelectorAll('button, [role="button"]')]
      .map((b) => {json.dumps(names)}.find((n) => b.textContent.startsWith(n))).filter(Boolean)""", expected, "list order")


def pick(page, name, option):
    """chooses an option, whatever kind of select it is"""
    box = select_box(page, name)
    if box.evaluate("(e) => e.tagName") == "SELECT":
        box.select_option(label=option)
    else:
        box.click()
        page.get_by_role("option", name=option, exact=True).click()


def options(page, name):
    box = select_box(page, name)
    native = box.evaluate("(e) => e.tagName") == "SELECT"
    if not native:
        box.click()
        expect(page.get_by_role("option").first).to_be_visible()
    found = [t.strip() for t in page.get_by_role("option").all_text_contents()]
    if not native:
        page.keyboard.press("Escape")
        expect(page.get_by_role("listbox")).to_have_count(0)
    return found


def enabled(page, scope, names, expected):
    for name in names:
        b = button(group(page, scope), name)
        if name in expected:
            expect(b).to_be_enabled()
        else:
            expect(b).to_be_disabled()


def contains(text, *parts):
    for part in parts:
        assert part.lower() in text.lower(), f"{part!r} missing in dialog: {text!r}"


def dialog_text(page):
    expect(dialog(page)).to_be_visible()
    return dialog(page).text_content()


def delete_dialog(page):
    button(page, "Delete…").click()
    return dialog_text(page)


def move_widget(wid, panel, index):
    return {"op": "moveWidget", "id": wid, "to": {"panel": panel, "index": index}}


def move_panel(pid, page, column, row=None):
    return {"op": "movePanel", "id": pid, "to": {"page": page, "column": column, "row": row}}


def set_panel(pid, **values):
    return {"op": "setPanel", "id": pid, "values": values}


def gate(page):
    page.evaluate("window.__gate = true")


def release(page):
    page.evaluate("window.__release()")


# ---- list ----

@check
def list_pages_and_panels_are_buttons():
    page = open_page()
    for kind, titles in [("Page", ["SHIP PAGE", "STATUS PAGE", "MINING OPS"]),
                         ("Panel", ["SYSTEMS", "untitled", "DOORS", "MISC", "FLYING", "JUMPING", "BEAMS"])]:
        for title in titles:
            expect(button(page, f"{kind}: {title}")).to_have_text(title)
    expect(page.locator('[aria-current="true"]')).to_have_count(0)


@check
def list_page_without_title_shows_the_id():
    view = json.loads(json.dumps(VIEW))
    view[2]["title"] = None
    page = open_page("Page: ops", view)
    expect(button(page, "Page: ops")).to_have_text("ops")
    expect(field(page, "Title")).to_have_value("")


@check
def list_selection_moves_between_widget_panel_and_page():
    page = open_page("MASTER")
    selected(page, "MASTER")
    entry(page, "Panel: DOORS").click()
    selected(page, "Panel: DOORS")
    expect(field(page, "Title")).to_have_value("DOORS")
    expect(field(page, "Width")).to_have_count(1)
    expect(field(page, "Label")).to_have_count(0)
    expect(page.get_by_text(NOTHING)).to_have_count(0)
    entry(page, "Page: STATUS PAGE").click()
    selected(page, "Page: STATUS PAGE")
    expect(field(page, "Title")).to_have_value("STATUS PAGE")
    expect(field(page, "Width")).to_have_count(0)
    entry(page, "MASTER").click()
    selected(page, "MASTER")
    expect(field(page, "Title")).to_have_count(0)


# ---- widget: position ----

@check
def widget_buttons_are_disabled_at_the_edge():
    page = open_page()
    for label, possible in [("MASTER", ["Move down"]), ("WEAPONS", ["Move up", "Move down"]),
                            ("THRUSTER", ["Move up"]), ("SHOOT", [])]:
        entry(page, label).click()
        enabled(page, "Position", ["Move up", "Move down"], possible)


@check
def widget_moves_down():
    page = open_page("WEAPONS")
    gets = page.evaluate("window.__gets")
    position(page, "Move down").click()
    message(page, "status", "Moved.")
    applied(page, ("r1", move_widget("wpn", "power", 2)))
    assert page.evaluate("window.__gets") > gets, "state was not read again"
    order(page, ["MASTER", "WEAPONS", "THRUSTER"], ["MASTER", "THRUSTER", "WEAPONS"])
    selected(page, "WEAPONS")
    expect(position(page, "Move down")).to_be_disabled()


@check
def widget_moves_up():
    page = open_page("WEAPONS")
    position(page, "Move up").click()
    message(page, "status", "Moved.")
    applied(page, ("r1", move_widget("wpn", "power", 0)))
    order(page, ["MASTER", "WEAPONS", "THRUSTER"], ["WEAPONS", "MASTER", "THRUSTER"])


@check
def widget_panel_choice_offers_all_other_panels():
    page = open_page("EJECT")
    found = [o for o in options(page, "Move to panel") if " → " in o]
    same(sorted(found), sorted(t for p, t in PANELS.items() if p != "untitled"), "options")


@check
def widget_moves_to_the_end_of_another_panel():
    page = open_page("EJECT")
    pick(page, "Move to panel", PANELS["flight"])
    message(page, "status", "Moved.")
    applied(page, ("r1", move_widget("eject", "flight", 4)))
    expect(dialog(page)).to_have_count(0)
    order(page, ["VTOL", "RADAR", "EJECT", "QUANTUM"], ["VTOL", "RADAR", "EJECT", "QUANTUM"])
    selected(page, "EJECT")
    # the choice follows: now without FLYING, with the old panel
    found = options(page, "Move to panel")
    assert PANELS["untitled"] in found and PANELS["flight"] not in found, f"options after the move: {found}"


@check
def widget_unsaved_input_survives_the_move():
    page = open_page("GOLDEN")
    field(page, "Label").fill("SILVER")
    position(page, "Move up").click()
    message(page, "status", "Moved.")
    pick(page, "Move to panel", PANELS["misc"])
    applied(page, ("r1", move_widget("gold", "untitled", 0)), ("r2", move_widget("gold", "misc", 2)))
    expect(field(page, "Label")).to_have_value("SILVER")
    expect(unsaved(page)).to_have_count(1)
    button(page, "Save").click()
    message(page, "status", "Saved.")
    applied(page, ("r1", move_widget("gold", "untitled", 0)), ("r2", move_widget("gold", "misc", 2)),
            ("r3", {"op": "setLabel", "id": "gold", "label": "SILVER"}))


@check
def widget_leaving_an_empty_panel_asks_first():
    page = open_page("QUANTUM")
    pick(page, "Move to panel", PANELS["power"])
    text = dialog_text(page)
    contains(text, "JUMPING")
    assert "STATUS PAGE" not in text, f"the page stays: {text!r}"
    button(dialog(page), "Cancel").click()
    expect(dialog(page)).to_have_count(0)
    applied(page)
    selected(page, "QUANTUM")
    pick(page, "Move to panel", PANELS["power"])
    button(dialog(page), "Move").click()
    message(page, "status", "Moved.")
    applied(page, ("r1", move_widget("qdrive", "power", 3)))
    expect(dialog(page)).to_have_count(0)
    expect(entry(page, "Panel: JUMPING")).to_have_count(0)
    selected(page, "QUANTUM")


@check
def widget_leaving_an_empty_page_names_it():
    page = open_page("SHOOT")
    pick(page, "Move to panel", PANELS["power"])
    contains(dialog_text(page), "BEAMS", "MINING OPS")
    button(dialog(page), "Move").click()
    applied(page, ("r1", move_widget("laser", "power", 3)))
    expect(dialog(page)).to_have_count(0)
    expect(entry(page, "Page: MINING OPS")).to_have_count(0)


@check
def widget_move_errors_are_shown():
    page = open_page("WEAPONS")
    for fail, text in [({"result": {"ok": False, "errors": ["Cannot move."]}}, "Cannot move."),
                       ({"error": "boom move"}, "boom move")]:
        page.evaluate("(f) => { window.__fail.apply = f; }", fail)
        position(page, "Move down").click()
        message(page, "alert", text)
        settle(page)
        expect(page.locator('[role="status"]').filter(has_text="Moved.")).to_have_count(0)
    order(page, ["MASTER", "WEAPONS", "THRUSTER"], ["MASTER", "WEAPONS", "THRUSTER"])


@check
def widget_move_can_be_undone():
    page = open_page("EJECT")
    pick(page, "Move to panel", PANELS["flight"])
    message(page, "status", "Moved.")
    settle(page)
    button(page, "Undo").click()
    message(page, "status", "Undone.")
    order(page, ["EJECT", "GOLDEN", "VTOL"], ["EJECT", "GOLDEN", "VTOL"])
    selected(page, "EJECT")


# ---- panel: title and width ----

@check
def panel_shows_the_stored_values():
    page = open_page("Panel: MISC")
    for name, title, width in [("MISC", "MISC", "1.5"), ("untitled", "", ""), ("SYSTEMS", "SYSTEMS", "")]:
        entry(page, f"Panel: {name}").click()
        expect(field(page, "Title")).to_have_value(title)
        expect(field(page, "Width")).to_have_value(width)
        expect(button(page, "Save")).to_be_disabled()
        expect(button(page, "Discard")).to_be_disabled()


@check
def panel_saves_only_the_title():
    page = open_page("Panel: MISC")
    field(page, "Title").fill("OTHER")
    button(page, "Save").click()
    message(page, "status", "Saved.")
    applied(page, ("r1", set_panel("misc", title="OTHER")))
    selected(page, "Panel: OTHER")
    expect(button(page, "Save")).to_be_disabled()


@check
def panel_saves_only_the_width():
    page = open_page("Panel: DOORS")
    for i, (text, weight) in enumerate([("1,5", 1.5), ("0.75", 0.75), ("2", 2)]):
        field(page, "Width").fill(text)
        button(page, "Save").click()
        eventually(page, APPLIED + f".slice({i})", [[f"r{i + 1}", set_panel("doors", weight=weight)]], text)
        settle(page)
        message(page, "status", "Saved.")
        expect(button(page, "Save")).to_be_disabled()


@check
def panel_empty_fields_are_null():
    page = open_page("Panel: MISC")
    field(page, "Title").fill("")
    field(page, "Width").fill("")
    button(page, "Save").click()
    message(page, "status", "Saved.")
    applied(page, ("r1", set_panel("misc", title=None, weight=None)))
    selected(page, "Panel: misc")


@check
def panel_width_that_is_no_number_does_not_become_automatic():
    page = open_page("Panel: MISC")
    field(page, "Width").fill("wide")
    field(page, "Width").press("Enter")
    settle(page)
    sent = page.evaluate(APPLIED)
    assert not any(op["values"].get("weight", 0) is None for _, op in sent), f"sent: {sent}"
    expect(field(page, "Width")).to_have_value("wide")


@check
def panel_enter_saves():
    page = open_page("Panel: DOORS")
    field(page, "Title").press("Enter")  # nothing changed, nothing to save
    field(page, "Title").fill("GATES")
    field(page, "Title").press("Enter")
    applied(page, ("r1", set_panel("doors", title="GATES")))
    field(page, "Width").fill("3")
    field(page, "Width").press("Enter")
    applied(page, ("r1", set_panel("doors", title="GATES")), ("r2", set_panel("doors", weight=3)))


@check
def panel_unsaved_input_survives_switching():
    page = open_page("Panel: DOORS")
    expect(unsaved(page)).to_have_count(0)
    field(page, "Title").fill("GATES")
    field(page, "Width").fill("4")
    entry(page, "MASTER").click()
    expect(field(page, "Label")).to_have_value("MASTER")
    expect(unsaved(page)).to_have_count(1)
    unsaved(page).click()
    expect(field(page, "Title")).to_have_value("GATES")
    expect(field(page, "Width")).to_have_value("4")
    button(page, "Discard").click()
    expect(field(page, "Title")).to_have_value("DOORS")
    expect(field(page, "Width")).to_have_value("")
    expect(button(page, "Save")).to_be_disabled()
    expect(unsaved(page)).to_have_count(0)
    applied(page)


@check
def panel_save_errors_keep_the_input():
    page = open_page("Panel: DOORS")
    page.evaluate("window.__fail.apply = { result: { ok: false, errors: ['Title is too long.'] } }")
    field(page, "Title").fill("GATES")
    button(page, "Save").click()
    message(page, "alert", "Title is too long.")
    expect(field(page, "Title")).to_have_value("GATES")
    expect(button(page, "Save")).to_be_enabled()


# ---- panel: columns ----

@check
def columns_show_the_number_and_the_limits():
    page = open_page("Panel: MISC")
    both = ["Fewer columns", "More columns"]
    for name, text, possible in [("MISC", "3 columns", both), ("untitled", "2 columns", both),
                                 ("DOORS", "1 column", ["More columns"]), ("BEAMS", "12 columns", ["Fewer columns"])]:
        entry(page, f"Panel: {name}").click()
        expect(group(page, "Columns").get_by_text(text, exact=True)).to_be_visible()
        enabled(page, "Columns", both, possible)


@check
def columns_of_a_panel_with_rows_are_fixed():
    page = open_page("Panel: SYSTEMS")
    enabled(page, "Columns", ["Fewer columns", "More columns"], [])
    expect(page.get_by_text("3 per column").first).to_be_visible()


@check
def columns_change_at_once():
    page = open_page("Panel: untitled")
    column_button(page, "More columns").click()
    message(page, "status", "Saved.")
    applied(page, ("r1", set_panel("untitled", columns=3)))
    expect(group(page, "Columns").get_by_text("3 columns", exact=True)).to_be_visible()
    column_button(page, "Fewer columns").click()
    applied(page, ("r1", set_panel("untitled", columns=3)), ("r2", set_panel("untitled", columns=2)))
    selected(page, "Panel: untitled")


@check
def columns_leave_unsaved_input_alone():
    page = open_page("Panel: DOORS")
    field(page, "Title").fill("GATES")
    column_button(page, "More columns").click()
    applied(page, ("r1", set_panel("doors", columns=2)))
    expect(field(page, "Title")).to_have_value("GATES")
    expect(button(page, "Save")).to_be_enabled()


# ---- panel: position ----

@check
def panel_buttons_follow_the_columns():
    page = open_page()
    for name, possible, stacked, can_stack in [
            ("SYSTEMS", ["Move right"], False, False),
            ("untitled", ["Move left", "Move right", "Move down"], False, True),
            ("DOORS", ["Move left", "Move right", "Move up"], True, True),
            ("MISC", ["Move left"], False, True),
            ("BEAMS", [], False, False)]:
        entry(page, f"Panel: {name}").click()
        enabled(page, "Position", MOVES, possible)
        expect(below(page)).to_be_checked(checked=stacked)
        expect(below(page)).to_be_enabled(enabled=can_stack)


def panel_move(name, press, op, expected):
    page = open_page(f"Panel: {name}")
    press(page)
    message(page, "status", "Moved.")
    applied(page, ("r1", op))
    order(page, ["SYSTEMS", "untitled", "DOORS", "MISC"], expected)
    selected(page, f"Panel: {name}")
    return page


@check
def panel_alone_moves_left():
    panel_move("MISC", lambda p: position(p, "Move left").click(), move_panel("misc", "ship", 1),
               ["SYSTEMS", "MISC", "untitled", "DOORS"])


@check
def panel_alone_moves_right():
    panel_move("SYSTEMS", lambda p: position(p, "Move right").click(), move_panel("power", "ship", 1),
               ["untitled", "DOORS", "SYSTEMS", "MISC"])


@check
def panel_in_a_stack_moves_left_into_its_own_column():
    page = panel_move("DOORS", lambda p: position(p, "Move left").click(), move_panel("doors", "ship", 1),
                      ["SYSTEMS", "DOORS", "untitled", "MISC"])
    expect(below(page)).not_to_be_checked()


@check
def panel_in_a_stack_moves_right_into_its_own_column():
    panel_move("untitled", lambda p: position(p, "Move right").click(), move_panel("untitled", "ship", 2),
               ["SYSTEMS", "DOORS", "untitled", "MISC"])


@check
def panel_moves_up_in_the_stack():
    page = panel_move("DOORS", lambda p: position(p, "Move up").click(), move_panel("doors", "ship", 1, 0),
                      ["SYSTEMS", "DOORS", "untitled", "MISC"])
    enabled(page, "Position", MOVES, ["Move left", "Move right", "Move down"])


@check
def panel_moves_down_in_the_stack():
    page = panel_move("untitled", lambda p: position(p, "Move down").click(), move_panel("untitled", "ship", 1, 1),
                      ["SYSTEMS", "DOORS", "untitled", "MISC"])
    expect(below(page)).to_be_checked()


@check
def panel_goes_below_the_previous_one():
    # MISC goes to the end of the stack on its left
    page = panel_move("MISC", lambda p: below(p).click(), move_panel("misc", "ship", 1, 2),
                      ["SYSTEMS", "untitled", "DOORS", "MISC"])
    expect(below(page)).to_be_checked()


@check
def panel_leaves_the_stack_to_the_right():
    page = panel_move("DOORS", lambda p: below(p).click(), move_panel("doors", "ship", 2),
                      ["SYSTEMS", "untitled", "DOORS", "MISC"])
    expect(below(page)).not_to_be_checked()


@check
def panel_moves_to_another_page():
    page = open_page("Panel: JUMPING")
    found = options(page, "Move to page")
    assert {"SHIP PAGE", "MINING OPS"} <= set(found) and "STATUS PAGE" not in found, f"options: {found}"
    pick(page, "Move to page", "SHIP PAGE")
    message(page, "status", "Moved.")
    applied(page, ("r1", move_panel("jump", "ship", 3)))
    expect(dialog(page)).to_have_count(0)
    order(page, ["MISC", "JUMPING", "STATUS PAGE"], ["MISC", "JUMPING", "STATUS PAGE"])
    selected(page, "Panel: JUMPING")


@check
def panel_leaving_an_empty_page_asks_first():
    page = open_page("Panel: BEAMS")
    pick(page, "Move to page", "STATUS PAGE")
    contains(dialog_text(page), "MINING OPS")
    button(dialog(page), "Cancel").click()
    expect(dialog(page)).to_have_count(0)
    applied(page)
    pick(page, "Move to page", "STATUS PAGE")
    button(dialog(page), "Move").click()
    message(page, "status", "Moved.")
    applied(page, ("r1", move_panel("beam", "status", 2)))
    expect(dialog(page)).to_have_count(0)
    expect(entry(page, "Page: MINING OPS")).to_have_count(0)
    selected(page, "Panel: BEAMS")


# ---- panel: delete ----

@check
def panel_delete_names_the_consequences():
    page = open_page("Panel: SYSTEMS")
    text = delete_dialog(page)
    # HATCH and RADAR are labels of toggles in other panels
    contains(text, "SYSTEMS", "3 widgets", "HATCH", "RADAR", "v_flightready")
    assert "SHIP PAGE" not in text, f"the page stays: {text!r}"
    button(dialog(page), "Cancel").click()
    expect(dialog(page)).to_have_count(0)
    applied(page)
    selected(page, "Panel: SYSTEMS")


@check
def panel_delete_names_no_consequences_without_any():
    page = open_page("Panel: untitled")
    text = delete_dialog(page)
    contains(text, "untitled", "4 widgets")
    for part in ["HATCH", "RADAR", "v_flightready", "SHIP PAGE"]:
        assert part not in text, f"{part!r} in dialog: {text!r}"


@check
def panel_delete_names_the_removed_page():
    page = open_page("Panel: BEAMS")
    contains(delete_dialog(page), "BEAMS", "1 widget", "MINING OPS")


@check
def panel_delete_removes_it():
    page = open_page("Panel: DOORS")
    delete_dialog(page)
    button(dialog(page), "Delete").click()
    message(page, "status", "Deleted.")
    applied(page, ("r1", {"op": "deletePanel", "id": "doors"}))
    expect(dialog(page)).to_have_count(0)
    expect(entry(page, "Panel: DOORS")).to_have_count(0)
    expect(entry(page, "HATCH")).to_have_count(0)
    expect(page.locator('[aria-current="true"]')).to_have_count(0)
    expect(page.get_by_text(NOTHING)).to_be_visible()


@check
def last_page_and_its_panel_cannot_be_deleted():
    page = open_page("Panel: ALONE", SINGLE_VIEW)
    expect(button(page, "Delete…")).to_be_disabled()
    entry(page, "Page: ONLY PAGE").click()
    expect(field(page, "Title")).to_have_value("ONLY PAGE")
    expect(button(page, "Delete…")).to_be_disabled()
    enabled(page, "Position", ["Move up", "Move down"], [])


# ---- page form ----

@check
def page_title_is_saved():
    page = open_page("Page: STATUS PAGE")
    expect(button(page, "Save")).to_be_disabled()
    field(page, "Title").fill("FLIGHT")
    button(page, "Save").click()
    message(page, "status", "Saved.")
    applied(page, ("r1", {"op": "setPageTitle", "id": "status", "title": "FLIGHT"}))
    selected(page, "Page: FLIGHT")
    field(page, "Title").fill("CRUISING")
    field(page, "Title").press("Enter")
    applied(page, ("r1", {"op": "setPageTitle", "id": "status", "title": "FLIGHT"}),
            ("r2", {"op": "setPageTitle", "id": "status", "title": "CRUISING"}))


@check
def page_unsaved_title_survives_switching():
    page = open_page("Page: STATUS PAGE")
    field(page, "Title").fill("FLIGHT")
    entry(page, "Page: SHIP PAGE").click()
    expect(field(page, "Title")).to_have_value("SHIP PAGE")
    expect(unsaved(page)).to_have_count(1)
    unsaved(page).click()
    expect(field(page, "Title")).to_have_value("FLIGHT")
    button(page, "Discard").click()
    expect(field(page, "Title")).to_have_value("STATUS PAGE")
    expect(unsaved(page)).to_have_count(0)
    applied(page)


@check
def page_moves():
    page = open_page()
    for name, possible in [("SHIP PAGE", ["Move down"]), ("STATUS PAGE", ["Move up", "Move down"]),
                           ("MINING OPS", ["Move up"])]:
        entry(page, f"Page: {name}").click()
        enabled(page, "Position", ["Move up", "Move down"], possible)
    first = ("r1", {"op": "movePage", "id": "ops", "index": 1})
    position(page, "Move up").click()
    message(page, "status", "Moved.")
    applied(page, first)
    names = ["SHIP PAGE", "STATUS PAGE", "MINING OPS"]
    order(page, names, ["SHIP PAGE", "MINING OPS", "STATUS PAGE"])
    selected(page, "Page: MINING OPS")
    position(page, "Move down").click()
    applied(page, first, ("r2", {"op": "movePage", "id": "ops", "index": 2}))
    order(page, names, names)


@check
def page_delete_names_the_consequences():
    page = open_page("Page: SHIP PAGE")
    contains(delete_dialog(page), "SHIP PAGE", "4 panels", "11 widgets", "RADAR", "v_flightready")
    button(dialog(page), "Cancel").click()
    expect(dialog(page)).to_have_count(0)
    applied(page)


@check
def page_delete_removes_it():
    page = open_page("Page: STATUS PAGE")
    text = delete_dialog(page)
    contains(text, "STATUS PAGE", "2 panels", "5 widgets")
    assert "v_flightready" not in text, f"no action sets a toggle of this page: {text!r}"
    button(dialog(page), "Delete").click()
    message(page, "status", "Deleted.")
    applied(page, ("r1", {"op": "deletePage", "id": "status"}))
    expect(dialog(page)).to_have_count(0)
    expect(entry(page, "Page: STATUS PAGE")).to_have_count(0)
    expect(page.locator('[aria-current="true"]')).to_have_count(0)
    expect(page.get_by_text(NOTHING)).to_be_visible()


# ---- several quick clicks ----

@check
def quick_clicks_move_two_places():
    page = open_page("EJECT")
    gate(page)
    position(page, "Move down").click()
    position(page, "Move down").click()
    page.wait_for_timeout(60)
    same(page.evaluate(APPLIED), [["r1", move_widget("eject", "untitled", 1)]], "one after the other")
    release(page)
    applied(page, ("r1", move_widget("eject", "untitled", 1)), ("r2", move_widget("eject", "untitled", 2)))
    order(page, ["EJECT", "GOLDEN", "WIPE", "SCAN"], ["GOLDEN", "WIPE", "EJECT", "SCAN"])
    no_alert(page)


@check
def quick_double_click_without_a_pause():
    page = open_page("EJECT")
    page.evaluate("window.__notify = true")  # the file watcher reports every change as well
    position(page, "Move down").dblclick()
    applied(page, ("r1", move_widget("eject", "untitled", 1)), ("r2", move_widget("eject", "untitled", 2)))


@check
def quick_clicks_stop_at_the_edge():
    page = open_page("WIPE")
    gate(page)
    position(page, "Move down").click()
    position(page, "Move down").click()  # by then it is the last one
    release(page)
    applied(page, ("r1", move_widget("wipe", "untitled", 3)))
    no_alert(page)


@check
def quick_clicks_change_columns():
    page = open_page("Panel: untitled")
    gate(page)
    for _ in range(3):
        column_button(page, "More columns").click()
    release(page)
    applied(page, *[(f"r{i}", set_panel("untitled", columns=i + 2)) for i in (1, 2, 3)])
    expect(group(page, "Columns").get_by_text("5 columns", exact=True)).to_be_visible()


@check
def quick_clicks_on_different_buttons_keep_their_order():
    page = open_page("Panel: MISC")
    gate(page)
    position(page, "Move left").click()
    column_button(page, "Fewer columns").click()
    position(page, "Move left").click()
    release(page)
    applied(page, ("r1", move_panel("misc", "ship", 1)), ("r2", set_panel("misc", columns=2)),
            ("r3", move_panel("misc", "ship", 0)))


@check
def quick_clicks_belong_to_the_element_they_were_made_for():
    page = open_page("EJECT")
    gate(page)
    position(page, "Move down").click()
    position(page, "Move down").click()
    entry(page, "MASTER").click()
    expect(field(page, "Label")).to_have_value("MASTER")
    position(page, "Move down").click()
    release(page)
    applied(page, ("r1", move_widget("eject", "untitled", 1)), ("r2", move_widget("eject", "untitled", 2)),
            ("r3", move_widget("master", "power", 1)))
    selected(page, "MASTER")


@check
def quick_clicks_expire_after_an_error():
    page = open_page("EJECT")
    page.evaluate("window.__fail.apply = { result: { ok: false, errors: ['Disk is full.'] } }")
    gate(page)
    for _ in range(3):
        position(page, "Move down").click()
    release(page)
    message(page, "alert", "Disk is full.")
    first = ("r1", move_widget("eject", "untitled", 1))
    applied(page, first)
    # a new click works again
    position(page, "Move down").click()
    applied(page, first, first)


@check
def quick_clicks_expire_after_a_conflict():
    page = open_page("EJECT")
    page.evaluate("window.__external((s) => { s.pages[2].title = 'OUTSIDE'; }, false)")
    gate(page)
    position(page, "Move down").click()
    position(page, "Move down").click()
    release(page)
    message(page, "alert", "changed outside")
    first = ("r1", move_widget("eject", "untitled", 1))
    applied(page, first)
    expect(entry(page, "Page: OUTSIDE")).to_be_visible()  # read again
    position(page, "Move down").click()
    applied(page, first, ("r2", move_widget("eject", "untitled", 1)))


# ---- the deck follows ----

def shown(page, *expected):
    eventually(page, "window.__shown", list(expected), "showPage")
    settle(page)
    same(page.evaluate("window.__shown"), list(expected), "showPage")


@check
def deck_shows_the_page_of_the_selection():
    page = open_page()
    expect(entry(page, "MASTER")).to_be_visible()
    shown(page)  # nothing selected yet
    entry(page, "MASTER").click()
    shown(page, "ship")
    for name in ["EJECT", "Panel: DOORS", "Page: SHIP PAGE"]:  # same page
        entry(page, name).click()
        selected(page, name)
    shown(page, "ship")
    entry(page, "Panel: BEAMS").click()
    shown(page, "ship", "ops")
    entry(page, "Page: STATUS PAGE").click()
    shown(page, "ship", "ops", "status")


@check
def deck_follows_a_moved_widget():
    page = open_page("EJECT")
    position(page, "Move down").click()
    message(page, "status", "Moved.")
    shown(page, "ship")  # still on the same page
    pick(page, "Move to panel", PANELS["flight"])
    shown(page, "ship", "status")


@check
def deck_follows_a_moved_panel():
    page = open_page("Panel: JUMPING")
    pick(page, "Move to page", "MINING OPS")
    shown(page, "status", "ops")


@check
def deck_that_cannot_follow_is_not_an_error():
    for show in ["missing", "reject", "throw"]:
        page = open_page("Panel: DOORS", show=show)
        selected(page, "Panel: DOORS")
        entry(page, "Panel: BEAMS").click()
        selected(page, "Panel: BEAMS")
        expect(field(page, "Title")).to_have_value("BEAMS")
        settle(page)
        no_alert(page)
        same(page.evaluate("window.__shown"), [] if show == "missing" else ["ship", "ops"], f"showPage ({show})")


# ---- layout ----

@check
def layout_fits_the_window():
    view = json.loads(json.dumps(VIEW))
    view[0]["title"] = view[0]["panels"][1]["title"] = LONG
    page = open_page(view=view)
    for name in ["WEAPONS", f"Panel: {LONG}", f"Page: {LONG}"]:
        entry(page, name).click()
        selected(page, name)
        expect(group(page, "Position")).to_be_visible()
        wide = page.evaluate("""[document.documentElement, ...document.querySelectorAll("body, body *")]
          .filter((e, i) => e.scrollWidth > e.clientWidth + 1
            && (i === 0 || /auto|scroll/.test(getComputedStyle(e).overflowX)))
          .map((e) => `${e.tagName} ${e.scrollWidth} > ${e.clientWidth}`)""")
        same(wide, [], f"scrolls sideways ({name})")
        expect(button(page, "Save")).to_be_in_viewport(ratio=1)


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
print("EDITOR STRUCTURE TEST OK")
