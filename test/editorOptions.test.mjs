// Unit tests: node --test test/editorOptions.test.mjs
// Further fields of a widget in the editor (docs/adr/0025): live values to choose from, form values -> setOptions,
// live state of a new toggle. Operations are applied with the real configEdit.js. Places: test/editorAdd.test.mjs
import { test } from "node:test";
import assert from "assert";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { applyEdits, editorView } = require("../configEdit.js");
// Loaded per test, so every test is red on its own while something is missing
const telemetryList = () => import("../src/editor/telemetryList.js");
const options = () => import("../src/editor/options.js");
const newWidget = () => import("../src/editor/newWidget.js");

const S = "vehicle.state.";
const GEAR = `${S}flight.state.gear`;
const DEPLOYED = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED";
const DECOY = "weapons.countermeasures.decoy.amount";
const NOISE = "weapons.countermeasures.noise.amount";
const PATH = `${S}health`;

const button = (id, over = {}) => ({ type: "button", id, label: id.toUpperCase(), keys: ["N"], ...over });
const toggle = (id, over = {}) => ({ type: "toggle", id, label: id.toUpperCase(), keys: ["P"], ...over });
const cycle = (id, over = {}) => ({ type: "cycle", id, label: "CAM", keys: ["F4"], states: ["1ST", "3RD", "FREE"], ...over });
const gauge = (id, over = {}) => ({ type: "gauge", id, label: "H2", value: PATH, ...over });

const config = () => ({
  pages: [
    { id: "one", title: "ONE", panels: [
      { id: "wide", title: "WIDE", columns: 6, widgets: [
        button("btn"),
        button("full", { hold: { keys: ["LeftAlt", "U"], holdMs: 900, label: "MAX" }, count: [DECOY, NOISE], action: "v_x", onFoot: true, span: 2, spaceBefore: true }),
        button("tap", { hold: {}, count: DECOY }),
        button("odd", { hold: { label: "MAX" }, count: [DECOY], span: 1, spaceBefore: false, onFoot: false }),
      ] },
      { id: "std", widgets: [
        toggle("free"),
        toggle("master"),
        toggle("slave", { requires: "master" }),
        toggle("halves", { segments: ["SCM", "NAV"], readyWhen: `${S}master_mode.spooled`, initial: true, global: true, telemetry: { path: GEAR, on: DEPLOYED } }),
        toggle("loose", { segments: [" A", "B "], initial: false, global: false, telemetry: `${S}power.weapons` }),
        toggle("ind", { keys: undefined, telemetry: `${S}power.engines` }),
      ] },
    ] },
    { id: "two", panels: [{ id: "rest", widgets: [
      cycle("cyc"), cycle("last", { initial: 2, action: "v_cam" }), cycle("comma", { states: ["1,5", "2"], initial: 0 }),
      gauge("gauge"), gauge("limits", { warn: 0.07, critical: 0.035, span: 3 }), gauge("thirds", { warn: 1 / 3, critical: 0 }),
      { type: "boost", id: "boost", label: "BOOST", keys: ["LeftShift"] },
      { type: "quantum", id: "quantum", label: "QT", trigger: "v_qt" },
      { type: "shield", id: "shield", label: "SHLD" },
    ] }] },
  ],
});
const clean = (cfg) => JSON.parse(JSON.stringify(cfg));
const widgetsOf = (pages) => pages.flatMap((p) => p.panels).flatMap((p) => p.widgets);
const view = () => editorView(clean(config()));
const shown = (id) => widgetsOf(view()).find((w) => w.id === id);
const stored = (id) => widgetsOf(clean(config()).pages).find((w) => w.id === id);
const IDS = widgetsOf(config().pages).map((w) => w.id);

/** Applies the operation of a draft: [names of the changed options, widget after it]. */
async function save(id, draft) {
  const { optionsOp } = await options();
  const widget = shown(id);
  const before = structuredClone([widget, draft]);
  const op = optionsOp(widget, draft);
  assert.deepStrictEqual([widget, draft], before, "input unchanged");
  assert.ok(op, `${id} ${JSON.stringify(draft)}: no operation`);
  assert.deepStrictEqual([Object.keys(op).sort(), op.op, op.id], [["id", "op", "options"], "setOptions", id]);
  const result = applyEdits(clean(config()), [op]);
  assert.strictEqual(result.ok, true, `${JSON.stringify(op)}: ${JSON.stringify(result)}`);
  return [Object.keys(op.options), widgetsOf(result.config.pages).find((w) => w.id === id)];
}
/** The draft changes exactly these fields; undefined = removed. */
async function saves(id, draft, fields) {
  const [names, widget] = await save(id, draft);
  const expected = Object.fromEntries(Object.entries({ ...stored(id), ...fields }).filter(([, v]) => v !== undefined));
  assert.deepStrictEqual(widget, expected, `${id} ${JSON.stringify(draft)}`);
  assert.deepStrictEqual(names.sort(), Object.keys(draft).sort(), "only the changed options");
}

// ---- telemetryList.js ----

/** All paths of the schema with their type, and the values of the enum fields. */
function schema() {
  const protobuf = require("protobufjs");
  const { FileDescriptorSet } = require("protobufjs/ext/descriptor");
  const { leafPathsOf } = require("../telemetry.js");
  const file = new URL("fixtures/telemetry/schema-5.0.205.33738.desc", import.meta.url);
  const root = protobuf.Root.fromDescriptor(FileDescriptorSet.decode(fs.readFileSync(file))).resolveAll();
  const response = root.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse");
  const valuesOf = (path) => {
    let type = response;
    for (const part of path.split(".")) type = type.fields[part].resolvedType;
    return Object.keys(type.values);
  };
  return { types: Object.assign({}, ...Object.values(leafPathsOf(response))), valuesOf };
}
const pathOf = (binding) => (typeof binding === "string" ? binding : binding.path);
const unique = (list, what) => assert.strictEqual(new Set(list).size, list.length, `${what}: ${list}`);

test("STATES: entries with label, group and a binding that fits the schema", async () => {
  const { STATES } = await telemetryList();
  const { types, valuesOf } = schema();
  assert.ok(STATES.length > 0);
  for (const entry of STATES) {
    const { label, group, binding } = entry;
    assert.deepStrictEqual(Object.keys(entry).sort(), ["binding", "group", "label"]);
    assert.ok([label, group].every((text) => typeof text === "string" && text.trim()), JSON.stringify(entry));
    if (typeof binding === "string") {
      assert.strictEqual(types[binding], "bool", binding);
      continue;
    }
    assert.deepStrictEqual(Object.keys(binding).sort(), ["on", "path"], label);
    assert.strictEqual(types[binding.path], "enum", binding.path);
    assert.ok(Array.isArray(binding.on) && binding.on.length > 0, label);
    for (const value of binding.on) {
      assert.ok(valuesOf(binding.path).includes(value), `${label}: ${value}`);
      assert.ok(!value.endsWith("_UNSPECIFIED"), `${label}: ${value}`);
    }
  }
});

test("READY and COUNTS: paths of the schema with the right type", async () => {
  const { READY, COUNTS } = await telemetryList();
  const { types } = schema();
  for (const entry of READY) {
    assert.deepStrictEqual(Object.keys(entry).sort(), ["binding", "label"]);
    assert.ok(typeof entry.label === "string" && entry.label.trim());
    assert.strictEqual(types[entry.binding], "bool", String(entry.binding));
  }
  assert.ok(READY.some((r) => r.binding === `${S}master_mode.spooled`));
  assert.deepStrictEqual(COUNTS, [[DECOY, "Decoys"], [NOISE, "Noise"]]);
  for (const [path] of COUNTS) assert.strictEqual(types[path], "uint32");
});

test("STATES and READY: labels and bindings are unique", async () => {
  const { STATES, READY, bindingKey } = await telemetryList();
  for (const [what, list] of [["STATES", STATES], ["READY", READY]]) {
    unique(list.map((e) => e.label), what);
    unique(list.map((e) => bindingKey(e.binding)), what);
  }
});

test("STATES and READY: without values that do not tell the state", async () => {
  const { STATES, READY } = await telemetryList();
  for (const { binding } of [...STATES, ...READY]) {
    assert.ok(!/\.active$|ifcs_proximity_assist|ifcs_stability|doors\.lock_state/.test(pathOf(binding)), pathOf(binding));
  }
});

test("STATES: the usual ship systems are there", async () => {
  const { STATES } = await telemetryList();
  const bindings = STATES.map((s) => s.binding);
  for (const path of ["power.weapons", "power.engines", "power.shield_generators", "power.powerplants", "lights_enabled",
    "flight.settings.ifcs_esp.enabled", "flight.settings.ifcs_coupled.enabled"]) assert.ok(bindings.includes(S + path), path);
  assert.ok(bindings.some((b) => b.path === GEAR && b.on.includes(DEPLOYED)), "landing gear");
  assert.ok(bindings.some((b) => b.path === `${S}master_mode.mode` && b.on.join() === "VEHICLE_MASTER_MODE_NAVIGATION"), "NAV");
});

test("bindingKey: the same for bindings with the same meaning, else different", async () => {
  const { bindingKey } = await telemetryList();
  assert.strictEqual(bindingKey(null), "");
  const groups = [
    [PATH], [GEAR], [{ path: PATH, on: "A" }, { path: PATH, on: ["A"] }, { on: ["A"], path: PATH }],
    [{ path: GEAR, on: ["A"] }], [{ path: PATH, on: ["A", "B"] }, { path: PATH, on: ["B", "A"] }], [{ path: PATH, on: ["A,B"] }],
    [{ path: PATH, on: [1] }, { path: PATH, on: 1 }], [{ path: PATH, on: ["1"] }], [{ path: PATH, on: ["true"] }],
  ];
  const keys = groups.map((group) => {
    const found = [...new Set(group.map(bindingKey))];
    assert.strictEqual(found.length, 1, JSON.stringify(group));
    assert.ok(typeof found[0] === "string" && found[0]);
    return found[0];
  });
  unique(keys, "keys");
});

test("bindingKey: does not change the binding", async () => {
  const { bindingKey } = await telemetryList();
  const binding = { path: PATH, on: ["B", "A"] };
  bindingKey(binding);
  assert.deepStrictEqual(binding, { path: PATH, on: ["B", "A"] });
});

// ---- options.js: form values ----

const NO_HOLD = { on: false, keys: [], holdMs: "", label: "" };

test("optionValues: defaults where the config has nothing", async () => {
  const { optionValues } = await options();
  const COMMON = { action: "", onFoot: false, spaceBefore: false };
  assert.deepStrictEqual(optionValues(shown("btn")), { hold: NO_HOLD, count: [], ...COMMON, span: 1 });
  assert.deepStrictEqual(optionValues(shown("free")), {
    telemetry: null, requires: "", initial: false, segments: { off: "", on: "" }, readyWhen: null, ...COMMON, global: false, span: 1,
  });
  assert.deepStrictEqual(optionValues(shown("cyc")), { states: "1ST, 3RD, FREE", initial: 0, ...COMMON, global: false });
  assert.deepStrictEqual(optionValues(shown("gauge")), { value: PATH, warn: "", critical: "", span: 1, spaceBefore: false });
  assert.deepStrictEqual(optionValues(shown("boost")), { onFoot: false, spaceBefore: false });
});

test("optionValues: the stored values", async () => {
  const { optionValues } = await options();
  assert.deepStrictEqual(optionValues(shown("full")), {
    hold: { on: true, keys: ["LeftAlt", "U"], holdMs: "900", label: "MAX" }, count: [DECOY, NOISE], action: "v_x", onFoot: true, span: 2, spaceBefore: true,
  });
  assert.deepStrictEqual(optionValues(shown("tap")).hold, { ...NO_HOLD, on: true });
  assert.deepStrictEqual(optionValues(shown("tap")).count, [DECOY]);
  const halves = optionValues(shown("halves"));
  assert.deepStrictEqual(halves.segments, { off: "SCM", on: "NAV" });
  assert.deepStrictEqual(halves.telemetry, { path: GEAR, on: DEPLOYED });
  assert.deepStrictEqual([halves.readyWhen, halves.initial, halves.global], [`${S}master_mode.spooled`, true, true]);
  assert.strictEqual(optionValues(shown("slave")).requires, "master");
  assert.strictEqual(optionValues(shown("last")).initial, 2);
});

test("optionValues: percent without floating point remains", async () => {
  const { optionValues } = await options();
  for (const [warn, text] of [[0.5, "50"], [0.07, "7"], [0.28, "28"], [0.29, "29"], [0.57, "57"], [0.555, "55.5"], [0.125, "12.5"], [1, "100"], [0, "0"]]) {
    const widget = shown("gauge");
    widget.options.warn = warn;
    assert.strictEqual(optionValues(widget).warn, text);
  }
});

test("optionValues: the draft wins, foreign names are ignored, the input stays", async () => {
  const { optionValues } = await options();
  const widget = shown("full");
  const draft = { action: "", hold: { ...NO_HOLD, on: true }, label: "X", telemetry: PATH, states: "A" };
  const before = structuredClone([widget, draft]);
  const values = optionValues(widget, draft);
  assert.deepStrictEqual(values, { ...optionValues(widget), action: "", hold: { ...NO_HOLD, on: true } });
  assert.deepStrictEqual([widget, draft], before);
});

// ---- options.js: operation ----

test("optionsOp: null without a change, also if the draft has the stored values", async () => {
  const { optionsOp, optionValues } = await options();
  for (const id of IDS) {
    const widget = shown(id);
    for (const draft of [undefined, {}, optionValues(widget)]) assert.strictEqual(optionsOp(widget, draft), null, `${id} ${JSON.stringify(draft)}`);
    for (const [name, value] of Object.entries(optionValues(widget))) assert.strictEqual(optionsOp(widget, { [name]: value }), null, `${id} ${name}`);
  }
});

test("optionsOp: spaces around texts are no change", async () => {
  const { optionsOp } = await options();
  for (const [id, draft] of [
    ["full", { action: " v_x " }], ["full", { hold: { on: true, keys: ["LeftAlt", "U"], holdMs: " 900 ", label: " MAX " } }], ["btn", { action: "  " }],
    ["halves", { segments: { off: " SCM", on: "NAV " } }], ["free", { segments: { off: " ", on: "" } }], ["cyc", { states: " 1ST,3RD ,  FREE " }],
    ["limits", { warn: " 7 " }], ["gauge", { critical: " " }], ["btn", { hold: { ...NO_HOLD, keys: ["U"], label: "X" } }],
  ]) assert.strictEqual(optionsOp(shown(id), draft), null, `${id} ${JSON.stringify(draft)}`);
});

test("optionsOp: only the changed options, foreign names are ignored", async () => {
  const { optionsOp, optionValues } = await options();
  const widget = shown("full");
  assert.deepStrictEqual(optionsOp(widget, { ...optionValues(widget), action: "v_new", label: "X", states: "A,B" }), { op: "setOptions", id: "full", options: { action: "v_new" } });
});

test("optionsOp: hold with only the filled in parts", async () => {
  const hold = (over) => ({ hold: { ...NO_HOLD, on: true, ...over } });
  await saves("btn", hold({}), { hold: {} });
  await saves("btn", hold({ keys: ["U"] }), { hold: { keys: ["U"] } });
  await saves("btn", hold({ holdMs: "1500", label: " TO MAX " }), { hold: { holdMs: 1500, label: "TO MAX" } });
  await saves("full", hold({ label: "MIN" }), { hold: { label: "MIN" } });
  await saves("full", { hold: { on: false, keys: ["U"], holdMs: "900", label: "MAX" } }, { hold: undefined });
});

test("optionsOp: count as nothing, one path or a list", async () => {
  await saves("full", { count: [] }, { count: undefined });
  await saves("full", { count: [NOISE] }, { count: NOISE });
  await saves("btn", { count: [DECOY, NOISE] }, { count: [DECOY, NOISE] });
});

test("optionsOp: fields of a toggle", async () => {
  await saves("free", { telemetry: { path: GEAR, on: [DEPLOYED] }, requires: "master", initial: true, global: true },
    { telemetry: { path: GEAR, on: [DEPLOYED] }, requires: "master", initial: true, global: true });
  await saves("free", { segments: { off: " OFF ", on: "ON" }, readyWhen: `${S}master_mode.spooled` }, { segments: ["OFF", "ON"], readyWhen: `${S}master_mode.spooled` });
  await saves("slave", { requires: "" }, { requires: undefined });
  await saves("halves", { telemetry: null, readyWhen: null, initial: false, global: false }, { telemetry: undefined, readyWhen: undefined, initial: undefined, global: undefined });
});

test("optionsOp: without both texts the halves and their pulse are gone", async () => {
  const [, widget] = await save("halves", { segments: { off: "", on: " " } });
  assert.ok(!("segments" in widget) && !("readyWhen" in widget));
});

test("optionsOp: fields of a cycle", async () => {
  await saves("cyc", { states: " A , B,, ,C D," }, { states: ["A", "B", "C D"] });
  await saves("cyc", { states: "A, B, C, D", initial: 3, action: " v_new " }, { states: ["A", "B", "C", "D"], initial: 3, action: "v_new" });
  await saves("last", { initial: 0, action: "" }, { initial: undefined, action: undefined });
  await saves("last", { states: "A, B" }, { states: ["A", "B"], initial: undefined });
});

test("optionsOp: percent with point or comma, empty removes it", async () => {
  await saves("gauge", { warn: "50", critical: "7" }, { warn: 0.5, critical: 0.07 });
  await saves("gauge", { warn: "55,5", critical: "12.5" }, { warn: 0.555, critical: 0.125 });
  await saves("gauge", { critical: "0" }, { critical: 0 });
  await saves("limits", { warn: "", critical: "" }, { warn: undefined, critical: undefined });
  await saves("gauge", { value: `${S}shields.level` }, { value: `${S}shields.level` });
});

test("optionsOp: true, false and the width", async () => {
  await saves("btn", { onFoot: true, spaceBefore: true, span: 6 }, { onFoot: true, spaceBefore: true, span: 6 });
  await saves("full", { onFoot: false, spaceBefore: false, span: 1 }, { onFoot: undefined, spaceBefore: undefined, span: undefined });
});

test("optionsOp: a text that is no number goes on as text and is rejected", async () => {
  const { optionsOp } = await options();
  const rejected = (op) => assert.strictEqual(applyEdits(clean(config()), [op]).ok, false, JSON.stringify(op));
  for (const text of ["abc", "1.2.3", "5,5,5", "50 %", "1 0", "--"]) {
    const op = optionsOp(shown("gauge"), { warn: text });
    assert.deepStrictEqual([typeof op.options.warn, Object.keys(op.options)], ["string", ["warn"]], text);
    rejected(op);
    const hold = optionsOp(shown("btn"), { hold: { ...NO_HOLD, on: true, holdMs: text } });
    assert.strictEqual(typeof hold.options.hold.holdMs, "string", text);
    rejected(hold);
  }
});

test("optionsOp: incomplete input is passed on and rejected, never lost", async () => {
  const { optionsOp } = await options();
  for (const [id, draft] of [["free", { segments: { off: "A", on: "" } }], ["free", { segments: { off: "", on: "B" } }], ["cyc", { states: "" }], ["cyc", { states: "ONLY" }]]) {
    const op = optionsOp(shown(id), draft);
    assert.ok(op, JSON.stringify(draft));
    assert.strictEqual(applyEdits(clean(config()), [op]).ok, false, JSON.stringify(op));
  }
});

test("optionsOp: every state, ready value and counter of the lists can be saved", async () => {
  const { STATES, READY, COUNTS } = await telemetryList();
  for (const { binding } of STATES) for (const id of ["free", "ind"]) {
    if (id === "ind" && binding === `${S}power.engines`) continue; // already stored
    await saves(id, { telemetry: binding }, { telemetry: binding });
  }
  for (const { binding } of READY) await saves("free", { segments: { off: "A", on: "B" }, readyWhen: binding }, { segments: ["A", "B"], readyWhen: binding });
  for (const [path] of COUNTS) await saves("btn", { count: [path] }, { count: path });
});

// ---- options.js: lists ----

test("moreCount: set options besides telemetry, states and value, defaults do not count", async () => {
  const { moreCount } = await options();
  assert.deepStrictEqual(Object.fromEntries(IDS.map((id) => [id, moreCount(shown(id))])), {
    btn: 0, full: 6, tap: 2, odd: 2, free: 0, master: 0, slave: 1, halves: 4, loose: 1, ind: 0,
    cyc: 0, last: 2, comma: 0, gauge: 0, limits: 3, thirds: 2, boost: 0, quantum: 0, shield: 0,
  });
});

test("masterOptions: toggles without a master in config order, not the widget itself", async () => {
  const { masterOptions } = await options();
  const v = view();
  v[1].panels[0].widgets.push({ ...shown("free"), id: "far", label: "FAR" });
  const all = [["free", "FREE (std)"], ["master", "MASTER (std)"], ["halves", "HALVES (std)"], ["loose", "LOOSE (std)"], ["ind", "IND (std)"], ["far", "FAR (rest)"]];
  for (const id of ["free", "slave", "ind"]) assert.deepStrictEqual(masterOptions(v, shown(id)), all.filter(([other]) => other !== id), id);
  v[0].panels[1].title = "POWER";
  assert.deepStrictEqual(masterOptions(v, shown("free"))[0], ["master", "MASTER (POWER)"]);
});

test("masterOptions: every one can be saved", async () => {
  const { masterOptions } = await options();
  const list = masterOptions(view(), shown("free"));
  assert.ok(list.length > 0);
  for (const [requires] of list) await saves("free", { requires }, { requires });
});

test("hasDependents: only for a toggle others need", async () => {
  const { hasDependents } = await options();
  assert.strictEqual(hasDependents(view(), "master"), true);
  for (const id of [...IDS.filter((i) => i !== "master"), "nope", "", "__proto__"]) assert.strictEqual(hasDependents(view(), id), false, id);
});

// ---- newWidget.js: live state of a toggle ----

const SEND = { mode: "keys", keys: ["N"], perState: false, trigger: "v_x", on: "v_on", off: "v_off" };
const LIVE = { path: GEAR, on: [DEPLOYED] };
const TYPES = ["button", "toggle", "cycle", "boost", "gauge", "shield", "quantum"];
const draftOf = (type, send = {}, over = {}) => ({ type, label: "X", place: "panel:std", states: "A,B", send: { ...SEND, ...send }, ...over });

test("newWidgetValues: no live state at first, the draft wins", async () => {
  const { newWidgetValues } = await newWidget();
  for (const draft of [undefined, {}, { type: "toggle" }]) assert.strictEqual(newWidgetValues(draft).telemetry, null);
  assert.deepStrictEqual(newWidgetValues({ type: "toggle", telemetry: LIVE }).telemetry, LIVE);
});

test("newWidgetValues: sending nothing is possible only on toggles", async () => {
  const { newWidgetValues } = await newWidget();
  const modes = Object.fromEntries(TYPES.map((type) => [type, newWidgetValues(draftOf(type, { mode: "none" })).send.mode]));
  assert.strictEqual(modes.toggle, "none");
  for (const type of ["button", "cycle", "boost"]) assert.strictEqual(modes[type], "keys", type);
  assert.strictEqual(modes.quantum, "action");
});

test("newWidgetOp: a toggle that sends nothing has only its live state", async () => {
  const { newWidgetOp } = await newWidget();
  for (const telemetry of [`${S}lights_enabled`, LIVE]) {
    const op = newWidgetOp(view(), draftOf("toggle", { mode: "none" }, { telemetry }));
    assert.deepStrictEqual(op.widget, { type: "toggle", label: "X", options: { telemetry } });
    const { config: after, created } = applyEdits(clean(config()), [op]);
    assert.deepStrictEqual(widgetsOf(after.pages).find((w) => w.id === created.widget), { type: "toggle", id: created.widget, label: "X", telemetry });
  }
});

test("newWidgetOp: a toggle that sends something has options only with a live state", async () => {
  const { newWidgetOp } = await newWidget();
  for (const [mode, send] of [["keys", { keys: ["N"] }], ["action", { trigger: "v_x" }]]) {
    const widget = (telemetry) => newWidgetOp(view(), draftOf("toggle", { mode }, { telemetry })).widget;
    assert.deepStrictEqual(widget(null), { type: "toggle", label: "X", send });
    assert.deepStrictEqual(widget(LIVE), { type: "toggle", label: "X", send, options: { telemetry: LIVE } });
    assert.strictEqual(applyEdits(clean(config()), [newWidgetOp(view(), draftOf("toggle", { mode }, { telemetry: LIVE }))]).ok, true);
  }
});

test("newWidgetOp: sending nothing without a live state is not accepted", async () => {
  const { newWidgetOp } = await newWidget();
  const op = newWidgetOp(view(), draftOf("toggle", { mode: "none" }, { telemetry: null }));
  if (op) {
    assert.ok(!("send" in op.widget), JSON.stringify(op));
    assert.strictEqual(applyEdits(clean(config()), [op]).ok, false);
  }
});

test("newWidgetOp: other types ignore the live state", async () => {
  const { newWidgetOp } = await newWidget();
  for (const type of TYPES.filter((t) => t !== "toggle")) {
    const op = newWidgetOp(view(), draftOf(type, { mode: "none" }, { telemetry: LIVE }));
    assert.ok(!("telemetry" in (op.widget.options ?? {})), type);
    assert.strictEqual(applyEdits(clean(config()), [op]).ok, true, `${type}: ${JSON.stringify(op)}`);
  }
});
