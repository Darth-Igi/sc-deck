// Unit tests: node --test test/autoPage.test.mjs
// Operator mode -> page of the deck, and back again.
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/autoPage.js");

const mode = (name) => `ACTOR_OPERATOR_MODE_${name}`;
const pages = [{ id: "main" }, { id: "power" }, { id: "mining" }, { id: "quantum" }];
const map = { MINING: "mining", QUANTUM_NAVIGATION: "quantum", SALVAGE: "gone" };
// default: from FLIGHT (not mapped) to MINING on page 1, nothing to return to
const step = async (over) =>
  (await load()).autoPageStep({
    map, pages, prevMode: mode("FLIGHT"), mode: mode("MINING"), current: 1, returnTo: null, ...over,
  });
const backToFlight = { prevMode: mode("MINING"), mode: mode("FLIGHT"), current: 2 };

test("a mapped mode opens its page and remembers the current one", async () => {
  assert.deepStrictEqual(await step({}), { index: 2, returnTo: 1 });
  assert.deepStrictEqual(await step({ mode: mode("QUANTUM_NAVIGATION") }), { index: 3, returnTo: 1 });
  assert.deepStrictEqual(await step({ current: 0 }), { index: 2, returnTo: 0 }, "page 0 counts");
});

test("the first known mode is a change", async () => {
  for (const prevMode of [null, undefined]) assert.deepStrictEqual(await step({ prevMode }), { index: 2, returnTo: 1 });
});

test("without a map nothing changes", async () => {
  for (const returnTo of [null, 0]) assert.deepStrictEqual(await step({ map: null, returnTo }), { index: 1, returnTo });
});

test("an unknown mode changes nothing", async () => {
  for (const m of [null, undefined])
    assert.deepStrictEqual(await step({ ...backToFlight, mode: m, returnTo: 1 }), { index: 2, returnTo: 1 });
});

test("the same mode changes nothing, even on another page", async () => {
  for (const m of [mode("MINING"), mode("FLIGHT")])
    for (const returnTo of [null, 3])
      assert.deepStrictEqual(await step({ prevMode: m, mode: m, returnTo }), { index: 1, returnTo });
});

test("from one mapped mode to the next the first page stays remembered", async () => {
  const toQuantum = { prevMode: mode("MINING"), mode: mode("QUANTUM_NAVIGATION"), current: 2 };
  for (const returnTo of [0, 1])
    assert.deepStrictEqual(await step({ ...toQuantum, returnTo }), { index: 3, returnTo });
});

test("already on the target page: nothing to return to", async () => {
  assert.deepStrictEqual(await step({ current: 2 }), { index: 2, returnTo: null });
});

test("a mode that is not mapped goes back once", async () => {
  for (const returnTo of [0, 1])
    assert.deepStrictEqual(await step({ ...backToFlight, returnTo }), { index: returnTo, returnTo: null });
});

test("a mode that is not mapped without a remembered page changes nothing", async () => {
  assert.deepStrictEqual(await step(backToFlight), { index: 2, returnTo: null });
});

test("a missing target page changes nothing", async () => {
  for (const returnTo of [null, 0])
    assert.deepStrictEqual(await step({ mode: mode("SALVAGE"), returnTo }), { index: 1, returnTo });
});

test("a remembered page out of range is dropped, the current page stays", async () => {
  for (const returnTo of [4, 99, -1])
    assert.deepStrictEqual(await step({ ...backToFlight, returnTo }), { index: 2, returnTo: null });
});
