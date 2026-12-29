// Unit tests: node --test test/configEditAdd.test.js
// Creating widgets, panels and pages in the editor (docs/adr/0025, 0026).
// Moving: test/configEditStructure.test.js, fields of a widget: test/configEdit.test.js
const { test } = require("node:test");
const assert = require("assert");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");
const mod = () => require("../configEdit");

const button = (id, over = {}) => ({ type: "button", id, label: id, keys: ["N"], ...over });
const toggle = (id, over = {}) => ({ type: "toggle", id, label: id, keys: ["P"], ...over });

const makeConfig = () => ({
  comment: "unknown field",
  telemetry: { enabled: true },
  pages: [
    { id: "ship", title: "SHIP", panels: [
      { id: "power", title: "POWER", rows: 2, note: { by: "me" }, widgets: [toggle("master"), toggle("wpn", { requires: "master" })] },
      { id: "doors", title: "DOORS", stack: true, columns: 2, widgets: [button("ramp", { span: 2 })] },
      { id: "misc", columns: 4, weight: 1.5, widgets: [button("map"), button("chat")] },
    ] },
    { id: "ops", title: "OPS", panels: [{ id: "beam", widgets: [button("laser", { note: [1] })] }] },
  ],
  effects: { v_first: { master: true, wpn: false } },
  autoPage: { MINING: "ops" },
});

const NEW = { title: "NEW", columns: 2 };
const KEYS = { keys: ["LeftAlt", "F5"] };
const PATH = "vehicle.state.health";
/** One valid widget per type, as the editor sends it. */
const VALID = {
  button: { type: "button", label: "X", send: KEYS },
  toggle: { type: "toggle", label: "X", send: KEYS },
  cycle: { type: "cycle", label: "X", send: KEYS, options: { states: ["A", "B"] } },
  boost: { type: "boost", label: "X", send: KEYS },
  gauge: { type: "gauge", label: "X", options: { value: PATH } },
  shield: { type: "shield", label: "X" },
  quantum: { type: "quantum", label: "X", send: { trigger: "v_quantum" } },
};
const add = (widget, to = { panel: "misc", index: 2 }) => ({ op: "addWidget", to, widget });
const without = (object, key) => Object.fromEntries(Object.entries(object).filter(([k]) => k !== key));

const allWidgets = (config) => config.pages.flatMap((p) => p.panels).flatMap((p) => p.widgets);
const assertValid = (config) => assert.deepStrictEqual(validateConfig(config, Key).errors, []);

/** Applies ops that must succeed; checks that config and ops stay untouched and the result is valid. */
function run(config, ...ops) {
  assertValid(config);
  const before = JSON.stringify([config, ops]);
  const result = mod().applyEdits(config, ops);
  assert.strictEqual(result.ok, true, `${JSON.stringify(ops)}: ${JSON.stringify(result)}`);
  assert.strictEqual(JSON.stringify([config, ops]), before, "input unchanged");
  assertValid(result.config);
  return result;
}
/** The new widget without its id. */
function added(widget) {
  const { config, created } = run(makeConfig(), add(widget));
  const { id, ...rest } = allWidgets(config).find((w) => w.id === created.widget);
  return rest;
}

/** Checks that `good` succeeds, so that the rejections below are not caused by an unknown op. */
function rejected(good, bad) {
  run(makeConfig(), good);
  for (const op of bad) {
    const config = makeConfig();
    const what = `must be rejected: ${JSON.stringify(op)}`;
    const result = mod().applyEdits(config, [op]);
    assert.strictEqual(result.ok, false, what);
    assert.ok(Array.isArray(result.errors) && result.errors.length > 0 && result.errors.every((e) => typeof e === "string" && e), what);
    assert.ok(!("config" in result) && !("created" in result), what);
    assert.deepStrictEqual(config, makeConfig(), `input config unchanged: ${what}`);
  }
}
const rejectedWidgets = (good, bad) => rejected(add(good), bad.map((widget) => add(widget)));

const BAD_IDS = ["nope", "", "__proto__", "constructor", null, undefined, 0, ["misc"], {}];
const BAD_NUMBERS = [-1, 0.5, "0", NaN, Infinity, true, null, undefined, [0], {}];
const BAD_TEXTS = ["", "   ", "A\nB", "A\tB", "A\0B", "A\x1bB", "A\x7fB", 1, true, null, undefined, ["X"], {}];

// ---- target ----

test("addWidget: into a panel first, between and last, everything else stays", () => {
  for (const index of [0, 1, 2]) {
    const { config, created } = run(makeConfig(), add(VALID.button, { panel: "misc", index }));
    const expected = makeConfig();
    expected.pages[0].panels[2].widgets.splice(index, 0, { id: "button-1", type: "button", label: "X", keys: KEYS.keys });
    assert.deepStrictEqual(config, expected, `index ${index}`);
    assert.deepStrictEqual(created, { widget: "button-1" });
  }
});

test("addWidget: a panel with rows takes a widget too", () => {
  const { config } = run(makeConfig(), add(VALID.toggle, { panel: "power", index: 1 }));
  assert.deepStrictEqual(config.pages[0].panels[0].widgets.map((w) => w.id), ["master", "toggle-1", "wpn"]);
});

test("addWidget: a new panel is a column of its own at every position", () => {
  // columns of the page: power over doors | misc
  const orders = [["panel-1", "power", "doors", "misc"], ["power", "doors", "panel-1", "misc"], ["power", "doors", "misc", "panel-1"]];
  orders.forEach((order, column) => {
    const { config, created } = run(makeConfig(), add(VALID.shield, { page: "ship", column, newPanel: { title: " NEW ", columns: 5 } }));
    const { panels } = config.pages[0];
    assert.deepStrictEqual(panels.map((p) => p.id), order, `column ${column}`);
    assert.deepStrictEqual(panels.find((p) => p.id === "panel-1"),
      { id: "panel-1", title: "NEW", columns: 5, widgets: [{ id: "shield-1", type: "shield", label: "X" }] });
    assert.deepStrictEqual(panels.filter((p) => p.id !== "panel-1"), makeConfig().pages[0].panels);
    assert.deepStrictEqual(created, { widget: "shield-1", panel: "panel-1" });
  });
});

test("addWidget: a new page at every position, everything else stays", () => {
  for (const index of [0, 1, 2]) {
    const { config, created } = run(makeConfig(), add(VALID.shield, { newPage: { title: " PAGE " }, index, newPanel: NEW }));
    const expected = makeConfig();
    expected.pages.splice(index, 0, {
      id: "page-1", title: "PAGE", panels: [{ id: "panel-1", ...NEW, widgets: [{ id: "shield-1", type: "shield", label: "X" }] }],
    });
    assert.deepStrictEqual(config, expected, `index ${index}`);
    assert.deepStrictEqual(created, { widget: "shield-1", panel: "panel-1", page: "page-1" });
  }
});

test("addWidget: unknown targets and places outside of the range are rejected", () => {
  rejected(add(VALID.button), [
    ...[...BAD_IDS, "ship", "map"].map((panel) => ({ panel, index: 0 })),
    ...[...BAD_IDS, "misc", "map"].map((page) => ({ page, column: 0, newPanel: NEW })),
    { panel: "misc", index: 3 },
    { page: "ship", column: 3, newPanel: NEW },
    { newPage: { title: "P" }, index: 3, newPanel: NEW },
    ...BAD_NUMBERS.flatMap((n) => [
      { panel: "misc", index: n },
      { page: "ship", column: n, newPanel: NEW },
      { newPage: { title: "P" }, index: n, newPanel: NEW },
      { page: "ship", column: 0, newPanel: { title: "P", columns: n } },
    ]),
    ...[...BAD_TEXTS, "x".repeat(41)].flatMap((title) => [
      { page: "ship", column: 0, newPanel: { title, columns: 2 } },
      { newPage: { title }, index: 0, newPanel: NEW },
    ]),
    ...[0, 13].map((columns) => ({ page: "ship", column: 0, newPanel: { title: "P", columns } })),
  ].map((to) => add(VALID.button, to)));
});

test("addWidget: op and target have exactly the listed keys", () => {
  const good = add(VALID.button);
  rejected(good, [
    { ...good, id: "mine" },
    { ...good, index: 0 },
    without(good, "to"),
    without(good, "widget"),
    { ...good, extra: 1 },
    ...[
      null, "misc", [], {}, { panel: "misc" }, { index: 0 }, { panel: "misc", index: 0, row: 0 },
      { page: "ship", column: 0 }, { page: "ship", column: 0, row: 0, newPanel: NEW },
      { newPage: { title: "P" }, index: 0 }, { newPage: { title: "P", id: "x" }, index: 0, newPanel: NEW },
      { page: "ship", column: 0, newPanel: { ...NEW, rows: 2 } }, { page: "ship", column: 0, newPanel: { ...NEW, id: "x" } },
    ].map((to) => add(VALID.button, to)),
  ]);
});

// ---- widget: frame ----

test("addWidget: widget is an object with type and label and no unknown keys", () => {
  rejectedWidgets(VALID.button, [
    null, undefined, "button", 1, [], [VALID.button], {},
    without(VALID.button, "type"),
    without(VALID.button, "label"),
    { ...VALID.button, id: "mine" },
    { ...VALID.button, accent: "warn" },
    { ...VALID.button, span: 2 },
    { ...VALID.button, actionOnly: true },
    { type: "button", label: "X", keys: ["N"] },
    { type: "button", label: "X", trigger: "v_on" },
    JSON.parse('{"type":"button","label":"X","send":{"keys":["N"]},"__proto__":{}}'),
  ]);
});

test("addWidget: unknown types are rejected, also prototype members", () => {
  rejectedWidgets(VALID.button, ["slider", "", "Button", "__proto__", "constructor", "toString", null, undefined, 1, ["button"], {}]
    .flatMap((type) => [{ ...VALID.button, type }, { type, label: "X" }]));
});

test("addWidget: label is trimmed, 1 to 40 characters", () => {
  const max = "x".repeat(40);
  for (const [label, stored] of [["  GEAR  UP ", "GEAR  UP"], ["x", "x"], [` ${max} `, max], ["Türen <b> ⟲", "Türen <b> ⟲"]]) {
    assert.strictEqual(added({ ...VALID.button, label }).label, stored);
  }
  rejectedWidgets(VALID.button, [...BAD_TEXTS, `${max}x`].map((label) => ({ ...VALID.button, label })));
});

// ---- widget: send ----

test("addWidget: button, toggle, cycle and boost with keys", () => {
  assert.deepStrictEqual(added(VALID.button), { type: "button", label: "X", keys: ["LeftAlt", "F5"] });
  assert.deepStrictEqual(added(VALID.toggle), { type: "toggle", label: "X", keys: ["LeftAlt", "F5"] });
  assert.deepStrictEqual(added(VALID.cycle), { type: "cycle", label: "X", keys: ["LeftAlt", "F5"], states: ["A", "B"] });
  assert.deepStrictEqual(added(VALID.boost), { type: "boost", label: "X", keys: ["LeftAlt", "F5"] });
});

test("addWidget: button and toggle with only a game action are actionOnly", () => {
  for (const type of ["button", "toggle"]) {
    assert.deepStrictEqual(added({ type, label: "X", send: { trigger: "v_on" } }), { type, label: "X", trigger: "v_on", actionOnly: true });
  }
  const trigger = { on: "v_on", off: "v_off" };
  assert.deepStrictEqual(added({ type: "toggle", label: "X", send: { trigger } }), { type: "toggle", label: "X", trigger, actionOnly: true });
});

test("addWidget: quantum has its action, but no actionOnly", () => {
  assert.deepStrictEqual(added(VALID.quantum), { type: "quantum", label: "X", trigger: "v_quantum" });
});

test("addWidget: a cycle needs keys, a game action alone is rejected", () => {
  const widget = { ...VALID.cycle, send: { trigger: "v_on" } };
  rejectedWidgets(VALID.cycle, [widget]);
  const { errors } = mod().applyEdits(makeConfig(), [add(widget)]);
  assert.ok(errors.some((e) => e.includes("keys")), JSON.stringify(errors));
});

test("addWidget: send is required where the widget sends something", () => {
  for (const type of ["button", "toggle", "cycle", "boost", "quantum"]) {
    rejectedWidgets(VALID[type], [without(VALID[type], "send"), ...[null, undefined, {}, [], "N", ["N"]].map((send) => ({ ...VALID[type], send }))]);
  }
});

test("addWidget: keys follow the rules of setSend", () => {
  const four = ["LeftControl", "LeftAlt", "LeftShift", "F5"];
  assert.deepStrictEqual(added({ ...VALID.button, send: { keys: four } }).keys, four);
  const bad = [[], [...four, "N"], ["LeftCtrl"], ["n"], ["N", "N"], ["LeftSuper"], ["RightSuper", "R"], ["__proto__"], [null], "N", null, {}];
  for (const type of ["button", "toggle", "cycle", "boost"]) {
    rejectedWidgets(VALID[type], bad.map((keys) => ({ ...VALID[type], send: { keys } })));
  }
});

test("addWidget: game actions follow the rules of setSend", () => {
  const max = "v".repeat(100);
  for (const type of ["button", "toggle", "quantum"]) {
    const widget = (trigger) => ({ type, label: "X", send: { trigger } });
    assert.strictEqual(added(widget(max)).trigger, max);
    rejectedWidgets(widget("v_on"), [`${max}v`, "", "v on", "v-on", "v_on\n", " v_on", null, 1, ["v_on"], {}].map(widget));
  }
  const perState = (trigger) => ({ type: "toggle", label: "X", send: { trigger } });
  rejectedWidgets(perState({ on: "v_on", off: "v_off" }),
    [{ on: "v_on" }, { off: "v_off" }, { on: "v_on", off: "" }, { on: "v on", off: "v_off" }, { on: "v_on", off: "v_off", extra: "v_x" }].map(perState));
});

test("addWidget: one action per state only on toggles", () => {
  const send = { trigger: { on: "v_on", off: "v_off" } };
  for (const type of ["button", "cycle", "boost", "quantum"]) rejectedWidgets(VALID[type], [{ ...VALID[type], send }]);
});

test("addWidget: send has exactly one of keys and trigger", () => {
  for (const type of ["button", "toggle", "cycle", "boost", "quantum"]) {
    rejectedWidgets(VALID[type], [
      { keys: ["N"], trigger: "v_on" }, { ...VALID[type].send, actionOnly: true }, { ...VALID[type].send, hold: {} },
    ].map((send) => ({ ...VALID[type], send })));
  }
});

test("addWidget: boost takes only keys, quantum only an action", () => {
  rejectedWidgets(VALID.boost, [{ ...VALID.boost, send: { trigger: "v_on" } }]);
  rejectedWidgets(VALID.quantum, [{ ...VALID.quantum, send: KEYS }]);
});

test("addWidget: gauge and shield send nothing", () => {
  assert.deepStrictEqual(added(VALID.shield), { type: "shield", label: "X" });
  for (const type of ["gauge", "shield"]) {
    rejectedWidgets(VALID[type], [KEYS, { trigger: "v_on" }].map((send) => ({ ...VALID[type], send })));
  }
});

// ---- widget: options ----

test("addWidget: a cycle has 2 to 6 states of 1 to 20 characters, stored trimmed", () => {
  const cycle = (states) => ({ ...VALID.cycle, options: { states } });
  const max = "x".repeat(20);
  assert.deepStrictEqual(added(cycle([" 1ST ", "3RD  P"])).states, ["1ST", "3RD  P"]);
  assert.deepStrictEqual(added(cycle(["1", "2", "3", "4", "5", ` ${max} `])).states, ["1", "2", "3", "4", "5", max]);
  rejectedWidgets(VALID.cycle, [
    ...[[], ["A"], ["1", "2", "3", "4", "5", "6", "7"], ["A", "A"], ["A", " A "], ["A", `${max}x`], "AB", { 0: "A", 1: "B", length: 2 }, null, undefined].map(cycle),
    ...BAD_TEXTS.map((text) => cycle(["A", text])),
  ]);
});

test("addWidget: a gauge shows a telemetry path of at most 200 characters", () => {
  const gauge = (value) => ({ ...VALID.gauge, options: { value } });
  const max = `vehicle.${"x".repeat(192)}`;
  assert.deepStrictEqual(added(VALID.gauge), { type: "gauge", label: "X", value: PATH });
  assert.strictEqual(added(gauge(max)).value, max);
  rejectedWidgets(VALID.gauge, [
    `${max}x`, "", " ", "vehicle state", "vehicle..health", ".health", "vehicle.state.", `${PATH}\n`, 1, true, null, undefined, [PATH], {},
  ].map(gauge));
});

test("addWidget: options are required on cycle and gauge", () => {
  for (const type of ["cycle", "gauge"]) {
    rejectedWidgets(VALID[type], [without(VALID[type], "options"), ...[null, undefined, {}, [], "A"].map((options) => ({ ...VALID[type], options }))]);
  }
});

// ---- ids, several ops ----

test("addWidget: the id is the type with the smallest free number over all widgets", () => {
  const config = makeConfig();
  config.pages[1].panels[0].widgets.push(button("button-1"), toggle("button-2"), button("button-4"), button("toggle-2"));
  config.pages[0].panels[2].id = "button-3"; // ids of panels do not count
  const to = { panel: "beam", index: 0 };
  assert.strictEqual(run(config, add(VALID.button, to)).created.widget, "button-3");
  assert.strictEqual(run(config, add(VALID.toggle, to)).created.widget, "toggle-1");
  for (const type of Object.keys(VALID)) {
    const { config: after, created } = run(makeConfig(), add(VALID[type]));
    assert.strictEqual(created.widget, `${type}-1`);
    assert.strictEqual(allWidgets(after).at(-2).id, `${type}-1`);
  }
});

test("addWidget: several ops, the next one can use the new ids", () => {
  const { config, created } = run(makeConfig(),
    add(VALID.button, { newPage: { title: "P" }, index: 2, newPanel: NEW }),
    add(VALID.button, { panel: "panel-1", index: 1 }),
    { op: "setLabel", id: "button-1", label: "FIRST" });
  assert.deepStrictEqual(config.pages[2].panels[0].widgets.map((w) => [w.id, w.label]), [["button-1", "FIRST"], ["button-2", "X"]]);
  assert.strictEqual(created.widget, "button-2", "the last new widget");
});

test("addWidget: one invalid op rejects the whole batch", () => {
  const good = add(VALID.button);
  run(makeConfig(), good);
  for (const ops of [[good, add({ ...VALID.button, label: "" })], [add(VALID.button, { panel: "nope", index: 0 }), good]]) {
    const config = makeConfig();
    const result = mod().applyEdits(config, ops);
    assert.strictEqual(result.ok, false);
    assert.ok(!("config" in result) && !("created" in result));
    assert.deepStrictEqual(config, makeConfig());
  }
});

test("addWidget: the new widget shows up in the view with the fields of its type", () => {
  for (const [type, widget] of Object.entries(VALID)) {
    const { config, created } = run(makeConfig(), add(widget));
    const shown = mod().editorView(config).flatMap((p) => p.panels).flatMap((p) => p.widgets).find((w) => w.id === created.widget);
    assert.strictEqual(shown.type, type);
    assert.deepStrictEqual(shown.fields, mod().editableFields({ ...widget, ...widget.send }), type);
  }
});
