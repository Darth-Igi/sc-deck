// Unit tests: node --test test/editorAdd.test.mjs
// Places and the form "New widget" of the editor -> operations (docs/adr/0025, 0026).
// Every operation is applied with the real configEdit.js. Moving: test/editorStructure.test.mjs
import { test } from "node:test";
import assert from "assert";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { applyEdits, editableFields, editorView } = require("../configEdit.js");
// Loaded per test, so every test is red on its own while something is missing
const structure = () => import("../src/editor/structure.js");
const newWidget = () => import("../src/editor/newWidget.js");

const button = (id) => ({ type: "button", id, label: "X", keys: ["N"] });
// columns: SHIP = POWER | misc over DOORS; ops (no title) = BEAM
const config = () => ({
  pages: [
    { id: "ship", title: "SHIP", panels: [
      { id: "power", title: "POWER", widgets: [button("p1"), button("p2")] },
      { id: "misc", widgets: [button("m1")] },
      { id: "doors", title: "DOORS", stack: true, widgets: [button("d1")] },
    ] },
    { id: "ops", panels: [{ id: "beam", title: "BEAM", widgets: [button("b1")] }] },
  ],
});
const view = () => editorView(config());
const UNKNOWN = ["nope", "", "__proto__", "constructor", null, undefined];
const BAD_PLACES = [...UNKNOWN, "power", "panel:nope", "panel:ship", "panel:", "new-panel:nope", "new-panel:power", "new-panel:", "new-panel"];

function apply(op) {
  const result = applyEdits(config(), [op]);
  assert.strictEqual(result.ok, true, `${JSON.stringify(op)}: ${JSON.stringify(result)}`);
  return result;
}
const layoutOf = (cfg) => cfg.pages.map((p) => [p.title, p.panels.map((pl) => `${pl.stack ? "+" : ""}${pl.id}:${pl.widgets.map((w) => w.id)}`)]);

const OPTIONS = [
  ["panel:power", "SHIP → POWER"], ["panel:misc", "SHIP → misc"], ["panel:doors", "SHIP → DOORS"], ["new-panel:ship", "New panel on SHIP"],
  ["panel:beam", "ops → BEAM"], ["new-panel:ops", "New panel on ops"],
  ["new-page", "New panel on a new page"],
];

// ---- structure.js: places ----

test("placeOptions: panels, then a new panel per page, a new page at the end", async () => {
  const { placeOptions } = await structure();
  assert.deepStrictEqual(placeOptions(view()), OPTIONS);
});

test("placeOptions: without the given panel, its page still offers a new one", async () => {
  const { placeOptions } = await structure();
  for (const id of ["misc", "beam"]) {
    assert.deepStrictEqual(placeOptions(view(), id), OPTIONS.filter(([key]) => key !== `panel:${id}`));
  }
});

test("placeOf: the end of a panel, a new last column, a new last page", async () => {
  const { placeOf } = await structure();
  const newPanel = { title: "NEW PANEL", columns: 3 };
  assert.deepStrictEqual(placeOf(view(), "panel:power"), { panel: "power", index: 2 });
  assert.deepStrictEqual(placeOf(view(), "panel:doors"), { panel: "doors", index: 1 });
  assert.deepStrictEqual(placeOf(view(), "new-panel:ship"), { page: "ship", column: 2, newPanel });
  assert.deepStrictEqual(placeOf(view(), "new-panel:ops"), { page: "ops", column: 1, newPanel });
  assert.deepStrictEqual(placeOf(view(), "new-page"), { newPage: { title: "NEW PAGE" }, index: 2, newPanel });
});

test("placeOf: takes over the given titles", async () => {
  const { placeOf } = await structure();
  const titles = { panelTitle: "GUNS", pageTitle: "COMBAT" };
  const newPanel = { title: "GUNS", columns: 3 };
  assert.deepStrictEqual(placeOf(view(), "panel:power", titles), { panel: "power", index: 2 });
  assert.deepStrictEqual(placeOf(view(), "new-panel:ops", titles), { page: "ops", column: 1, newPanel });
  assert.deepStrictEqual(placeOf(view(), "new-page", titles), { newPage: { title: "COMBAT" }, index: 2, newPanel });
});

test("placeOf: null for unknown places", async () => {
  const { placeOf } = await structure();
  for (const key of BAD_PLACES) assert.strictEqual(placeOf(view(), key), null, String(key));
});

test("placeOf: finds every option, also if ids contain a colon", async () => {
  const { placeOf, placeOptions } = await structure();
  const cfg = config();
  cfg.pages[0].id = "a:b";
  cfg.pages[0].panels[0].id = "c:d";
  const v = editorView(cfg);
  for (const [key] of placeOptions(v)) assert.notStrictEqual(placeOf(v, key), null, key);
  assert.strictEqual(placeOf(v, "panel:c:d").panel, "c:d");
  assert.strictEqual(placeOf(v, "new-panel:a:b").page, "a:b");
});

test("widgetToPlace: moves the widget to every other place", async () => {
  const { widgetToPlace } = await structure();
  const moved = (id, key) => layoutOf(apply(widgetToPlace(view(), id, key)).config);
  assert.deepStrictEqual(moved("p1", "panel:misc"), [["SHIP", ["power:p2", "misc:m1,p1", "+doors:d1"]], [undefined, ["beam:b1"]]]);
  assert.deepStrictEqual(moved("p1", "new-panel:ship"), [["SHIP", ["power:p2", "misc:m1", "+doors:d1", "panel-1:p1"]], [undefined, ["beam:b1"]]]);
  assert.deepStrictEqual(moved("p1", "new-panel:ops"), [["SHIP", ["power:p2", "misc:m1", "+doors:d1"]], [undefined, ["beam:b1", "panel-1:p1"]]]);
  assert.deepStrictEqual(moved("p1", "new-page"),
    [["SHIP", ["power:p2", "misc:m1", "+doors:d1"]], [undefined, ["beam:b1"]], ["NEW PAGE", ["panel-1:p1"]]]);
});

test("widgetToPlace: the only widget of a panel or page can go to a new one", async () => {
  const { widgetToPlace } = await structure();
  const moved = (id, key) => layoutOf(apply(widgetToPlace(view(), id, key)).config);
  assert.deepStrictEqual(moved("m1", "new-panel:ship")[0], ["SHIP", ["power:p1,p2", "doors:d1", "panel-1:m1"]]);
  assert.deepStrictEqual(moved("b1", "new-page").map(([title]) => title), ["SHIP", "NEW PAGE"]);
});

test("widgetToPlace: null for the own panel and anything unknown", async () => {
  const { widgetToPlace } = await structure();
  for (const [id, key] of [["p1", "panel:power"], ["p2", "panel:power"], ["b1", "panel:beam"]]) assert.strictEqual(widgetToPlace(view(), id, key), null, id);
  for (const id of [...UNKNOWN, "ship", "power"]) assert.strictEqual(widgetToPlace(view(), id, "new-page"), null, String(id));
  for (const key of BAD_PLACES) assert.strictEqual(widgetToPlace(view(), "p1", key), null, String(key));
});

test("panelToNewPage: to a new last page", async () => {
  const { panelToNewPage } = await structure();
  assert.deepStrictEqual(panelToNewPage(view(), "doors"), { op: "movePanel", id: "doors", to: { newPage: { title: "NEW PAGE" }, index: 2 } });
  assert.deepStrictEqual(layoutOf(apply(panelToNewPage(view(), "doors")).config),
    [["SHIP", ["power:p1,p2", "misc:m1"]], [undefined, ["beam:b1"]], ["NEW PAGE", ["doors:d1"]]]);
  for (const id of [...UNKNOWN, "ship", "p1"]) assert.strictEqual(panelToNewPage(view(), id), null, String(id));
});

test("places: the view is not changed", async () => {
  const s = await structure();
  const v = view();
  s.placeOptions(v, "misc");
  for (const [key] of OPTIONS) {
    s.placeOf(v, key);
    s.widgetToPlace(v, "p1", key);
  }
  s.panelToNewPage(v, "doors");
  assert.deepStrictEqual(v, view());
});

// ---- newWidget.js: lists ----

const TYPES = ["button", "toggle", "cycle", "boost", "gauge", "shield", "quantum"];

test("WIDGET_TYPES: all types with their texts", async () => {
  const { WIDGET_TYPES } = await newWidget();
  assert.deepStrictEqual(WIDGET_TYPES, [
    ["button", "Button"], ["toggle", "Toggle"], ["cycle", "Cycle"], ["boost", "Boost"],
    ["gauge", "Gauge"], ["shield", "Shields"], ["quantum", "Quantum drive"],
  ]);
});

test("fieldsOf: what a type can send, a cycle only keys", async () => {
  const { fieldsOf } = await newWidget();
  assert.deepStrictEqual(Object.fromEntries(TYPES.map((type) => [type, fieldsOf(type)])), {
    button: ["keys", "trigger"], toggle: ["keys", "trigger", "triggerPerState"], cycle: ["keys"], boost: ["keys"],
    gauge: [], shield: [], quantum: ["trigger"],
  });
});

test("fieldsOf: matches editableFields", async () => {
  const { fieldsOf } = await newWidget();
  for (const type of TYPES.filter((t) => t !== "cycle")) {
    const fields = editableFields({ type, id: "x", label: "X", ...(type !== "gauge" && type !== "shield" && type !== "quantum" && { keys: ["N"] }) });
    assert.deepStrictEqual(fieldsOf(type), fields.filter((f) => f !== "label" && f !== "accent"), type);
  }
});

test("GAUGE_VALUES: hull, fuel and shields, every path is in the schema", async () => {
  const { GAUGE_VALUES } = await newWidget();
  assert.deepStrictEqual(GAUGE_VALUES, [
    ["vehicle.state.health", "Hull"],
    ["vehicle.state.flight.instruments.hydrogen_fuel", "Hydrogen fuel"],
    ["vehicle.state.flight.instruments.quantum_fuel", "Quantum fuel"],
    ["vehicle.state.shields.level", "Shields"],
  ]);
  const protobuf = require("protobufjs");
  const { FileDescriptorSet } = require("protobufjs/ext/descriptor");
  const { leafPathsOf } = require("../telemetry.js");
  const file = new URL("fixtures/telemetry/schema-5.0.205.33738.desc", import.meta.url);
  const root = protobuf.Root.fromDescriptor(FileDescriptorSet.decode(fs.readFileSync(file))).resolveAll();
  const paths = Object.assign({}, ...Object.values(leafPathsOf(root.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse"))));
  for (const [path] of GAUGE_VALUES) assert.ok(path in paths, path);
});

// ---- newWidget.js: values ----

const SEND = { mode: "keys", keys: [], perState: false, trigger: "", on: "", off: "" };
const DEFAULTS = {
  type: "button", label: "", place: "", panelTitle: "NEW PANEL", pageTitle: "NEW PAGE", send: SEND, states: "", value: "vehicle.state.health",
  telemetry: null,
};

test("newWidgetValues: defaults without a draft", async () => {
  const { newWidgetValues } = await newWidget();
  assert.deepStrictEqual(newWidgetValues(undefined), DEFAULTS);
  assert.deepStrictEqual(newWidgetValues({}), DEFAULTS);
});

test("newWidgetValues: the draft wins, also with empty texts", async () => {
  const { newWidgetValues } = await newWidget();
  const send = { mode: "action", keys: ["N"], perState: true, trigger: "v_x", on: "v_on", off: "v_off" };
  const draft = { type: "toggle", label: " L ", place: "new-page", panelTitle: "", pageTitle: "Q", send, states: "A,B", value: "vehicle.state.shields.level", telemetry: "vehicle.state.lights_enabled" };
  const before = structuredClone(draft);
  assert.deepStrictEqual(newWidgetValues(draft), draft);
  assert.deepStrictEqual(draft, before, "draft unchanged");
  assert.deepStrictEqual(newWidgetValues({ label: "L" }), { ...DEFAULTS, label: "L" });
});

test("newWidgetValues: the mode fits the type, whatever the draft says", async () => {
  const { newWidgetValues } = await newWidget();
  const mode = (type, wanted) => newWidgetValues({ type, send: { ...SEND, mode: wanted } }).send.mode;
  for (const wanted of ["keys", "action"]) {
    for (const type of ["button", "toggle"]) assert.strictEqual(mode(type, wanted), wanted, type);
    for (const type of ["cycle", "boost"]) assert.strictEqual(mode(type, wanted), "keys", type);
    assert.strictEqual(mode("quantum", wanted), "action");
  }
  assert.strictEqual(newWidgetValues({ type: "quantum" }).send.mode, "action");
});

test("newWidgetValues: separate actions per state only on toggles", async () => {
  const { newWidgetValues } = await newWidget();
  for (const type of TYPES) {
    const { send } = newWidgetValues({ type, send: { ...SEND, mode: "action", perState: true } });
    assert.strictEqual(send.perState, type === "toggle", type);
  }
});

test("newWidgetValues: keys and actions stay when the type cannot use them", async () => {
  const { newWidgetValues } = await newWidget();
  const send = { ...SEND, keys: ["N"], trigger: "v_x", on: "v_on", off: "v_off" };
  for (const type of TYPES) {
    const { mode, perState, ...rest } = newWidgetValues({ type, send }).send;
    assert.deepStrictEqual(rest, { keys: ["N"], trigger: "v_x", on: "v_on", off: "v_off" }, type);
  }
});

// ---- newWidget.js: operation ----

const FULL = { keys: ["LeftAlt", "N"], trigger: "v_x", on: "v_on", off: "v_off" };
const draftOf = (type, send = {}, over = {}) =>
  ({ type, label: "X", place: "panel:misc", send: { ...SEND, ...FULL, ...send }, states: "A,B", ...over });

test("newWidgetOp: exactly the parts the type needs", async () => {
  const { newWidgetOp } = await newWidget();
  const widget = (type, send, over) => {
    const op = newWidgetOp(view(), draftOf(type, send, over));
    assert.deepStrictEqual({ op: op.op, to: op.to, keys: Object.keys(op).sort() }, { op: "addWidget", to: { panel: "misc", index: 1 }, keys: ["op", "to", "widget"] });
    return op.widget;
  };
  const keys = { keys: ["LeftAlt", "N"] };
  for (const type of ["button", "toggle"]) {
    assert.deepStrictEqual(widget(type), { type, label: "X", send: keys });
    assert.deepStrictEqual(widget(type, { mode: "action" }), { type, label: "X", send: { trigger: "v_x" } });
  }
  assert.deepStrictEqual(widget("toggle", { mode: "action", perState: true }), { type: "toggle", label: "X", send: { trigger: { on: "v_on", off: "v_off" } } });
  assert.deepStrictEqual(widget("button", { mode: "action", perState: true }).send, { trigger: "v_x" });
  assert.deepStrictEqual(widget("cycle", { mode: "action" }), { type: "cycle", label: "X", send: keys, options: { states: ["A", "B"] } });
  assert.deepStrictEqual(widget("boost", { mode: "action" }), { type: "boost", label: "X", send: keys });
  assert.deepStrictEqual(widget("quantum"), { type: "quantum", label: "X", send: { trigger: "v_x" } });
  assert.deepStrictEqual(widget("shield"), { type: "shield", label: "X" });
  assert.deepStrictEqual(widget("gauge"), { type: "gauge", label: "X", options: { value: "vehicle.state.health" } });
  assert.deepStrictEqual(widget("gauge", {}, { value: "vehicle.state.shields.level" }).options, { value: "vehicle.state.shields.level" });
});

test("newWidgetOp: the label is passed on as it is", async () => {
  const { newWidgetOp } = await newWidget();
  for (const label of ["  X ", "", "x".repeat(50)]) assert.strictEqual(newWidgetOp(view(), draftOf("shield", {}, { label })).widget.label, label);
});

test("newWidgetOp: states are split at commas, trimmed, without empty parts", async () => {
  const { newWidgetOp } = await newWidget();
  const states = (text) => newWidgetOp(view(), draftOf("cycle", {}, { states: text })).widget.options.states;
  assert.deepStrictEqual(states(" 1ST , 3RD P,,  ,FREE,"), ["1ST", "3RD P", "FREE"]);
  assert.deepStrictEqual(states("ONLY"), ["ONLY"]);
  assert.deepStrictEqual(states(""), []);
});

test("newWidgetOp: titles of a new panel and page come from the draft", async () => {
  const { newWidgetOp } = await newWidget();
  const to = (place, over) => newWidgetOp(view(), draftOf("shield", {}, { place, ...over })).to;
  assert.deepStrictEqual(to("new-panel:ship"), { page: "ship", column: 2, newPanel: { title: "NEW PANEL", columns: 3 } });
  assert.deepStrictEqual(to("new-page", { panelTitle: "GUNS", pageTitle: "COMBAT" }),
    { newPage: { title: "COMBAT" }, index: 2, newPanel: { title: "GUNS", columns: 3 } });
});

test("newWidgetOp: null without a place", async () => {
  const { newWidgetOp } = await newWidget();
  assert.strictEqual(newWidgetOp(view(), undefined), null);
  for (const place of BAD_PLACES) assert.strictEqual(newWidgetOp(view(), draftOf("button", {}, { place })), null, String(place));
});

test("newWidgetOp: every type can be created at every place", async () => {
  const { newWidgetOp, WIDGET_TYPES } = await newWidget();
  const sends = { toggle: [{}, { mode: "action" }, { mode: "action", perState: true }], button: [{}, { mode: "action" }] };
  for (const [type] of WIDGET_TYPES) {
    for (const send of sends[type] ?? [{}]) {
      for (const [place] of OPTIONS) {
        const { config: after, created } = apply(newWidgetOp(view(), draftOf(type, send, { place })));
        assert.strictEqual(after.pages.flatMap((p) => p.panels).flatMap((p) => p.widgets).find((w) => w.id === created.widget).type, type);
      }
    }
  }
});

test("newWidgetOp: every gauge value can be created, view and draft stay unchanged", async () => {
  const { newWidgetOp, GAUGE_VALUES } = await newWidget();
  for (const [value] of GAUGE_VALUES) {
    const v = view();
    const draft = draftOf("gauge", {}, { value });
    apply(newWidgetOp(v, draft));
    assert.deepStrictEqual(v, view());
    assert.deepStrictEqual(draft, draftOf("gauge", {}, { value }));
  }
});
