// Unit tests: node --test test/editorDrag.test.mjs
// Dragging in the list of the editor -> operation and mark (docs/adr/0026). Every operation is applied with the real configEdit.js.
import { test } from "node:test";
import assert from "assert";
import { createRequire } from "node:module";
const { applyEdits, editorView } = createRequire(import.meta.url)("../configEdit.js");
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/editor/drag.js");

// pages as columns of panels; panel "A" holds the buttons A1, A2, ...
const COUNT = { A: 3, C: 2, F: 2 };
const BEFORE = { p: [["A"], ["B", "C", "D"], ["E"]], q: [["F", "G"]], r: [["H"]] };
const makeConfig = (layout = BEFORE) => ({
  pages: Object.entries(layout).map(([id, columns]) => ({
    id,
    title: id,
    panels: columns.flatMap((column) => column.map((p, row) => ({
      id: p,
      title: p,
      columns: 2,
      ...(row > 0 && { stack: true }),
      widgets: Array.from({ length: COUNT[p] ?? 1 }, (_, i) => ({ type: "button", id: `${p}${i + 1}`, label: "X", keys: ["N"] })),
    }))),
  })),
});

const widget = (id) => ({ kind: "widget", id });
const panel = (id) => ({ kind: "panel", id });
const page = (id) => ({ kind: "page", id });
const label = (item, target, after) => `${item?.kind} ${item?.id} ${after ? "after" : "before"} ${target?.kind} ${target?.id}`;

const layoutOf = (cfg) =>
  Object.fromEntries(cfg.pages.map((p) => {
    const columns = [];
    for (const pl of p.panels) {
      if (pl.stack === true && columns.length > 0) columns.at(-1).push(pl.id);
      else columns.push([pl.id]);
    }
    return [p.id, columns];
  }));
/** [panel, widgets] of the whole deck in order; a panel left empty is gone */
const widgetsOf = (cfg) => Object.fromEntries(cfg.pages.flatMap((p) => p.panels).map((p) => [p.id, p.widgets.map((w) => w.id)]));

/** Drops and applies: { config, mark, op }, or null if nothing would happen. */
async function drop(item, target, after, layout) {
  const { dropAt } = await load();
  const found = dropAt(editorView(makeConfig(layout)), item, target, after);
  if (found === null) return null;
  assert.deepStrictEqual(Object.keys(found).sort(), ["mark", "op"], label(item, target, after));
  const result = applyEdits(makeConfig(layout), [found.op]);
  assert.strictEqual(result.ok, true, `${label(item, target, after)}: ${JSON.stringify(found.op)} ${JSON.stringify(result)}`);
  return { ...found, config: result.config };
}
async function nothing(...drops) {
  for (const args of drops) assert.strictEqual(await drop(...args), null, label(...args));
}

test("widget on a widget of the same panel: directly before or after it", async () => {
  for (const [id, target, after, expected] of [
    ["A1", "A3", false, ["A2", "A1", "A3"]], ["A1", "A3", true, ["A2", "A3", "A1"]], ["A1", "A2", true, ["A2", "A1", "A3"]],
    ["A3", "A1", false, ["A3", "A1", "A2"]], ["A3", "A1", true, ["A1", "A3", "A2"]], ["A2", "A1", false, ["A2", "A1", "A3"]],
  ]) {
    const { config, mark } = await drop(widget(id), widget(target), after);
    assert.deepStrictEqual(widgetsOf(config).A, expected, label(widget(id), widget(target), after));
    assert.deepStrictEqual(mark, { kind: "widget", id: target, where: after ? "after" : "before" });
  }
});

test("widget on a widget of another panel: directly before or after it, also on another page", async () => {
  for (const [id, target, after, home, expected] of [
    ["A2", "C1", false, "C", ["A2", "C1", "C2"]], ["A2", "C1", true, "C", ["C1", "A2", "C2"]], ["A2", "C2", true, "C", ["C1", "C2", "A2"]],
    ["A2", "F2", false, "F", ["F1", "A2", "F2"]], ["F1", "A3", true, "A", ["A1", "A2", "A3", "F1"]],
  ]) {
    const { config, mark } = await drop(widget(id), widget(target), after);
    assert.deepStrictEqual(widgetsOf(config)[home], expected, label(widget(id), widget(target), after));
    assert.deepStrictEqual(mark, { kind: "widget", id: target, where: after ? "after" : "before" });
  }
});

test("widget on a panel: to its end, whichever half", async () => {
  for (const [id, target, expected] of [["A1", "C", ["C1", "C2", "A1"]], ["H1", "F", ["F1", "F2", "H1"]]]) {
    for (const after of [false, true]) {
      const { config, mark } = await drop(widget(id), panel(target), after);
      assert.deepStrictEqual(widgetsOf(config)[target], expected);
      assert.deepStrictEqual(mark, { kind: "panel", id: target, where: "into" });
    }
  }
});

test("widget: the last one leaves an empty panel or page behind, which disappears", async () => {
  const fromPanel = await drop(widget("B1"), widget("C1"), true);
  assert.deepStrictEqual(layoutOf(fromPanel.config), { ...BEFORE, p: [["A"], ["C", "D"], ["E"]] });
  assert.deepStrictEqual(widgetsOf(fromPanel.config).C, ["C1", "B1", "C2"]);
  assert.deepStrictEqual(layoutOf((await drop(widget("H1"), widget("A1"), false)).config), { p: BEFORE.p, q: BEFORE.q });
});

test("widget: null if it stays where it is", async () => {
  await nothing(
    [widget("A1"), widget("A2"), false], [widget("A2"), widget("A1"), true], [widget("A3"), widget("A2"), true],
    ...[false, true].flatMap((after) => [
      [widget("A2"), widget("A2"), after], [widget("B1"), widget("B1"), after],
      [widget("A1"), panel("A"), after], [widget("A3"), panel("A"), after], [widget("B1"), panel("B"), after],
    ]),
  );
});

test("panel on a panel of the same column: a place in this column", async () => {
  for (const [id, target, after, column] of [
    ["B", "C", true, ["C", "B", "D"]], ["B", "D", false, ["C", "B", "D"]], ["B", "D", true, ["C", "D", "B"]],
    ["D", "B", false, ["D", "B", "C"]], ["D", "B", true, ["B", "D", "C"]], ["C", "B", false, ["C", "B", "D"]],
  ]) {
    const { config, mark } = await drop(panel(id), panel(target), after);
    assert.deepStrictEqual(layoutOf(config), { ...BEFORE, p: [["A"], column, ["E"]] }, label(panel(id), panel(target), after));
    assert.deepStrictEqual(mark, { kind: "panel", id: target, where: after ? "after" : "before" });
  }
});

test("panel on a panel of another column: a column of its own beside the whole column", async () => {
  for (const [id, target, after, columns] of [
    ["E", "A", false, [["E"], ["A"], ["B", "C", "D"]]], ["E", "A", true, [["A"], ["E"], ["B", "C", "D"]]],
    ["E", "C", false, [["A"], ["E"], ["B", "C", "D"]]], ["A", "C", true, [["B", "C", "D"], ["A"], ["E"]]],
    ["C", "A", true, [["A"], ["C"], ["B", "D"], ["E"]]], ["B", "E", false, [["A"], ["C", "D"], ["B"], ["E"]]],
  ]) {
    const { config } = await drop(panel(id), panel(target), after);
    assert.deepStrictEqual(layoutOf(config), { ...BEFORE, p: columns }, label(panel(id), panel(target), after));
  }
});

test("panel on a panel of another page: a column of its own there, an empty page disappears", async () => {
  assert.deepStrictEqual(layoutOf((await drop(panel("B"), panel("G"), false)).config),
    { p: [["A"], ["C", "D"], ["E"]], q: [["B"], ["F", "G"]], r: [["H"]] });
  assert.deepStrictEqual(layoutOf((await drop(panel("H"), panel("B"), true)).config),
    { p: [["A"], ["B", "C", "D"], ["H"], ["E"]], q: [["F", "G"]] });
});

test("panel beside a stack: the mark is at the first or last panel of the column", async () => {
  for (const id of ["H", "F"]) {
    for (const target of ["B", "C", "D"]) {
      assert.deepStrictEqual((await drop(panel(id), panel(target), false)).mark, { kind: "panel", id: "B", where: "before" });
      assert.deepStrictEqual((await drop(panel(id), panel(target), true)).mark, { kind: "panel", id: "D", where: "after" });
    }
  }
  assert.deepStrictEqual((await drop(panel("B"), panel("H"), true)).mark, { kind: "panel", id: "H", where: "after" });
});

test("panel on a page: the last column there, whichever half", async () => {
  for (const [id, target, expected] of [
    ["B", "q", { p: [["A"], ["C", "D"], ["E"]], q: [["F", "G"], ["B"]], r: [["H"]] }],
    ["H", "p", { p: [...BEFORE.p, ["H"]], q: BEFORE.q }],
  ]) {
    for (const after of [false, true]) {
      const { config, mark } = await drop(panel(id), page(target), after);
      assert.deepStrictEqual(layoutOf(config), expected);
      assert.deepStrictEqual(mark, { kind: "page", id: target, where: "into" });
    }
  }
});

test("panel: null if it stays where it is, and on its own page", async () => {
  await nothing(
    [panel("B"), panel("C"), false], [panel("C"), panel("B"), true], [panel("D"), panel("C"), true],
    ...["B", "C", "D"].flatMap((id) => [[panel("A"), panel(id), false], [panel("E"), panel(id), true]]),
    ...[false, true].flatMap((after) => [
      [panel("A"), panel("A"), after], [panel("C"), panel("C"), after],
      [panel("A"), page("p"), after], [panel("C"), page("p"), after], [panel("E"), page("p"), after], [panel("H"), page("r"), after],
    ]),
  );
});

test("page on a page: before or after it", async () => {
  for (const [id, target, after, expected] of [
    ["p", "q", true, "qpr"], ["p", "r", false, "qpr"], ["p", "r", true, "qrp"],
    ["r", "p", false, "rpq"], ["r", "p", true, "prq"], ["q", "p", false, "qpr"], ["q", "r", true, "prq"],
  ]) {
    const { config, mark } = await drop(page(id), page(target), after);
    assert.strictEqual(config.pages.map((p) => p.id).join(""), expected, label(page(id), page(target), after));
    assert.deepStrictEqual(mark, { kind: "page", id: target, where: after ? "after" : "before" });
  }
});

test("page: null if it stays where it is", async () => {
  await nothing([page("p"), page("q"), false], [page("q"), page("p"), true], [page("q"), page("r"), false], [page("r"), page("q"), true],
    [page("q"), page("q"), false], [page("q"), page("q"), true]);
});

test("other combinations: null", async () => {
  await nothing(...[false, true].flatMap((after) => [
    [widget("A1"), page("q"), after], [panel("A"), widget("C1"), after], [panel("A"), widget("F1"), after],
    [page("p"), panel("F"), after], [page("p"), widget("F1"), after],
  ]));
});

test("unknown ids and ids of another kind: null, never an error", async () => {
  const bad = ["nope", "", "__proto__", "constructor", null, undefined];
  await nothing(...[false, true].flatMap((after) => [
    ...[...bad, "A", "p"].flatMap((id) => [[widget(id), widget("C1"), after], [widget(id), panel("C"), after], [widget("A1"), widget(id), after]]),
    ...[...bad, "A1", "p"].flatMap((id) => [[panel(id), panel("C"), after], [panel(id), page("q"), after], [panel("A"), panel(id), after], [widget("A1"), panel(id), after]]),
    ...[...bad, "A", "A1"].flatMap((id) => [[page(id), page("q"), after], [page("p"), page(id), after], [panel("A"), page(id), after]]),
  ]));
});

test("a panel and a page with the same id are different things", async () => {
  const { config, mark } = await drop(panel("x"), page("x"), true, { p: [["x"], ["y"]], x: [["z"]] });
  assert.deepStrictEqual(layoutOf(config), { p: [["y"]], x: [["z"], ["x"]] });
  assert.deepStrictEqual(mark, { kind: "page", id: "x", where: "into" });
});

test("the view is not changed", async () => {
  const { dropAt } = await load();
  const view = editorView(makeConfig());
  for (const [item, target] of [[widget("A1"), widget("C1")], [widget("A1"), panel("C")], [panel("B"), panel("D")], [panel("B"), panel("F")],
    [panel("B"), page("q")], [page("p"), page("r")]]) assert.notStrictEqual(dropAt(view, item, target, true), null);
  assert.deepStrictEqual(view, editorView(makeConfig()));
});
