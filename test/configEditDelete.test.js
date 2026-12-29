// Unit tests: node --test test/configEditDelete.test.js
// Deleting widgets in the editor and its consequences (docs/adr/0025). Other changes: test/configEdit.test.js
const { test } = require("node:test");
const assert = require("assert");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");

// loaded per test, so that each one fails on its own while the module is missing
const mod = () => require("../configEdit");

const button = (id, over = {}) => ({ type: "button", id, label: id, keys: ["N"], ...over });
const toggle = (id, over = {}) => ({ type: "toggle", id, label: id, keys: ["P"], ...over });
const panel = (id, widgets, over = {}) => ({ id, title: id, widgets, ...over });
const page = (id, ...panels) => ({ id, title: id, panels });

const makeConfig = () => ({
  comment: "unknown field",
  telemetry: { enabled: true },
  pages: [
    page("ship",
      panel("power", [toggle("master"), toggle("wpn", { requires: "master" }), button("sel"), toggle("thr", { requires: "master", initial: true })], { rows: 2 }),
      panel("misc", [toggle("other"), toggle("free")], { columns: 2 })),
    page("ops", panel("mining", [button("laser")])),
    page("nav", panel("map", [button("map1"), toggle("slave", { requires: "master" })])),
  ],
  effects: {
    v_first: { master: true, wpn: false },
    v_other: { once: true, other: true },
    v_once: { once: true, master: false },
    v_only: { master: true },
  },
  autoPage: { MINING: "ops", COMBAT: "nav", SCANNING: "ops" },
});

const assertValid = (config) => assert.deepStrictEqual(validateConfig(config, Key).errors, []);
const del = (id) => ({ op: "deleteWidget", id });

/** Deletes with success; checks that the input stays untouched and the result is valid. */
function remove(config, ...ids) {
  assertValid(config);
  const before = JSON.stringify(config);
  const result = mod().applyEdits(config, ids.map(del));
  assert.strictEqual(result.ok, true, JSON.stringify(result));
  assert.strictEqual(JSON.stringify(config), before, "input config unchanged");
  assertValid(result.config);
  return result.config;
}

function assertRejected(config, ops) {
  const before = JSON.stringify(config);
  const result = mod().applyEdits(config, ops);
  assert.strictEqual(result.ok, false, `must be rejected: ${JSON.stringify(ops)}`);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0);
  assert.strictEqual(JSON.stringify(config), before, "input config unchanged");
}

/** Compares as text, so the order of the keys counts too. */
const assertSame = (actual, expected) => assert.strictEqual(JSON.stringify(actual, null, 1), JSON.stringify(expected, null, 1));

const impact = (over = {}) => ({
  requires: [], effects: [], removesPanel: false, removesPage: false, autoPage: [], shiftsRows: false, allowed: true, ...over,
});

// ---- deleteWidget ----

test("deleteWidget: removes only the widget if nothing refers to it", () => {
  const expected = makeConfig();
  expected.pages[0].panels[0].widgets.splice(2, 1);
  assertSame(remove(makeConfig(), "sel"), expected);
});

test("deleteWidget: removes requires on all pages and cleans the effects", () => {
  const expected = makeConfig();
  expected.pages[0].panels[0].widgets.shift();
  delete expected.pages[0].panels[0].widgets[0].requires;
  delete expected.pages[0].panels[0].widgets[2].requires;
  delete expected.pages[2].panels[0].widgets[1].requires;
  // v_once would only keep "once", v_only nothing
  expected.effects = { v_first: { wpn: false }, v_other: { once: true, other: true } };
  assertSame(remove(makeConfig(), "master"), expected);
});

test("deleteWidget: requires on another toggle stays", () => {
  const config = remove(makeConfig(), "wpn");
  assert.strictEqual(config.pages[0].panels[0].widgets.find((w) => w.id === "thr").requires, "master");
});

test("deleteWidget: once stays while the action still sets a toggle", () => {
  const config = makeConfig();
  config.effects.v_other.free = false;
  assert.deepStrictEqual(remove(config, "other").effects.v_other, { once: true, free: false });
});

test("deleteWidget: actions without the id stay, even with nothing but once", () => {
  const config = makeConfig();
  config.effects.v_odd = { once: true };
  assert.deepStrictEqual(remove(config, "other").effects.v_odd, { once: true });
});

test("deleteWidget: effects stays as an empty object", () => {
  const config = makeConfig();
  config.effects = { v_only: { master: true } };
  assert.deepStrictEqual(remove(config, "master").effects, {});
});

test("deleteWidget: missing effects and autoPage are not created", () => {
  const config = makeConfig();
  delete config.effects;
  delete config.autoPage;
  const result = remove(config, "laser");
  assert.ok(!("effects" in result) && !("autoPage" in result));
});

test("deleteWidget: an empty panel is removed", () => {
  const expected = makeConfig();
  expected.pages[0].panels.splice(1, 1);
  delete expected.effects.v_other;
  assertSame(remove(makeConfig(), "other", "free"), expected);
});

/** Page with three panels of one button each: a, b, c. */
const stacked = (a, b, c) => ({ pages: [page("p", panel("A", [button("a")], a), panel("B", [button("b")], b), panel("C", [button("c")], c))] });
const stacks = (config) => config.pages[0].panels.map((p) => [p.id, "stack" in p ? p.stack : "none"]);

test("deleteWidget: the panel after a removed column head loses its stack", () => {
  const config = remove(stacked({}, { stack: true }, { stack: true }), "a");
  assert.deepStrictEqual(stacks(config), [["B", "none"], ["C", true]]);
});

test("deleteWidget: this also holds in the middle of a page and for stack: false", () => {
  assert.deepStrictEqual(stacks(remove(stacked({}, {}, { stack: true }), "b")), [["A", "none"], ["C", "none"]]);
  assert.deepStrictEqual(stacks(remove(stacked({}, { stack: false }, { stack: true }), "b")), [["A", "none"], ["C", "none"]]);
});

test("deleteWidget: the panel after a removed stacked panel keeps its stack", () => {
  const config = remove(stacked({}, { stack: true }, { stack: true }), "b");
  assert.deepStrictEqual(stacks(config), [["A", "none"], ["C", true]]);
});

test("deleteWidget: a panel two places further keeps its stack", () => {
  const config = remove(stacked({}, {}, { stack: true }), "a");
  assert.deepStrictEqual(stacks(config), [["B", "none"], ["C", true]]);
});

test("deleteWidget: stack stays while the panel before still has widgets", () => {
  const config = stacked({}, { stack: true }, {});
  config.pages[0].panels[0].widgets.push(button("a2"));
  assert.deepStrictEqual(stacks(remove(config, "a")), [["A", "none"], ["B", true], ["C", "none"]]);
});

test("deleteWidget: an empty page is removed with all its autoPage entries", () => {
  const expected = makeConfig();
  expected.pages.splice(1, 1);
  expected.autoPage = { COMBAT: "nav" };
  assertSame(remove(makeConfig(), "laser"), expected);
});

test("deleteWidget: autoPage stays as an empty object", () => {
  const config = makeConfig();
  config.autoPage = { MINING: "ops" };
  assert.deepStrictEqual(remove(config, "laser").autoPage, {});
});

test("deleteWidget: the last widget of the last page is rejected", () => {
  assertRejected({ pages: [page("p", panel("A", [button("a")]))] }, [del("a")]);
});

test("deleteWidget: a batch that would empty the deck is rejected as a whole", () => {
  const config = () => ({ pages: [page("p", panel("A", [button("a")])), page("q", panel("B", [button("b")]))] });
  assertRejected(config(), [del("a"), del("b")]);
  assert.deepStrictEqual(remove(config(), "a").pages.map((p) => p.id), ["q"]);
});

test("deleteWidget: unknown ids, missing and additional fields are rejected", () => {
  for (const id of ["nope", "", "ship", "power", "once", "__proto__", "constructor", null, 1, ["sel"]]) assertRejected(makeConfig(), [del(id)]);
  assertRejected(makeConfig(), [{ op: "deleteWidget" }]);
  assertRejected(makeConfig(), [{ ...del("sel"), force: true }]);
});

test("deleteWidget: a deleted widget is unknown to the following ops", () => {
  assertRejected(makeConfig(), [del("sel"), del("sel")]);
  assertRejected(makeConfig(), [del("sel"), { op: "setLabel", id: "sel", label: "X" }]);
});

// ---- deletionImpact ----

test("deletionImpact: unknown id gives null", () => {
  for (const id of ["nope", "ship", "power", "", "__proto__", "constructor", null, undefined, 1]) {
    assert.strictEqual(mod().deletionImpact(makeConfig(), id), null, String(id));
  }
});

test("deletionImpact: widget without consequences", () => {
  assert.deepStrictEqual(mod().deletionImpact(makeConfig(), "map1"), impact());
});

test("deletionImpact: requires and effects in config order", () => {
  assert.deepStrictEqual(
    mod().deletionImpact(makeConfig(), "master"),
    impact({ requires: ["wpn", "thr", "slave"], effects: ["v_first", "v_once", "v_only"], shiftsRows: true }),
  );
});

test("deletionImpact: shiftsRows only in panels with rows and with widgets after it", () => {
  const shifts = (id) => mod().deletionImpact(makeConfig(), id).shiftsRows;
  assert.strictEqual(shifts("sel"), true);
  assert.strictEqual(shifts("thr"), false, "last widget of the panel");
  assert.strictEqual(shifts("other"), false, "panel with columns");
});

test("deletionImpact: last widget of a panel removes the panel, not the page", () => {
  assert.deepStrictEqual(mod().deletionImpact(stacked({}, {}, {}), "b"), impact({ removesPanel: true }));
});

test("deletionImpact: last widget of a page names the autoPage modes", () => {
  assert.deepStrictEqual(
    mod().deletionImpact(makeConfig(), "laser"),
    impact({ removesPanel: true, removesPage: true, autoPage: ["MINING", "SCANNING"] }),
  );
});

test("deletionImpact: the last widget of the last page is not allowed", () => {
  const config = { pages: [page("p", panel("A", [button("a")]))] };
  assert.deepStrictEqual(mod().deletionImpact(config, "a"), impact({ removesPanel: true, removesPage: true, allowed: false }));
});

test("deletionImpact: does not change the config", () => {
  const config = makeConfig();
  const before = JSON.stringify(config);
  for (const id of ["master", "laser", "other"]) mod().deletionImpact(config, id);
  assert.strictEqual(JSON.stringify(config), before);
});
