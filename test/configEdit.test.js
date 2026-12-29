// Unit tests: node --test test/configEdit.test.js
// Editor changes (docs/adr/0025). Deleting widgets: test/configEditDelete.test.js
const { test } = require("node:test");
const assert = require("assert");
const { validateConfig } = require("../configValidation");
const { SCANCODES, SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");

// loaded per test, so that each one fails on its own while the module is missing
const mod = () => require("../configEdit");

const WIDGETS = {
  btn: { type: "button", id: "btn", label: "BTN", accent: "warn", keys: ["LeftAlt", "N"], hold: { label: "MAX" }, action: "v_btn", onFoot: true, note: { by: "me" } },
  btnTrig: { type: "button", id: "btnTrig", label: "ESP", trigger: "v_esp", keys: ["E"] },
  btnOnly: { type: "button", id: "btnOnly", label: "ONLY", trigger: "v_only", actionOnly: true, spaceBefore: true },
  master: { type: "toggle", id: "master", label: "PWR", keys: ["U"], initial: true },
  tgl: { type: "toggle", id: "tgl", label: "WPN", keys: ["P"], action: "v_wpn", requires: "master", initial: false, telemetry: "vehicle.state.power.weapons" },
  tglOnly: { type: "toggle", id: "tglOnly", label: "LIGHT", trigger: { on: "v_on", off: "v_off" }, actionOnly: true, telemetry: "vehicle.state.lights" },
  ind: { type: "toggle", id: "ind", label: "IND", telemetry: "vehicle.state.power.radar" },
  cyc: { type: "cycle", id: "cyc", label: "CAM", keys: ["F4"], states: ["1ST", "3RD"], initial: 1 },
  boost: { type: "boost", id: "boost", label: "BOOST", keys: ["LeftShift"] },
  gauge: { type: "gauge", id: "gauge", label: "H2", value: "vehicle.state.flight.instruments.hydrogen_fuel" },
  shield: { type: "shield", id: "shield", label: "SHLD" },
  quantum: { type: "quantum", id: "quantum", label: "QT", trigger: "v_old" },
};

const makeConfig = () =>
  structuredClone({
    comment: "unknown top level field",
    gamelog: { enabled: true, path: "C:\\secret-gamelog\\Game.log" },
    input: { joystick: true, actionmaps: "C:\\secret-input\\actionmaps.xml" },
    telemetry: { enabled: true, address: "127.0.0.1:2942" },
    pages: [
      { id: "one", title: "ONE", panels: [
        { id: "a", title: "A", columns: 3, custom: [1, 2], widgets: [WIDGETS.btn, WIDGETS.btnTrig, WIDGETS.btnOnly] },
        { id: "b", stack: true, columns: 2, widgets: [WIDGETS.master, WIDGETS.tgl, WIDGETS.tglOnly, WIDGETS.ind] },
      ] },
      { id: "two", title: "TWO", panels: [
        { id: "c", title: "C", columns: 2, widgets: [WIDGETS.cyc, WIDGETS.boost, WIDGETS.gauge, WIDGETS.shield, WIDGETS.quantum] },
      ] },
    ],
    effects: { v_flightready: { master: true, tgl: true } },
    autoPage: { MINING: "two" },
  });

const allWidgets = (config) => config.pages.flatMap((p) => p.panels.flatMap((pl) => pl.widgets));
const find = (config, id) => allWidgets(config).find((w) => w.id === id);
const assertValid = (config) => assert.deepStrictEqual(validateConfig(config, Key).errors, []);

/** Applies ops that must succeed; checks that the input stays untouched and the result is valid. */
function edit(...ops) {
  const config = makeConfig();
  assertValid(config);
  const before = JSON.stringify(config);
  const result = mod().applyEdits(config, ops);
  assert.strictEqual(result.ok, true, JSON.stringify(result));
  assert.strictEqual(JSON.stringify(config), before, "input config unchanged");
  assertValid(result.config);
  return result.config;
}

/** Applies ops that must be rejected; `ops` is passed on as it is. */
function rejected(ops, what = JSON.stringify(ops)) {
  const config = makeConfig();
  const before = JSON.stringify(config);
  const result = mod().applyEdits(config, ops);
  assert.strictEqual(result.ok, false, `must be rejected: ${what}`);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0, `errors: ${what}`);
  assert.ok(result.errors.every((e) => typeof e === "string" && e !== ""), `error texts: ${what}`);
  assert.ok(!("config" in result), `no config on failure: ${what}`);
  assert.strictEqual(JSON.stringify(config), before, `input config unchanged: ${what}`);
}

/** The original config with one widget replaced: everything else has to stay. */
function withWidget(id, widget) {
  const config = makeConfig();
  for (const page of config.pages) {
    for (const panel of page.panels) panel.widgets = panel.widgets.map((w) => (w.id === id ? widget : w));
  }
  return config;
}

const setLabel = (id, label) => ({ op: "setLabel", id, label });
const setAccent = (id, accent) => ({ op: "setAccent", id, accent });
const setSend = (id, send) => ({ op: "setSend", id, send });

test("ACCENT_ROLES lists the four roles", () => {
  assert.deepStrictEqual(mod().ACCENT_ROLES, ["line", "active", "warn", "danger"]);
});

// ---- applyEdits: frame ----

test("applyEdits: ops that are no array or empty are rejected", () => {
  for (const ops of [undefined, null, [], {}, "setLabel", 1, true, setLabel("btn", "X")]) rejected(ops, String(ops));
});

test("applyEdits: entries that are no operation are rejected", () => {
  for (const op of [null, undefined, 1, "setLabel", true, [], [setLabel("btn", "X")], {}]) rejected([op]);
});

test("applyEdits: unknown op names are rejected, also prototype members", () => {
  for (const op of ["setKeys", "SETLABEL", "", null, undefined, 1, ["setLabel"], {}, "constructor", "toString", "__proto__"]) {
    rejected([{ op, id: "btn", label: "X" }]);
    rejected([{ op, id: "btn" }]);
  }
});

test("applyEdits: unknown ids and ids of the wrong type are rejected", () => {
  for (const id of ["nope", "", "BTN", "one", "a", "__proto__", "constructor", "toString", null, 0, ["btn"], {}]) {
    rejected([setLabel(id, "X")]);
    rejected([setAccent(id, "warn")]);
    rejected([setSend(id, { keys: ["N"] })]);
  }
});

test("applyEdits: missing fields are rejected", () => {
  rejected([{ op: "setLabel", id: "btn" }]);
  rejected([{ op: "setLabel", label: "X" }]);
  rejected([{ op: "setAccent", id: "btn" }]);
  rejected([{ op: "setAccent", accent: "warn" }]);
  rejected([{ op: "setSend", id: "btn" }]);
  rejected([{ op: "setSend", send: { keys: ["N"] } }]);
  rejected([{ id: "btn", label: "X" }]);
});

test("applyEdits: additional fields are rejected", () => {
  rejected([{ ...setLabel("btn", "X"), accent: "warn" }]);
  rejected([{ ...setAccent("btn", "warn"), label: "X" }]);
  rejected([{ ...setSend("btn", { keys: ["N"] }), holdMs: 1 }]);
  rejected([JSON.parse('{"op":"setLabel","id":"btn","label":"X","__proto__":{"a":1}}')], "own __proto__ key");
});

test("applyEdits: several ops are applied in order", () => {
  const config = edit(setLabel("btn", "ONE"), setAccent("tgl", "danger"), setLabel("btn", "TWO"));
  assert.strictEqual(find(config, "btn").label, "TWO");
  assert.strictEqual(find(config, "tgl").accent, "danger");
});

test("applyEdits: one invalid op rejects all of them, wherever it stands", () => {
  const good = setLabel("btn", "NEW");
  const bad = setLabel("nope", "X");
  rejected([good, bad]);
  rejected([bad, good]);
  rejected([good, bad, good]);
  rejected([good, null]);
});

// ---- setLabel ----

test("setLabel: changes only the label, key order and unknown fields stay", () => {
  const config = edit(setLabel("btn", "FIRE"));
  // text comparison: covers the order of the keys too
  assert.strictEqual(JSON.stringify(config), JSON.stringify(withWidget("btn", { ...WIDGETS.btn, label: "FIRE" })));
});

test("setLabel: works for every widget type", () => {
  for (const id of Object.keys(WIDGETS)) assert.strictEqual(find(edit(setLabel(id, "NEW")), id).label, "NEW", id);
});

test("setLabel: is trimmed, inner spaces and special characters stay", () => {
  assert.strictEqual(find(edit(setLabel("btn", "  GEAR  UP ")), "btn").label, "GEAR  UP");
  assert.strictEqual(find(edit(setLabel("btn", "Türen <b> \"+1\" ⟲")), "btn").label, "Türen <b> \"+1\" ⟲");
});

test("setLabel: 1 to 40 characters after trimming", () => {
  const max = "x".repeat(40);
  assert.strictEqual(find(edit(setLabel("btn", "x")), "btn").label, "x");
  assert.strictEqual(find(edit(setLabel("btn", max)), "btn").label, max);
  assert.strictEqual(find(edit(setLabel("btn", `   ${max}   `)), "btn").label, max);
  rejected([setLabel("btn", `${max}x`)]);
  rejected([setLabel("btn", "")]);
  rejected([setLabel("btn", "   ")]);
});

test("setLabel: control characters are rejected", () => {
  for (const c of ["\n", "\r", "\t", "\0", "\x07", "\x1b", "\x7f"]) rejected([setLabel("btn", `A${c}B`)]);
});

test("setLabel: only strings", () => {
  for (const label of [null, undefined, 1, true, ["X"], { a: 1 }]) rejected([setLabel("btn", label)]);
});

// ---- setAccent ----

test("setAccent: every role is accepted", () => {
  for (const role of ["line", "active", "warn", "danger"]) assert.strictEqual(find(edit(setAccent("btn", role)), "btn").accent, role);
});

test("setAccent: #rrggbb is taken over unchanged, upper or lower case", () => {
  for (const color of ["#ff4d4d", "#FF4D4D", "#aBcD09"]) assert.strictEqual(find(edit(setAccent("btn", color)), "btn").accent, color);
});

test("setAccent: changes only the accent", () => {
  assert.strictEqual(
    JSON.stringify(edit(setAccent("btn", "danger"))),
    JSON.stringify(withWidget("btn", { ...WIDGETS.btn, accent: "danger" })),
  );
  assert.deepStrictEqual(edit(setAccent("tgl", "danger")), withWidget("tgl", { ...WIDGETS.tgl, accent: "danger" }));
});

test("setAccent: null removes the field", () => {
  const { accent, ...rest } = WIDGETS.btn;
  assert.strictEqual(JSON.stringify(edit(setAccent("btn", null))), JSON.stringify(withWidget("btn", rest)));
  assert.ok(!("accent" in find(edit(setAccent("tgl", null)), "tgl")), "without an accent nothing changes");
});

test("setAccent: other values are rejected", () => {
  for (const accent of [
    "", " ", "red", "WARN", " warn", "bg", "#fff", "#ff4d4", "#ff4d4d4", "#ff4d4dff", "#gg0000", "ff4d4d", "#ff4d4d ", "#ff4d4d\n",
    "rgb(1,2,3)", "url(http://x)", "toString", "__proto__", 1, true, undefined, ["warn"], {},
  ]) rejected([setAccent("btn", accent)]);
});

test("setAccent: not allowed on quantum", () => {
  rejected([setAccent("quantum", "warn")]);
  rejected([setAccent("quantum", null)]);
});

test("setAccent: allowed on all other types", () => {
  for (const id of Object.keys(WIDGETS).filter((k) => k !== "quantum")) {
    assert.strictEqual(find(edit(setAccent(id, "danger")), id).accent, "danger", id);
  }
});

// ---- setSend: keys ----

test("setSend keys: replaces the keys, all other fields and their order stay", () => {
  assert.strictEqual(
    JSON.stringify(edit(setSend("btn", { keys: ["LeftControl", "F5"] }))),
    JSON.stringify(withWidget("btn", { ...WIDGETS.btn, keys: ["LeftControl", "F5"] })),
  );
  assert.deepStrictEqual(edit(setSend("tgl", { keys: ["K"] })), withWidget("tgl", { ...WIDGETS.tgl, keys: ["K"] }));
  assert.deepStrictEqual(edit(setSend("cyc", { keys: ["K"] })), withWidget("cyc", { ...WIDGETS.cyc, keys: ["K"] }));
  assert.deepStrictEqual(edit(setSend("boost", { keys: ["K"] })), withWidget("boost", { ...WIDGETS.boost, keys: ["K"] }));
});

test("setSend keys: removes trigger and actionOnly", () => {
  const { trigger: t1, ...btnTrig } = WIDGETS.btnTrig;
  assert.deepStrictEqual(edit(setSend("btnTrig", { keys: ["K"] })), withWidget("btnTrig", { ...btnTrig, keys: ["K"] }));
  const { trigger: t2, actionOnly: a2, ...btnOnly } = WIDGETS.btnOnly;
  assert.deepStrictEqual(edit(setSend("btnOnly", { keys: ["K"] })), withWidget("btnOnly", { ...btnOnly, keys: ["K"] }));
  const { trigger: t3, actionOnly: a3, ...tglOnly } = WIDGETS.tglOnly;
  assert.deepStrictEqual(edit(setSend("tglOnly", { keys: ["K"] })), withWidget("tglOnly", { ...tglOnly, keys: ["K"] }));
});

test("setSend keys: 1 to 4 keys", () => {
  const four = ["LeftControl", "LeftAlt", "LeftShift", "F5"];
  assert.deepStrictEqual(find(edit(setSend("btn", { keys: four })), "btn").keys, four);
  rejected([setSend("btn", { keys: [] })]);
  rejected([setSend("btn", { keys: [...four, "N"] })]);
});

test("setSend keys: unknown names, duplicates and wrong types are rejected", () => {
  for (const keys of [
    ["LeftCtrl"], ["n"], [""], ["toString"], ["__proto__"], ["N", "N"], ["LeftAlt", "N", "LeftAlt"],
    [null], [1], [["N"]], ["N", null], "N", null, undefined, {}, { 0: "N", length: 1 },
  ]) rejected([setSend("btn", { keys })]);
});

test("setSend keys: Windows keys are rejected under every name", () => {
  const names = Object.keys(SCANCODES).filter((k) => [0x5b, 0x5c].includes(SCANCODES[k][0]) && SCANCODES[k][1]);
  assert.ok(names.includes("LeftSuper") && names.includes("RightSuper"));
  for (const key of names) {
    rejected([setSend("btn", { keys: [key] })]);
    rejected([setSend("btn", { keys: [key, "R"] })]);
  }
});

test("setSend keys: not allowed on indicator, gauge, shield and quantum", () => {
  for (const id of ["ind", "gauge", "shield", "quantum"]) rejected([setSend(id, { keys: ["N"] })]);
});

// ---- setSend: trigger ----

test("setSend trigger: keeps existing keys and sets no actionOnly", () => {
  for (const id of ["btn", "btnTrig", "tgl", "cyc"]) {
    assert.deepStrictEqual(
      edit(setSend(id, { trigger: "v_new_1" })),
      withWidget(id, { ...WIDGETS[id], trigger: "v_new_1" }),
      id,
    );
  }
});

test("setSend trigger: a widget without keys is actionOnly", () => {
  for (const id of ["btnOnly", "tglOnly"]) {
    assert.deepStrictEqual(
      edit(setSend(id, { trigger: "v_new_1" })),
      withWidget(id, { ...WIDGETS[id], trigger: "v_new_1", actionOnly: true }),
      id,
    );
  }
});

test("setSend trigger: quantum gets neither keys nor actionOnly", () => {
  assert.deepStrictEqual(
    edit(setSend("quantum", { trigger: "v_toggle_qdrive_engagement" })),
    withWidget("quantum", { ...WIDGETS.quantum, trigger: "v_toggle_qdrive_engagement" }),
  );
});

test("setSend trigger: toggles take one action per state", () => {
  const trigger = { on: "v_lights_on", off: "v_lights_off" };
  assert.deepStrictEqual(edit(setSend("tgl", { trigger })), withWidget("tgl", { ...WIDGETS.tgl, trigger }));
  assert.deepStrictEqual(edit(setSend("tglOnly", { trigger })), withWidget("tglOnly", { ...WIDGETS.tglOnly, trigger }));
});

test("setSend trigger: one action per state only on toggles", () => {
  for (const id of ["btn", "cyc", "quantum"]) rejected([setSend(id, { trigger: { on: "v_on", off: "v_off" } })]);
});

test("setSend trigger: on and off are exactly the two keys", () => {
  for (const trigger of [
    {}, { on: "v_on" }, { off: "v_off" }, { on: "v_on", off: "v_off", extra: "v_x" },
    { on: "v_on", off: null }, { on: 1, off: "v_off" }, { on: "v on", off: "v_off" }, { on: "v_on", off: "" }, ["v_on", "v_off"],
  ]) rejected([setSend("tgl", { trigger })]);
});

test("setSend trigger: names of letters, digits and _, at most 100 characters", () => {
  const max = "v".repeat(100);
  assert.strictEqual(find(edit(setSend("btn", { trigger: "Ab_9" })), "btn").trigger, "Ab_9");
  assert.strictEqual(find(edit(setSend("btn", { trigger: max })), "btn").trigger, max);
  assert.strictEqual(find(edit(setSend("tgl", { trigger: { on: max, off: max } })), "tgl").trigger.on, max);
  rejected([setSend("tgl", { trigger: { on: "v_on", off: `${max}v` } })]);
  for (const trigger of [`${max}v`, "", " ", "v on", "v-on", "v.on", "v_ön", "v_on\n", " v_on", null, undefined, 1, true, ["v_on"]]) {
    rejected([setSend("btn", { trigger })]);
  }
});

test("setSend trigger: not allowed on boost, indicator, gauge and shield", () => {
  for (const id of ["boost", "ind", "gauge", "shield"]) rejected([setSend(id, { trigger: "v_on" })]);
});

test("setSend: exactly one of keys and trigger, nothing else", () => {
  for (const send of [
    {}, { keys: ["N"], trigger: "v_on" }, { keys: ["N"], actionOnly: true }, { trigger: "v_on", actionOnly: true },
    { keys: ["N"], hold: {} }, { action: "v_on" }, null, undefined, "N", 1, ["N"], [],
  ]) rejected([setSend("btn", send)]);
});

test("setSend: keys and then trigger in one batch keeps the new keys", () => {
  const w = find(edit(setSend("btnOnly", { keys: ["K"] }), setSend("btnOnly", { trigger: "v_new" })), "btnOnly");
  assert.deepStrictEqual(w.keys, ["K"]);
  assert.strictEqual(w.trigger, "v_new");
  assert.ok(!("actionOnly" in w));
});

// ---- editableFields ----

const FIELDS = {
  btn: ["label", "accent", "keys", "trigger"],
  btnTrig: ["label", "accent", "keys", "trigger"],
  btnOnly: ["label", "accent", "keys", "trigger"],
  master: ["label", "accent", "keys", "trigger", "triggerPerState"],
  tgl: ["label", "accent", "keys", "trigger", "triggerPerState"],
  tglOnly: ["label", "accent", "keys", "trigger", "triggerPerState"],
  ind: ["label", "accent"],
  cyc: ["label", "accent", "keys", "trigger"],
  boost: ["label", "accent", "keys"],
  gauge: ["label", "accent"],
  shield: ["label", "accent"],
  quantum: ["label", "trigger"],
};

test("editableFields: per widget type, in fixed order", () => {
  for (const [id, fields] of Object.entries(FIELDS)) assert.deepStrictEqual(mod().editableFields(WIDGETS[id]), fields, id);
});

test("editableFields: unknown type or no object gives nothing", () => {
  for (const widget of [{ type: "slider" }, { type: "constructor" }, { type: "__proto__" }, { type: 1 }, {}, null, undefined, "button", 1, []]) {
    assert.deepStrictEqual(mod().editableFields(widget), [], String(JSON.stringify(widget)));
  }
});

test("editableFields: changing the result does not change the next one", () => {
  mod().editableFields(WIDGETS.btn).push("id");
  assert.deepStrictEqual(mod().editableFields(WIDGETS.btn), FIELDS.btn);
});

// ---- editorView ----

const viewWidget = (view, id) => view.flatMap((p) => p.panels.flatMap((pl) => pl.widgets)).find((w) => w.id === id);

test("editorView: pages, panels and widgets in config order, missing titles are null", () => {
  const view = mod().editorView(makeConfig());
  assert.deepStrictEqual(
    view.map(({ id, title, panels }) => ({ id, title, panels: panels.map((p) => ({ id: p.id, title: p.title, widgets: p.widgets.map((w) => w.id) })) })),
    [
      { id: "one", title: "ONE", panels: [
        { id: "a", title: "A", widgets: ["btn", "btnTrig", "btnOnly"] },
        { id: "b", title: null, widgets: ["master", "tgl", "tglOnly", "ind"] },
      ] },
      { id: "two", title: "TWO", panels: [{ id: "c", title: "C", widgets: ["cyc", "boost", "gauge", "shield", "quantum"] }] },
    ],
  );
  const config = makeConfig();
  delete config.pages[1].title;
  assert.strictEqual(mod().editorView(config)[1].title, null);
});

test("editorView: a widget has exactly the listed keys", () => {
  const config = makeConfig();
  const view = mod().editorView(config);
  assert.deepStrictEqual(viewWidget(view, "btn"), {
    id: "btn", type: "button", label: "BTN", accent: "warn", keys: ["LeftAlt", "N"], trigger: null,
    hasHold: true, hasTelemetry: false, hasAction: true,
    fields: FIELDS.btn, impact: mod().deletionImpact(config, "btn"),
    options: { hold: { label: "MAX" }, count: null, action: "v_btn", onFoot: true, span: null, spaceBefore: null },
  });
  assert.deepStrictEqual(viewWidget(view, "tglOnly"), {
    id: "tglOnly", type: "toggle", label: "LIGHT", accent: null, keys: null, trigger: { on: "v_on", off: "v_off" },
    hasHold: false, hasTelemetry: true, hasAction: false,
    fields: FIELDS.tglOnly, impact: mod().deletionImpact(config, "tglOnly"),
    options: {
      telemetry: "vehicle.state.lights", requires: null, initial: null, segments: null, readyWhen: null,
      action: null, global: null, onFoot: null, span: null, spaceBefore: null,
    },
  });
  assert.strictEqual(viewWidget(view, "btnTrig").trigger, "v_esp");
});

test("editorView: a missing label is null", () => {
  const config = makeConfig();
  delete find(config, "shield").label;
  assert.strictEqual(viewWidget(mod().editorView(config), "shield").label, null);
});

test("editorView: fields and impact match editableFields and deletionImpact", () => {
  const config = makeConfig();
  const view = mod().editorView(config);
  for (const id of Object.keys(WIDGETS)) {
    assert.deepStrictEqual(viewWidget(view, id).fields, FIELDS[id], id);
    assert.deepStrictEqual(viewWidget(view, id).impact, mod().deletionImpact(config, id), id);
  }
});

test("editorView: nothing from gamelog, input and telemetry gets out", () => {
  const text = JSON.stringify(mod().editorView(makeConfig()));
  for (const secret of ["secret-gamelog", "secret-input", "127.0.0.1", "2942", "joystick", "unknown top level field"]) {
    assert.ok(!text.includes(secret), secret);
  }
});

test("editorView: result survives JSON unchanged", () => {
  const view = mod().editorView(makeConfig());
  assert.deepStrictEqual(JSON.parse(JSON.stringify(view)), view);
});

test("editorView: shares no objects with the config", () => {
  const config = makeConfig();
  const inConfig = new Set();
  const collect = (value, visit) => {
    if (value === null || typeof value !== "object") return;
    visit(value);
    Object.values(value).forEach((v) => collect(v, visit));
  };
  collect(config, (o) => inConfig.add(o));
  collect(mod().editorView(config), (o) => assert.ok(!inConfig.has(o), `shared: ${JSON.stringify(o)}`));
});

// ---- stringifyLike ----

const SMALL = { pages: [{ id: "p", list: [1, 2] }], text: "Türen\nzwei" };

test("stringifyLike: takes the indentation of the original", () => {
  for (const indent of ["  ", "    ", "   ", " ", "\t"]) {
    const original = JSON.stringify({ a: { b: 1 } }, null, indent);
    assert.strictEqual(mod().stringifyLike(SMALL, original), JSON.stringify(SMALL, null, indent), JSON.stringify(indent));
  }
});

test("stringifyLike: the first indented line decides", () => {
  assert.strictEqual(mod().stringifyLike(SMALL, '{\n    "a": {\n      "b": 1\n    }\n}'), JSON.stringify(SMALL, null, 4));
});

test("stringifyLike: 2 spaces without a recognizable indentation", () => {
  for (const original of ['{"a":1}', '{\n"a":1\n}', ""]) {
    assert.strictEqual(mod().stringifyLike(SMALL, original), JSON.stringify(SMALL, null, 2), JSON.stringify(original));
  }
});

test("stringifyLike: CRLF if the original has it, else LF", () => {
  const crlf = mod().stringifyLike(SMALL, '{\r\n    "a": 1\r\n}');
  assert.strictEqual(crlf, JSON.stringify(SMALL, null, 4).replaceAll("\n", "\r\n"));
  assert.ok(!mod().stringifyLike(SMALL, '{\n  "a": 1\n}').includes("\r"));
});

test("stringifyLike: final line break only if the original has one", () => {
  const text = JSON.stringify(SMALL, null, 2);
  assert.strictEqual(mod().stringifyLike(SMALL, '{\n  "a": 1\n}\n'), `${text}\n`);
  assert.strictEqual(mod().stringifyLike(SMALL, '{\n  "a": 1\n}'), text);
  assert.strictEqual(mod().stringifyLike(SMALL, '{\r\n  "a": 1\r\n}\r\n'), `${text}\n`.replaceAll("\n", "\r\n"));
});

test("stringifyLike: a BOM is not taken over", () => {
  assert.strictEqual(mod().stringifyLike(SMALL, '\uFEFF{\n\t"a": 1\n}\n'), `${JSON.stringify(SMALL, null, "\t")}\n`);
});

test("stringifyLike: an unchanged file stays the same, and the text parses to the config", () => {
  const config = makeConfig();
  for (const original of [`${JSON.stringify(config, null, 2)}\n`, JSON.stringify(config, null, "\t").replaceAll("\n", "\r\n")]) {
    const text = mod().stringifyLike(config, original);
    assert.strictEqual(text, original);
    assert.deepStrictEqual(JSON.parse(text), config);
  }
});
