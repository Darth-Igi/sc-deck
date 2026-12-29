"""Editor window, creating widgets, panels and pages (src/editor.html, headless; docs/adr/0025, 0026):
python test/editor.add.render.test.py [check ...]
Expects a finished build in dist/ (npm run build). The main process side (window.scEditor) is mocked and creates and
moves on its own, so this suite does not depend on applyEdits. Only the first state comes from editorView. Every check
gets its own page; all of them run, the failures are listed at the end."""
import functools, http.server, json, os, re, subprocess, sys, threading, time

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import expect, sync_playwright

PORT = 8144


class Quiet(http.server.SimpleHTTPRequestHandler):
    log_message = lambda *a, **k: None


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory="dist"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
expect.set_options(timeout=1500)


def key(wid, label, **more):
    return {"type": "button", "id": wid, "label": label, "keys": ["N"], **more}


# Columns of SHIP PAGE: SYSTEMS | untitled over DOORS | MISC
CONFIG = {"pages": [
    {"id": "ship", "title": "SHIP PAGE", "panels": [
        {"id": "power", "title": "SYSTEMS", "rows": 3, "widgets": [key("master", "MASTER"), key("wpn", "WEAPONS")]},
        {"id": "untitled", "columns": 2, "widgets": [key("eject", "EJECT"), key("gold", "GOLDEN")]},
        {"id": "doors", "title": "DOORS", "columns": 1, "stack": True, "widgets": [key("ramp", "RAMP")]},
        {"id": "misc", "title": "MISC", "widgets": [key("map", "MAP"), key("chat", "CHAT")]}]},
    {"id": "status", "title": "STATUS PAGE", "panels": [
        {"id": "flight", "title": "FLYING", "columns": 2, "widgets": [key("vtol", "VTOL"), key("cruise", "CRUISE")]},
        {"id": "jump", "title": "JUMPING", "columns": 1, "widgets": [key("spool", "SPOOL")]}]},
    {"id": "ops", "title": "MINING OPS", "panels": [
        {"id": "beam", "title": "BEAMS", "widgets": [key("laser", "SHOOT")]}]},
]}
LONG = "A VERY LONG TITLE WITH 40 CHARACTERS XYZ"  # the longest one allowed
NEW_PAGE = "New panel on a new page"
PLACES = ["SHIP PAGE → SYSTEMS", "SHIP PAGE → untitled", "SHIP PAGE → DOORS", "SHIP PAGE → MISC", "New panel on SHIP PAGE",
          "STATUS PAGE → FLYING", "STATUS PAGE → JUMPING", "New panel on STATUS PAGE",
          "MINING OPS → BEAMS", "New panel on MINING OPS", NEW_PAGE]
TYPES = ["Button", "Toggle", "Cycle", "Boost", "Gauge", "Shields", "Quantum drive"]
NODE = """
const { editorView } = require("./configEdit");
console.log(JSON.stringify(editorView(JSON.parse(process.argv[1]))));
"""
VIEW = json.loads(subprocess.run(["node", "-e", NODE, json.dumps(CONFIG)],
                                 capture_output=True, text=True, encoding="utf-8", check=True).stdout)

# __fail.apply = { result } or { error } answers the next apply.
MOCK = """
  const state = { ok: true, path: "C:/deck/config.json", revision: "r1", pages: __VIEW__, errors: [],
    canReset: true, canUndo: false, isDev: false, keyNames: ["N", "U", "F5", "LeftAlt"], ...__OVER__ };
  const OPTIONS = { button: ["hold", "count", "action", "onFoot", "span", "spaceBefore"],
    toggle: ["telemetry", "requires", "initial", "segments", "readyWhen", "action", "global", "onFoot", "span", "spaceBefore"],
    cycle: ["states", "initial", "action", "global", "onFoot", "spaceBefore"], boost: ["onFoot", "spaceBefore"],
    gauge: ["value", "warn", "critical", "span", "spaceBefore"], shield: ["span", "spaceBefore"],
    quantum: ["onFoot", "span", "spaceBefore"] };
  const optionsOf = ({ type, options }) => Object.fromEntries(OPTIONS[type].map((n) => [n, options?.[n] ?? null]));
  const FIELDS = { button: ["label", "accent", "keys", "trigger"], cycle: ["label", "accent", "keys", "trigger"],
    toggle: ["label", "accent", "keys", "trigger", "triggerPerState"], boost: ["label", "accent", "keys"],
    gauge: ["label", "accent"], shield: ["label", "accent"], quantum: ["label", "trigger"] };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  const history = [];
  let count = 1;
  window.__calls = []; window.__fail = {}; window.__shown = []; window.__pending = 0;

  // ---- structure ----
  const need = (ok, text) => { if (!ok) throw new Error("MOCK: " + text); };
  const place = (n, max) => need(Number.isInteger(n) && n >= 0 && n <= max, "bad position " + n);
  const keys = (o, ...names) => need(Object.keys(o).sort().join() === names.sort().join(), "bad keys " + JSON.stringify(o));
  const freeId = (prefix, all) => {
    let n = 1;
    while (all.some((x) => x.id === `${prefix}-${n}`)) n++;
    return `${prefix}-${n}`;
  };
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
  const newPage = (pages, to, panels, created) => {
    keys(to.newPage, "title"); place(to.index, pages.length);
    created.page = freeId("page", pages);
    pages.splice(to.index, 0, { id: created.page, title: to.newPage.title, panels });
  };
  const put = (pages, to, widget, created) => {
    const panels = pages.flatMap((p) => p.panels);
    if ("panel" in to) {
      keys(to, "panel", "index");
      const target = panels.find((p) => p.id === to.panel);
      need(target, "unknown panel"); place(to.index, target.widgets.length);
      target.widgets.splice(to.index, 0, widget);
      return;
    }
    keys(to, ..."newPage" in to ? ["newPage", "index", "newPanel"] : ["page", "column", "newPanel"]);
    keys(to.newPanel, "title", "columns");
    created.panel = freeId("panel", panels);
    const panel = { ...to.newPanel, id: created.panel, rows: null, weight: null, stack: false, widgets: [widget] };
    if ("newPage" in to) return newPage(pages, to, [panel], created);
    const page = pages.find((p) => p.id === to.page);
    need(page, "unknown page");
    const cols = columnsOf(page);
    place(to.column, cols.length);
    cols.splice(to.column, 0, [panel]);
    setColumns(page, cols);
  };
  const edit = (pages, op, created) => {
    const panels = pages.flatMap((p) => p.panels), widgets = panels.flatMap((p) => p.widgets);
    if (op.op === "addWidget") {
      keys(op, "op", "to", "widget");
      const { type, label, send } = op.widget;
      created.widget = freeId(type, widgets);
      put(pages, op.to, { id: created.widget, type, label, accent: null, keys: send?.keys ?? null,
        trigger: send?.trigger ?? null, hasHold: false, hasTelemetry: false, hasAction: false, fields: FIELDS[type],
        options: optionsOf(op.widget),
        impact: {} }, created);
    } else if (op.op === "moveWidget") {
      keys(op, "op", "id", "to");
      const home = panels.find((p) => p.widgets.some((w) => w.id === op.id));
      need(home, "unknown widget");
      const widget = home.widgets.find((w) => w.id === op.id);
      home.widgets = home.widgets.filter((w) => w !== widget);
      put(pages, op.to, widget, created);
    } else if (op.op === "movePanel") {
      keys(op, "op", "id", "to"); keys(op.to, "newPage", "index");
      const panel = panels.find((p) => p.id === op.id);
      need(panel, "unknown panel");
      const from = pages.find((p) => p.panels.includes(panel));
      setColumns(from, columnsOf(from).map((c) => c.filter((p) => p !== panel)));
      newPage(pages, op.to, [{ ...panel, stack: false }], created);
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
        pl.widgets.forEach((w, i) => {
          w.impact = { ...none, removesPanel, removesPage: removesPanel && removesPage,
            shiftsRows: !!pl.rows && i < pl.widgets.length - 1 };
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
      const fail = window.__fail[method];
      delete window.__fail[method];
      if (fail?.error) throw new Error(fail.error);
      if (fail) return clone(fail.result);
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
    showPage: async (id) => { window.__shown.push(id); },
  };
"""

browser = None
problems = []  # page and console errors of the running check
CHECKS = []


def check(fn):
    CHECKS.append(fn)
    return fn


def open_page(select=None, view=VIEW, press=None, **over):
    page = browser.new_page(viewport={"width": 1100, "height": 800})
    page.set_default_timeout(1500)
    page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
    page.on("console", lambda m: problems.append(f"console: {m.text}")
            if m.type == "error" and "favicon" not in str(m.location) else None)
    page.add_init_script("{" + MOCK.replace("__VIEW__", json.dumps(view)).replace("__OVER__", json.dumps(over)) + "}")
    page.goto(f"http://127.0.0.1:{PORT}/editor.html")
    if select:
        entry(page, select).click()
    if press:
        button(page, press).click()
    return page


# ---- locators ----

def entry(page, name):
    """list button: "Page: X", "Panel: X" or the label of a widget; more text may follow (type, "unsaved")"""
    return page.get_by_role("button", name=re.compile(rf"^{re.escape(name)}(?!\w)"))


button = lambda scope, name: scope.get_by_role("button", name=name, exact=True)
radios = lambda page, name: page.get_by_role("radiogroup", name=name, exact=True)
radio = lambda page, grp, name: radios(page, grp).get_by_role("radio", name=name, exact=True)
field = lambda page, name: page.get_by_role("textbox", name=re.compile(rf"^{name}\b"))
combobox = lambda page, name: page.get_by_role("combobox", name=name, exact=True)
# a select may add its current value to the name
select_box = lambda page, name: page.get_by_role("combobox", name=re.compile(rf"^{name}\b"))
combo = lambda page: page.get_by_test_id("combo")
per_state = lambda page: page.get_by_role("checkbox", name="Separate actions for on and off")
heading = lambda page: page.get_by_role("heading", name="New widget", exact=True)
dialog = lambda page: page.get_by_role("dialog")
current = lambda page: page.locator('[aria-current="true"]')
NOTHING = "Select a widget on the left"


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


def contains(text, *parts):
    for part in parts:
        assert part.lower() in text.lower(), f"{part!r} missing in dialog: {text!r}"


def dialog_text(page):
    expect(dialog(page)).to_be_visible()
    return dialog(page).text_content()


def place(page, expected):
    """the chosen option of "Place" """
    box = select_box(page, "Place")
    expect(box).to_be_visible()
    shown = lambda: box.evaluate("(e) => e.tagName === 'SELECT' ? e.selectedOptions[0]?.text : e.value ?? e.textContent")
    end = time.monotonic() + 1.5
    while (actual := (shown() or "").strip()) != expected and time.monotonic() < end:
        page.wait_for_timeout(15)
    same(actual, expected, "Place")


def choose_type(page, name):
    radio(page, "Type", name).check()


def add_key(page, name):
    combobox(page, "Add key").fill(name)
    page.get_by_role("option", name=name, exact=True).click()


def type_action(page, name, text):
    """free text: typed, then the field is left"""
    combobox(page, name).fill(text)
    combobox(page, name).press("Tab")


def add_op(to, **widget):
    return {"op": "addWidget", "to": to, "widget": widget}


def in_panel(panel, index):
    return {"panel": panel, "index": index}


def new_panel(page, column, title="NEW PANEL"):
    return {"page": page, "column": column, "newPanel": {"title": title, "columns": 3}}


def new_page(index, title="NEW PAGE", panel="NEW PANEL"):
    return {"newPage": {"title": title}, "index": index, "newPanel": {"title": panel, "columns": 3}}


def closed(page):
    expect(heading(page)).to_have_count(0)


# ---- opening the form ----

@check
def form_opens_with_every_button():
    page = open_page()
    for select, press in [(None, "Add widget"), ("Panel: DOORS", "Add widget here"), ("Page: SHIP PAGE", "Add panel"),
                          ("EJECT", "Add page"), ("EJECT", "Add widget")]:
        if select:
            entry(page, select).click()
            selected(page, select)
            closed(page)
        button(page, press).click()
        expect(heading(page)).to_be_visible()
        expect(current(page)).to_have_count(0)
        expect(page.get_by_text(NOTHING)).to_have_count(0)


@check
def form_starts_with_an_empty_button():
    page = open_page(press="Add widget")
    expect(radios(page, "Type").get_by_role("radio")).to_have_count(len(TYPES))
    for name in TYPES:
        expect(radio(page, "Type", name)).to_be_checked(checked=name == "Button")
    expect(field(page, "Label")).to_have_value("")
    expect(radio(page, "Sends", "Keys")).to_be_checked()
    expect(combo(page)).to_have_text("None")
    for name, count in [("Create", 1), ("Discard", 1), ("Save", 0), ("Delete…", 0)]:
        expect(button(page, name)).to_have_count(count)


@check
def form_place_follows_the_selection():
    page = open_page(press="Add widget")
    place(page, "SHIP PAGE → SYSTEMS")  # nothing selected
    for select, press, expected in [
            ("EJECT", "Add widget", "SHIP PAGE → untitled"), ("Panel: DOORS", "Add widget", "SHIP PAGE → DOORS"),
            ("Page: STATUS PAGE", "Add widget", "STATUS PAGE → JUMPING"),
            ("Panel: FLYING", "Add widget here", "STATUS PAGE → FLYING"),
            ("Page: MINING OPS", "Add panel", "New panel on MINING OPS"), ("EJECT", "Add page", NEW_PAGE)]:
        entry(page, select).click()
        button(page, press).click()
        place(page, expected)


@check
def form_place_offers_everything():
    page = open_page(press="Add widget")
    same(options(page, "Place"), PLACES, "options")


@check
def form_titles_only_for_new_panels_and_pages():
    page = open_page("Page: STATUS PAGE")
    for step, panel, new in [(lambda: button(page, "Add panel").click(), 1, 0),
                             (lambda: button(page, "Add page").click(), 1, 1), (lambda: pick(page, "Place", PLACES[1]), 0, 0)]:
        step()
        expect(field(page, "Panel title")).to_have_count(panel)
        expect(field(page, "Page title")).to_have_count(new)
        if panel:
            expect(field(page, "Panel title")).to_have_value("NEW PANEL")
        if new:
            expect(field(page, "Page title")).to_have_value("NEW PAGE")


# ---- fields per type ----

@check
def type_decides_the_fields():
    page = open_page(press="Add widget")
    for name, sends, keys, action, states, shows in [
            ("Toggle", 1, 1, 0, 0, 0), ("Cycle", 0, 1, 0, 1, 0), ("Boost", 0, 1, 0, 0, 0), ("Gauge", 0, 0, 0, 0, 1),
            ("Shields", 0, 0, 0, 0, 0), ("Quantum drive", 0, 0, 1, 0, 0), ("Button", 1, 1, 0, 0, 0)]:
        choose_type(page, name)
        for locator, count in [(radios(page, "Sends"), sends), (combobox(page, "Add key"), keys),
                               (combobox(page, "Game action"), action), (field(page, "States"), states),
                               (radios(page, "Shows"), shows), (per_state(page), 0), (field(page, "Label"), 1)]:
            expect(locator).to_have_count(count)
    for name, count in [("Button", 0), ("Toggle", 1)]:
        choose_type(page, name)
        radio(page, "Sends", "Game action").check()
        expect(per_state(page)).to_have_count(count)


@check
def type_change_keeps_the_input():
    page = open_page(press="Add widget")
    field(page, "Label").fill("FLARE")
    add_key(page, "F5")
    pick(page, "Place", "STATUS PAGE → FLYING")
    for name in ["Gauge", "Quantum drive", "Cycle", "Toggle", "Button"]:
        choose_type(page, name)
        expect(field(page, "Label")).to_have_value("FLARE")
        place(page, "STATUS PAGE → FLYING")
        if name in ("Cycle", "Toggle", "Button"):
            expect(combo(page)).to_have_text("F5")


# ---- create ----

@check
def create_a_button():
    page = open_page("EJECT", press="Add widget")
    field(page, "Label").fill("FLARE")
    add_key(page, "F5")
    button(page, "Create").click()
    message(page, "status", "Added.")
    applied(page, ("r1", add_op(in_panel("untitled", 2), type="button", label="FLARE", send={"keys": ["F5"]})))
    closed(page)
    selected(page, "FLARE")
    order(page, ["GOLDEN", "FLARE", "RAMP"], ["GOLDEN", "FLARE", "RAMP"])
    # the normal form, nothing left to save
    expect(field(page, "Label")).to_have_value("FLARE")
    expect(combo(page)).to_have_text("F5")
    expect(button(page, "Save")).to_be_disabled()
    expect(button(page, "Delete…")).to_be_enabled()
    # the draft is gone
    button(page, "Add widget").click()
    expect(field(page, "Label")).to_have_value("")
    expect(combo(page)).to_have_text("None")


@check
def create_a_toggle_with_separate_actions():
    page = open_page("Panel: MISC", press="Add widget here")
    choose_type(page, "Toggle")
    field(page, "Label").fill("LAMPS")
    radio(page, "Sends", "Game action").check()
    per_state(page).check()
    type_action(page, "Action for on", "v_my_on")
    type_action(page, "Action for off", "v_my_off")
    button(page, "Create").click()
    applied(page, ("r1", add_op(in_panel("misc", 2), type="toggle", label="LAMPS",
                                send={"trigger": {"on": "v_my_on", "off": "v_my_off"}})))
    selected(page, "LAMPS")


@check
def create_the_other_types():
    page = open_page()
    expected = []

    def create(name, index, fill, **widget):
        entry(page, "Panel: BEAMS").click()
        button(page, "Add widget here").click()
        choose_type(page, name)
        field(page, "Label").fill(widget["label"])
        fill()
        button(page, "Create").click()
        expected.append((f"r{index}", add_op(in_panel("beam", index), **widget)))
        applied(page, *expected)
        selected(page, widget["label"])

    def cycle():
        add_key(page, "U")
        field(page, "States").fill("1ST, 3RD")

    def gauge():
        for name in ["Hull", "Hydrogen fuel", "Quantum fuel", "Shields"]:
            expect(radio(page, "Shows", name)).to_be_checked(checked=name == "Hull")
        radio(page, "Shows", "Quantum fuel").check()

    create("Cycle", 1, cycle, type="cycle", label="VIEW", send={"keys": ["U"]}, options={"states": ["1ST", "3RD"]})
    create("Boost", 2, lambda: add_key(page, "N"), type="boost", label="BURN", send={"keys": ["N"]})
    create("Gauge", 3, gauge, type="gauge", label="TANK",
           options={"value": "vehicle.state.flight.instruments.quantum_fuel"})
    create("Shields", 4, lambda: None, type="shield", label="FACES")
    create("Quantum drive", 5, lambda: type_action(page, "Game action", "v_my_jump"), type="quantum", label="DRIVE",
           send={"trigger": "v_my_jump"})


@check
def create_in_a_new_panel():
    page = open_page("Page: SHIP PAGE", press="Add panel")
    choose_type(page, "Shields")
    field(page, "Label").fill("FACES")
    field(page, "Panel title").fill("GUNS")
    button(page, "Create").click()
    message(page, "status", "Added.")
    applied(page, ("r1", add_op(new_panel("ship", 3, "GUNS"), type="shield", label="FACES")))
    selected(page, "FACES")
    order(page, ["MISC", "GUNS", "STATUS PAGE"], ["MISC", "GUNS", "STATUS PAGE"])


@check
def create_on_a_new_page_with_enter():
    page = open_page(press="Add page")
    choose_type(page, "Shields")
    field(page, "Label").fill("FACES")
    field(page, "Panel title").fill("GUNS")
    field(page, "Page title").fill("COMBAT")
    field(page, "Page title").press("Enter")
    message(page, "status", "Added.")
    applied(page, ("r1", add_op(new_page(3, "COMBAT", "GUNS"), type="shield", label="FACES")))
    selected(page, "FACES")
    order(page, ["BEAMS", "COMBAT", "GUNS"], ["BEAMS", "COMBAT", "GUNS"])


@check
def create_errors_keep_the_input():
    page = open_page("EJECT", press="Add widget")
    field(page, "Label").fill("FLARE")
    add_key(page, "F5")
    for fail, text in [({"result": {"ok": False, "errors": ["Label is odd."]}}, "Label is odd."), ({"error": "boom add"}, "boom add")]:
        page.evaluate("(f) => { window.__fail.apply = f; }", fail)
        button(page, "Create").click()
        message(page, "alert", text)
        settle(page)
        expect(heading(page)).to_be_visible()
        expect(field(page, "Label")).to_have_value("FLARE")
        expect(combo(page)).to_have_text("F5")
        place(page, "SHIP PAGE → untitled")
        expect(page.locator('[role="status"]').filter(has_text="Added.")).to_have_count(0)
    button(page, "Create").click()
    selected(page, "FLARE")


# ---- draft ----

@check
def discard_closes_the_form():
    page = open_page(press="Add widget")
    choose_type(page, "Boost")
    field(page, "Label").fill("FLARE")
    button(page, "Discard").click()
    closed(page)
    expect(page.get_by_text(NOTHING)).to_be_visible()
    applied(page)
    button(page, "Add widget").click()
    expect(field(page, "Label")).to_have_value("")
    expect(radio(page, "Type", "Button")).to_be_checked()


@check
def input_survives_another_selection():
    page = open_page(press="Add page")
    field(page, "Label").fill("FLARE")
    field(page, "Panel title").fill("GUNS")
    add_key(page, "F5")
    entry(page, "Panel: DOORS").click()
    closed(page)
    expect(field(page, "Title")).to_have_value("DOORS")
    button(page, "Add widget here").click()
    expect(field(page, "Label")).to_have_value("FLARE")
    expect(combo(page)).to_have_text("F5")
    place(page, "SHIP PAGE → DOORS")  # only the place is new
    pick(page, "Place", "New panel on SHIP PAGE")
    expect(field(page, "Panel title")).to_have_value("GUNS")


# ---- the deck follows ----

@check
def deck_follows_the_place_and_the_new_widget():
    page = open_page(press="Add widget")
    expected = ["ship"]

    def shown():
        eventually(page, "window.__shown", expected, "showPage")
        settle(page)
        same(page.evaluate("window.__shown"), expected, "showPage")

    shown()
    for option, pid in [("STATUS PAGE → FLYING", "status"), (NEW_PAGE, None)]:
        pick(page, "Place", option)
        expected += [pid] if pid else []
        shown()
    choose_type(page, "Shields")
    field(page, "Label").fill("FACES")
    button(page, "Create").click()
    selected(page, "FACES")
    expected.append("page-1")
    shown()


# ---- nothing to edit ----

@check
def buttons_are_disabled_without_a_deck():
    for over in [{"ok": False, "errors": ["Broken in line 3."]}, {}]:
        page = open_page(view=[], **over)
        for name in ["Add widget", "Add page"]:
            expect(button(page, name)).to_be_disabled()


# ---- moving to new places ----

@check
def move_widget_offers_new_panels_and_a_new_page():
    page = open_page("EJECT")
    found = options(page, "Move to panel")
    same([o for o in found if o in PLACES], [o for o in PLACES if o != "SHIP PAGE → untitled"], "options")
    same(found[-1], NEW_PAGE, "last option")


@check
def move_widget_to_a_new_panel():
    page = open_page("EJECT")
    pick(page, "Move to panel", "New panel on STATUS PAGE")
    message(page, "status", "Moved.")
    applied(page, ("r1", {"op": "moveWidget", "id": "eject", "to": new_panel("status", 2)}))
    expect(dialog(page)).to_have_count(0)
    selected(page, "EJECT")
    order(page, ["JUMPING", "NEW PANEL", "EJECT", "MINING OPS"], ["JUMPING", "NEW PANEL", "EJECT", "MINING OPS"])


@check
def move_widget_to_a_new_page_asks_if_a_panel_becomes_empty():
    page = open_page("SPOOL")
    pick(page, "Move to panel", NEW_PAGE)
    contains(dialog_text(page), "JUMPING")
    applied(page)
    button(dialog(page), "Move").click()
    message(page, "status", "Moved.")
    applied(page, ("r1", {"op": "moveWidget", "id": "spool", "to": new_page(3)}))
    expect(entry(page, "Panel: JUMPING")).to_have_count(0)
    expect(entry(page, "Page: NEW PAGE")).to_have_count(1)
    selected(page, "SPOOL")


@check
def move_panel_to_a_new_page():
    page = open_page("Panel: DOORS")
    found = options(page, "Move to page")
    same([o for o in found if o in ("SHIP PAGE", "STATUS PAGE", "MINING OPS", "New page")], ["STATUS PAGE", "MINING OPS", "New page"], "options")
    same(found[-1], "New page", "last option")
    pick(page, "Move to page", "New page")
    message(page, "status", "Moved.")
    applied(page, ("r1", {"op": "movePanel", "id": "doors", "to": {"newPage": {"title": "NEW PAGE"}, "index": 3}}))
    expect(dialog(page)).to_have_count(0)
    selected(page, "Panel: DOORS")
    order(page, ["BEAMS", "NEW PAGE", "DOORS"], ["BEAMS", "NEW PAGE", "DOORS"])


@check
def move_panel_to_a_new_page_asks_if_a_page_becomes_empty():
    page = open_page("Panel: BEAMS")
    pick(page, "Move to page", "New page")
    contains(dialog_text(page), "MINING OPS")
    button(dialog(page), "Cancel").click()
    expect(dialog(page)).to_have_count(0)
    applied(page)
    selected(page, "Panel: BEAMS")


# ---- layout ----

@check
def layout_fits_the_window():
    view = json.loads(json.dumps(VIEW))
    view[0]["title"] = view[0]["panels"][0]["title"] = LONG
    page = open_page(view=view, press="Add widget")
    place(page, f"{LONG} → {LONG}")

    def fits(what):
        wide = page.evaluate("""[document.documentElement, ...document.querySelectorAll("body, body *")]
          .filter((e, i) => e.scrollWidth > e.clientWidth + 1
            && (i === 0 || /auto|scroll/.test(getComputedStyle(e).overflowX)))
          .map((e) => `${e.tagName} ${e.scrollWidth} > ${e.clientWidth}`)""")
        same(wide, [], f"scrolls sideways ({what})")

    fits("long place")
    button(page, "Add page").click()
    for name in TYPES:
        choose_type(page, name)
        fits(name)
    choose_type(page, "Toggle")
    radio(page, "Sends", "Game action").check()
    per_state(page).check()
    fits("separate actions")
    for name in ["Add widget", "Add page"]:
        expect(button(page, name)).to_be_in_viewport(ratio=1)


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
print("EDITOR ADD TEST OK")
