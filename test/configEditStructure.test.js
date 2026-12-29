// Unit tests: node --test test/configEditStructure.test.js
// Rebuilding the deck in the editor: moving, new panels and pages, duplicate ids (docs/adr/0026).
// Fields of a widget: test/configEdit.test.js, deleting widgets: test/configEditDelete.test.js
const { test } = require("node:test");
const assert = require("assert");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");
const mod = () => require("../configEdit");

const button = (id, over = {}) => ({ type: "button", id, label: id, keys: ["N"], ...over });
const toggle = (id, over = {}) => ({ type: "toggle", id, label: id, keys: ["P"], ...over });
const panel = (id, widgets, over = {}) => ({ id, title: id, widgets, ...over });
const page = (id, ...panels) => ({ id, title: id, panels });
const STACK = { stack: true };

const makeConfig = () => ({
  comment: "unknown field",
  telemetry: { enabled: true },
  pages: [
    page("ship",
      panel("power", [toggle("master"), toggle("wpn", { requires: "master" }), button("sel")], { rows: 2, columnWidth: 130, note: { by: "me" } }),
      panel("misc", [toggle("other", { span: 2 }), button("wide", { span: 4 }), button("plain")], { columns: 4, gap: 5, spread: true, weight: 1.5 }),
      panel("three", [button("t1", { span: 3 })])),
    page("ops", panel("mining", [button("laser", { span: 2, note: [1] })], { columns: 2 })),
    page("nav", panel("map", [button("map1"), toggle("slave", { requires: "master" })], { columns: 2 })),
  ],
  effects: { v_first: { master: true, wpn: false }, v_other: { once: true, other: true }, v_mixed: { slave: true, master: false } },
  autoPage: { MINING: "ops", COMBAT: "nav", SCANNING: "ops" },
});

/** Pages given as columns of panel ids; every panel holds one button "w<ID>". */
const layout = (pages) => ({
  pages: Object.entries(pages).map(([id, columns]) =>
    page(id, ...columns.flatMap((column) => column.map((p, row) => panel(p, [button(`w${p}`)], row > 0 ? STACK : {}))))),
});
/** The way back: { page: [[ids of a column], ...] }. */
const columnsOf = (config) =>
  Object.fromEntries(config.pages.map((p) => {
    const columns = [];
    for (const pl of p.panels) {
      if (pl.stack === true && columns.length > 0) columns.at(-1).push(pl.id);
      else columns.push([pl.id]);
    }
    return [p.id, columns];
  }));

const assertValid = (config) => assert.deepStrictEqual(validateConfig(config, Key).errors, []);
/** Compares as text, so the order of the keys counts too. */
const assertSame = (actual, expected, message) =>
  assert.strictEqual(JSON.stringify(actual, null, 1), JSON.stringify(expected, null, 1), message);

/** Applies ops that must succeed; checks that the input stays untouched and the result is valid. */
function run(config, ...ops) {
  assertValid(config);
  const before = JSON.stringify(config);
  const result = mod().applyEdits(config, ops);
  assert.strictEqual(result.ok, true, `${JSON.stringify(ops)}: ${JSON.stringify(result)}`);
  assert.strictEqual(JSON.stringify(config), before, "input config unchanged");
  assertValid(result.config);
  return result;
}
const edit = (config, ...ops) => run(config, ...ops).config;

/** Checks that `good` succeeds, so that the rejections below are not caused by an unknown op. */
function rejected(config, good, bad) {
  run(config, good);
  for (const op of bad) {
    const before = JSON.stringify(config);
    const what = `must be rejected: ${JSON.stringify(op)}`;
    const result = mod().applyEdits(config, [op]);
    assert.strictEqual(result.ok, false, what);
    assert.ok(Array.isArray(result.errors) && result.errors.length > 0 && result.errors.every((e) => typeof e === "string" && e), what);
    assert.ok(!("config" in result) && !("created" in result), what);
    assert.strictEqual(JSON.stringify(config), before, `input config unchanged: ${what}`);
  }
}

const moveWidget = (id, to) => ({ op: "moveWidget", id, to });
const movePanel = (id, to) => ({ op: "movePanel", id, to });
const movePage = (id, index) => ({ op: "movePage", id, index });
const setPageTitle = (id, title) => ({ op: "setPageTitle", id, title });
const setPanel = (id, values) => ({ op: "setPanel", id, values });
const deletePanel = (id) => ({ op: "deletePanel", id });
const deletePage = (id) => ({ op: "deletePage", id });
const del = (id) => ({ op: "deleteWidget", id });

const NEW = { title: "NEW", columns: 2 };
const panelOf = (config, id) => config.pages.flatMap((p) => p.panels).find((p) => p.id === id);
const widgetOf = (config, id) => config.pages.flatMap((p) => p.panels).flatMap((p) => p.widgets).find((w) => w.id === id);
const widgetIds = (config, id) => panelOf(config, id).widgets.map((w) => w.id);
const pageIds = (config) => config.pages.map((p) => p.id);

const BAD_IDS = ["nope", "", "__proto__", "constructor", "toString", null, undefined, 0, ["ship"], {}];
const BAD_NUMBERS = [-1, 0.5, "0", NaN, Infinity, true, undefined, [0], {}];
const BAD_TITLES = ["", "   ", "x".repeat(41), "A\nB", "A\tB", "A\0B", "A\x1bB", "A\x7fB", 1, true, undefined, ["X"], {}];

// ---- moveWidget: into an existing panel ----

test("moveWidget: within a panel, index counts after taking the widget out", () => {
  const order = (id, index) => widgetIds(edit(makeConfig(), moveWidget(id, { panel: "power", index })), "power");
  assert.deepStrictEqual(order("master", 1), ["wpn", "master", "sel"]);
  assert.deepStrictEqual(order("master", 2), ["wpn", "sel", "master"]);
  assert.deepStrictEqual(order("sel", 0), ["sel", "master", "wpn"]);
});

test("moveWidget: within a panel nothing but the order changes, span stays too", () => {
  const config = makeConfig();
  config.pages[0].panels[1].columns = 3; // "wide" now spans more than the panel has
  const expected = structuredClone(config);
  const { widgets } = expected.pages[0].panels[1];
  widgets.unshift(...widgets.splice(1, 1));
  assertSame(edit(config, moveWidget("wide", { panel: "misc", index: 0 })), expected);
});

test("moveWidget: into another panel, first, between and last", () => {
  for (const index of [0, 1, 2]) {
    const expected = makeConfig();
    const [moved] = expected.pages[0].panels[0].widgets.splice(2, 1);
    expected.pages[2].panels[0].widgets.splice(index, 0, moved);
    assertSame(edit(makeConfig(), moveWidget("sel", { panel: "map", index })), expected, `index ${index}`);
  }
});

test("moveWidget: requires and effects stay as they are", () => {
  const config = edit(makeConfig(), moveWidget("master", { panel: "map", index: 0 }));
  assert.strictEqual(widgetOf(config, "wpn").requires, "master");
  assert.strictEqual(widgetOf(config, "slave").requires, "master");
  assertSame(config.effects, makeConfig().effects);
  assertSame(widgetOf(config, "master"), toggle("master"));
});

test("moveWidget: the same place succeeds and changes nothing, also for the only widget", () => {
  for (const [id, to] of [["master", { panel: "power", index: 0 }], ["wide", { panel: "misc", index: 1 }], ["laser", { panel: "mining", index: 0 }]]) {
    const result = run(makeConfig(), moveWidget(id, to));
    assertSame(result.config, makeConfig(), id);
    assert.ok(!("created" in result));
  }
});

test("moveWidget: span is cut to the columns of the target panel", () => {
  const span = (id, target) => widgetOf(edit(makeConfig(), moveWidget(id, { panel: target, index: 0 })), id).span;
  assert.strictEqual(span("wide", "map"), 2);
  assert.strictEqual(span("wide", "three"), 3, "missing columns count as 3");
  assert.strictEqual(span("other", "three"), 2, "fits already");
});

test("moveWidget: span is removed if it becomes 1 or the target has rows", () => {
  const config = makeConfig();
  config.pages[2].panels[0].columns = 1;
  assert.ok(!("span" in widgetOf(edit(config, moveWidget("wide", { panel: "map", index: 0 })), "wide")), "one column");
  assert.ok(!("span" in widgetOf(edit(makeConfig(), moveWidget("wide", { panel: "power", index: 0 })), "wide")), "rows");
  const both = makeConfig();
  both.pages[0].panels[0].columns = 4;
  assert.ok(!("span" in widgetOf(edit(both, moveWidget("wide", { panel: "power", index: 0 })), "wide")), "rows and columns");
  assert.ok(!("span" in widgetOf(edit(makeConfig(), moveWidget("plain", { panel: "map", index: 0 })), "plain")), "none before, none after");
});

test("moveWidget: the other widgets of the target keep their span", () => {
  const config = makeConfig();
  config.pages[0].panels[1].columns = 3;
  assert.strictEqual(widgetOf(edit(config, moveWidget("sel", { panel: "misc", index: 0 })), "wide").span, 4);
});

test("moveWidget: an empty source panel disappears, the next one loses its stack", () => {
  const config = () => layout({ p: [["A", "B", "C"], ["D"]] });
  const after = edit(config(), moveWidget("wA", { panel: "D", index: 1 }));
  assert.deepStrictEqual(columnsOf(after), { p: [["B", "C"], ["D"]] });
  assert.ok(!("stack" in panelOf(after, "B")));
  assert.deepStrictEqual(columnsOf(edit(config(), moveWidget("wB", { panel: "D", index: 0 }))), { p: [["A", "C"], ["D"]] });
  assert.deepStrictEqual(columnsOf(edit(config(), moveWidget("wD", { panel: "C", index: 0 }))), { p: [["A", "B", "C"]] });
});

test("moveWidget: an empty source page disappears with its autoPage entries", () => {
  const expected = makeConfig();
  const [ops] = expected.pages.splice(1, 1);
  expected.pages[1].panels[0].widgets.push(ops.panels[0].widgets[0]);
  expected.autoPage = { COMBAT: "nav" };
  assertSame(edit(makeConfig(), moveWidget("laser", { panel: "map", index: 2 })), expected);
});

// ---- moveWidget: new panel, new page ----

test("moveWidget: a new panel is a new column at every position", () => {
  const before = [["A", "B"], ["C"], ["D"]];
  for (let column = 0; column <= 3; column++) {
    const config = layout({ p: before, q: [["Q"]] });
    config.pages[1].panels[0].widgets.push(button("x", { span: 5, note: 1 }));
    const { config: after, created } = run(config, moveWidget("x", { page: "p", column, newPanel: { title: "  NEW P ", columns: 4 } }));
    assert.deepStrictEqual(columnsOf(after), { p: before.toSpliced(column, 0, ["panel-1"]), q: [["Q"]] }, `column ${column}`);
    assert.deepStrictEqual(panelOf(after, "panel-1"), { id: "panel-1", title: "NEW P", columns: 4, widgets: [button("x", { span: 4, note: 1 })] });
    assert.deepStrictEqual(created, { panel: "panel-1" });
  }
});

test("moveWidget: the emptied source panel still counts as a column", () => {
  const move = (id, column) => columnsOf(edit(layout({ p: [["A"], ["B", "C"]] }), moveWidget(id, { page: "p", column, newPanel: NEW }))).p;
  assert.deepStrictEqual(move("wA", 0), [["panel-1"], ["B", "C"]]);
  assert.deepStrictEqual(move("wA", 1), [["panel-1"], ["B", "C"]]);
  assert.deepStrictEqual(move("wA", 2), [["B", "C"], ["panel-1"]]);
  assert.deepStrictEqual(move("wB", 1), [["A"], ["panel-1"], ["C"]]);
  assert.deepStrictEqual(move("wB", 2), [["A"], ["C"], ["panel-1"]]);
  assert.deepStrictEqual(move("wC", 2), [["A"], ["B"], ["panel-1"]]);
});

test("moveWidget: a new page at every position, the emptied source page still counts", () => {
  const to = (index) => ({ newPage: { title: " PAGE " }, index, newPanel: { title: "NEW", columns: 1 } });
  const orders = [["page-1", "ship", "nav"], ["ship", "page-1", "nav"], ["ship", "page-1", "nav"], ["ship", "nav", "page-1"]];
  orders.forEach((order, index) => {
    const { config, created } = run(makeConfig(), moveWidget("laser", to(index)));
    assert.deepStrictEqual(pageIds(config), order, `index ${index}`);
    assert.deepStrictEqual(created, { panel: "panel-1", page: "page-1" });
    assert.deepStrictEqual(config.autoPage, { COMBAT: "nav" });
    assert.deepStrictEqual(config.pages.find((p) => p.id === "page-1"), {
      id: "page-1", title: "PAGE",
      panels: [{ id: "panel-1", title: "NEW", columns: 1, widgets: [button("laser", { note: [1] })] }],
    });
  });
});

test("moveWidget: the only widget of the deck may go to a new page", () => {
  const config = edit(layout({ p: [["A"]] }), moveWidget("wA", { newPage: { title: "P" }, index: 1, newPanel: NEW }));
  assert.deepStrictEqual(columnsOf(config), { "page-1": [["panel-1"]] });
});

test("new ids: the smallest free number, panels and pages counted apart", () => {
  const config = layout({ "page-1": [["panel-1"], ["panel-3"]], "panel-2": [["page-2", "X"]], "page-3": [["panel-x"]] });
  config.pages[0].panels[0].widgets.push(button("panel-4"), button("b"));
  const { config: after, created } = run(config, moveWidget("b", { newPage: { title: "P" }, index: 0, newPanel: NEW }));
  assert.deepStrictEqual(created, { panel: "panel-2", page: "page-2" });
  assert.deepStrictEqual(columnsOf(after)["page-2"], [["panel-2"]]);
  assert.deepStrictEqual(run(after, moveWidget("panel-4", { page: "page-3", column: 0, newPanel: NEW })).created, { panel: "panel-4" });
});

test("new ids: autoPage entries of a vanished page never lead to the new one", () => {
  const config = { ...layout({ "page-1": [["A"]], p: [["B"]] }), autoPage: { MINING: "page-1" } };
  assert.deepStrictEqual(edit(config, moveWidget("wA", { newPage: { title: "P" }, index: 0, newPanel: NEW })).autoPage, {});
  assert.deepStrictEqual(edit(config, movePanel("A", { newPage: { title: "P" }, index: 0 })).autoPage, {});
});

test("created: the last new panel and page of several ops, missing without any", () => {
  const { created } = run(makeConfig(),
    moveWidget("sel", { newPage: { title: "P" }, index: 0, newPanel: NEW }),
    moveWidget("plain", { page: "nav", column: 0, newPanel: NEW }),
    setPageTitle("nav", "X"));
  assert.deepStrictEqual(created, { panel: "panel-2", page: "page-1" });
  assert.ok(!("created" in run(makeConfig(), setPageTitle("nav", "X"))));
  assert.ok(!("created" in run(makeConfig(), moveWidget("sel", { panel: "map", index: 0 }), movePanel("misc", { page: "nav", column: 0, row: null }))));
});

test("moveWidget: following ops can use the new ids", () => {
  const config = edit(makeConfig(),
    moveWidget("sel", { newPage: { title: "P" }, index: 3, newPanel: NEW }),
    moveWidget("plain", { panel: "panel-1", index: 0 }),
    setPageTitle("page-1", "Q"));
  assert.deepStrictEqual(widgetIds(config, "panel-1"), ["plain", "sel"]);
  assert.strictEqual(config.pages[3].title, "Q");
});

// ---- moveWidget: rejected ----

test("moveWidget: unknown ids and ids of another kind are rejected", () => {
  const good = moveWidget("sel", { panel: "map", index: 0 });
  const { id, ...withoutId } = good;
  rejected(makeConfig(), good, [
    ...[...BAD_IDS, "ship", "power"].map((x) => moveWidget(x, good.to)),
    ...[...BAD_IDS, "ship", "sel"].map((x) => moveWidget("sel", { panel: x, index: 0 })),
    ...[...BAD_IDS, "power", "sel"].map((x) => moveWidget("sel", { page: x, column: 0, newPanel: NEW })),
    withoutId,
  ]);
});

test("moveWidget: index and column outside of the range are rejected", () => {
  rejected(makeConfig(), moveWidget("sel", { panel: "power", index: 2 }), [
    moveWidget("sel", { panel: "power", index: 3 }),
    moveWidget("sel", { panel: "map", index: 3 }),
    moveWidget("sel", { page: "ship", column: 4, newPanel: NEW }),
    moveWidget("laser", { page: "ops", column: 2, newPanel: NEW }),
    moveWidget("sel", { newPage: { title: "P" }, index: 4, newPanel: NEW }),
    ...[...BAD_NUMBERS, null].flatMap((n) => [
      moveWidget("sel", { panel: "map", index: n }),
      moveWidget("sel", { page: "nav", column: n, newPanel: NEW }),
      moveWidget("sel", { newPage: { title: "P" }, index: n, newPanel: NEW }),
    ]),
  ]);
});

test("moveWidget: op and target have exactly the listed keys", () => {
  const good = moveWidget("sel", { panel: "map", index: 0 });
  rejected(makeConfig(), good, [
    { op: "moveWidget", id: "sel" },
    { ...good, index: 0 },
    JSON.parse('{"op":"moveWidget","id":"sel","to":{"panel":"map","index":0},"__proto__":{}}'),
    ...[
      null, undefined, "map", 0, [], ["map", 0], {}, { panel: "map" }, { index: 0 }, { panel: "map", index: 0, row: 0 },
      { page: "nav", column: 0 }, { page: "nav", newPanel: NEW }, { page: "nav", column: 0, row: null },
      { page: "nav", column: 0, row: 0, newPanel: NEW }, { page: "nav", panel: "map", index: 0 },
      { newPage: { title: "P" }, index: 0 }, { newPage: { title: "P" }, newPanel: NEW },
      { newPage: { title: "P" }, index: 0, column: 0, newPanel: NEW }, { newPage: { title: "P", id: "x" }, index: 0, newPanel: NEW },
      ...[null, "P", [], {}].map((newPage) => ({ newPage, index: 0, newPanel: NEW })),
      ...[null, "P", [], {}, { title: "P" }, { columns: 2 }, { ...NEW, rows: 2 }, { ...NEW, id: "x" }]
        .map((newPanel) => ({ page: "nav", column: 0, newPanel })),
      JSON.parse('{"panel":"map","index":0,"__proto__":{}}'),
    ].map((to) => moveWidget("sel", to)),
  ]);
});

test("new panels and pages: titles of 1 to 40 characters, 1 to 12 columns", () => {
  const inPanel = (over) => moveWidget("sel", { page: "nav", column: 0, newPanel: { ...NEW, ...over } });
  const inPage = (title) => moveWidget("sel", { newPage: { title }, index: 0, newPanel: NEW });
  const max = "x".repeat(40);
  for (const columns of [1, 12]) assert.strictEqual(panelOf(edit(makeConfig(), inPanel({ columns })), "panel-1").columns, columns);
  assert.strictEqual(panelOf(edit(makeConfig(), inPanel({ title: ` ${max} ` })), "panel-1").title, max);
  assert.strictEqual(edit(makeConfig(), inPage(` ${max} `)).pages[0].title, max);
  rejected(makeConfig(), inPanel({}), [
    ...[...BAD_TITLES, null].flatMap((title) => [inPanel({ title }), inPage(title)]),
    ...[...BAD_NUMBERS, null, 0, 13].map((columns) => inPanel({ columns })),
  ]);
});

// ---- movePanel ----

const BEFORE = { p: [["A", "B"], ["C"], ["D", "E", "F"]], q: [["G"], ["H", "I"]] };
const withoutPanel = (columns, id) => columns.map((c) => c.filter((x) => x !== id)).filter((c) => c.length > 0);

/** Every panel to every valid target; `place` puts it into the columns after taking it out. */
function everyMove(targets) {
  for (const id of Object.values(BEFORE).flat(2)) {
    for (const target of Object.keys(BEFORE)) {
      const rest = Object.fromEntries(Object.entries(BEFORE).map(([p, columns]) => [p, withoutPanel(columns, id)]));
      for (const { column, row, columns } of targets(id, rest[target])) {
        const after = edit(layout(BEFORE), movePanel(id, { page: target, column, row }));
        const what = `${id} to ${target} ${column}/${row}`;
        assert.deepStrictEqual(columnsOf(after), { ...rest, [target]: columns }, what);
        // heads carry no stack at all here, nothing had stack: false before
        for (const p of after.pages) for (const pl of p.panels) assert.ok(!("stack" in pl) || pl.stack === true, what);
      }
    }
  }
}

test("movePanel: as a column of its own at every position of both pages", () => {
  everyMove((id, rest) => Array.from({ length: rest.length + 1 }, (_, column) => ({ column, row: null, columns: rest.toSpliced(column, 0, [id]) })));
});

test("movePanel: to every place of every column of both pages", () => {
  everyMove((id, rest) =>
    rest.flatMap((c, column) => Array.from({ length: c.length + 1 }, (_, row) => ({ column, row, columns: rest.with(column, c.toSpliced(row, 0, id)) }))));
});

test("movePanel: the same place succeeds and changes nothing", () => {
  const config = () => {
    const c = layout(BEFORE);
    c.pages[0].panels[2].stack = false;
    c.pages[0].panels[3].stack = false;
    return c;
  };
  for (const [id, column, row] of [["A", 0, 0], ["B", 0, 1], ["C", 1, null], ["D", 2, 0], ["E", 2, 1], ["F", 2, 2]]) {
    assertSame(edit(config(), movePanel(id, { page: "p", column, row })), config(), id);
  }
  assertSame(edit(makeConfig(), movePanel("mining", { page: "ops", column: 0, row: null })), makeConfig(), "only panel of a page");
});

test("movePanel: stack: false stays where it does not have to change", () => {
  const config = () => {
    const c = layout({ p: [["A"], ["B"], ["C"]] });
    for (const p of c.pages[0].panels.slice(1)) p.stack = false;
    return c;
  };
  const stacks = (c) => c.pages[0].panels.map((p) => [p.id, p.stack]);
  assert.deepStrictEqual(stacks(edit(config(), movePanel("C", { page: "p", column: 0, row: null }))), [["C", false], ["A", undefined], ["B", false]]);
  assert.deepStrictEqual(stacks(edit(config(), movePanel("C", { page: "p", column: 0, row: 1 }))), [["A", undefined], ["C", true], ["B", false]]);
  assert.deepStrictEqual(stacks(edit(config(), movePanel("A", { page: "p", column: 0, row: 0 }))), [["A", undefined], ["B", true], ["C", false]]);
});

test("movePanel: a panel without a change of stack keeps all fields and their order", () => {
  const expected = makeConfig();
  const [misc] = expected.pages[0].panels.splice(1, 1);
  expected.pages[2].panels.unshift(misc);
  assertSame(edit(makeConfig(), movePanel("misc", { page: "nav", column: 0, row: null })), expected);
});

test("movePanel: rows, columnWidth, gap, spread, weight and widgets stay when stacked", () => {
  for (const id of ["power", "misc"]) {
    const after = edit(makeConfig(), movePanel(id, { page: "nav", column: 0, row: 1 }));
    assert.deepStrictEqual(panelOf(after, id), { ...panelOf(makeConfig(), id), stack: true });
  }
});

test("movePanel: an empty source page disappears with its autoPage entries", () => {
  const after = edit(makeConfig(), movePanel("mining", { page: "nav", column: 1, row: null }));
  assert.deepStrictEqual(columnsOf(after), { ship: [["power"], ["misc"], ["three"]], nav: [["map"], ["mining"]] });
  assert.deepStrictEqual(after.autoPage, { COMBAT: "nav" });
  assertSame(after.effects, makeConfig().effects);
});

test("movePanel: to a new page at every position, the emptied source page still counts", () => {
  const orders = [["page-1", "ship", "nav"], ["ship", "page-1", "nav"], ["ship", "page-1", "nav"], ["ship", "nav", "page-1"]];
  orders.forEach((order, index) => {
    const { config, created } = run(makeConfig(), movePanel("mining", { newPage: { title: " P " }, index }));
    assert.deepStrictEqual(pageIds(config), order, `index ${index}`);
    assert.deepStrictEqual(created, { page: "page-1" });
    assert.deepStrictEqual(config.pages.find((p) => p.id === "page-1"), { id: "page-1", title: "P", panels: makeConfig().pages[1].panels });
    assert.deepStrictEqual(config.autoPage, { COMBAT: "nav" });
  });
});

test("movePanel: to a new page out of a stack, the panel and the next one lose stack", () => {
  const move = (id) => columnsOf(edit(layout({ p: [["A", "B", "C"]] }), movePanel(id, { newPage: { title: "P" }, index: 1 })));
  assert.deepStrictEqual(move("A"), { p: [["B", "C"]], "page-1": [["A"]] });
  assert.deepStrictEqual(move("B"), { p: [["A", "C"]], "page-1": [["B"]] });
});

test("movePanel: unknown ids, wrong places and other keys are rejected", () => {
  const good = movePanel("misc", { page: "ship", column: 2, row: null });
  rejected(makeConfig(), good, [
    ...[...BAD_IDS, "ship", "sel"].map((id) => movePanel(id, good.to)),
    ...[...BAD_IDS, "misc", "sel"].map((id) => movePanel("misc", { page: id, column: 0, row: null })),
    // without "misc" the page has two columns of one panel
    movePanel("misc", { page: "ship", column: 3, row: null }),
    movePanel("misc", { page: "ship", column: 2, row: 0 }),
    movePanel("misc", { page: "ship", column: 0, row: 2 }),
    movePanel("mining", { page: "ops", column: 0, row: 0 }), // no column left to stand in
    movePanel("misc", { newPage: { title: "P" }, index: 4 }),
    ...BAD_NUMBERS.flatMap((n) => [
      movePanel("misc", { page: "ship", column: n, row: null }),
      movePanel("misc", { page: "ship", column: 0, row: n }),
      movePanel("misc", { newPage: { title: "P" }, index: n }),
    ]),
    ...[...BAD_TITLES, null].map((title) => movePanel("misc", { newPage: { title }, index: 0 })),
    { op: "movePanel", id: "misc" },
    { op: "movePanel", to: good.to },
    { ...good, stack: true },
    ...[
      null, "ship", [], {}, { page: "ship", column: 0 }, { page: "ship", row: null }, { ...good.to, index: 0 },
      { panel: "map", index: 0 }, { newPage: { title: "P" } }, { newPage: { title: "P" }, index: 0, newPanel: NEW },
      { newPage: { title: "P", id: "x" }, index: 0 }, { newPage: "P", index: 0 }, { newPage: null, index: 0 },
    ].map((to) => movePanel("misc", to)),
  ]);
});

// ---- movePage, setPageTitle ----

test("movePage: changes only the order, autoPage stays", () => {
  for (const [index, order] of [[0, [0, 1, 2]], [1, [1, 0, 2]], [2, [1, 2, 0]]]) {
    const expected = makeConfig();
    expected.pages = order.map((i) => makeConfig().pages[i]);
    assertSame(edit(makeConfig(), movePage("ship", index)), expected, `index ${index}`);
  }
  assert.deepStrictEqual(pageIds(edit(makeConfig(), movePage("nav", 0))), ["nav", "ship", "ops"]);
});

test("movePage: unknown ids, wrong places and other keys are rejected", () => {
  rejected(makeConfig(), movePage("ship", 2), [
    movePage("ship", 3),
    ...[...BAD_IDS, "power", "sel"].map((id) => movePage(id, 0)),
    ...[...BAD_NUMBERS, null].map((n) => movePage("ship", n)),
    { op: "movePage", id: "ship" }, { op: "movePage", index: 0 }, { ...movePage("ship", 0), title: "X" },
  ]);
});

test("setPageTitle: changes only the title, trimmed", () => {
  const expected = makeConfig();
  expected.pages[1].title = "MINING  OPS";
  assertSame(edit(makeConfig(), setPageTitle("ops", "  MINING  OPS ")), expected);
  const max = "x".repeat(40);
  assert.strictEqual(edit(makeConfig(), setPageTitle("ops", max)).pages[1].title, max);
});

test("setPageTitle: adds a missing title", () => {
  const config = makeConfig();
  delete config.pages[1].title;
  assert.strictEqual(edit(config, setPageTitle("ops", "X")).pages[1].title, "X");
});

test("setPageTitle: invalid titles, unknown ids and other keys are rejected", () => {
  rejected(makeConfig(), setPageTitle("ops", "X"), [
    ...[...BAD_TITLES, null].map((title) => setPageTitle("ops", title)),
    ...[...BAD_IDS, "power", "sel"].map((id) => setPageTitle(id, "X")),
    { op: "setPageTitle", id: "ops" }, { op: "setPageTitle", title: "X" }, { ...setPageTitle("ops", "X"), index: 0 },
  ]);
});

// ---- setPanel ----

test("setPanel: title, columns and weight, everything else stays", () => {
  const expected = makeConfig();
  Object.assign(expected.pages[0].panels[1], { title: "MISC 2", columns: 6, weight: 0.5 });
  assertSame(edit(makeConfig(), setPanel("misc", { title: " MISC 2 ", columns: 6, weight: 0.5 })), expected);
  for (const [key, value] of [["title", "X"], ["columns", 12], ["weight", 20]]) {
    const one = makeConfig();
    one.pages[0].panels[1][key] = value;
    assertSame(edit(makeConfig(), setPanel("misc", { [key]: value })), one, key);
  }
});

test("setPanel: adds missing fields", () => {
  const after = edit(makeConfig(), setPanel("three", { columns: 5, weight: 2 }));
  assert.deepStrictEqual(panelOf(after, "three"), { ...panelOf(makeConfig(), "three"), columns: 5, weight: 2 });
});

test("setPanel: null removes title and weight", () => {
  const expected = makeConfig();
  delete expected.pages[0].panels[1].title;
  delete expected.pages[0].panels[1].weight;
  assertSame(edit(makeConfig(), setPanel("misc", { title: null, weight: null })), expected);
  assertSame(edit(makeConfig(), setPanel("three", { weight: null })), makeConfig(), "without a weight nothing changes");
});

test("setPanel: fewer columns cut the span of the widgets of this panel only", () => {
  const spans = (columns) => {
    const after = edit(makeConfig(), setPanel("misc", { columns }));
    assert.strictEqual(widgetOf(after, "t1").span, 3, "other panel");
    return panelOf(after, "misc").widgets.map((w) => ("span" in w ? w.span : "none"));
  };
  assert.deepStrictEqual(spans(6), [2, 4, "none"]);
  assert.deepStrictEqual(spans(3), [2, 3, "none"]);
  assert.deepStrictEqual(spans(2), [2, 2, "none"]);
  assert.deepStrictEqual(spans(1), ["none", "none", "none"]);
});

test("setPanel: a panel with rows takes title and weight, but no columns", () => {
  const expected = makeConfig();
  expected.pages[0].panels[0].title = "PWR";
  assertSame(edit(makeConfig(), setPanel("power", { title: "PWR" })), expected);
  rejected(makeConfig(), setPanel("power", { weight: 2 }), [setPanel("power", { columns: 2 }), setPanel("power", { title: "X", columns: 2 })]);
});

test("setPanel: invalid values, unknown ids and other keys are rejected", () => {
  rejected(makeConfig(), setPanel("misc", { title: "X" }), [
    ...BAD_TITLES.map((title) => setPanel("misc", { title })),
    ...[...BAD_NUMBERS, null, 0, 13].map((columns) => setPanel("misc", { columns })),
    ...[0, -1, 20.1, "1", NaN, Infinity, true, undefined, [1], {}].map((weight) => setPanel("misc", { weight })),
    ...[
      {}, null, undefined, "X", 1, [], ["X"], { title: "X", stack: true }, { rows: 2 }, { id: "x" }, { widgets: [] }, { gap: 1 },
      { title: "X", columns: 0 }, JSON.parse('{"title":"X","__proto__":{}}'),
    ].map((values) => setPanel("misc", values)),
    ...[...BAD_IDS, "ship", "sel"].map((id) => setPanel(id, { title: "X" })),
    { op: "setPanel", id: "misc" }, { op: "setPanel", values: { title: "X" } }, { ...setPanel("misc", { title: "X" }), title: "X" },
  ]);
});

// ---- deletePanel, deletePage ----

test("deletePanel: removes the panel and every reference to its toggles", () => {
  const expected = makeConfig();
  expected.pages[0].panels.shift();
  delete expected.pages[2].panels[0].widgets[1].requires;
  expected.effects = { v_other: { once: true, other: true }, v_mixed: { slave: true } };
  assertSame(edit(makeConfig(), deletePanel("power")), expected);
});

test("deletePanel: same result as deleting its widgets one after the other", () => {
  for (const id of ["power", "misc", "three", "mining", "map"]) {
    const ids = widgetIds(makeConfig(), id);
    assertSame(edit(makeConfig(), deletePanel(id)), edit(makeConfig(), ...ids.map(del)), id);
  }
});

test("deletePanel: the panel after a removed column head loses its stack", () => {
  const after = edit(layout({ p: [["A"], ["B", "C", "D"]] }), deletePanel("B"));
  assert.deepStrictEqual(columnsOf(after), { p: [["A"], ["C", "D"]] });
  assert.ok(!("stack" in panelOf(after, "C")));
});

test("deletePanel: the last panel takes the page and its autoPage entries along", () => {
  const expected = makeConfig();
  expected.pages.splice(1, 1);
  expected.autoPage = { COMBAT: "nav" };
  assertSame(edit(makeConfig(), deletePanel("mining")), expected);
});

test("deletePage: removes the page and every reference to it and its toggles", () => {
  const expected = makeConfig();
  expected.pages.shift();
  delete expected.pages[1].panels[0].widgets[1].requires;
  expected.effects = { v_mixed: { slave: true } };
  assertSame(edit(makeConfig(), deletePage("ship")), expected);
});

test("deletePage: same result as deleting its widgets one after the other", () => {
  for (const { id, panels } of makeConfig().pages) {
    const ids = panels.flatMap((p) => p.widgets.map((w) => w.id));
    assertSame(edit(makeConfig(), deletePage(id)), edit(makeConfig(), ...ids.map(del)), id);
  }
});

test("deletePanel and deletePage: the last page cannot be removed", () => {
  const config = layout({ p: [["A"], ["B"]] });
  rejected(config, deletePanel("A"), [deletePage("p")]);
  const last = mod().applyEdits(config, [deletePanel("A"), deletePanel("B")]);
  assert.strictEqual(last.ok, false);
  const two = layout({ p: [["A"]], q: [["B"]] });
  assert.deepStrictEqual(columnsOf(edit(two, deletePage("p"))), { q: [["B"]] });
  assert.strictEqual(mod().applyEdits(two, [deletePage("p"), deletePage("q")]).ok, false);
});

test("deletePanel and deletePage: unknown ids and other keys are rejected", () => {
  rejected(makeConfig(), deletePanel("misc"), [
    ...[...BAD_IDS, "ship", "sel"].map(deletePanel), { op: "deletePanel" }, { ...deletePanel("misc"), force: true },
  ]);
  rejected(makeConfig(), deletePage("nav"), [
    ...[...BAD_IDS, "map", "sel"].map(deletePage), { op: "deletePage" }, { ...deletePage("nav"), force: true },
  ]);
});

test("applyEdits: one invalid structure op rejects the whole batch", () => {
  const good = movePage("ship", 2);
  run(makeConfig(), good);
  for (const ops of [[good, deletePanel("nope")], [deletePanel("nope"), good], [deletePanel("map"), moveWidget("map1", { panel: "misc", index: 0 })]]) {
    const result = mod().applyEdits(makeConfig(), ops);
    assert.strictEqual(result.ok, false);
    assert.ok(!("config" in result) && !("created" in result));
  }
});

// ---- duplicate ids ----

/** One button "w0", "w1", ... per panel; pages as [id, [panel ids]]. */
function withIds(...pages) {
  let n = 0;
  return { pages: pages.map(([id, panels]) => page(id, ...panels.map((p) => panel(p, [button(`w${n++}`)])))) };
}
const idsOf = (config) => config.pages.map((p) => [p.id, p.panels.map((pl) => pl.id)]);

test("duplicate ids: the first one keeps its id, the others get the smallest free number", () => {
  const config = withIds(["p", ["a", "a", "b"]], ["p", ["a-2", "a"]], ["p-3", ["b", "p"]], ["p", ["c"]]);
  const ids = [["p", ["a", "a-3", "b"]], ["p-2", ["a-2", "a-4"]], ["p-3", ["b-2", "p"]], ["p-4", ["c"]]];
  const before = JSON.stringify(config);
  assert.deepStrictEqual(idsOf(edit(config, { op: "setLabel", id: "w0", label: "X" })), ids);
  assert.deepStrictEqual(idsOf({ pages: mod().editorView(config) }), ids);
  assert.strictEqual(JSON.stringify(config), before);
});

test("duplicate ids: a panel and a page may share an id", () => {
  const config = withIds(["a", ["a", "b"]], ["b", ["c"]]);
  assert.deepStrictEqual(idsOf(edit(config, setPageTitle("a", "X"))), idsOf(config));
});

test("duplicate ids: ops and their consequences use the new ids", () => {
  const config = { ...withIds(["p", ["a"]], ["p", ["a", "b"]], ["q", ["c"]]), autoPage: { MINING: "p" } };
  assert.deepStrictEqual(idsOf(edit(config, deletePanel("a-2"))), [["p", ["a"]], ["p-2", ["b"]], ["q", ["c"]]]);
  const second = edit(config, deletePage("p-2"));
  assert.deepStrictEqual(idsOf(second), [["p", ["a"]], ["q", ["c"]]]);
  assert.deepStrictEqual(second.autoPage, { MINING: "p" }, "autoPage means the first page");
  const first = edit(config, deletePage("p"));
  assert.deepStrictEqual(idsOf(first), [["p-2", ["a-2", "b"]], ["q", ["c"]]]);
  assert.deepStrictEqual(first.autoPage, {});
});

test("duplicate ids: impacts in the view belong to the renamed panel and page", () => {
  const view = mod().editorView({ ...withIds(["p", ["a"]], ["p", ["a"]]), autoPage: { MINING: "p" } });
  assert.deepStrictEqual(view.map((p) => p.impact.autoPage), [["MINING"], []]);
  assert.deepStrictEqual(view.map((p) => p.panels[0].impact.autoPage), [["MINING"], []]);
  assert.deepStrictEqual(view.map((p) => p.panels[0].widgets[0].impact.autoPage), [["MINING"], []]);
});

const duplicateWarnings = (config) => {
  const { errors, warnings } = validateConfig(config, Key);
  assert.deepStrictEqual(errors, []);
  return warnings.filter((w) => w.includes("duplicate"));
};

test("validateConfig: a duplicate panel id is a warning, also across pages", () => {
  for (const config of [withIds(["p", ["dup", "dup"]]), withIds(["p", ["dup"]], ["q", ["b", "dup"]])]) {
    const warnings = duplicateWarnings(config);
    assert.strictEqual(warnings.length, 1, JSON.stringify(warnings));
    assert.ok(warnings[0].includes('"dup"'));
  }
});

test("validateConfig: a duplicate page id is a warning, one per id", () => {
  const warnings = duplicateWarnings(withIds(["one", ["a"]], ["two", ["b"]], ["one", ["c"]], ["two", ["d"]]));
  assert.strictEqual(warnings.length, 2, JSON.stringify(warnings));
  for (const id of ['"one"', '"two"']) assert.ok(warnings.some((w) => w.includes(id)), id);
});

test("validateConfig: no warning if a panel, a page and a widget share an id", () => {
  assert.strictEqual(duplicateWarnings(withIds(["a", ["a", "a"]])).length, 1, "the panels only");
  assert.deepStrictEqual(duplicateWarnings(withIds(["w0", ["w0"]])), []);
});

// ---- panelImpact, pageImpact ----

const panelImpact = (over) => ({ widgets: 1, requires: [], effects: [], removesPage: false, autoPage: [], allowed: true, ...over });
const pageImpact = (over) => ({ panels: 1, widgets: 1, requires: [], effects: [], autoPage: [], allowed: true, ...over });

test("panelImpact: counts, toggles outside that depend on it and effects", () => {
  const config = makeConfig();
  assert.deepStrictEqual(mod().panelImpact(config, "power"), panelImpact({ widgets: 3, requires: ["slave"], effects: ["v_first", "v_mixed"] }));
  assert.deepStrictEqual(mod().panelImpact(config, "misc"), panelImpact({ widgets: 3, effects: ["v_other"] }));
  assert.deepStrictEqual(mod().panelImpact(config, "three"), panelImpact());
  assert.deepStrictEqual(config, makeConfig(), "config unchanged");
});

test("panelImpact: several dependent toggles in config order", () => {
  const config = makeConfig();
  config.pages[1].panels[0].widgets.push(toggle("early", { requires: "wpn" }));
  assert.deepStrictEqual(mod().panelImpact(config, "power").requires, ["early", "slave"]);
});

test("panelImpact: the last panel of a page removes the page and names the autoPage modes", () => {
  assert.deepStrictEqual(mod().panelImpact(makeConfig(), "mining"), panelImpact({ removesPage: true, autoPage: ["MINING", "SCANNING"] }));
  assert.deepStrictEqual(mod().panelImpact(layout({ p: [["A"]] }), "A"), panelImpact({ removesPage: true, allowed: false }));
  assert.deepStrictEqual(mod().panelImpact(layout({ p: [["A"], ["B"]] }), "A"), panelImpact());
});

test("pageImpact: counts, consequences and autoPage modes", () => {
  const config = makeConfig();
  assert.deepStrictEqual(mod().pageImpact(config, "ship"),
    pageImpact({ panels: 3, widgets: 7, requires: ["slave"], effects: ["v_first", "v_other", "v_mixed"] }));
  assert.deepStrictEqual(mod().pageImpact(config, "ops"), pageImpact({ autoPage: ["MINING", "SCANNING"] }));
  assert.deepStrictEqual(mod().pageImpact(config, "nav"), pageImpact({ widgets: 2, effects: ["v_mixed"], autoPage: ["COMBAT"] }));
  assert.deepStrictEqual(mod().pageImpact(layout({ p: [["A", "B"]] }), "p"), pageImpact({ panels: 2, widgets: 2, allowed: false }));
  assert.deepStrictEqual(config, makeConfig(), "config unchanged");
});

test("panelImpact and pageImpact: \"once\" is no toggle", () => {
  const config = { ...layout({ p: [["A"]], q: [["B"]] }), effects: { v_a: { once: true, x: true } } };
  config.pages[0].panels[0].widgets.push(toggle("once"));
  config.pages[1].panels[0].widgets.push(toggle("x"));
  assert.deepStrictEqual(mod().panelImpact(config, "A").effects, []);
  assert.deepStrictEqual(mod().pageImpact(config, "p").effects, []);
});

test("panelImpact and pageImpact: without effects and autoPage", () => {
  const { effects, autoPage, ...config } = makeConfig();
  assert.deepStrictEqual(mod().panelImpact(config, "mining"), panelImpact({ removesPage: true }));
  assert.deepStrictEqual(mod().pageImpact(config, "ops"), pageImpact());
});

test("panelImpact and pageImpact: unknown ids give null", () => {
  for (const id of BAD_IDS) {
    assert.strictEqual(mod().panelImpact(makeConfig(), id), null, String(id));
    assert.strictEqual(mod().pageImpact(makeConfig(), id), null, String(id));
  }
  for (const id of ["ship", "sel"]) assert.strictEqual(mod().panelImpact(makeConfig(), id), null, id);
  for (const id of ["power", "sel"]) assert.strictEqual(mod().pageImpact(makeConfig(), id), null, id);
});

// ---- editorView ----

test("editorView: a panel has exactly the listed keys", () => {
  const config = makeConfig();
  config.pages[0].panels[0].columns = 4;
  config.pages[0].panels[1].stack = true;
  config.pages[0].panels[2].stack = false;
  delete config.pages[0].panels[2].title;
  const panels = mod().editorView(config).flatMap((p) => p.panels).map(({ widgets, ...rest }) => rest);
  const base = { weight: null, stack: false };
  assert.deepStrictEqual(panels, [
    { ...base, id: "power", title: "power", columns: null, rows: 2 },
    { ...base, id: "misc", title: "misc", columns: 4, rows: null, weight: 1.5, stack: true },
    { ...base, id: "three", title: null, columns: 3, rows: null },
    { ...base, id: "mining", title: "mining", columns: 2, rows: null },
    { ...base, id: "map", title: "map", columns: 2, rows: null },
  ].map((p) => ({ ...p, impact: mod().panelImpact(config, p.id) })));
});

test("editorView: a page has its impact, widgets keep their keys", () => {
  const config = makeConfig();
  const view = mod().editorView(config);
  assert.deepStrictEqual(view.map(({ panels, ...rest }) => rest),
    ["ship", "ops", "nav"].map((id) => ({ id, title: id, impact: mod().pageImpact(config, id) })));
  assert.ok(view.every((p) => p.impact !== null));
  const [widget] = view[1].panels[0].widgets;
  assert.deepStrictEqual(Object.keys(widget).sort(),
    ["accent", "fields", "hasAction", "hasHold", "hasTelemetry", "id", "impact", "keys", "label", "options", "trigger", "type"]);
  assert.deepStrictEqual(widget.impact, mod().deletionImpact(config, "laser"));
});
