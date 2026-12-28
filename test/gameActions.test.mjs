// Unit tests: node --test test/gameActions.test.mjs
// Widget -> game action for TriggerGameAction (SC 5.0 telemetry).
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/gameActions.js");

const EVERY_TARGET = [true, false, undefined, null, 0, 1, "on"];

test("string trigger: the action name, whatever the target", async () => {
  const { triggerFor } = await load();
  for (const type of ["button", "toggle", "cycle"])
    for (const target of EVERY_TARGET)
      assert.strictEqual(triggerFor({ type, trigger: "v_lights" }, target), "v_lights", `${type} ${target}`);
  assert.strictEqual(triggerFor({ type: "button", trigger: "v_lights" }), "v_lights", "without a target");
});

test("on/off trigger: target true -> on, false -> off", async () => {
  const { triggerFor } = await load();
  const widget = { type: "toggle", trigger: { on: "v_gear_down", off: "v_gear_up" } };
  assert.strictEqual(triggerFor(widget, true), "v_gear_down");
  assert.strictEqual(triggerFor(widget, false), "v_gear_up");
});

test("on/off trigger: any other target -> null, no truthiness", async () => {
  const { triggerFor } = await load();
  const widget = { type: "toggle", trigger: { on: "v_gear_down", off: "v_gear_up" } };
  assert.strictEqual(triggerFor(widget), null);
  for (const target of [undefined, null, 0, 1, "", "on", "off"])
    assert.strictEqual(triggerFor(widget, target), null, JSON.stringify(target));
});

test("no trigger -> null, the field action does not count", async () => {
  const { triggerFor } = await load();
  for (const target of EVERY_TARGET) {
    assert.strictEqual(triggerFor({ type: "toggle", keys: ["N"] }, target), null);
    assert.strictEqual(triggerFor({ type: "toggle", keys: ["N"], action: "v_lights" }, target), null);
  }
});
