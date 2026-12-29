// Unit tests: node --test test/deckPages.test.mjs
// Columns of a page, and the page the deck shows after a reload (docs/adr/0026).
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/deckPages.js");

const pages = (...ids) => ids.map((id) => ({ id, title: `new ${id}` }));
const indexAfter = async (oldIds, oldIndex, newIds, wantedId = null) =>
  (await load()).pageIndexAfter(pages(...oldIds), oldIndex, pages(...newIds), wantedId);

test("pageColumns: stack puts a panel below the previous one", async () => {
  const { pageColumns } = await load();
  const [a, b, c, d, e] = [{ id: "a" }, { id: "b", stack: true }, { id: "c", stack: true }, { id: "d", stack: false }, { id: "e" }];
  assert.deepStrictEqual(pageColumns([a, b, c, d, e]), [[a, b, c], [d], [e]]);
  assert.deepStrictEqual(pageColumns([a, d, b]), [[a], [d, b]]);
});

test("pageColumns: the first panel starts a column even with stack", async () => {
  const { pageColumns } = await load();
  const [a, b, c] = [{ id: "a", stack: true }, { id: "b", stack: true }, { id: "c" }];
  assert.deepStrictEqual(pageColumns([a, b, c]), [[a, b], [c]]);
});

test("pageColumns: gives the same panel objects and leaves the list alone", async () => {
  const { pageColumns } = await load();
  const panels = [{ id: "a" }, { id: "b", stack: true }, { id: "c" }];
  const before = [...panels];
  const flat = pageColumns(panels).flat();
  assert.strictEqual(flat.length, 3);
  flat.forEach((p, i) => assert.strictEqual(p, before[i]));
  assert.deepStrictEqual(panels, [{ id: "a" }, { id: "b", stack: true }, { id: "c" }]);
});

test("pageColumns: an empty list has no columns", async () => {
  assert.deepStrictEqual((await load()).pageColumns([]), []);
});

test("pageIndexAfter: the wanted page wins, also over an unchanged page", async () => {
  assert.strictEqual(await indexAfter(["a", "b", "c"], 0, ["a", "b", "c"], "c"), 2);
  assert.strictEqual(await indexAfter(["a", "b"], 1, ["new", "a", "b"], "new"), 0);
  assert.strictEqual(await indexAfter([], 0, ["a", "b"], "b"), 1);
});

test("pageIndexAfter: a wanted page that does not exist is ignored", async () => {
  assert.strictEqual(await indexAfter(["a", "b", "c"], 1, ["a", "b", "c"], "gone"), 1);
  assert.strictEqual(await indexAfter(["a", "b", "c"], 1, ["b", "a", "c"], "gone"), 0);
});

test("pageIndexAfter: the same id at the old place keeps the index", async () => {
  assert.strictEqual(await indexAfter(["a", "b", "c"], 1, ["x", "b"]), 1);
  assert.strictEqual(await indexAfter(["a", "a"], 1, ["a", "a"]), 1, "duplicate ids");
});

test("pageIndexAfter: follows a moved page, the first one with its id", async () => {
  assert.strictEqual(await indexAfter(["a", "b", "c"], 0, ["b", "c", "a"]), 2);
  assert.strictEqual(await indexAfter(["a", "b", "c"], 2, ["c", "a", "b"]), 0);
  assert.strictEqual(await indexAfter(["a", "b", "c"], 0, ["b", "a", "a"]), 1);
});

test("pageIndexAfter: a removed page leaves the index, at most the last page", async () => {
  assert.strictEqual(await indexAfter(["a", "b", "c"], 1, ["a", "c"]), 1);
  assert.strictEqual(await indexAfter(["a", "b", "c"], 2, ["a", "b"]), 1);
  assert.strictEqual(await indexAfter(["a", "b", "c"], 2, ["x"]), 0);
});

test("pageIndexAfter: first load without old pages", async () => {
  assert.strictEqual(await indexAfter([], 0, ["a", "b"]), 0);
  assert.strictEqual(await indexAfter([], 1, ["a", "b"]), 1);
  assert.strictEqual(await indexAfter([], 5, ["a", "b"]), 1);
});
