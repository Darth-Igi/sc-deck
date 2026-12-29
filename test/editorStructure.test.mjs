// Unit tests: node --test test/editorStructure.test.mjs
// Clicks in the editor -> operations (docs/adr/0026). Every operation is applied with the real configEdit.js.
import { test } from "node:test";
import assert from "assert";
import { createRequire } from "node:module";
const { applyEdits, editorView } = createRequire(import.meta.url)("../configEdit.js");
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/editor/structure.js");

// pages as columns of panels; panel "A" holds the buttons A1, A2, ...
const COUNT = { A: 3, B: 1, C: 2, D: 1, E: 1, F: 2, G: 1, H: 1 };
const BEFORE = { p: [["A"], ["B", "C", "D"], ["E"]], q: [["F", "G"]], r: [["H"]] };
const config = () => ({
  pages: Object.entries(BEFORE).map(([id, columns]) => ({
    id,
    title: id,
    panels: columns.flatMap((column) => column.map((p, row) => ({
      id: p,
      title: p,
      columns: 2,
      ...(row > 0 && { stack: true }),
      widgets: Array.from({ length: COUNT[p] }, (_, i) => ({ type: "button", id: `${p}${i + 1}`, label: "X", keys: ["N"] })),
    }))),
  })),
});
const view = () => editorView(config());

function apply(op) {
  const result = applyEdits(config(), [op]);
  assert.strictEqual(result.ok, true, `${JSON.stringify(op)}: ${JSON.stringify(result)}`);
  return result.config;
}
const layoutOf = (cfg) =>
  Object.fromEntries(cfg.pages.map((p) => {
    const columns = [];
    for (const pl of p.panels) {
      if (pl.stack === true && columns.length > 0) columns.at(-1).push(pl.id);
      else columns.push([pl.id]);
    }
    return [p.id, columns];
  }));
const widgetsOf = (cfg, id) => cfg.pages.flatMap((p) => p.panels).find((p) => p.id === id).widgets.map((w) => w.id);
/** Results per direction: null stays null, an op becomes what `read` finds after applying it. */
const outcomes = (moves, read) => Object.fromEntries(Object.entries(moves).map(([key, op]) => [key, op === null ? null : read(apply(op))]));

const UNKNOWN = ["nope", "", "__proto__", "constructor", null, undefined];

test("widgetMoves: one place up and down, null at the edges", async () => {
  const { widgetMoves } = await load();
  const moves = (id, panel) => outcomes(widgetMoves(view(), id), (cfg) => widgetsOf(cfg, panel));
  assert.deepStrictEqual(moves("A1", "A"), { up: null, down: ["A2", "A1", "A3"] });
  assert.deepStrictEqual(moves("A2", "A"), { up: ["A2", "A1", "A3"], down: ["A1", "A3", "A2"] });
  assert.deepStrictEqual(moves("A3", "A"), { up: ["A1", "A3", "A2"], down: null });
  assert.deepStrictEqual(moves("B1", "B"), { up: null, down: null });
  assert.deepStrictEqual(moves("F2", "F"), { up: ["F2", "F1"], down: null });
});

test("widgetMoves: is a moveWidget in the same panel", async () => {
  const { widgetMoves } = await load();
  assert.deepStrictEqual(widgetMoves(view(), "A2"), {
    up: { op: "moveWidget", id: "A2", to: { panel: "A", index: 0 } },
    down: { op: "moveWidget", id: "A2", to: { panel: "A", index: 2 } },
  });
});

test("widgetToPanel: to the end of another panel, also on another page", async () => {
  const { widgetToPanel } = await load();
  assert.deepStrictEqual(widgetsOf(apply(widgetToPanel(view(), "A1", "C")), "C"), ["C1", "C2", "A1"]);
  const cfg = apply(widgetToPanel(view(), "H1", "F"));
  assert.deepStrictEqual(widgetsOf(cfg, "F"), ["F1", "F2", "H1"]);
  assert.deepStrictEqual(Object.keys(layoutOf(cfg)), ["p", "q"]);
});

test("widgetToPanel: null for its own panel", async () => {
  const { widgetToPanel } = await load();
  for (const [id, panel] of [["A1", "A"], ["A3", "A"], ["B1", "B"]]) assert.strictEqual(widgetToPanel(view(), id, panel), null, id);
});

test("panelMoves: a panel alone in its column", async () => {
  const { panelMoves } = await load();
  const moves = (id) => outcomes(panelMoves(view(), id), (cfg) => layoutOf(cfg).p);
  assert.deepStrictEqual(moves("A"), { left: null, right: [["B", "C", "D"], ["A"], ["E"]], up: null, down: null, below: null });
  assert.deepStrictEqual(moves("E"), {
    left: [["A"], ["E"], ["B", "C", "D"]], right: null, up: null, down: null, below: [["A"], ["B", "C", "D", "E"]],
  });
});

test("panelMoves: a panel in a stack", async () => {
  const { panelMoves } = await load();
  const moves = (id) => outcomes(panelMoves(view(), id), (cfg) => layoutOf(cfg).p);
  assert.deepStrictEqual(moves("B"), {
    left: [["A"], ["B"], ["C", "D"], ["E"]],
    right: [["A"], ["C", "D"], ["B"], ["E"]],
    up: null,
    down: [["A"], ["C", "B", "D"], ["E"]],
    below: [["A", "B"], ["C", "D"], ["E"]],
  });
  assert.deepStrictEqual(moves("C"), {
    left: [["A"], ["C"], ["B", "D"], ["E"]],
    right: [["A"], ["B", "D"], ["C"], ["E"]],
    up: [["A"], ["C", "B", "D"], ["E"]],
    down: [["A"], ["B", "D", "C"], ["E"]],
    below: null,
  });
  assert.deepStrictEqual(moves("D"), {
    left: [["A"], ["D"], ["B", "C"], ["E"]],
    right: [["A"], ["B", "C"], ["D"], ["E"]],
    up: [["A"], ["B", "D", "C"], ["E"]],
    down: null,
    below: null,
  });
});

test("panelMoves: a stack in the first and last column can be split both ways", async () => {
  const { panelMoves } = await load();
  const moves = (id) => outcomes(panelMoves(view(), id), (cfg) => layoutOf(cfg).q);
  assert.deepStrictEqual(moves("F"), { left: [["F"], ["G"]], right: [["G"], ["F"]], up: null, down: [["G", "F"]], below: null });
  assert.deepStrictEqual(moves("G"), { left: [["G"], ["F"]], right: [["F"], ["G"]], up: [["G", "F"]], down: null, below: null });
});

test("panelMoves: the only panel of a page cannot move", async () => {
  const { panelMoves } = await load();
  assert.deepStrictEqual(panelMoves(view(), "H"), { left: null, right: null, up: null, down: null, below: null });
});

test("panelMoves: only the page of the panel changes", async () => {
  const { panelMoves } = await load();
  for (const id of ["A", "B", "C", "D", "E"]) {
    for (const op of Object.values(panelMoves(view(), id)).filter((o) => o !== null)) {
      assert.strictEqual(op.op, "movePanel");
      const { p, ...others } = layoutOf(apply(op));
      assert.deepStrictEqual(others, { q: BEFORE.q, r: BEFORE.r });
    }
  }
});

test("panelToPage: a column of its own at the end of the page", async () => {
  const { panelToPage } = await load();
  assert.deepStrictEqual(layoutOf(apply(panelToPage(view(), "B", "q"))), { p: [["A"], ["C", "D"], ["E"]], q: [["F", "G"], ["B"]], r: [["H"]] });
  assert.deepStrictEqual(layoutOf(apply(panelToPage(view(), "H", "p"))), { p: [...BEFORE.p, ["H"]], q: BEFORE.q });
});

test("panelToPage: null for its own page", async () => {
  const { panelToPage } = await load();
  for (const [id, page] of [["A", "p"], ["C", "p"], ["H", "r"]]) assert.strictEqual(panelToPage(view(), id, page), null, id);
});

test("pageMoves: one place up and down, null at the edges", async () => {
  const { pageMoves } = await load();
  const moves = (id) => outcomes(pageMoves(view(), id), (cfg) => cfg.pages.map((p) => p.id).join(""));
  assert.deepStrictEqual(moves("p"), { up: null, down: "qpr" });
  assert.deepStrictEqual(moves("q"), { up: "qpr", down: "prq" });
  assert.deepStrictEqual(moves("r"), { up: "prq", down: null });
});

test("unknown ids and ids of another kind: nothing is possible", async () => {
  const s = await load();
  const none = { up: null, down: null };
  for (const id of [...UNKNOWN, "p", "A"]) {
    assert.deepStrictEqual(s.widgetMoves(view(), id), none, String(id));
    assert.strictEqual(s.widgetToPanel(view(), id, "C"), null, String(id));
  }
  for (const id of [...UNKNOWN, "p", "A1"]) {
    assert.deepStrictEqual(s.panelMoves(view(), id), { left: null, right: null, ...none, below: null }, String(id));
    assert.strictEqual(s.panelToPage(view(), id, "q"), null, String(id));
    assert.strictEqual(s.widgetToPanel(view(), "A1", id), null, String(id));
  }
  for (const id of [...UNKNOWN, "A", "A1"]) {
    assert.deepStrictEqual(s.pageMoves(view(), id), none, String(id));
    assert.strictEqual(s.panelToPage(view(), "A", id), null, String(id));
  }
});

test("the view is not changed", async () => {
  const s = await load();
  const v = view();
  s.widgetMoves(v, "A2");
  s.widgetToPanel(v, "A2", "C");
  s.panelMoves(v, "C");
  s.panelToPage(v, "C", "q");
  s.pageMoves(v, "q");
  assert.deepStrictEqual(v, view());
});
