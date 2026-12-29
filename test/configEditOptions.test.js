// Unit tests: node --test test/configEditOptions.test.js
// Further fields of a widget in the editor: setOptions, removeKeys, the live state of a new toggle (docs/adr/0025).
// Label, color and keys: test/configEdit.test.js, creating: test/configEditAdd.test.js
const { test } = require("node:test");
const assert = require("assert");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");
const mod = () => require("../configEdit");

const PATH = "vehicle.state.health";
const BOOL = "vehicle.state.power.weapons";
const GEAR = "vehicle.state.flight.state.gear";
const DECOY = "weapons.countermeasures.decoy.amount";
const NOISE = "weapons.countermeasures.noise.amount";

const button = (id, over = {}) => ({ type: "button", id, label: id, keys: ["N"], ...over });
const toggle = (id, over = {}) => ({ type: "toggle", id, label: id, keys: ["P"], ...over });

const makeConfig = () => ({
  comment: "unknown field",
  telemetry: { enabled: true },
  pages: [
    { id: "one", title: "ONE", panels: [
      { id: "wide", title: "WIDE", columns: 8, widgets: [
        button("btn", { note: { by: "me" } }),
        button("full", { hold: { keys: ["U"], holdMs: 900, label: "MAX" }, count: DECOY, action: "v_x", onFoot: true, span: 2, spaceBefore: true }),
        button("only", { keys: undefined, trigger: "v_only", actionOnly: true }),
        button("both", { trigger: "v_both", hold: { label: "MAX" }, action: "v_y" }),
      ] },
      { id: "std", widgets: [
        toggle("free"),
        toggle("master"),
        toggle("slave", { requires: "master" }),
        toggle("halves", { segments: ["SCM", "NAV"], readyWhen: "vehicle.state.master_mode.spooled", initial: true, global: true }),
        toggle("both2", { trigger: { on: "v_on", off: "v_off" }, telemetry: BOOL }),
        toggle("only2", { keys: undefined, trigger: "v_only", actionOnly: true, telemetry: BOOL }),
        toggle("ind", { keys: undefined, telemetry: BOOL }),
      ] },
      { id: "rows", rows: 2, widgets: [button("rowBtn"), toggle("rowTgl")] },
      { id: "two", columns: 2, widgets: [button("narrow")] },
    ] },
    { id: "ops", title: "OPS", panels: [{ id: "rest", widgets: [
      { type: "cycle", id: "cyc", label: "CAM", keys: ["F4"], states: ["A", "B", "C"], initial: 2 },
      { type: "cycle", id: "cycTrig", label: "CAM2", keys: ["F4"], trigger: "v_cam", states: ["A", "B"] },
      { type: "boost", id: "boost", label: "BOOST", keys: ["LeftShift"] },
      { type: "gauge", id: "gauge", label: "H2", value: PATH },
      { type: "shield", id: "shield", label: "SHLD" },
      { type: "quantum", id: "quantum", label: "QT", trigger: "v_qt" },
    ] }] },
  ],
  effects: { v_first: { master: true } },
});

const COMMON = {
  button: ["hold", "count", "action", "onFoot", "span", "spaceBefore"],
  toggle: ["telemetry", "requires", "initial", "segments", "readyWhen", "action", "global", "onFoot", "span", "spaceBefore"],
  indicator: ["telemetry", "requires", "initial", "segments", "readyWhen", "span", "spaceBefore"],
};
/** Fields by widget id, in the order of the spec. */
const FIELDS = {
  btn: COMMON.button, only: COMMON.button, both: COMMON.button, narrow: COMMON.button,
  free: COMMON.toggle, both2: COMMON.toggle, only2: COMMON.toggle, ind: COMMON.indicator,
  rowBtn: COMMON.button.filter((f) => f !== "span"), rowTgl: COMMON.toggle.filter((f) => f !== "span"),
  cyc: ["states", "initial", "action", "global", "onFoot", "spaceBefore"],
  boost: ["onFoot", "spaceBefore"],
  gauge: ["value", "warn", "critical", "span", "spaceBefore"],
  shield: ["span", "spaceBefore"],
  quantum: ["onFoot", "span", "spaceBefore"],
};
/** A valid value per field, for widgets that have it. */
const GOOD = {
  hold: {}, count: DECOY, action: "v_x", onFoot: true, span: 2, spaceBefore: true, telemetry: BOOL, requires: "master",
  initial: true, segments: ["A", "B"], readyWhen: PATH, global: true, states: ["A", "B"], value: PATH, warn: 0.5, critical: 0.05,
};
const NAMES = Object.keys(GOOD);

const allWidgets = (config) => config.pages.flatMap((p) => p.panels).flatMap((p) => p.widgets);
const find = (config, id) => allWidgets(config).find((w) => w.id === id);
const clean = (config) => JSON.parse(JSON.stringify(config)); // drops the undefined keys above
const assertValid = (config) => assert.deepStrictEqual(validateConfig(config, Key).errors, []);
const set = (id, options) => ({ op: "setOptions", id, options });
const removeKeys = (id) => ({ op: "removeKeys", id });
const without = (object, ...keys) => Object.fromEntries(Object.entries(object).filter(([k]) => !keys.includes(k)));

/** Applies ops that must succeed; checks that config and ops stay untouched and the result is valid. */
function run(...ops) {
  const config = clean(makeConfig());
  assertValid(config);
  const before = JSON.stringify([config, ops]);
  const result = mod().applyEdits(config, ops);
  assert.strictEqual(result.ok, true, `${JSON.stringify(ops)}: ${JSON.stringify(result)}`);
  assert.strictEqual(JSON.stringify([config, ops]), before, "input unchanged");
  assertValid(result.config);
  return result.config;
}

/** The widget after setOptions; nothing else in the config may change. */
function after(id, ...changes) {
  const config = run(...changes.map((options) => set(id, options)));
  const expected = clean(makeConfig());
  for (const panel of expected.pages.flatMap((p) => p.panels)) {
    panel.widgets = panel.widgets.map((w) => (w.id === id ? find(config, id) : w));
  }
  assert.deepStrictEqual(config, expected, "everything else stays");
  return find(config, id);
}
const original = (id) => find(clean(makeConfig()), id);
/** setOptions changes exactly these fields of the widget; undefined = removed. */
function changes(id, options, fields) {
  const removed = Object.keys(fields).filter((k) => fields[k] === undefined);
  assert.deepStrictEqual(after(id, options), without({ ...original(id), ...fields }, ...removed), `${id} ${JSON.stringify(options)}`);
}

/** Checks that `good` succeeds, so that the rejections below are not caused by an unknown op. */
function rejected(good, bad) {
  run(good);
  for (const op of bad) {
    const config = clean(makeConfig());
    const what = `must be rejected: ${JSON.stringify(op)}`;
    const result = mod().applyEdits(config, [op]);
    assert.strictEqual(result.ok, false, what);
    assert.ok(Array.isArray(result.errors) && result.errors.length > 0 && result.errors.every((e) => typeof e === "string" && e), what);
    assert.ok(!("config" in result), what);
    assert.deepStrictEqual(config, clean(makeConfig()), `input config unchanged: ${what}`);
  }
}
const rejectedValues = (id, name, bad, good = GOOD[name]) =>
  rejected(set(id, { [name]: good }), bad.map((value) => set(id, { [name]: value })));

const LONG_PATH = `vehicle.${"x".repeat(192)}`; // 200 characters
const BAD_PATHS = [`${LONG_PATH}x`, "", " ", "vehicle state", "vehicle..health", ".health", "vehicle.state.", `${PATH}\n`, 1, true, {}];
const BAD_TEXTS = ["", "   ", "A\nB", "A\tB", "A\0B", "A\x1bB", "A\x7fB", "x".repeat(21), 1, true, ["X"], {}];

// ---- optionFields, editorView ----

test("optionFields: per widget type, in fixed order, no span in panels with rows", () => {
  const panels = clean(makeConfig()).pages.flatMap((p) => p.panels);
  for (const [id, fields] of Object.entries(FIELDS)) {
    const panel = panels.find((p) => p.widgets.some((w) => w.id === id));
    assert.deepStrictEqual(mod().optionFields(original(id), panel), fields, id);
  }
  for (const id of ["ind", "gauge", "shield", "quantum"]) {
    assert.deepStrictEqual(mod().optionFields(original(id), { rows: 3 }), FIELDS[id].filter((f) => f !== "span"), id);
  }
});

test("optionFields: unknown types have none, also prototype members", () => {
  for (const type of ["slider", "", "constructor", "__proto__", "toString", 1, undefined]) {
    assert.deepStrictEqual(mod().optionFields({ type }, { columns: 3 }), [], String(type));
  }
});

test("optionFields: changing the result does not change the next one", () => {
  mod().optionFields(original("btn"), {}).push("id");
  assert.deepStrictEqual(mod().optionFields(original("btn"), {}), COMMON.button);
});

test("editorView: options has every field of the widget, null where the config has nothing", () => {
  const view = mod().editorView(clean(makeConfig())).flatMap((p) => p.panels).flatMap((p) => p.widgets);
  const optionsOf = (id) => view.find((w) => w.id === id).options;
  for (const [id, fields] of Object.entries(FIELDS)) {
    const widget = original(id);
    assert.deepStrictEqual(optionsOf(id), Object.fromEntries(fields.map((f) => [f, widget[f] ?? null])), id);
  }
  assert.deepStrictEqual(optionsOf("full"), { hold: { keys: ["U"], holdMs: 900, label: "MAX" }, count: DECOY, action: "v_x", onFoot: true, span: 2, spaceBefore: true });
});

test("editorView: false and 0 in the config are not null", () => {
  const config = clean(makeConfig());
  Object.assign(find(config, "free"), { initial: false, global: false });
  find(config, "cyc").initial = 0;
  find(config, "gauge").critical = 0;
  const view = mod().editorView(config).flatMap((p) => p.panels).flatMap((p) => p.widgets);
  const optionsOf = (id) => view.find((w) => w.id === id).options;
  assert.deepStrictEqual([optionsOf("free").initial, optionsOf("free").global, optionsOf("cyc").initial, optionsOf("gauge").critical], [false, false, 0, 0]);
});

test("editorView: options share no objects with the config", () => {
  const config = clean(makeConfig());
  const view = mod().editorView(config).flatMap((p) => p.panels).flatMap((p) => p.widgets);
  view.find((w) => w.id === "full").options.hold.keys.push("X");
  view.find((w) => w.id === "cyc").options.states.push("X");
  view.find((w) => w.id === "halves").options.segments.push("X");
  assert.deepStrictEqual(config, clean(makeConfig()));
});

// ---- setOptions: frame ----

test("setOptions: has exactly op, id and options", () => {
  const good = set("btn", { onFoot: true });
  rejected(good, [
    without(good, "id"), without(good, "options"), { ...good, extra: 1 }, { ...good, onFoot: true },
    ...["nope", "", "one", "wide", "__proto__", "constructor", null, 0, ["btn"], {}].map((id) => ({ ...good, id })),
    ...[null, undefined, {}, [], [["onFoot", true]], "onFoot", 1, true].map((options) => ({ ...good, options })),
  ]);
});

test("setOptions: only fields of the widget, all others are rejected", () => {
  for (const [id, fields] of Object.entries(FIELDS)) {
    const foreign = NAMES.filter((name) => !fields.includes(name));
    rejected(set(id, { spaceBefore: true }), [
      ...foreign.flatMap((name) => [set(id, { [name]: GOOD[name] }), set(id, { [name]: null }), set(id, { spaceBefore: true, [name]: GOOD[name] })]),
      ...["id", "type", "label", "accent", "keys", "trigger", "actionOnly", "constructor", "toString", "note"].map((name) => set(id, { [name]: "X" })),
      set(id, JSON.parse('{"spaceBefore":true,"__proto__":null}')),
    ]);
  }
});

test("setOptions: null removes the field, unknown fields stay", () => {
  changes("full", { hold: null, count: null, action: null, onFoot: null, span: null, spaceBefore: null },
    { hold: undefined, count: undefined, action: undefined, onFoot: undefined, span: undefined, spaceBefore: undefined });
  changes("slave", { requires: null }, { requires: undefined });
  changes("both2", { telemetry: null }, { telemetry: undefined });
  changes("only2", { telemetry: null }, { telemetry: undefined });
  changes("btn", { hold: null, onFoot: true }, { onFoot: true });
});

test("setOptions: states, value and the telemetry of an indicator cannot be removed", () => {
  rejectedValues("cyc", "states", [null]);
  rejectedValues("gauge", "value", [null]);
  rejectedValues("ind", "telemetry", [null]);
});

test("setOptions: one invalid field or op rejects everything", () => {
  const good = set("btn", { onFoot: true, span: 2 });
  rejected(good, [set("btn", { onFoot: true, span: 99 }), set("btn", { span: 99, onFoot: true })]);
  for (const ops of [[good, set("btn", { span: 99 })], [set("nope", { span: 2 }), good]]) {
    const config = clean(makeConfig());
    assert.strictEqual(mod().applyEdits(config, ops).ok, false);
    assert.deepStrictEqual(config, clean(makeConfig()));
  }
});

test("setOptions: never throws and never writes an invalid config, whatever the value", () => {
  run(set("btn", { onFoot: true }));
  const values = [undefined, NaN, Infinity, -1, 0, 1, 7, 0.5, "", "x", "__proto__", true, false, [], [null], [[]], {}, { path: null }, { path: BOOL, on: {} },
    { keys: null }, { length: 2 }, Object.create(null), () => 1, Symbol("s"), 10n];
  for (const [id, fields] of Object.entries(FIELDS)) {
    for (const name of fields) {
      for (const value of values) {
        const result = mod().applyEdits(clean(makeConfig()), [set(id, { [name]: value })]);
        if (result.ok) assertValid(result.config);
        else assert.ok(result.errors.length > 0, `${id} ${name} ${String(value?.toString?.())}`);
      }
    }
  }
});

// ---- setOptions: button ----

test("hold: replaces the old one, every part is optional", () => {
  for (const hold of [{}, { keys: ["LeftAlt", "F5"] }, { holdMs: 100 }, { holdMs: 5000 }, { label: "x" }, { keys: ["U"], holdMs: 800, label: "x".repeat(20) }]) {
    changes("full", { hold }, { hold });
    changes("btn", { hold }, { hold });
  }
  changes("btn", { hold: { label: "  TO MAX " } }, { hold: { label: "TO MAX" } });
});

test("hold: invalid parts are rejected", () => {
  rejectedValues("btn", "hold", [
    [], "MAX", true, 1, { extra: 1 }, { label: "X", accent: "warn" },
    ...[[], ["LeftCtrl"], ["n"], ["N", "N"], ["LeftSuper"], ["N", "U", "P", "K", "L"], "N", null, {}].map((keys) => ({ keys })),
    ...[99, 5001, 0, -1, 800.5, "800", NaN, null, [800]].map((holdMs) => ({ holdMs })),
    ...[...BAD_TEXTS, null].map((label) => ({ label })),
  ]);
});

test("hold: needs a button with keys of its own", () => {
  rejected(set("btn", { hold: { keys: ["U"] } }), [set("only", { hold: {} }), set("only", { hold: { keys: ["U"] } })]);
});

test("count: one path or a list of up to 4 different ones", () => {
  const four = [DECOY, NOISE, "a.b", "a.c"];
  for (const count of [DECOY, [DECOY, NOISE], four, LONG_PATH]) changes("btn", { count }, { count });
  rejectedValues("btn", "count", [...BAD_PATHS, [], [DECOY, DECOY], [...four, "a.d"], ...BAD_PATHS.map((p) => [DECOY, p])]);
});

// ---- setOptions: toggle ----

test("telemetry: a path or a path with the values that count as on", () => {
  const twenty = Array.from({ length: 20 }, (_, i) => `V${i}`);
  for (const telemetry of [BOOL, LONG_PATH, ...["A", 1, 0, true, false, ["A"], ["A", 2, true], twenty].map((on) => ({ path: GEAR, on }))]) {
    for (const id of ["free", "ind"]) changes(id, { telemetry }, { telemetry });
  }
  rejectedValues("free", "telemetry", [
    ...BAD_PATHS, [BOOL], { path: GEAR }, { on: "A" }, { path: GEAR, on: "A", extra: 1 },
    ...BAD_PATHS.map((path) => ({ path, on: "A" })),
    ...[null, [], {}, [null], [["A"]], ["A", {}], [...twenty, "V20"]].map((on) => ({ path: GEAR, on })),
  ]);
});

test("requires: another toggle that has no master itself", () => {
  for (const requires of ["master", "ind", "halves", "rowTgl"]) changes("free", { requires }, { requires });
  changes("ind", { requires: "master" }, { requires: "master" });
  changes("slave", { requires: "free" }, { requires: "free" });
  rejectedValues("free", "requires", ["free", "slave", "btn", "cyc", "nope", "", "one", "std", "__proto__", "constructor", 1, true, ["master"], {}]);
});

test("requires: a toggle others depend on cannot get a master", () => {
  rejected(set("free", { requires: "halves" }), [set("master", { requires: "halves" }), set("master", { requires: "free" })]);
  // possible once nothing depends on it any more
  assert.strictEqual(find(run(set("slave", { requires: null }), set("master", { requires: "free" })), "master").requires, "free");
});

test("segments: two different texts of 1 to 20 characters, stored trimmed", () => {
  changes("free", { segments: [" SCM ", "NAV"] }, { segments: ["SCM", "NAV"] });
  changes("free", { segments: ["x".repeat(20), ` ${"y".repeat(20)} `] }, { segments: ["x".repeat(20), "y".repeat(20)] });
  rejectedValues("free", "segments", [
    [], ["A"], ["A", "B", "C"], ["A", "A"], ["A", " A "], "AB", { 0: "A", 1: "B", length: 2 }, {}, true,
    ...[...BAD_TEXTS, null].flatMap((text) => [["A", text], [text, "A"]]),
  ]);
});

test("segments: null also removes readyWhen, new texts keep it", () => {
  changes("halves", { segments: null }, { segments: undefined, readyWhen: undefined });
  changes("halves", { segments: ["A", "B"] }, { segments: ["A", "B"] });
});

test("readyWhen: a path, only with segments after the change", () => {
  changes("halves", { readyWhen: PATH }, { readyWhen: PATH });
  changes("halves", { readyWhen: null }, { readyWhen: undefined });
  for (const options of [{ segments: ["A", "B"], readyWhen: PATH }, { readyWhen: PATH, segments: ["A", "B"] }]) changes("free", options, options);
  rejectedValues("halves", "readyWhen", [...BAD_PATHS, [PATH]]);
  rejected(set("halves", { readyWhen: PATH }), [
    set("free", { readyWhen: PATH }), set("halves", { segments: null, readyWhen: PATH }), set("halves", { readyWhen: PATH, segments: null }),
  ]);
});

test("initial of a toggle: true is stored, false removes the field", () => {
  changes("free", { initial: true }, { initial: true });
  changes("halves", { initial: false }, { initial: undefined });
  rejectedValues("free", "initial", [0, 1, "true", [], {}]);
});

// ---- setOptions: cycle ----

test("states: 2 to 6 different texts, stored trimmed", () => {
  changes("cycTrig", { states: [" 1ST ", "3RD"] }, { states: ["1ST", "3RD"] });
  changes("cyc", { states: ["1", "2", "3", "4", "5", "6"] }, { states: ["1", "2", "3", "4", "5", "6"] });
  rejectedValues("cyc", "states", [
    [], ["A"], ["1", "2", "3", "4", "5", "6", "7"], ["A", " A "], "AB", {}, ...[...BAD_TEXTS, null].map((text) => ["A", text]),
  ]);
});

test("states: a stored initial that no longer fits is removed", () => {
  changes("cyc", { states: ["X", "Y"] }, { states: ["X", "Y"], initial: undefined });
  changes("cyc", { states: ["X", "Y", "Z"] }, { states: ["X", "Y", "Z"] });
});

test("initial of a cycle: an index of the new states, 0 removes the field", () => {
  changes("cyc", { initial: 1 }, { initial: 1 });
  changes("cyc", { initial: 0 }, { initial: undefined });
  for (const options of [{ states: ["1", "2", "3", "4"], initial: 3 }, { initial: 3, states: ["1", "2", "3", "4"] }]) changes("cyc", options, options);
  rejectedValues("cyc", "initial", [3, -1, 0.5, "1", true, NaN, [], {}], 1);
  rejected(set("cyc", { states: ["X", "Y"], initial: 1 }), [set("cyc", { states: ["X", "Y"], initial: 2 }), set("cyc", { initial: 2, states: ["X", "Y"] })]);
});

// ---- setOptions: shared fields ----

test("action: a name of letters, digits and _, at most 100 characters", () => {
  const max = "v".repeat(100);
  for (const id of ["btn", "free", "cyc"]) changes(id, { action: max }, { action: max });
  rejectedValues("btn", "action", [`${max}v`, "", "v on", "v-on", "v_on\n", " v_on", 1, true, ["v_on"], { on: "v_on", off: "v_off" }]);
});

test("global, onFoot, spaceBefore: true is stored, false removes the field", () => {
  for (const [name, ids] of [["global", ["free", "cyc"]], ["onFoot", ["btn", "free", "cyc", "boost", "quantum"]],
    ["spaceBefore", ["btn", "free", "ind", "cyc", "boost", "gauge", "shield", "quantum", "rowBtn"]]]) {
    for (const id of ids) {
      changes(id, { [name]: true }, { [name]: true });
      assert.deepStrictEqual(after(id, { [name]: true }, { [name]: false }), original(id), `${id} ${name}`);
    }
    rejectedValues(ids[0], name, [0, 1, "true", "", [], {}]);
  }
});

test("span: up to the columns of the panel, 6 at most, 1 removes the field", () => {
  for (const [id, max] of [["btn", 6], ["free", 3], ["narrow", 2], ["gauge", 3]]) {
    changes(id, { span: max }, { span: max });
    rejectedValues(id, "span", [max + 1, 0, -1, 1.5, "2", true, NaN, [2], {}]);
  }
  changes("full", { span: 1 }, { span: undefined });
});

// ---- setOptions: gauge ----

test("value: a telemetry path of at most 200 characters", () => {
  changes("gauge", { value: LONG_PATH }, { value: LONG_PATH });
  rejectedValues("gauge", "value", [...BAD_PATHS, [PATH]]);
});

test("warn, critical: numbers from 0 to 1", () => {
  for (const options of [{ warn: 1 }, { warn: 0, critical: 0 }, { warn: 1, critical: 1 }, { critical: 0 }, { warn: 0.1 }, { critical: 0.2 }]) changes("gauge", options, options);
  for (const name of ["warn", "critical"]) rejectedValues("gauge", name, [-0.01, 1.01, 50, "0.5", true, NaN, Infinity, [], {}]);
});

test("warn, critical: critical <= warn after the whole change, missing ones count as 0.2 and 0.1", () => {
  for (const options of [{ warn: 0.05, critical: 0.01 }, { critical: 0.8, warn: 0.9 }]) changes("gauge", options, options);
  rejected(set("gauge", { warn: 0.5, critical: 0.4 }), [
    set("gauge", { warn: 0.05 }), set("gauge", { critical: 0.3 }), set("gauge", { warn: 0.4, critical: 0.5 }), set("gauge", { warn: 0.05, critical: null }),
  ]);
  const stored = set("gauge", { warn: 0.6, critical: 0.5 });
  assert.strictEqual(find(run(stored, set("gauge", { warn: null, critical: null })), "gauge").warn, undefined);
  for (const options of [{ warn: null }, { warn: 0.4 }, { critical: 0.7 }]) {
    assert.strictEqual(mod().applyEdits(clean(makeConfig()), [stored, set("gauge", options)]).ok, false, JSON.stringify(options));
  }
});

// ---- removeKeys ----

test("removeKeys: only the game action is left, without keys and hold", () => {
  for (const id of ["both", "both2"]) {
    const config = run(removeKeys(id));
    assert.deepStrictEqual(find(config, id), { ...without(original(id), "keys", "hold"), actionOnly: true }, id);
    assert.deepStrictEqual(allWidgets(config).filter((w) => w.id !== id), allWidgets(clean(makeConfig())).filter((w) => w.id !== id));
  }
});

test("removeKeys: only on buttons and toggles that have both", () => {
  const good = removeKeys("both");
  rejected(good, [
    ...["btn", "only", "free", "only2", "ind", "cyc", "cycTrig", "boost", "gauge", "shield", "quantum", "nope", "wide", "__proto__", null, undefined, 1, {}].map(removeKeys),
    { op: "removeKeys" }, { ...good, keys: [] }, { ...good, extra: 1 },
  ]);
});

test("removeKeys: afterwards a hold is no longer possible", () => {
  run(removeKeys("both"));
  assert.strictEqual(mod().applyEdits(clean(makeConfig()), [removeKeys("both"), set("both", { hold: {} })]).ok, false);
});

// ---- addWidget: live state of a toggle ----

const add = (widget) => ({ op: "addWidget", to: { panel: "wide", index: 0 }, widget });
const LIVE = { type: "toggle", label: "X", options: { telemetry: BOOL } };
function added(widget) {
  const { id, ...rest } = run(add(widget)).pages[0].panels[0].widgets[0];
  return rest;
}

test("addWidget: a toggle with a live state and something to send", () => {
  const telemetry = { path: GEAR, on: ["A", "B"] };
  assert.deepStrictEqual(added({ ...LIVE, send: { keys: ["N"] } }), { type: "toggle", label: "X", keys: ["N"], telemetry: BOOL });
  assert.deepStrictEqual(added({ ...LIVE, send: { trigger: "v_on" }, options: { telemetry } }), { type: "toggle", label: "X", trigger: "v_on", actionOnly: true, telemetry });
});

test("addWidget: a toggle with only a live state is an indicator", () => {
  assert.deepStrictEqual(added(LIVE), { type: "toggle", label: "X", telemetry: BOOL });
  const config = run(add(LIVE));
  const shown = mod().editorView(config)[0].panels[0].widgets[0];
  assert.deepStrictEqual(shown.options, { ...Object.fromEntries(COMMON.indicator.map((f) => [f, null])), telemetry: BOOL });
});

test("addWidget: a toggle needs a live state or something to send, options is exactly telemetry", () => {
  const send = { keys: ["N"] };
  rejected(add(LIVE), [
    { type: "toggle", label: "X" }, { ...LIVE, send: null }, { ...LIVE, send: {} },
    ...[{}, [], null, "x", { telemetry: null }, { telemetry: "" }, { telemetry: { path: GEAR } }, { telemetry: BOOL, initial: true }, { initial: true }]
      .flatMap((options) => [{ ...LIVE, options }, { ...LIVE, options, send }]),
  ].map(add));
});

test("addWidget: a live state only on toggles", () => {
  const send = { keys: ["N"] };
  rejected(add(LIVE), [
    { ...LIVE, type: "button", send }, { ...LIVE, type: "boost", send }, { ...LIVE, type: "shield" }, { ...LIVE, type: "quantum", send: { trigger: "v_on" } },
    { type: "cycle", label: "X", send, options: { states: ["A", "B"], telemetry: BOOL } }, { type: "gauge", label: "X", options: { value: PATH, telemetry: BOOL } },
  ].map(add));
});
