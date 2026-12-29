"""Editor window, further fields of a widget (src/editor.html, headless; docs/adr/0025), and spaceBefore on the deck:
python test/editor.options.render.test.py [check ...]
Expects a finished build in dist/ (npm run build). The main process side (window.scEditor) is mocked and applies the
operations on its own, so this suite does not depend on applyEdits. Only the first state comes from editorView. Every
check gets its own page; all of them run, the failures are listed at the end."""
import functools, http.server, json, os, re, subprocess, sys, threading, time

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import expect, sync_playwright
sys.dont_write_bytecode = True
from telemetry_bridge import telemetry_js

PORT = 8145


class Quiet(http.server.SimpleHTTPRequestHandler):
    log_message = lambda *a, **k: None


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory="dist"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
expect.set_options(timeout=1500)


def key(wid, label, **more):
    return {"type": "button", "id": wid, "label": label, "keys": ["N"], **more}


def toggle(wid, label, **more):
    return {"type": "toggle", "id": wid, "label": label, "keys": ["U"], **more}


def bare(widget):
    return {k: v for k, v in widget.items() if k != "keys"}


STATE = "vehicle.state."
DECOY, NOISE = "weapons.countermeasures.decoy.amount", "weapons.countermeasures.noise.amount"
SPOOLED = STATE + "master_mode.spooled"
QUANTUM_FUEL = STATE + "flight.instruments.quantum_fuel"
OWN = "Own setting from config.json"
CONFIG = {"pages": [
    {"id": "ship", "title": "SHIP PAGE", "panels": [
        {"id": "power", "title": "SYSTEMS", "widgets": [
            toggle("master", "MASTER"),
            toggle("wpn", "WEAPONS", requires="master", telemetry=STATE + "power.weapons"),
            toggle("gear", "GEARS", telemetry={"path": STATE + "quantum_travel.state", "on": ["QUANTUM_TRAVEL_STATE_COOLDOWN"]}),
            toggle("mode", "MODES", segments=["SCM", "NAV"], readyWhen=SPOOLED),
            bare(toggle("ind", "ENGINE", telemetry=STATE + "power.engines")),
            toggle("plain", "PLAIN")]},
        {"id": "keys", "columns": 2, "widgets": [
            key("eject", "EJECT"), key("flare", "FLARE", hold={"label": "MAX"}, count=DECOY),
            key("both", "WIPE", trigger="v_wipe", hold={}), bare(key("only", "SCAN", trigger="v_scan", actionOnly=True)),
            toggle("lamps", "LAMPS", trigger={"on": "v_on", "off": "v_off"})]},
        {"id": "rows", "title": "ROWS", "rows": 3, "widgets": [key("plus", "PLUS")]}]},
    {"id": "status", "title": "STATUS PAGE", "panels": [
        {"id": "view", "title": "FLYING", "widgets": [
            {"type": "cycle", "id": "cam", "label": "CAMERA", "keys": ["F5"], "states": ["1ST", "3RD", "FREE"]},
            {"type": "gauge", "id": "tank", "label": "TANK", "value": QUANTUM_FUEL},
            {"type": "gauge", "id": "charge", "label": "CHARGE", "value": STATE + "quantum_travel.spool_ratio"},
            {"type": "boost", "id": "burn", "label": "BURN", "keys": ["LeftShift"]},
            {"type": "shield", "id": "faces", "label": "FACES"},
            {"type": "quantum", "id": "drive", "label": "DRIVE", "trigger": "v_qt"}]}]},
]}
# While src/editor/telemetryList.js is missing the lists are empty, so that every check fails on its own.
NODE = """
const { editorView } = require("./configEdit");
import("./src/editor/telemetryList.js").catch(() => ({ STATES: [], READY: [] })).then(({ STATES, READY }) =>
  console.log(JSON.stringify([editorView(JSON.parse(process.argv[1])), STATES, READY])));
"""
VIEW, STATES, READY = json.loads(subprocess.run(["node", "-e", NODE, json.dumps(CONFIG)],
                                                capture_output=True, text=True, encoding="utf-8", check=True).stdout)

# __fail.apply = { result } or { error } answers the next apply.
MOCK = """
  const state = { ok: true, path: "C:/deck/config.json", revision: "r1", pages: __VIEW__, errors: [],
    canReset: true, canUndo: false, isDev: false, keyNames: ["N", "U", "F5", "LeftAlt", "LeftShift"] };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const history = [];
  let count = 1;
  window.__calls = []; window.__fail = {}; window.__pending = 0;
  const need = (ok, text) => { if (!ok) throw new Error("MOCK: " + text); };
  const exact = (o, ...names) => need(Object.keys(o).sort().join() === names.sort().join(), "bad keys " + JSON.stringify(o));
  const TOGGLE = ["telemetry", "requires", "initial", "segments", "readyWhen", "action", "global", "onFoot", "span", "spaceBefore"];
  const edit = (pages, op, created) => {
    const panels = pages.flatMap((p) => p.panels), widgets = panels.flatMap((p) => p.widgets);
    const w = widgets.find((x) => x.id === op.id);
    if (op.op === "addWidget") {
      const { type, label, send, options } = op.widget;
      need(type === "toggle" && (send || options?.telemetry), "unexpected widget");
      created.widget = "toggle-1";
      panels.find((p) => p.id === op.to.panel).widgets.splice(op.to.index, 0, { id: "toggle-1", type, label, accent: null,
        keys: send?.keys ?? null, trigger: send?.trigger ?? null, hasHold: false, hasTelemetry: !!options, hasAction: false,
        fields: ["label", "accent", ...send ? ["keys", "trigger", "triggerPerState"] : []],
        options: { ...Object.fromEntries(TOGGLE.map((n) => [n, null])), ...options }, impact: clone(widgets[0].impact) });
      return;
    }
    need(w, "unknown widget");
    if (op.op === "setLabel") w.label = op.label;
    else if (op.op === "setOptions") {
      exact(op, "op", "id", "options");
      need(Object.keys(op.options).length, "no options");
      for (const [name, value] of Object.entries(op.options)) {
        need(name in w.options, "unknown option " + name);
        w.options[name] = value === false || (name === "initial" && value === 0) || (name === "span" && value === 1) ? null : value;
      }
      if (!w.options.segments && w.type === "toggle") w.options.readyWhen = null;
      Object.assign(w, { hasHold: !!w.options.hold, hasTelemetry: !!w.options.telemetry, hasAction: !!w.options.action });
    } else if (op.op === "removeKeys") {
      exact(op, "op", "id");
      need(w.keys && w.trigger, "nothing to remove");
      Object.assign(w, { keys: null, hasHold: false });
      if ("hold" in w.options) w.options.hold = null;
    } else need(false, "unknown operation " + op.op);
  };
  const answer = async (method, input, work) => {
    window.__calls.push({ method, input: clone(input) });
    window.__pending++;
    try {
      await new Promise((r) => setTimeout(r, 20));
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
    get: async () => clone(state),
    apply: (input) => answer("apply", input, () => {
      const created = {}, pages = clone(state.pages);
      input.ops.forEach((op) => edit(pages, op, created));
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

context = None
problems = []  # page and console errors of the running check
CHECKS = []


def check(fn):
    CHECKS.append(fn)
    return fn


def new_page(script, path, width=1100, height=800):
    page = context.new_page()  # one context for all checks: scripts come from the cache
    page.set_viewport_size({"width": width, "height": height})
    page.set_default_timeout(1500)
    page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
    page.on("console", lambda m: problems.append(f"console: {m.text}")
            if m.type == "error" and "favicon" not in str(m.location) else None)
    page.add_init_script("{" + script + "}")
    page.goto(f"http://127.0.0.1:{PORT}/{path}")
    # without this every click after a dropdown waits for its animation
    page.add_style_tag(content="* { transition: none !important; animation: none !important; }")
    return page


def open_page(select=None, more=False):
    page = new_page(MOCK.replace("__VIEW__", json.dumps(VIEW)), "editor.html")
    if select:
        go(page, select)
    if more:
        more_button(page).click()
    return page


# ---- locators ----

def entry(page, name):
    """list button: its name starts with the label"""
    return page.get_by_role("button", name=re.compile(rf"^{re.escape(name)}(?!\w)"))


def go(page, name):
    """selects a widget; without a real mouse click, which would wait for a closing dropdown"""
    entry(page, name).evaluate("(e) => e.click()")


button = lambda scope, name: scope.get_by_role("button", name=name, exact=True)
more_button = lambda page: page.get_by_role("button", name=re.compile(r"^More options"))
group = lambda page, name: page.get_by_role("group", name=name, exact=True)
radios = lambda page, name: page.get_by_role("radiogroup", name=name, exact=True)
radio = lambda page, grp, name: radios(page, grp).get_by_role("radio", name=name, exact=True)
box = lambda scope, name: scope.get_by_role("checkbox", name=name, exact=True)
field = lambda scope, name: scope.get_by_role("textbox", name=re.compile(rf"^{re.escape(name)}"))
# a select may add its current value to the name
select_box = lambda page, name: page.get_by_role("combobox", name=re.compile(rf"^{re.escape(name)}\b"))
unsaved = lambda page: page.get_by_role("button", name=re.compile("unsaved", re.I))
linked_action = lambda page: page.get_by_label(re.compile("^Linked action")).and_(page.locator("input"))  # not its list
long_press = lambda page: group(page, "Long press")
LONG_PRESS = "Long press sends keys"


# ---- actions and expectations ----

def same(actual, expected, what=""):
    assert actual == expected, f"{what}: got {json.dumps(actual)}, expected {json.dumps(expected)}"


def eventually(page, script, expected, what):
    """waits until the script gives the expected value"""
    end = time.monotonic() + 1.5
    while (actual := page.evaluate(script)) != expected and time.monotonic() < end:
        page.wait_for_timeout(15)
    same(actual, expected, what)


# the operations of one apply sorted by name, their order does not matter
APPLIED = """window.__calls.filter((c) => c.method === 'apply')
  .map((c) => [...c.input.ops].sort((a, b) => a.op.localeCompare(b.op)))"""


def applied(page, *expected):
    """exactly these apply calls, each a list of operations"""
    eventually(page, APPLIED, list(expected), "apply")
    eventually(page, "window.__pending", 0, "running calls")
    page.wait_for_timeout(40)
    same(page.evaluate(APPLIED), list(expected), "apply")


def message(page, role, text):
    expect(page.locator(f'[role="{role}"]').filter(has_text=text).first).to_be_visible()


def save(page):
    button(page, "Save").click()
    message(page, "status", "Saved.")
    expect(button(page, "Save")).to_be_disabled()


def set_options(wid, **options):
    return {"op": "setOptions", "id": wid, "options": options}


def saved(page, wid, **options):
    """Save sends one setOptions with exactly these fields"""
    save(page)
    applied(page, [set_options(wid, **options)])


def pick(page, name, option):
    """chooses an option, whatever kind of select it is"""
    b = select_box(page, name)
    if b.evaluate("(e) => e.tagName") == "SELECT":
        b.select_option(label=option)
    else:
        b.click()
        page.get_by_role("option", name=option, exact=True).click()


def options(page, name):
    b = select_box(page, name)
    native = b.evaluate("(e) => e.tagName") == "SELECT"
    if not native:
        b.click()
        expect(page.get_by_role("option").first).to_be_visible()
    found = [t.strip() for t in (b if native else page).get_by_role("option").all_text_contents()]
    if not native:
        page.keyboard.press("Escape")
        expect(page.get_by_role("listbox")).to_have_count(0)
    return found


def chosen(page, name, expected):
    """the text of the chosen option"""
    b = select_box(page, name)
    expect(b).to_be_visible()
    shown = lambda: b.evaluate("(e) => e.tagName === 'SELECT' ? e.selectedOptions[0]?.text : e.value ?? e.textContent")
    end = time.monotonic() + 1.5
    while (actual := (shown() or "").strip()) != expected and time.monotonic() < end:
        page.wait_for_timeout(15)
    same(actual, expected, name)


def state_label(path):
    found = [s["label"] for s in STATES if s["binding"] == path]
    assert found, f"{path} is missing in STATES"
    return found[0]


def fits(page, what):
    wide = page.evaluate("""[document.documentElement, ...document.querySelectorAll("body, body *")]
      .filter((e, i) => e.scrollWidth > e.clientWidth + 1
        && (i === 0 || /auto|scroll/.test(getComputedStyle(e).overflowX)))
      .map((e) => `${e.tagName} ${e.scrollWidth} > ${e.clientWidth}`)""")
    same(wide, [], f"scrolls sideways ({what})")


# ---- always visible ----

@check
def live_state_shows_the_stored_value():
    page = open_page()
    for label, expected in [("MASTER", "None"), ("WEAPONS", state_label(STATE + "power.weapons")), ("GEARS", OWN),
                            ("ENGINE", state_label(STATE + "power.engines"))]:
        go(page, label)
        chosen(page, "Live state", expected)
    for label in ["EJECT", "CAMERA", "TANK"]:
        go(page, label)
        expect(select_box(page, "Live state")).to_have_count(0)


@check
def live_state_offers_the_list():
    page = open_page("MASTER")
    labels = [s["label"] for s in STATES]
    assert labels, "STATES is empty"
    for label, first, own in [("MASTER", ["None"], 0), ("ENGINE", [], 0), ("GEARS", ["None"], 1)]:
        go(page, label)
        found = options(page, "Live state")
        same([o for o in found if o in ["None", *labels]], first + labels, f"options ({label})")
        same(found.count(OWN), own, f"own setting ({label})")


@check
def live_state_is_saved_and_removed():
    page = open_page("MASTER")
    lights = STATE + "lights_enabled"
    pick(page, "Live state", state_label(lights))
    saved(page, "master", telemetry=lights)
    pick(page, "Live state", "None")
    save(page)
    applied(page, [set_options("master", telemetry=lights)], [set_options("master", telemetry=None)])


@check
def states_and_shown_value():
    page = open_page("CAMERA")
    expect(field(page, "States")).to_have_value("1ST, 3RD, FREE")
    field(page, "States").fill("NEAR, FAR")
    saved(page, "cam", states=["NEAR", "FAR"])
    go(page, "TANK")
    expect(radio(page, "Shows", "Quantum fuel")).to_be_checked()
    expect(radio(page, "Shows", OWN)).to_have_count(0)
    radio(page, "Shows", "Hull").check()
    save(page)
    applied(page, [set_options("cam", states=["NEAR", "FAR"])], [set_options("tank", value=STATE + "health")])
    go(page, "CHARGE")
    expect(radio(page, "Shows", OWN)).to_be_checked()


# ---- more options: open and close ----

@check
def more_options_open_and_close():
    page = open_page("PLAIN")
    expect(more_button(page)).to_have_attribute("aria-expanded", "false")
    expect(box(page, "Usable on foot")).to_have_count(0)
    more_button(page).click()
    expect(more_button(page)).to_have_attribute("aria-expanded", "true")
    expect(box(page, "Usable on foot")).to_have_count(1)
    go(page, "EJECT")  # stays open
    expect(more_button(page)).to_have_attribute("aria-expanded", "true")
    expect(box(page, LONG_PRESS)).to_have_count(1)
    more_button(page).click()
    expect(more_button(page)).to_have_attribute("aria-expanded", "false")
    expect(box(page, LONG_PRESS)).to_have_count(0)


@check
def more_options_count_the_set_ones():
    page = open_page()
    for label, name in [("EJECT", "More options"), ("FLARE", "More options (2 set)"), ("WEAPONS", "More options (1 set)"),
                        ("ENGINE", "More options"), ("CAMERA", "More options")]:
        go(page, label)
        expect(button(page, name)).to_be_visible()


@check
def more_options_fields_per_type():
    page = open_page("PLAIN", more=True)
    all_fields = {
        "hold": group(page, "Long press"), "count": group(page, "Counter"), "requires": select_box(page, "Only on together with"),
        "on": box(page, "Starts switched on"), "initial": select_box(page, "Starts with"), "segments": group(page, "Two halves"),
        "ready": select_box(page, "Pulses until"), "action": linked_action(page),
        "global": box(page, "Keeps its state when the ship changes"), "foot": box(page, "Usable on foot"),
        "space": box(page, "Extra space above"), "span": select_box(page, "Width"), "warn": field(page, "Warn below (%)"),
        "critical": field(page, "Critical below (%)")}
    lamp = ["requires", "on", "segments", "ready", "span", "space"]
    for label, expected in [
            ("PLAIN", [*lamp, "action", "global", "foot"]), ("ENGINE", lamp),
            ("EJECT", ["hold", "count", "action", "foot", "span", "space"]), ("PLUS", ["hold", "count", "action", "foot", "space"]),
            ("CAMERA", ["initial", "action", "global", "foot", "space"]), ("TANK", ["warn", "critical", "span", "space"]),
            ("BURN", ["foot", "space"]), ("FACES", ["span", "space"]), ("DRIVE", ["foot", "span", "space"])]:
        go(page, label)
        for name, locator in all_fields.items():
            try:
                expect(locator).to_have_count(1 if name in expected else 0)
            except AssertionError as e:
                raise AssertionError(f"{label}: {name} should be {'there' if name in expected else 'gone'}") from e


# ---- more options: fields ----

@check
def long_press_is_saved():
    page = open_page("EJECT", more=True)
    expect(field(page, "Duration (ms)")).to_have_count(0)
    box(page, LONG_PRESS).check()
    expect(long_press(page).get_by_text("Same as a tap")).to_be_visible()
    button(long_press(page), "Record keys").click()
    expect(button(page, "Stop recording")).to_be_visible()
    page.keyboard.press("F5")
    expect(button(long_press(page), "Record keys")).to_be_visible()
    expect(long_press(page).get_by_text("Same as a tap")).to_have_count(0)
    field(page, "Duration (ms)").fill("1500")
    field(page, "Text on the button").fill("MAX")
    saved(page, "eject", hold={"keys": ["F5"], "holdMs": 1500, "label": "MAX"})
    button(long_press(page), "Clear keys").click()
    expect(long_press(page).get_by_text("Same as a tap")).to_be_visible()


@check
def long_press_is_removed():
    page = open_page("FLARE", more=True)
    expect(box(page, LONG_PRESS)).to_be_checked()
    expect(field(page, "Text on the button")).to_have_value("MAX")
    box(page, LONG_PRESS).uncheck()
    expect(field(page, "Text on the button")).to_have_count(0)
    saved(page, "flare", hold=None)


@check
def long_press_needs_stored_keys():
    page = open_page("SCAN", more=True)
    expect(box(page, LONG_PRESS)).to_be_disabled()
    go(page, "EJECT")
    expect(box(page, LONG_PRESS)).to_be_enabled()


@check
def counters():
    page = open_page("FLARE", more=True)
    counter = group(page, "Counter")
    expect(box(counter, "Decoys")).to_be_checked()
    expect(box(counter, "Noise")).not_to_be_checked()
    box(counter, "Noise").check()
    save(page)
    sent = page.evaluate(APPLIED)[0][0]["options"]
    same([list(sent), sorted(sent["count"])], [["count"], [DECOY, NOISE]], "both counters")
    box(counter, "Decoys").uncheck()
    box(counter, "Noise").uncheck()
    save(page)
    same(page.evaluate(APPLIED)[1], [set_options("flare", count=None)], "no counter")


@check
def master_toggle():
    page = open_page("PLAIN", more=True)
    same(options(page, "Only on together with"),
         ["None", "MASTER (SYSTEMS)", "GEARS (SYSTEMS)", "MODES (SYSTEMS)", "ENGINE (SYSTEMS)", "LAMPS (keys)"], "options")
    pick(page, "Only on together with", "MASTER (SYSTEMS)")
    saved(page, "plain", requires="master")
    go(page, "WEAPONS")
    chosen(page, "Only on together with", "MASTER (SYSTEMS)")
    go(page, "MASTER")  # others depend on it
    expect(select_box(page, "Only on together with")).to_be_disabled()


@check
def start_state():
    page = open_page("PLAIN", more=True)
    box(page, "Starts switched on").check()
    saved(page, "plain", initial=True)
    go(page, "CAMERA")
    same(options(page, "Starts with"), ["1ST", "3RD", "FREE"], "options")
    chosen(page, "Starts with", "1ST")
    pick(page, "Starts with", "3RD")
    save(page)
    applied(page, [set_options("plain", initial=True)], [set_options("cam", initial=1)])


@check
def two_halves_and_their_pulse():
    page = open_page("PLAIN", more=True)
    expect(select_box(page, "Pulses until")).to_be_disabled()
    field(page, "Text for off").fill("SCM")
    expect(select_box(page, "Pulses until")).to_be_disabled()
    field(page, "Text for on").fill("NAV")
    expect(select_box(page, "Pulses until")).to_be_enabled()
    same(options(page, "Pulses until"), ["None", *[r["label"] for r in READY]], "options")
    pick(page, "Pulses until", next(r["label"] for r in READY if r["binding"] == SPOOLED))
    saved(page, "plain", segments=["SCM", "NAV"], readyWhen=SPOOLED)
    go(page, "MODES")
    expect(field(page, "Text for off")).to_have_value("SCM")
    chosen(page, "Pulses until", next(r["label"] for r in READY if r["binding"] == SPOOLED))


@check
def width_depends_on_the_panel():
    page = open_page("PLAIN", more=True)
    same(options(page, "Width"), ["1 column", "2 columns", "3 columns"], "options")
    go(page, "EJECT")
    same(options(page, "Width"), ["1 column", "2 columns"], "options")
    chosen(page, "Width", "1 column")
    pick(page, "Width", "2 columns")
    saved(page, "eject", span=2)


@check
def gauge_limits():
    page = open_page("TANK", more=True)
    field(page, "Warn below (%)").fill("50")
    field(page, "Critical below (%)").fill("12,5")
    saved(page, "tank", warn=0.5, critical=0.125)
    expect(field(page, "Warn below (%)")).to_have_value("50")
    expect(field(page, "Critical below (%)")).to_have_value("12.5")
    expect(button(page, "More options (2 set)")).to_be_visible()


# ---- save, discard, errors ----

@check
def one_save_for_the_whole_form():
    page = open_page("PLAIN", more=True)
    field(page, "Label").fill("OTHER")
    linked_action(page).fill("v_my_action")
    linked_action(page).press("Tab")
    for name in ["Keeps its state when the ship changes", "Usable on foot", "Extra space above"]:
        box(page, name).check()
    save(page)
    applied(page, [{"op": "setLabel", "id": "plain", "label": "OTHER"},
                   set_options("plain", action="v_my_action", **{"global": True, "onFoot": True, "spaceBefore": True})])
    expect(button(page, "More options (4 set)")).to_be_visible()


@check
def unsaved_options_survive_switching():
    page = open_page("PLAIN", more=True)
    expect(button(page, "Save")).to_be_disabled()
    box(page, "Usable on foot").check()
    expect(button(page, "Save")).to_be_enabled()
    go(page, "EJECT")
    expect(box(page, "Usable on foot")).not_to_be_checked()
    expect(unsaved(page)).to_have_count(1)
    unsaved(page).click()
    expect(box(page, "Usable on foot")).to_be_checked()
    button(page, "Discard").click()
    expect(box(page, "Usable on foot")).not_to_be_checked()
    expect(unsaved(page)).to_have_count(0)
    applied(page)


@check
def errors_keep_the_input():
    page = open_page("TANK", more=True)
    field(page, "Warn below (%)").fill("5")
    for fail, text in [({"result": {"ok": False, "errors": ["Warn is too low."]}}, "Warn is too low."), ({"error": "boom save"}, "boom save")]:
        page.evaluate("(f) => { window.__fail.apply = f; }", fail)
        button(page, "Save").click()
        message(page, "alert", text)
        expect(field(page, "Warn below (%)")).to_have_value("5")
        expect(button(page, "Save")).to_be_enabled()


# ---- remove keys ----

@check
def remove_keys_works_at_once():
    page = open_page()
    for label, count in [("EJECT", 0), ("SCAN", 0), ("PLAIN", 0), ("CAMERA", 0), ("LAMPS", 1), ("WIPE", 1)]:
        go(page, label)
        expect(button(page, "Remove keys")).to_have_count(count)
    button(page, "Remove keys").click()
    message(page, "status", "Saved.")
    applied(page, [{"op": "removeKeys", "id": "both"}])
    expect(button(page, "Remove keys")).to_have_count(0)


# ---- new toggle ----

def new_toggle(page, label):
    go(page, "EJECT")
    button(page, "Add widget").click()
    radio(page, "Type", "Toggle").check()
    field(page, "Label").fill(label)


def add_op(**widget):
    return {"op": "addWidget", "to": {"panel": "keys", "index": 5}, "widget": {"type": "toggle", **widget}}


@check
def new_toggle_that_only_displays():
    page = open_page()
    new_toggle(page, "SHINE")
    radio(page, "Sends", "Nothing (display only)").check()
    expect(button(page, "Record keys")).to_have_count(0)
    lights = STATE + "lights_enabled"
    pick(page, "Live state", state_label(lights))
    button(page, "Create").click()
    message(page, "status", "Added.")
    applied(page, [add_op(label="SHINE", options={"telemetry": lights})])
    chosen(page, "Live state", state_label(lights))
    button(page, "Add widget").click()
    expect(radio(page, "Sends", "Nothing (display only)")).to_have_count(0)  # a button always sends something


@check
def new_toggle_with_keys_and_a_live_state():
    page = open_page()
    new_toggle(page, "SHINE")
    chosen(page, "Live state", "None")
    page.get_by_role("combobox", name="Add key", exact=True).fill("F5")
    page.get_by_role("option", name="F5", exact=True).click()
    pick(page, "Live state", state_label(STATE + "power.engines"))
    button(page, "Create").click()
    applied(page, [add_op(label="SHINE", send={"keys": ["F5"]}, options={"telemetry": STATE + "power.engines"})])


# ---- layout ----

@check
def layout_fits_the_window():
    page = open_page("PLAIN", more=True)
    for label in ["PLAIN", "FLARE", "CAMERA", "TANK", "ENGINE", "WIPE"]:
        go(page, label)
        expect(box(page, "Extra space above")).to_have_count(1)
        fits(page, label)
        expect(button(page, "Save")).to_be_in_viewport(ratio=1)


# ---- deck ----

@check
def deck_space_above_toggle_and_cycle():
    views = {"type": "cycle", "keys": ["F5"], "states": ["A", "B"]}
    config = {"pages": [{"id": "p", "title": "P", "panels": [{"id": "a", "title": "A", "columns": 1, "widgets": [
        toggle("t0", "TIGHT"), toggle("t1", "SPACED", spaceBefore=True),
        {**views, "id": "c0", "label": "NEAR"}, {**views, "id": "c1", "label": "FAR", "spaceBefore": True}]}]}]}
    page = new_page(f"""window.scDeck = {{
      getConfig: async () => ({{ ok: true, path: "/mock", config: {json.dumps(config)}, warnings: [] }}),
      sendHotkey: async () => ({{ ok: true }}), quitApp: async () => {{}}, {telemetry_js()} }};""", "index.html", 2560, 720)
    for selector, margin in [('label:has-text("TIGHT")', "0px"), ('label:has-text("SPACED")', "48px"),
                             ("[data-cycle=c0]", "0px"), ("[data-cycle=c1]", "48px")]:
        expect(page.locator(selector)).to_have_css("margin-top", margin)


# ---- run ----

names = sys.argv[1:]
unknown = set(names) - {c.__name__ for c in CHECKS}
assert not unknown, f"unknown checks: {unknown}"
failed = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    context = browser.new_context()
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
        for page in context.pages:
            page.close()
    browser.close()
srv.shutdown()
if failed:
    print(f"{len(failed)} checks failed: {', '.join(failed)}")
    sys.exit(1)
print("EDITOR OPTIONS TEST OK")
