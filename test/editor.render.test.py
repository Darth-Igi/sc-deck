"""Editor window (src/editor.html, headless; docs/adr/0025): python test/editor.render.test.py [check ...]
Expects a finished build in dist/ (npm run build). The main process side (window.scEditor) is mocked; the
first state comes from configEdit.js with an own small config. Every check gets its own page; all of them
run, the failures are listed at the end."""
import copy, functools, http.server, json, os, re, subprocess, sys, threading

os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from playwright.sync_api import expect, sync_playwright

PORT = 8141


class Quiet(http.server.SimpleHTTPRequestHandler):
    log_message = lambda *a, **k: None


srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory="dist"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
expect.set_options(timeout=1500)

LONG = "A VERY LONG LABEL WITH 40 CHARACTERS XYZ"  # the longest one allowed
CONFIG = {
    "pages": [
        {"id": "ship", "title": "SHIP PAGE", "panels": [
            {"id": "power", "title": "SYSTEMS", "rows": 3, "widgets": [
                {"type": "toggle", "id": "master", "label": "MASTER", "keys": ["U"]},
                {"type": "toggle", "id": "wpn", "label": "WEAPONS", "keys": ["LeftAlt", "P"], "requires": "master",
                 "telemetry": "vehicle.state.power.weapons"},
                {"type": "toggle", "id": "thr", "label": "THRUSTER", "keys": ["I"], "requires": "master"}]},
            {"id": "untitled", "columns": 2, "widgets": [
                {"type": "button", "id": "eject", "label": "EJECT", "accent": "warn", "keys": ["LeftAlt", "Y"],
                 "hold": {"label": "MAX"}},
                {"type": "button", "id": "gold", "label": "GOLDEN", "accent": "gold", "keys": ["N"]},
                {"type": "button", "id": "both", "label": "WIPE", "trigger": "visor_wipe", "keys": ["K"]},
                {"type": "toggle", "id": "lights", "label": "LAMPS", "actionOnly": True,
                 "trigger": {"on": "v_lights_on", "off": "v_lights_off"}},
                {"type": "button", "id": "long", "label": LONG, "keys": ["L"]}]}]},
        {"id": "status", "title": "STATUS PAGE", "panels": [
            {"id": "flight", "title": "FLYING", "columns": 2, "widgets": [
                {"type": "boost", "id": "boost", "label": "BOOST", "keys": ["LeftShift"]},
                {"type": "gauge", "id": "fuel", "label": "FUEL",
                 "value": "vehicle.state.flight.instruments.hydrogen_fuel"},
                {"type": "shield", "id": "shieldview"},
                {"type": "toggle", "id": "radar", "label": "RADAR", "telemetry": "vehicle.state.power.radar"}]},
            {"id": "jump", "title": "JUMPING", "widgets": [
                {"type": "quantum", "id": "qdrive", "label": "QUANTUM", "trigger": "v_lights"}]}]},
        {"id": "ops", "title": "MINING OPS", "panels": [
            {"id": "beam", "title": "BEAMS", "widgets": [
                {"type": "button", "id": "laser_fire", "label": "SHOOT", "keys": ["M"]}]}]},
    ],
    "effects": {"v_flightready": {"master": True, "wpn": True}},
}
NODE = """
const { editorView } = require("./configEdit");
const { SCANCODES } = require("./scancodeSender");
const configs = JSON.parse(process.argv[1]);
console.log(JSON.stringify({ views: configs.map((c) => editorView(c)),
  keyNames: Object.keys(SCANCODES).filter((k) => !/Win|Super|Meta|Cmd/.test(k)) }));
"""
SINGLE = {"pages": [{"id": "p", "title": "ONLY PAGE", "panels": [{"id": "a", "title": "ALONE", "widgets": [
    {"type": "button", "id": "last", "label": "LAST", "keys": ["N"]}]}]}]}
made = json.loads(subprocess.run(["node", "-e", NODE, json.dumps([CONFIG, SINGLE])],
                                 capture_output=True, text=True, encoding="utf-8", check=True).stdout)
VIEW, SINGLE_VIEW = made["views"]
PATH = "C:\\deck\\config.json"
STATE = {"ok": True, "path": PATH, "revision": "r1", "pages": VIEW, "errors": [], "canReset": True,
         "canUndo": False, "isDev": False, "keyNames": made["keyNames"]}
BROKEN = {**STATE, "ok": False, "pages": [], "errors": ["Broken in line 3.", "Second problem."]}
BACKUP = "config.json.backup-2026-12-29-10-11-12"

# __fail[method] = { result } or { error } answers the next call of that method.
MOCK = """
  const state = __STATE__, repaired = __VIEW__;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const history = [], listeners = new Set();
  let count = 1;
  window.__calls = []; window.__gets = 0; window.__fail = __FAIL__; window.__notify = false;
  window.__listeners = () => listeners.size;
  const widgets = () => state.pages.flatMap((p) => p.panels.flatMap((pl) => pl.widgets));
  const next = () => { state.revision = "r" + ++count; };
  const answer = async (method, input, work) => {
    window.__calls.push({ method, input: clone(input) });
    await new Promise((r) => setTimeout(r, 30));
    const fail = window.__fail[method];
    delete window.__fail[method];
    if (fail?.error) throw new Error(fail.error);
    if (fail) return clone(fail.result);
    if (input.revision !== state.revision) return { ok: false, conflict: true, errors: ["The file is different now."] };
    const extra = work() ?? {};
    next();
    if (window.__notify) setTimeout(() => listeners.forEach((l) => l()), 100);
    return { ok: true, revision: state.revision, ...extra };
  };
  const edit = (op) => {
    const w = widgets().find((x) => x.id === op.id);
    if (op.op === "setLabel") w.label = op.label;
    if (op.op === "setAccent") w.accent = op.accent;
    if (op.op === "setSend" && op.send.keys) { w.keys = op.send.keys; w.trigger = null; }
    if (op.op === "setSend" && op.send.trigger) w.trigger = op.send.trigger;
    if (op.op === "deleteWidget") {
      for (const p of state.pages) {
        for (const pl of p.panels) pl.widgets = pl.widgets.filter((x) => x.id !== op.id);
        p.panels = p.panels.filter((pl) => pl.widgets.length);
      }
      state.pages = state.pages.filter((p) => p.panels.length);
    }
  };
  // a change from outside: the callback edits the state, find(id) gives a widget
  window.__external = (change, notify = true) => {
    change(state, (id) => widgets().find((w) => w.id === id), repaired);
    next();
    if (notify) listeners.forEach((l) => l());
  };
  window.scEditor = {
    get: async () => {
      window.__gets++;
      const fail = window.__fail.get;
      delete window.__fail.get;
      if (fail) throw new Error(fail.error);
      return clone(state);
    },
    apply: (input) => answer("apply", input, () => {
      history.push(clone(state.pages));
      input.ops.forEach(edit);
      state.canUndo = true;
    }),
    undo: (input) => answer("undo", input, () => { state.pages = history.pop(); state.canUndo = history.length > 0; }),
    reset: (input) => answer("reset", input, () => {
      Object.assign(state, { ok: true, errors: [], pages: clone(repaired), canUndo: false });
      return { backup: "__BACKUP__" };
    }),
    onConfigChanged: (callback) => { listeners.add(callback); return () => listeners.delete(callback); },
  };
"""

browser = None
problems = []  # page and console errors of the running check
CHECKS = []


def check(fn):
    CHECKS.append(fn)
    return fn


def open_page(state=STATE, fail=None, select=None):
    page = browser.new_page(viewport={"width": 1100, "height": 800})
    page.set_default_timeout(1500)
    page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
    page.on("console", lambda m: problems.append(f"console: {m.text}")
            if m.type == "error" and "favicon" not in str(m.location) else None)
    page.add_init_script("{" + MOCK.replace("__STATE__", json.dumps(state)).replace("__VIEW__", json.dumps(VIEW))
                         .replace("__FAIL__", json.dumps(fail or {})).replace("__BACKUP__", BACKUP) + "}")
    page.goto(f"http://127.0.0.1:{PORT}/editor.html")
    if select:
        item(page, select).click()
    return page


# ---- locators ----

def item(page, label):
    """list button of a widget: its name starts with the label"""
    return page.get_by_role("button", name=re.compile(rf"^{re.escape(label)}(?!\w)"))


button = lambda scope, name: scope.get_by_role("button", name=name, exact=True)
group = lambda page, name: page.get_by_role("radiogroup", name=name, exact=True)
radio = lambda page, grp, name: group(page, grp).get_by_role("radio", name=name, exact=True)
combobox = lambda page, name: page.get_by_role("combobox", name=name, exact=True)
label_field = lambda page: page.get_by_role("textbox", name=re.compile(r"^Label\b"))
color_code = lambda page: page.get_by_role("textbox", name=re.compile(r"^Color code\b"))
search = lambda page: page.get_by_label(re.compile(r"^Search"))
combo = lambda page: page.get_by_test_id("combo")
per_state = lambda page: page.get_by_role("checkbox", name="Separate actions for on and off")
hint = lambda page, text: page.get_by_text(re.compile(re.escape(text), re.I)).first
dialog = lambda page: page.get_by_role("dialog")
NOTHING = "Select a widget on the left"


# ---- actions and expectations ----

def message(page, role, *texts):
    """a visible element with this role contains all texts"""
    found = page.locator(f'[role="{role}"]')
    for text in texts:
        found = found.filter(has_text=text)
    expect(found.first).to_be_visible()


def calls(page, method=None):
    found = page.evaluate("window.__calls")
    return [c["input"] for c in found if method in (None, c["method"])]


def same(actual, expected, what=""):
    assert actual == expected, f"{what}: got {json.dumps(actual)}, expected {json.dumps(expected)}"


def save(page):
    """clicks Save and waits for the confirmation"""
    button(page, "Save").click()
    message(page, "status", "Saved.")


def saved_ops(page, *ops):
    save(page)
    same(calls(page), [{"revision": "r1", "ops": list(ops)}], "apply")


def choose(page, name, text):
    """types into a combobox and picks the option with exactly this name"""
    combobox(page, name).fill(text)
    page.get_by_role("option", name=text, exact=True).click()


def type_action(page, name, text):
    """free text: typed, then the field is left"""
    combobox(page, name).fill(text)
    combobox(page, name).press("Tab")


def record(page, *codes):
    """records keys held together, released in the same order"""
    button(page, "Record keys").click()
    expect(button(page, "Stop recording")).to_be_visible()
    for code in codes:
        page.keyboard.down(code)
    for code in codes:
        page.keyboard.up(code)
    expect(button(page, "Record keys")).to_be_visible()


def external(page, change, notify=True):
    page.evaluate(f"window.__external((state, find, repaired) => {{ {change} }}, {json.dumps(notify)})")


# ---- header ----

@check
def header():
    page = open_page()
    expect(page.get_by_role("heading", name="Edit deck")).to_be_visible()
    expect(button(page, "Undo")).to_be_disabled()
    expect(button(page, "Reset to default…")).to_be_enabled()
    assert "development" not in page.locator("body").inner_text().lower(), "development note in the packaged app"


@check
def header_undo_enabled_and_reset_disabled():
    page = open_page({**STATE, "canUndo": True, "canReset": False})
    expect(button(page, "Undo")).to_be_enabled()
    expect(button(page, "Reset to default…")).to_be_disabled()


@check
def header_development_note_with_path():
    page = open_page({**STATE, "isDev": True, "canReset": False})
    expect(hint(page, "Development")).to_be_visible()
    assert PATH in page.locator("body").inner_text(), "path of the edited file"


# ---- list ----

@check
def list_shows_pages_panels_and_widgets():
    page = open_page()
    # "untitled" is the id of the panel without a title
    for title in ["SHIP PAGE", "SYSTEMS", "untitled", "STATUS PAGE", "FLYING", "JUMPING", "MINING OPS", "BEAMS"]:
        expect(page.get_by_text(title, exact=True)).to_be_visible()
    # "shieldview" is the id of the widget without a label
    for label in ["MASTER", "WEAPONS", "THRUSTER", "EJECT", "GOLDEN", "WIPE", "LAMPS", LONG, "BOOST", "FUEL",
                  "shieldview", "RADAR", "QUANTUM", "SHOOT"]:
        expect(item(page, label)).to_have_count(1)


@check
def list_page_without_title_shows_the_id():
    state = copy.deepcopy(STATE)
    state["pages"][2]["title"] = None
    page = open_page(state)
    expect(page.get_by_text("ops", exact=True)).to_be_visible()


@check
def list_nothing_selected_at_first():
    page = open_page()
    expect(page.get_by_text(NOTHING)).to_be_visible()
    expect(page.locator('[aria-current="true"]')).to_have_count(0)
    expect(label_field(page)).to_have_count(0)


@check
def list_marks_the_selected_widget():
    page = open_page(select="MASTER")
    expect(item(page, "MASTER")).to_have_attribute("aria-current", "true")
    expect(page.get_by_text(NOTHING)).to_have_count(0)
    expect(label_field(page)).to_have_value("MASTER")
    item(page, "EJECT").click()
    expect(item(page, "EJECT")).to_have_attribute("aria-current", "true")
    expect(page.locator('[aria-current="true"]')).to_have_count(1)
    expect(label_field(page)).to_have_value("EJECT")


@check
def search_filters_by_label_in_any_case():
    page = open_page()
    search(page).fill("wEaP")
    expect(item(page, "MASTER")).to_have_count(0)
    expect(item(page, "WEAPONS")).to_be_visible()
    for title in ["SHIP PAGE", "SYSTEMS"]:
        expect(page.get_by_text(title, exact=True)).to_be_visible()
    for title in ["untitled", "STATUS PAGE", "FLYING", "MINING OPS", "BEAMS"]:
        expect(page.get_by_text(title, exact=True)).to_be_hidden()
    search(page).fill("")
    expect(item(page, "MASTER")).to_be_visible()
    expect(page.get_by_text("BEAMS", exact=True)).to_be_visible()


@check
def search_filters_by_id():
    page = open_page()
    search(page).fill("LASER_")
    expect(item(page, "SHOOT")).to_be_visible()
    expect(item(page, "WEAPONS")).to_have_count(0)


@check
def search_without_a_match():
    page = open_page()
    expect(page.get_by_text("No matches")).to_have_count(0)
    search(page).fill("zzz")
    expect(page.get_by_text("No matches")).to_be_visible()
    expect(item(page, "WEAPONS")).to_have_count(0)


# ---- form: fields ----

@check
def fields_of_a_widget_that_sends_nothing():
    page = open_page()
    for label in ["FUEL", "RADAR", "shieldview"]:
        item(page, label).click()
        expect(label_field(page)).to_have_value("" if label == "shieldview" else label)
        expect(group(page, "Color")).to_be_visible()
        expect(group(page, "Sends")).to_have_count(0)
        expect(button(page, "Record keys")).to_have_count(0)
        expect(combobox(page, "Add key")).to_have_count(0)
        expect(combobox(page, "Game action")).to_have_count(0)


@check
def fields_boost_has_only_keys():
    page = open_page(select="BOOST")
    expect(combo(page)).to_have_text("LeftShift")
    expect(button(page, "Record keys")).to_be_visible()
    expect(group(page, "Sends")).to_have_count(0)
    expect(combobox(page, "Game action")).to_have_count(0)


@check
def fields_quantum_has_only_the_action():
    page = open_page(select="QUANTUM")
    expect(combobox(page, "Game action")).to_have_value("v_lights")
    expect(group(page, "Sends")).to_have_count(0)
    expect(group(page, "Color")).to_have_count(0)
    expect(button(page, "Record keys")).to_have_count(0)
    expect(per_state(page)).to_have_count(0)


@check
def fields_sends_preselects_keys_without_a_trigger():
    page = open_page(select="WEAPONS")
    expect(radio(page, "Sends", "Keys")).to_be_checked()
    expect(radio(page, "Sends", "Game action")).not_to_be_checked()
    expect(combo(page)).to_have_text("LeftAlt + P")
    expect(combobox(page, "Game action")).to_have_count(0)


@check
def fields_sends_preselects_the_action_with_a_trigger():
    page = open_page(select="WIPE")
    expect(radio(page, "Sends", "Game action")).to_be_checked()
    expect(combobox(page, "Game action")).to_have_value("visor_wipe")
    expect(button(page, "Record keys")).to_have_count(0)
    expect(per_state(page)).to_have_count(0)  # a button has no states
    radio(page, "Sends", "Keys").check()
    expect(combo(page)).to_have_text("K")
    expect(combobox(page, "Game action")).to_have_count(0)


# ---- form: color ----

@check
def color_shows_the_stored_value():
    page = open_page(select="EJECT")
    for name in ["Default", "Line", "Active", "Warn", "Danger", "Custom"]:
        expect(radio(page, "Color", name)).to_have_count(1)
    expect(radio(page, "Color", "Warn")).to_be_checked()
    expect(color_code(page)).to_have_count(0)
    item(page, "MASTER").click()
    expect(radio(page, "Color", "Default")).to_be_checked()


@check
def color_other_value_is_custom():
    page = open_page(select="GOLDEN")
    expect(radio(page, "Color", "Custom")).to_be_checked()
    expect(color_code(page)).to_have_value("gold")
    # untouched, so it must not be sent along
    label_field(page).fill("SILVER")
    saved_ops(page, {"op": "setLabel", "id": "gold", "label": "SILVER"})


@check
def color_roles_are_saved():
    page = open_page(select="MASTER")
    for i, (name, role) in enumerate([("Line", "line"), ("Active", "active"), ("Warn", "warn"), ("Danger", "danger")]):
        radio(page, "Color", name).check()
        save(page)
        expect(button(page, "Save")).to_be_disabled()
        same(calls(page)[i:], [{"revision": f"r{i + 1}", "ops": [{"op": "setAccent", "id": "master", "accent": role}]}], name)


@check
def color_default_is_null():
    page = open_page(select="EJECT")
    radio(page, "Color", "Default").check()
    saved_ops(page, {"op": "setAccent", "id": "eject", "accent": None})


@check
def color_custom_code():
    page = open_page(select="EJECT")
    radio(page, "Color", "Custom").check()
    color_code(page).fill("#12ab34")
    saved_ops(page, {"op": "setAccent", "id": "eject", "accent": "#12ab34"})
    expect(radio(page, "Color", "Custom")).to_be_checked()
    expect(color_code(page)).to_have_value("#12ab34")


# ---- form: keys ----

@check
def record_replaces_the_combo_and_ends_by_itself():
    page = open_page(select="WEAPONS")
    button(page, "Record keys").click()
    expect(button(page, "Stop recording")).to_be_visible()
    page.keyboard.down("F5")
    expect(combo(page)).to_have_text("F5")
    page.keyboard.down("ControlLeft")
    expect(combo(page)).to_have_text("LeftControl + F5")
    page.keyboard.up("ControlLeft")
    # F5 is still down: recording goes on
    page.keyboard.down("KeyK")
    expect(combo(page)).to_have_text("LeftControl + F5 + K")
    page.keyboard.up("F5")
    expect(button(page, "Stop recording")).to_be_visible()
    page.keyboard.up("KeyK")
    expect(button(page, "Record keys")).to_be_visible()
    # recording is over: further keys change nothing
    page.keyboard.press("F9")
    expect(combo(page)).to_have_text("LeftControl + F5 + K")
    saved_ops(page, {"op": "setSend", "id": "wpn", "send": {"keys": ["LeftControl", "F5", "K"]}})


@check
def record_again_starts_over():
    page = open_page(select="WEAPONS")
    record(page, "F5")
    record(page, "F6")
    expect(combo(page)).to_have_text("F6")


@check
def record_stopped_without_a_key_keeps_the_combo():
    page = open_page(select="WEAPONS")
    button(page, "Record keys").click()
    button(page, "Stop recording").click()
    expect(button(page, "Record keys")).to_be_visible()
    expect(combo(page)).to_have_text("LeftAlt + P")
    expect(button(page, "Save")).to_be_disabled()


@check
def record_uses_the_position_of_the_key():
    page = open_page(select="WEAPONS")
    button(page, "Record keys").click()
    # the key labeled Y on a German keyboard
    for kind in ["keydown", "keyup"]:
        page.evaluate("""(kind) => document.activeElement.dispatchEvent(
          new KeyboardEvent(kind, { code: "KeyZ", key: "y", bubbles: true, cancelable: true }))""", kind)
    expect(combo(page)).to_have_text("Z")


@check
def record_keeps_keys_away_from_the_page():
    page = open_page(select="WEAPONS")
    button(page, "Record keys").click()
    page.evaluate("window.__focus = document.activeElement")
    page.keyboard.down("Tab")
    assert page.evaluate("window.__focus === document.activeElement"), "Tab moved the focus"
    page.keyboard.up("Tab")
    expect(combo(page)).to_have_text("Tab")
    for code, name in [("Escape", "Escape"), ("Enter", "Return"), ("Space", "Space")]:
        record(page, code)
        expect(combo(page)).to_have_text(name)
    page.wait_for_timeout(100)
    expect(button(page, "Record keys")).to_be_visible()
    same(calls(page), [], "Enter must not save")


@check
def record_started_with_the_enter_key():
    page = open_page(select="WEAPONS")
    button(page, "Record keys").press("Enter")
    page.wait_for_timeout(100)
    # the Enter that started the recording does not belong to it
    expect(button(page, "Stop recording")).to_be_visible()
    expect(combo(page)).to_have_text("LeftAlt + P")
    page.keyboard.press("F7")
    expect(combo(page)).to_have_text("F7")


def refused_key(first, code, text, expected):
    page = open_page(select="WEAPONS")
    expect(hint(page, text)).to_have_count(0)
    button(page, "Record keys").click()
    for key in [*first, code]:
        page.keyboard.down(key)
    expect(hint(page, text)).to_be_visible()
    expect(combo(page)).to_have_text(expected)


@check
def record_refuses_windows_keys():
    refused_key(["ControlLeft"], "MetaLeft", "Windows keys are not allowed", "LeftControl")


@check
def record_refuses_unknown_keys():
    refused_key(["ControlLeft"], "Pause", "not supported", "LeftControl")


@check
def record_refuses_a_fifth_key():
    refused_key(["ControlLeft", "ShiftLeft", "KeyA", "KeyB"], "KeyC", "4 keys", "LeftControl + LeftShift + A + B")


@check
def add_key_from_the_list():
    page = open_page(select="MASTER")
    choose(page, "Add key", "F5")
    expect(combo(page)).to_have_text("U + F5")
    choose(page, "Add key", "LeftControl")
    expect(combo(page)).to_have_text("LeftControl + U + F5")
    # Enter picks the highlighted option and does not save
    combobox(page, "Add key").fill("F9")
    combobox(page, "Add key").press("ArrowDown")
    combobox(page, "Add key").press("Enter")
    expect(combo(page)).to_have_text("LeftControl + U + F5 + F9")
    same(calls(page), [], "apply")
    saved_ops(page, {"op": "setSend", "id": "master", "send": {"keys": ["LeftControl", "U", "F5", "F9"]}})


def try_add(page, name):
    """a key that must not be added: field or option may be missing or disabled"""
    field = combobox(page, "Add key")
    if field.count() and field.is_enabled():
        field.fill(name)
        page.wait_for_timeout(100)
        option = page.get_by_role("option", name=name, exact=True)
        if option.count() and option.get_attribute("aria-disabled") != "true":
            option.click()
    page.wait_for_timeout(100)


@check
def add_key_neither_twice_nor_a_fifth():
    page = open_page(select="WEAPONS")
    try_add(page, "P")
    expect(combo(page)).to_have_text("LeftAlt + P")
    choose(page, "Add key", "F5")
    choose(page, "Add key", "F6")
    try_add(page, "F7")
    expect(combo(page)).to_have_text("LeftAlt + P + F5 + F6")


@check
def clear_keys():
    page = open_page(select="WEAPONS")
    button(page, "Clear keys").click()
    expect(combo(page)).to_have_text("None")
    choose(page, "Add key", "F5")
    saved_ops(page, {"op": "setSend", "id": "wpn", "send": {"keys": ["F5"]}})


@check
def switching_to_keys_without_stored_keys():
    page = open_page(select="LAMPS")
    radio(page, "Sends", "Keys").check()
    expect(combo(page)).to_have_text("None")
    record(page, "KeyL")
    saved_ops(page, {"op": "setSend", "id": "lights", "send": {"keys": ["L"]}})
    expect(radio(page, "Sends", "Keys")).to_be_checked()


@check
def switching_to_the_stored_keys_is_a_change():
    page = open_page(select="WIPE")
    radio(page, "Sends", "Keys").check()
    saved_ops(page, {"op": "setSend", "id": "both", "send": {"keys": ["K"]}})


# ---- form: game action ----

@check
def action_from_the_list():
    page = open_page(select="EJECT")
    radio(page, "Sends", "Game action").check()
    choose(page, "Game action", "v_lights_on")
    expect(combobox(page, "Game action")).to_have_value("v_lights_on")
    expect(hint(page, "not in the list")).to_have_count(0)
    saved_ops(page, {"op": "setSend", "id": "eject", "send": {"trigger": "v_lights_on"}})


@check
def action_unknown_name_is_a_hint_only():
    page = open_page(select="QUANTUM")
    type_action(page, "Game action", "v_my_own_action")
    expect(hint(page, "not in the list")).to_be_visible()
    saved_ops(page, {"op": "setSend", "id": "qdrive", "send": {"trigger": "v_my_own_action"}})


@check
def action_per_state_is_preselected():
    page = open_page(select="LAMPS")
    expect(per_state(page)).to_be_checked()
    expect(combobox(page, "Action for on")).to_have_value("v_lights_on")
    expect(combobox(page, "Action for off")).to_have_value("v_lights_off")
    expect(combobox(page, "Game action")).to_have_count(0)
    per_state(page).uncheck()
    expect(combobox(page, "Action for on")).to_have_count(0)
    expect(combobox(page, "Action for off")).to_have_count(0)
    type_action(page, "Game action", "v_lights")
    saved_ops(page, {"op": "setSend", "id": "lights", "send": {"trigger": "v_lights"}})


@check
def action_per_state_can_be_chosen():
    page = open_page(select="MASTER")
    expect(per_state(page)).to_have_count(0)  # only with the game action
    radio(page, "Sends", "Game action").check()
    expect(per_state(page)).not_to_be_checked()
    per_state(page).check()
    expect(combobox(page, "Game action")).to_have_count(0)
    choose(page, "Action for on", "v_lights_on")
    type_action(page, "Action for off", "v_lights_off")
    saved_ops(page, {"op": "setSend", "id": "master", "send": {"trigger": {"on": "v_lights_on", "off": "v_lights_off"}}})
    expect(per_state(page)).to_be_checked()


# ---- form: hints ----

@check
def hint_telemetry_once_the_send_setting_changed():
    text = "still shows the state"
    page = open_page(select="WEAPONS")
    label_field(page).fill("GUNS")
    expect(hint(page, text)).to_have_count(0)
    record(page, "F5")
    expect(hint(page, text)).to_be_visible()
    button(page, "Discard").click()
    expect(hint(page, text)).to_have_count(0)
    # no telemetry, no hint
    item(page, "MASTER").click()
    record(page, "F5")
    expect(combo(page)).to_have_text("F5")
    expect(hint(page, text)).to_have_count(0)


@check
def hint_holding_only_with_keys():
    page = open_page(select="EJECT")
    expect(hint(page, "Holding")).to_be_visible()
    radio(page, "Sends", "Game action").check()
    expect(hint(page, "Holding")).to_have_count(0)
    item(page, "GOLDEN").click()
    expect(label_field(page)).to_have_value("GOLDEN")
    expect(hint(page, "Holding")).to_have_count(0)


# ---- save and discard ----

@check
def save_and_discard_only_with_a_change():
    page = open_page(select="EJECT")
    both = [button(page, "Save"), button(page, "Discard")]
    for b in both:
        expect(b).to_be_disabled()
    label_field(page).fill("BAIL")
    for b in both:
        expect(b).to_be_enabled()
    label_field(page).fill("EJECT")  # back to the stored text: no change
    for b in both:
        expect(b).to_be_disabled()


@check
def discard_restores_the_stored_values():
    page = open_page(select="EJECT")
    label_field(page).fill("BAIL")
    radio(page, "Color", "Danger").check()
    record(page, "F5")
    button(page, "Discard").click()
    expect(label_field(page)).to_have_value("EJECT")
    expect(radio(page, "Color", "Warn")).to_be_checked()
    expect(combo(page)).to_have_text("LeftAlt + Y")
    expect(button(page, "Save")).to_be_disabled()
    expect(button(page, "Discard")).to_be_disabled()
    same(calls(page), [], "discard calls nothing")


@check
def save_sends_the_changes_in_order_and_reads_again():
    page = open_page(select="EJECT")
    # changed in another order than they are sent
    record(page, "F5")
    radio(page, "Color", "Danger").check()
    label_field(page).fill("BAIL")
    gets = page.evaluate("window.__gets")
    button(page, "Save").dblclick()
    message(page, "status", "Saved.")
    page.wait_for_timeout(150)
    same(calls(page), [{"revision": "r1", "ops": [
        {"op": "setLabel", "id": "eject", "label": "BAIL"},
        {"op": "setAccent", "id": "eject", "accent": "danger"},
        {"op": "setSend", "id": "eject", "send": {"keys": ["F5"]}}]}], "apply exactly once")
    assert page.evaluate("window.__gets") > gets, "state was not read again"
    expect(item(page, "BAIL")).to_have_attribute("aria-current", "true")
    expect(label_field(page)).to_have_value("BAIL")
    expect(button(page, "Save")).to_be_disabled()
    expect(button(page, "Undo")).to_be_enabled()


@check
def save_with_enter_in_the_label_field():
    page = open_page(select="EJECT")
    label_field(page).press("Enter")  # nothing changed, nothing to save
    label_field(page).fill("BAIL")
    label_field(page).press("Enter")
    message(page, "status", "Saved.")
    same(calls(page), [{"revision": "r1", "ops": [{"op": "setLabel", "id": "eject", "label": "BAIL"}]}], "apply")


@check
def save_message_survives_the_change_notification():
    page = open_page(select="EJECT")
    page.evaluate("window.__notify = true")
    label_field(page).fill("BAIL")
    save(page)
    page.wait_for_timeout(300)
    message(page, "status", "Saved.")
    expect(label_field(page)).to_have_value("BAIL")


@check
def save_errors_are_shown_and_the_input_stays():
    page = open_page(select="EJECT")
    page.evaluate("window.__fail.apply = { result: { ok: false, errors: ['Label is too long.', 'Second problem.'] } }")
    label_field(page).fill("BAIL")
    radio(page, "Color", "Danger").check()
    button(page, "Save").click()
    message(page, "alert", "Label is too long.", "Second problem.")
    expect(label_field(page)).to_have_value("BAIL")
    expect(radio(page, "Color", "Danger")).to_be_checked()
    expect(button(page, "Save")).to_be_enabled()
    expect(page.locator('[role="status"]').filter(has_text="Saved.")).to_have_count(0)


@check
def save_conflict_reads_again_and_keeps_the_input():
    page = open_page(select="EJECT")
    label_field(page).fill("BAIL")
    external(page, "find('master').label = 'MAIN POWER'", notify=False)
    button(page, "Save").click()
    message(page, "alert", "changed outside")
    expect(item(page, "MAIN POWER")).to_be_visible()
    expect(label_field(page)).to_have_value("BAIL")
    save(page)
    op = {"op": "setLabel", "id": "eject", "label": "BAIL"}
    same(calls(page), [{"revision": "r1", "ops": [op]}, {"revision": "r2", "ops": [op]}], "apply")


@check
def unsaved_input_survives_switching_widgets():
    page = open_page(select="EJECT")
    marked = page.get_by_role("button", name=re.compile("unsaved", re.I))
    expect(marked).to_have_count(0)
    label_field(page).fill("BAIL")
    radio(page, "Color", "Danger").check()
    record(page, "F5")
    item(page, "MASTER").click()
    expect(label_field(page)).to_have_value("MASTER")
    expect(marked).to_have_count(1)
    marked.click()
    expect(label_field(page)).to_have_value("BAIL")
    expect(radio(page, "Color", "Danger")).to_be_checked()
    expect(combo(page)).to_have_text("F5")
    button(page, "Discard").click()
    item(page, "MASTER").click()
    expect(marked).to_have_count(0)


@check
def unsaved_input_survives_saving_another_widget():
    page = open_page(select="EJECT")
    label_field(page).fill("BAIL")
    item(page, "MASTER").click()
    label_field(page).fill("MAIN POWER")
    save(page)
    item(page, "WEAPONS").click()
    page.get_by_role("button", name=re.compile(r"^(BAIL|EJECT)\b")).click()
    expect(label_field(page)).to_have_value("BAIL")


# ---- changes from outside ----

@check
def outside_change_updates_the_list_and_keeps_the_input():
    page = open_page(select="EJECT")
    same(page.evaluate("window.__listeners()"), 1, "listeners")
    label_field(page).fill("BAIL")
    external(page, "find('master').label = 'MAIN POWER'")
    expect(item(page, "MAIN POWER")).to_be_visible()
    expect(item(page, "MASTER")).to_have_count(0)
    expect(label_field(page)).to_have_value("BAIL")
    save(page)
    same([c["revision"] for c in calls(page)], ["r2"], "new revision")


@check
def outside_change_of_the_selected_widget():
    page = open_page(select="EJECT")
    external(page, "find('eject').label = 'LEAVE'")
    expect(label_field(page)).to_have_value("LEAVE")  # nothing typed: shows the stored value
    label_field(page).fill("BAIL")
    external(page, "find('eject').label = 'GO'")
    page.wait_for_timeout(100)
    expect(label_field(page)).to_have_value("BAIL")
    button(page, "Discard").click()
    expect(label_field(page)).to_have_value("GO")


@check
def outside_change_removes_the_selected_widget():
    page = open_page(select="SHOOT")
    label_field(page).fill("FIRE")
    external(page, "state.pages.pop()")
    expect(page.get_by_text(NOTHING)).to_be_visible()
    expect(label_field(page)).to_have_count(0)
    expect(page.locator('[aria-current="true"]')).to_have_count(0)


# ---- undo ----

@check
def undo_restores_and_reports():
    page = open_page(select="EJECT")
    label_field(page).fill("BAIL")
    save(page)
    button(page, "Undo").click()
    message(page, "status", "Undone.")
    same(calls(page, "undo"), [{"revision": "r2"}], "undo")
    expect(item(page, "EJECT")).to_be_visible()
    expect(label_field(page)).to_have_value("EJECT")
    expect(button(page, "Undo")).to_be_disabled()


@check
def undo_errors_are_shown():
    page = open_page({**STATE, "canUndo": True}, fail={"undo": {"result": {"ok": False, "errors": ["Nothing to undo."]}}})
    button(page, "Undo").click()
    message(page, "alert", "Nothing to undo.")


# ---- delete ----

def delete_dialog(page, label):
    item(page, label).click()
    button(page, "Delete…").click()
    expect(dialog(page)).to_be_visible()
    return dialog(page).text_content()


def contains(text, *parts):
    for part in parts:
        assert part.lower() in text.lower(), f"{part!r} missing in dialog: {text!r}"


@check
def delete_cancel_calls_nothing():
    page = open_page()
    text = delete_dialog(page, "GOLDEN")
    contains(text, "GOLDEN")
    button(dialog(page), "Cancel").click()
    expect(dialog(page)).to_have_count(0)
    same(calls(page), [], "cancel")
    expect(label_field(page)).to_have_value("GOLDEN")


@check
def delete_removes_the_widget():
    page = open_page()
    delete_dialog(page, "GOLDEN")
    button(dialog(page), "Delete").click()
    message(page, "status", "Deleted.")
    same(calls(page), [{"revision": "r1", "ops": [{"op": "deleteWidget", "id": "gold"}]}], "apply")
    expect(dialog(page)).to_have_count(0)
    expect(item(page, "GOLDEN")).to_have_count(0)
    expect(page.get_by_text(NOTHING)).to_be_visible()


@check
def delete_names_dependent_toggles_actions_and_rows():
    page = open_page()
    contains(delete_dialog(page, "MASTER"), "MASTER", "WEAPONS", "THRUSTER", "v_flightready", "move up")


@check
def delete_without_consequences_names_none():
    page = open_page()
    text = delete_dialog(page, "GOLDEN").lower()
    for part in ["move up", "v_flightready", "untitled", "ship page"]:
        assert part not in text, f"{part!r} in dialog: {text!r}"


@check
def delete_names_the_removed_panel():
    page = open_page()
    text = delete_dialog(page, "QUANTUM")
    contains(text, "panel", "JUMPING")
    assert "STATUS PAGE" not in text, f"the page stays: {text!r}"


@check
def delete_names_the_removed_page():
    page = open_page()
    contains(delete_dialog(page, "SHOOT"), "panel", "BEAMS", "page", "MINING OPS")


@check
def delete_of_the_last_widget_is_disabled():
    page = open_page({**STATE, "pages": SINGLE_VIEW}, select="LAST")
    expect(button(page, "Delete…")).to_be_disabled()


@check
def delete_errors_are_shown():
    page = open_page(fail={"apply": {"result": {"ok": False, "errors": ["Cannot delete this."]}}})
    delete_dialog(page, "GOLDEN")
    button(dialog(page), "Delete").click()
    message(page, "alert", "Cannot delete this.")
    expect(page.locator('[role="status"]').filter(has_text="Deleted.")).to_have_count(0)


# ---- reset ----

@check
def reset_cancel_calls_nothing():
    page = open_page()
    button(page, "Reset to default…").click()
    contains(dialog(page).text_content(), "backup")
    button(dialog(page), "Cancel").click()
    expect(dialog(page)).to_have_count(0)
    same(calls(page), [], "cancel")


@check
def reset_names_the_backup():
    page = open_page()
    button(page, "Reset to default…").click()
    button(dialog(page), "Reset").click()
    message(page, "status", BACKUP)
    same(page.evaluate("window.__calls"), [{"method": "reset", "input": {"revision": "r1"}}], "reset")
    expect(dialog(page)).to_have_count(0)


@check
def reset_errors_are_shown():
    page = open_page(fail={"reset": {"result": {"ok": False, "errors": ["Backup failed."]}}})
    button(page, "Reset to default…").click()
    button(dialog(page), "Reset").click()
    message(page, "alert", "Backup failed.")


# ---- broken config ----

@check
def broken_config_shows_the_errors_until_it_is_fixed():
    page = open_page(BROKEN)
    message(page, "alert", PATH, "Broken in line 3.", "Second problem.")
    for gone in [item(page, "MASTER"), label_field(page), button(page, "Save")]:
        expect(gone).to_have_count(0)
    external(page, "Object.assign(state, { ok: true, errors: [], pages: repaired })")
    expect(item(page, "MASTER")).to_be_visible()
    expect(page.locator('[role="alert"]').filter(has_text="Broken in line 3.")).to_have_count(0)


@check
def broken_config_can_be_reset():
    page = open_page(BROKEN)
    button(page, "Reset to default…").click()
    button(dialog(page), "Reset").click()
    message(page, "status", BACKUP)
    same(calls(page, "reset"), [{"revision": "r1"}], "reset")
    expect(item(page, "MASTER")).to_be_visible()


@check
def broken_config_without_reset():
    page = open_page({**BROKEN, "canReset": False})
    message(page, "alert", "Broken in line 3.")
    expect(button(page, "Reset to default…")).to_be_disabled()


# ---- exceptions of the bridge ----

@check
def exception_in_get():
    page = open_page(fail={"get": {"error": "boom get"}})
    message(page, "alert", "boom get")


@check
def exception_in_apply():
    page = open_page(fail={"apply": {"error": "boom apply"}}, select="EJECT")
    label_field(page).fill("BAIL")
    button(page, "Save").click()
    message(page, "alert", "boom apply")
    expect(label_field(page)).to_have_value("BAIL")


@check
def exception_in_undo():
    page = open_page({**STATE, "canUndo": True}, fail={"undo": {"error": "boom undo"}})
    button(page, "Undo").click()
    message(page, "alert", "boom undo")


@check
def exception_in_reset():
    page = open_page(fail={"reset": {"error": "boom reset"}})
    button(page, "Reset to default…").click()
    button(dialog(page), "Reset").click()
    message(page, "alert", "boom reset")


@check
def exception_in_delete():
    page = open_page(fail={"apply": {"error": "boom delete"}})
    delete_dialog(page, "GOLDEN")
    button(dialog(page), "Delete").click()
    message(page, "alert", "boom delete")


# ---- layout ----

@check
def layout_fits_the_window():
    def fits(what):
        width = page.evaluate("document.documentElement.scrollWidth")
        assert width <= 1100, f"scrolls sideways ({what}): {width}px"

    page = open_page({**STATE, "isDev": True}, select="WEAPONS")
    fits("keys")
    # everything open: custom color, action per state, telemetry hint, unknown names
    radio(page, "Color", "Custom").check()
    color_code(page).fill("#12ab34")
    radio(page, "Sends", "Game action").check()
    per_state(page).check()
    type_action(page, "Action for on", "v_my_own_action_on")
    type_action(page, "Action for off", "v_my_own_action_off")
    fits("all fields")
    button(page, "Save").scroll_into_view_if_needed()
    box = button(page, "Save").bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= 1100 and box["y"] >= 0 and box["y"] + box["height"] <= 800, box
    save(page)  # a covered button cannot be clicked
    item(page, LONG).click()
    fits("long label")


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
print("EDITOR TEST OK")
