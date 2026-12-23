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

// ---- docs/adr/0022: keys of a widget with trigger are no fallback ----
const policyOf = (...widgets) => load().allowedCombos({ pages: [{ panels: [{ widgets }] }] });
const TRIGGERS = ["v_alpha", { on: "v_up", off: "v_down" }];

test("keys of a widget with trigger are rejected, string and on/off", () => {
  for (const trigger of TRIGGERS)
    assert.strictEqual(policyOf({ type: "toggle", id: "t", keys: ["N"], trigger }).isAllowed(["N"]), false, JSON.stringify(trigger));
});

test("keys of a widget with trigger are allowed when its hold has no keys of its own", () => {
  // both widgets have a trigger, only the hold makes the difference
  const p = policyOf(
    { type: "button", id: "a", keys: ["N"], trigger: "v_alpha", hold: {} },
    { type: "button", id: "b", keys: ["K"], trigger: "v_bravo", hold: { holdMs: 800, label: "MIN" } },
    { type: "button", id: "c", keys: ["U"], trigger: "v_charlie" },
  );
  assert.strictEqual(p.isAllowed(["N"]), true, "empty hold");
  assert.strictEqual(p.isAllowed(["K"]), true, "hold without keys");
  assert.strictEqual(p.isAllowed(["U"]), false, "no hold");
});

test("hold.keys of a widget with trigger are allowed, its own keys are not", () => {
  const p = policyOf({ type: "button", id: "a", keys: ["N"], trigger: "v_alpha", hold: { keys: ["LeftShift", "N"] } });
  assert.strictEqual(p.isAllowed(["LeftShift", "N"]), true);
  assert.strictEqual(p.isAllowed(["N"]), false);
});

test("a widget without trigger allows the same combo, in either order", () => {
  const withTrigger = { type: "button", id: "a", keys: ["N"], trigger: "v_alpha" };
  const plain = { type: "button", id: "b", keys: ["N"] };
  assert.strictEqual(policyOf(withTrigger, plain).isAllowed(["N"]), true);
  assert.strictEqual(policyOf(plain, withTrigger).isAllowed(["N"]), true);
  assert.strictEqual(policyOf(withTrigger, { ...withTrigger, id: "c" }).isAllowed(["N"]), false, "two widgets with trigger");
});

test("isTriggerAllowed still needs the keys that isAllowed rejects", () => {
  const p = policyOf({ type: "button", id: "a", keys: ["N"], trigger: "v_alpha" });
  assert.strictEqual(p.isTriggerAllowed("v_alpha", ["N"]), true);
  assert.strictEqual(p.isTriggerAllowed("v_alpha", null), false);
  assert.strictEqual(p.isAllowed(["N"]), false);
});
