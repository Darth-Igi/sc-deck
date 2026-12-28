// Unit tests: node --test test/actionmaps.test.js
// actionmaps.xml parsing + binding resolution (Phase C), with the user's
// real file (fixtures/actionmaps-2026-10.xml: VKB rudder + two sticks).
const { test } = require("node:test");
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const {
  parseActionMaps,
  resolveBindings,
  actionmapsPathFor,
  actionsOfConfig,
} = require("../actionmaps");

const real = parseActionMaps(
  fs.readFileSync(path.join(__dirname, "fixtures", "actionmaps-2026-10.xml"), "utf-8")
);
const POWER = [
  "v_power_toggle", "v_power_toggle_weapons", "v_power_toggle_thrusters",
  "v_power_toggle_shields", "v_flightready",
];

test("real file: joystick instances -> product/vendor from the GUID", () => {
  assert.deepStrictEqual(real.joysticks[1], { name: "VKBSim T-Rudder", product: "011f", vendor: "231d" });
  assert.strictEqual(real.joysticks[2].product, "3201");
  assert.strictEqual(real.joysticks[3].product, "0200");
  assert.strictEqual(real.joysticks[4], undefined, "empty instance slots are skipped");
});

test("real file: power + flight ready bindings (joystick)", () => {
  const { bindings, warnings } = resolveBindings(real, POWER);
  assert.deepStrictEqual(warnings, []);
  const js2 = (button) => ({ product: "3201", vendor: "231d", button });
  assert.deepStrictEqual(bindings.v_power_toggle, [js2(11)]);
  assert.deepStrictEqual(bindings.v_power_toggle_shields, [js2(12)]);
  assert.deepStrictEqual(bindings.v_power_toggle_thrusters, [js2(13)]);
  assert.deepStrictEqual(bindings.v_power_toggle_weapons, [js2(14)]);
  // in two actionmaps: js2_button28 (spaceship_general) + js1_ " " (vehicle_general)
  assert.deepStrictEqual(bindings.v_flightready, [js2(28)]);
});

test("keyboard bindings are ignored (docs/adr/0013)", () => {
  // the real file has a keyboard bind for this action
  const action = Object.entries(real.rebinds).find(([, i]) => i.includes("kb1_lalt+lctrl+np_1"))[0];
  const inputs = real.rebinds[action].filter((i) => /^js\d+_button/.test(i));
  const { bindings, warnings } = resolveBindings(real, [action]);
  assert.strictEqual(bindings[action].length, inputs.length, "joystick buttons only");
  assert.deepStrictEqual(warnings, []);
});

test("no actionmaps.xml: nothing is bound", () => {
  const { bindings, warnings } = resolveBindings(null, ["v_power_toggle", "v_lights"]);
  assert.deepStrictEqual(bindings, { v_power_toggle: [], v_lights: [] });
  assert.deepStrictEqual(warnings, []);
});

test("untrackable inputs: keyboard, mouse, axes, unbound -> skipped, unknown device -> warned", () => {
  const xml = `<ActionMaps><actionmap name="x"><action name="a">
    <rebind input="kb1_mouse4" /><rebind input="js1_x" /><rebind input="js1_ " /><rebind input="js5_button2" />
    <rebind input="mo1_mouse1" /></action></actionmap></ActionMaps>`;
  const { bindings, warnings } = resolveBindings(parseActionMaps(xml), ["a"]);
  assert.deepStrictEqual(bindings.a, []);
  assert.deepStrictEqual(warnings, ["a: js5 has no device in actionmaps.xml"]);
});

test("path next to Game.log; actions of a config (widgets + effects)", () => {
  const p = actionmapsPathFor(path.join("G:", "SC", "LIVE", "Game.log"));
  assert.strictEqual(p, path.join("G:", "SC", "LIVE", "user", "client", "0", "Profiles", "default", "actionmaps.xml"));
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf-8"));
  assert.deepStrictEqual(actionsOfConfig(cfg).sort(), [...POWER].sort()); // HUD (v_view_cycle_fwd) removed in v2.23
});
