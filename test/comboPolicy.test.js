// Unit tests: node --test test/comboPolicy.test.js
// Only key combos that the config contains may be sent.
const { test } = require("node:test");
const assert = require("assert");
// Loaded per test, so every test is red on its own while the module is missing
const load = () => require("../comboPolicy");

const CONFIG = {
  pages: [
    {
      panels: [
        { widgets: [{ id: "a", keys: ["LeftAlt", "F5"] }, { id: "b", keys: ["N"], hold: { keys: ["LeftShift", "N"], holdMs: 800 } }] },
        { widgets: [{ id: "lamp", telemetry: "vehicle.state.power.sensors" }, { id: "c", keys: ["U"], hold: {} }] },
      ],
    },
    { panels: [{ widgets: [{ id: "d", keys: ["LeftControl", "LeftAlt", "K"] }] }] },
  ],
};
const policy = () => load().allowedCombos(CONFIG);

test("widget keys of every page and panel are allowed", () => {
  const p = policy();
  for (const keys of [["LeftAlt", "F5"], ["N"], ["U"], ["LeftControl", "LeftAlt", "K"]]) {
    assert.strictEqual(p.isAllowed(keys), true, keys.join("+"));
  }
});

test("hold keys are allowed", () => {
  assert.strictEqual(policy().isAllowed(["LeftShift", "N"]), true);
});

test("combos that are not in the config are rejected", () => {
  const p = policy();
  for (const keys of [["X"], ["LeftAlt", "F4"], ["LeftWin", "R"], ["n"]]) {
    assert.strictEqual(p.isAllowed(keys), false, keys.join("+"));
  }
});

test("subsets, supersets and other orders are rejected", () => {
  const p = policy();
  for (const keys of [["F5"], ["LeftAlt"], ["LeftControl", "LeftAlt"], ["LeftAlt", "F5", "N"], ["N", "N"], ["F5", "LeftAlt"]]) {
    assert.strictEqual(p.isAllowed(keys), false, keys.join("+"));
  }
});

test("a single string that looks like a joined combo is rejected", () => {
  const p = policy();
  for (const sep of [",", "+", " ", "|", "\0", "\n", '","']) {
    assert.strictEqual(p.isAllowed([`LeftAlt${sep}F5`]), false, JSON.stringify(sep));
  }
});

test("empty lists, non-arrays and non-string entries are rejected", () => {
  const p = policy();
  for (const keys of [[], undefined, null, "N", 5, {}, { 0: "N", length: 1 }, [5], [null], [["N"]], ["N", undefined]]) {
    assert.strictEqual(p.isAllowed(keys), false, JSON.stringify(keys));
  }
});

test("empty or malformed key lists in the config allow nothing", () => {
  const widgets = [{ keys: [] }, { keys: "N" }, { keys: [5] }, { keys: null, hold: { keys: [] } }, { hold: null }];
  const p = load().allowedCombos({ pages: [{ panels: [{ widgets }] }] });
  for (const keys of [[], "N", ["N"], [5], null]) assert.strictEqual(p.isAllowed(keys), false, JSON.stringify(keys));
});

test("without a config or pages nothing is allowed", () => {
  const { allowedCombos } = load();
  for (const config of [null, undefined, {}, { pages: null }, { pages: [] }]) {
    assert.strictEqual(allowedCombos(config).isAllowed(["N"]), false);
    assert.strictEqual(allowedCombos(config).isAllowed([]), false);
  }
});
