// Unit tests: node --test test/statusWidgets.test.js
// Widgets without a key fallback (actionOnly, quantum), status widgets
// (gauge, shield), autoPage: config validation and trigger policy.
const { test } = require("node:test");
const assert = require("assert");
const { allowedCombos } = require("../comboPolicy");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");

const other = { type: "button", id: "z", label: "Z", keys: ["Z"] };
const configOf = (w, extra) => ({
  pages: [
    { id: "p", title: "P", panels: [{ id: "pl", title: "PL", columns: 4, widgets: [w] }] },
    { id: "p2", title: "P2", panels: [{ id: "pl2", title: "PL2", widgets: [other] }] },
  ],
  ...extra,
});
const errorsOf = (w, extra) => validateConfig(configOf(w, extra), Key).errors;
const valid = (w, what) => assert.deepStrictEqual(errorsOf(w), [], what ?? JSON.stringify(w));
// An error that names the field. The base must be valid, so it is this field.
function rejects(base, over, field) {
  valid(base, `base is valid: ${JSON.stringify([base, errorsOf(base)])}`);
  const errors = errorsOf({ ...base, ...over });
  assert.ok(errors.some((e) => e.includes(field)), `${base.type} ${JSON.stringify(over)} -> ${field}: ${JSON.stringify(errors)}`);
}

const PATH = "vehicle.state.flight.instruments.hydrogen_fuel";
const ONOFF = { on: "v_up", off: "v_down" };
const button = { type: "button", id: "w", label: "W", keys: ["N"] };
const toggle = { ...button, type: "toggle" };
const cycle = { ...button, type: "cycle", states: ["A", "B"] };
const boost = { ...button, type: "boost" };
const actionButton = { type: "button", id: "w", label: "W", actionOnly: true, trigger: "v_alpha" };
const actionToggle = { ...actionButton, type: "toggle" };
const gauge = { type: "gauge", id: "w", label: "W", value: PATH };
const shield = { type: "shield", id: "w", label: "W" };
const quantum = { type: "quantum", id: "w", label: "W", trigger: "v_jump" };

// ---- actionOnly -----------------------------------------------------------

test("actionOnly: button and toggle are valid without keys, action allowed", () => {
  valid(actionButton);
  valid(actionToggle);
  valid({ ...actionToggle, trigger: ONOFF });
  valid({ ...actionToggle, action: "v_alpha", telemetry: "vehicle.state.flight.state.vtol" });
});

test("actionOnly: trigger is required", () => {
  for (const base of [actionButton, actionToggle]) rejects(base, { trigger: undefined }, "trigger");
  const bound = { ...actionToggle, telemetry: "vehicle.state.flight.state.vtol" };
  rejects(bound, { trigger: undefined }, "trigger");
});

test("actionOnly: keys and hold are errors", () => {
  for (const base of [actionButton, actionToggle]) {
    rejects(base, { keys: ["N"] }, "keys");
    rejects(base, { hold: { keys: ["N"] } }, "hold");
  }
});

test("actionOnly: anything but a boolean is an error", () => {
  for (const actionOnly of ["true", 1, 0, null, {}])
    rejects({ ...button, trigger: "v_alpha" }, { actionOnly }, "actionOnly");
});

test("actionOnly: false is the same as not set", () => {
  valid({ ...button, actionOnly: false });
  valid({ ...button, trigger: "v_alpha", actionOnly: false });
  rejects(actionButton, { actionOnly: false }, "keys");
});

test("trigger without keys and without actionOnly: the error names both ways out", () => {
  const { keys, ...noKeys } = button;
  for (const w of [
    { ...noKeys, trigger: "v_alpha" },
    { ...noKeys, type: "toggle", trigger: ONOFF },
    { ...noKeys, type: "toggle", trigger: "v_alpha", telemetry: PATH }, // indicator
  ]) {
    const errors = errorsOf(w);
    assert.ok(errors.some((e) => e.includes('"keys"') && e.includes('"actionOnly"')), `${JSON.stringify(w)}: ${JSON.stringify(errors)}`);
  }
});

test("actionOnly: an error on every other type", () => {
  for (const base of [cycle, boost, gauge, shield, quantum]) rejects(base, { actionOnly: true }, "actionOnly");
});

// ---- toggle: segments, readyWhen ------------------------------------------

test("segments: exactly two different non-empty strings", () => {
  valid({ ...toggle, segments: ["SCM", "NAV"] });
  for (const segments of [
    [], ["A"], ["A", "B", "C"], ["A", "A"], ["", "B"], ["A", ""], ["A", 5], "AB", { 0: "A", 1: "B" }, null,
  ]) rejects(toggle, { segments }, "segments");
});

test("segments: toggles only", () => {
  for (const base of [button, cycle, boost, gauge, shield, quantum]) rejects(base, { segments: ["A", "B"] }, "segments");
});

test("readyWhen: a telemetry path", () => {
  valid({ ...toggle, readyWhen: "vehicle.state.master_mode.spooled" });
  for (const readyWhen of [
    5, true, "", "spooled", "vehicle.state.x[0]", { path: "vehicle.state.master_mode.spooled" }, null,
  ]) rejects(toggle, { readyWhen }, "readyWhen");
});

test("readyWhen: toggles only", () => {
  for (const base of [button, cycle, boost, gauge, shield, quantum])
    rejects(base, { readyWhen: "vehicle.state.master_mode.spooled" }, "readyWhen");
});

// ---- gauge, shield, quantum -----------------------------------------------

test("gauge: value is a required telemetry path", () => {
  for (const value of [undefined, null, 5, "", "fuel", "vehicle.state.x[0]"]) rejects(gauge, { value }, "value");
});

test("gauge: warn and critical from 0 to 1", () => {
  for (const over of [
    { warn: 0.5, critical: 0.25 }, { warn: 1, critical: 1 }, { warn: 0, critical: 0 }, { warn: 0.3 }, { critical: 0.05 },
  ]) valid({ ...gauge, ...over });
  for (const bad of [-0.1, 1.1, "0.5", null, true]) {
    rejects(gauge, { warn: bad }, "warn");
    rejects(gauge, { critical: bad }, "critical");
  }
});

test("gauge: critical must not be above warn, defaults 0.2 and 0.1 count", () => {
  rejects(gauge, { warn: 0.3, critical: 0.4 }, "critical");
  rejects(gauge, { critical: 0.3 }, "critical");
  rejects(gauge, { warn: 0.05 }, "warn");
  valid({ ...gauge, critical: 0.2 }, "equal to the default warn");
  valid({ ...gauge, warn: 0.1 }, "equal to the default critical");
});

test("gauge and shield: keys, trigger, hold and action are errors", () => {
  for (const base of [gauge, shield])
    for (const over of [{ keys: ["N"] }, { trigger: "v_alpha" }, { hold: {} }, { action: "v_alpha" }])
      rejects(base, over, Object.keys(over)[0]);
});

test("shield: needs an id and a label only", () => {
  valid(shield);
  rejects(shield, { id: undefined }, "id");
  rejects(shield, { label: undefined }, "label");
});

test("quantum: trigger is one required action name", () => {
  for (const trigger of [undefined, null, "", "v jump", 5, ONOFF, ["v_jump"]]) rejects(quantum, { trigger }, "trigger");
});

test("quantum: keys, hold and action are errors", () => {
  for (const over of [{ keys: ["B"] }, { hold: {} }, { action: "v_jump" }]) rejects(quantum, over, Object.keys(over)[0]);
});

test("value, warn and critical: gauges only", () => {
  for (const base of [button, toggle, cycle, boost, shield, quantum])
    for (const over of [{ value: PATH }, { warn: 0.3 }, { critical: 0.05 }]) rejects(base, over, Object.keys(over)[0]);
});

test("span: also on toggle, gauge, shield and quantum, not on cycle and boost", () => {
  for (const base of [button, toggle, actionToggle, gauge, shield, quantum]) {
    valid({ ...base, span: 2 });
    rejects(base, { span: 0 }, "span");
  }
  for (const base of [cycle, boost]) rejects(base, { span: 2 }, "span");
});

// ---- autoPage -------------------------------------------------------------

const autoPageErrors = (autoPage) => errorsOf(button, { autoPage });

test("autoPage: every listed mode to an existing page, may be missing", () => {
  valid(button);
  const modes = ["FLIGHT", "COMBAT", "TURRET", "MISSILE", "SCANNING", "MINING", "QUANTUM_NAVIGATION", "REFUEL", "SALVAGE"];
  assert.deepStrictEqual(autoPageErrors(Object.fromEntries(modes.map((m, i) => [m, i % 2 ? "p" : "p2"]))), []);
});

test("autoPage: an unknown mode is an error", () => {
  for (const mode of ["INACTIVE", "UNSPECIFIED", "mining", "ACTOR_OPERATOR_MODE_MINING", "constructor"])
    assert.ok(autoPageErrors({ [mode]: "p2" }).some((e) => e.includes(mode)), mode);
});

test("autoPage: an unknown page id is an error", () => {
  for (const page of ["nope", "P2", "", 1, null, "constructor"])
    assert.ok(autoPageErrors({ MINING: page }).some((e) => e.includes("autoPage")), JSON.stringify(page));
});

test("autoPage: anything but an object is an error", () => {
  for (const autoPage of [[], "p2", 1, true, null])
    assert.ok(autoPageErrors(autoPage).some((e) => e.includes("autoPage")), JSON.stringify(autoPage));
});

// ---- combo policy ---------------------------------------------------------

const policyOf = (...widgets) => allowedCombos({ pages: [{ panels: [{ widgets: [] }] }, { panels: [{ widgets }] }] });

test("isTriggerAllowed: actionOnly widgets and quantum with null", () => {
  const p = policyOf(actionButton, { ...actionToggle, trigger: ONOFF }, quantum);
  for (const action of ["v_alpha", "v_up", "v_down", "v_jump"])
    assert.strictEqual(p.isTriggerAllowed(action, null), true, action);
  for (const action of ["v_other", "on", "off", "", null, undefined, "constructor", "__proto__"])
    assert.strictEqual(p.isTriggerAllowed(action, null), false, String(action));
});

test("isTriggerAllowed: actionOnly widgets and quantum with nothing but null", () => {
  const p = policyOf(actionButton, quantum, button);
  for (const action of ["v_alpha", "v_jump"]) {
    assert.strictEqual(p.isTriggerAllowed(action, null), true, `${action} null`);
    assert.strictEqual(p.isTriggerAllowed(action), false, `${action} without keys argument`);
    for (const keys of [undefined, [], ["N"], "", "N", 0, false, {}, "null", [null]])
      assert.strictEqual(p.isTriggerAllowed(action, keys), false, `${action} ${JSON.stringify(keys)}`);
  }
});

test("isTriggerAllowed: null never works for widgets with keys or without actionOnly: true", () => {
  const p = policyOf(
    actionButton,
    { ...button, trigger: "v_keys" },
    { ...button, trigger: "v_both", actionOnly: true },
    { ...actionButton, trigger: "v_unset", actionOnly: undefined },
    { ...actionButton, trigger: "v_false", actionOnly: false },
    { ...actionButton, trigger: "v_text", actionOnly: "true" }
  );
  assert.strictEqual(p.isTriggerAllowed("v_alpha", null), true);
  for (const action of ["v_keys", "v_both", "v_unset", "v_false", "v_text"])
    assert.strictEqual(p.isTriggerAllowed(action, null), false, action);
  assert.strictEqual(p.isTriggerAllowed("v_keys", ["N"]), true, "keys work as before");
  assert.strictEqual(p.isAllowed(null), false, "isAllowed does not accept null");
});
