// Unit tests: node --test test/configValidation.test.js
const { test } = require("node:test");
const assert = require("assert");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");
const fs = require("fs");

const widget = (over = {}) => ({ type: "button", id: "w1", label: "W", keys: ["N"], ...over });
const wrap = (widgets) => ({ pages: [{ id: "p", title: "P", panels: [{ id: "pl", title: "PL", widgets }] }] });

test("bundled config.json is valid", () => {
  const cfg = JSON.parse(fs.readFileSync(__dirname + "/../config.json"));
  const { errors } = validateConfig(cfg, Key);
  assert.deepStrictEqual(errors, []);
});

test("valid minimal config: no errors", () => {
  const { errors } = validateConfig(wrap([widget()]), Key);
  assert.deepStrictEqual(errors, []);
});

test("missing pages array is detected", () => {
  assert.ok(validateConfig({}, Key).errors.length > 0);
  assert.ok(validateConfig(null, Key).errors.length > 0);
});

test("empty pages array is detected", () => {
  assert.ok(validateConfig({ pages: [] }, Key).errors.length > 0);
});

test("unknown key name is detected", () => {
  const { errors } = validateConfig(wrap([widget({ keys: ["LeftCtrl"] })]), Key);
  assert.ok(errors.some((e) => e.includes("LeftCtrl")));
});

test("valid modifiers pass", () => {
  const { errors } = validateConfig(wrap([widget({ keys: ["LeftControl", "LeftAlt", "F5"] })]), Key);
  assert.deepStrictEqual(errors, []);
});

test("accent: role names and CSS colors pass, non-strings fail", () => {
  assert.deepStrictEqual(validateConfig(wrap([widget({ accent: "danger" })]), Key).errors, []);
  assert.deepStrictEqual(validateConfig(wrap([widget({ accent: "#ff4d4d" })]), Key).errors, []);
  assert.ok(validateConfig(wrap([widget({ accent: 42 })]), Key).errors.some((e) => e.includes("accent")));
  assert.ok(validateConfig(wrap([widget({ accent: " " })]), Key).errors.some((e) => e.includes("accent")));
});

test("duplicate widget IDs are detected", () => {
  const { errors } = validateConfig(wrap([widget(), widget({ label: "W2" })]), Key);
  assert.ok(errors.some((e) => e.includes("duplicate ID")));
});

test("unknown widget type is detected", () => {
  const { errors } = validateConfig(wrap([widget({ type: "slider" })]), Key);
  assert.ok(errors.some((e) => e.includes("slider")));
});

test("empty keys are detected", () => {
  const { errors } = validateConfig(wrap([widget({ keys: [] })]), Key);
  assert.ok(errors.length > 0);
});

test("panel without widgets is detected", () => {
  const cfg = { pages: [{ id: "p", title: "P", panels: [{ id: "pl", widgets: [] }] }] };
  assert.ok(validateConfig(cfg, Key).errors.length > 0);
});

test("valid gamelog section passes", () => {
  const cfg = { ...wrap([widget()]), gamelog: { enabled: true, path: "C:\\x\\Game.log", pollMs: 500 } };
  assert.deepStrictEqual(validateConfig(cfg, Key).errors, []);
});

test("gamelog with invalid types is detected", () => {
  const cfg = { ...wrap([widget()]), gamelog: { enabled: "yes", pollMs: 10 } };
  const { errors } = validateConfig(cfg, Key);
  assert.ok(errors.some((e) => e.includes("gamelog.enabled")));
  assert.ok(errors.some((e) => e.includes("gamelog.pollMs")));
});

test("gamelog with broken regex pattern is detected", () => {
  const cfg = { ...wrap([widget()]), gamelog: { enabled: true, patterns: { zoneEnter: "([unclosed" } } };
  const { errors } = validateConfig(cfg, Key);
  assert.ok(errors.some((e) => e.includes("zoneEnter")));
});

test('non-boolean "initial" produces a warning', () => {
  const cfg = wrap([widget({ type: "toggle", initial: "false" })]);
  const { errors, warnings } = validateConfig(cfg, Key);
  assert.deepStrictEqual(errors, []); // warning only, not an error
  assert.ok(warnings.some((w) => w.includes('"initial"')));
  // proper booleans stay silent
  const ok = validateConfig(wrap([widget({ type: "toggle", initial: false })]), Key);
  assert.ok(!ok.warnings.some((w) => w.includes('"initial"')));
});

test("prototype members are not valid key names", () => {
  // `in` would accept "toString" via the prototype chain - hasOwnProperty
  // must reject it (same guard exists in main/keyDispatch.js doSendKeys)
  const { errors } = validateConfig(wrap([widget({ keys: ["toString"] })]), Key);
  assert.ok(errors.some((e) => e.includes("toString")));
});

test("hold: valid on buttons (keys/holdMs/label optional)", () => {
  assert.deepStrictEqual(validateConfig(wrap([widget({ hold: {} })]), Key).errors, []);
  const full = widget({ hold: { keys: ["LeftAlt", "F5"], holdMs: 800, label: "MIN" } });
  assert.deepStrictEqual(validateConfig(wrap([full]), Key).errors, []);
});

test("hold: rejected on toggles, bad keys/holdMs/label detected", () => {
  const onToggle = widget({ type: "toggle", hold: {} });
  assert.ok(validateConfig(wrap([onToggle]), Key).errors.some((e) => e.includes("only supported on buttons")));
  const errs = (hold) => validateConfig(wrap([widget({ hold })]), Key).errors;
  assert.ok(errs([]).some((e) => e.includes('"hold" must be an object')));
  assert.ok(errs({ keys: [] }).some((e) => e.includes("hold.keys")));
  assert.ok(errs({ keys: ["LeftCtrl"] }).some((e) => e.includes("LeftCtrl")));
  assert.ok(errs({ holdMs: -1 }).some((e) => e.includes("hold.holdMs")));
  assert.ok(errs({ holdMs: 99999 }).some((e) => e.includes("hold.holdMs")));
  assert.ok(errs({ holdMs: 1.5 }).some((e) => e.includes("hold.holdMs")));
  assert.ok(errs({ label: 3 }).some((e) => e.includes("hold.label")));
});

test("input section: booleans only", () => {
  const cfg = (input) => ({ ...wrap([widget()]), input });
  assert.deepStrictEqual(validateConfig(cfg({ joystick: false }), Key).errors, []);
  assert.ok(validateConfig(cfg({ joystick: "yes" }), Key).errors.some((e) => e.includes("input.joystick")));
  assert.ok(validateConfig(cfg([]), Key).errors.some((e) => e.includes('"input" must be an object')));
});

test("panel rows/columns must be whole numbers >= 1", () => {
  const panel = (over) => ({ pages: [{ id: "p", title: "P", panels: [{ id: "pl", widgets: [widget()], ...over }] }] });
  assert.deepStrictEqual(validateConfig(panel({ rows: 3 }), Key).errors, []);
  assert.deepStrictEqual(validateConfig(panel({ columns: 2 }), Key).errors, []);
  assert.ok(validateConfig(panel({ rows: 0 }), Key).errors.some((e) => e.includes('"rows"')));
  assert.ok(validateConfig(panel({ rows: "3" }), Key).errors.some((e) => e.includes('"rows"')));
  assert.ok(validateConfig(panel({ columns: 1.5 }), Key).errors.some((e) => e.includes('"columns"')));
});

test("widget action: SC action name", () => {
  assert.deepStrictEqual(validateConfig(wrap([widget({ action: "v_power_toggle" })]), Key).errors, []);
  assert.ok(validateConfig(wrap([widget({ action: "v power" })]), Key).errors.some((e) => e.includes('"action"')));
  assert.ok(validateConfig(wrap([widget({ action: 3 })]), Key).errors.some((e) => e.includes('"action"')));
});

test("requires: toggle -> existing master toggle, one level", () => {
  const errs = (...widgets) => validateConfig(wrap(widgets), Key).errors;
  const t = (id, extra = {}) => widget({ type: "toggle", id, ...extra });
  assert.deepStrictEqual(errs(t("m"), t("s", { requires: "m" })), []);
  assert.ok(errs(t("s", { requires: "nope" })).some((e) => e.includes('"nope" is not a toggle id')));
  assert.ok(errs(t("s", { requires: "s" })).some((e) => e.includes("itself")));
  assert.ok(errs(widget({ id: "b" }), t("s", { requires: "b" })).some((e) => e.includes('"b" is not a toggle id')));
  assert.ok(errs(t("m"), widget({ id: "b", requires: "m" })).some((e) => e.includes("only supported on toggles")));
  assert.ok(errs(t("a"), t("b", { requires: "a" }), t("c", { requires: "b" })).some((e) => e.includes("one level")));
});

test("effects: once flag", () => {
  const cfg = (effects) => ({ ...wrap([widget({ type: "toggle", id: "t1" })]), effects });
  assert.deepStrictEqual(validateConfig(cfg({ v_flightready: { once: true, t1: true } }), Key).errors, []);
  assert.ok(validateConfig(cfg({ v_flightready: { once: "yes" } }), Key).errors.some((e) => e.includes('"once" must be')));
});

test("effects: action -> existing toggle ids with booleans", () => {
  const cfg = (effects) => ({ ...wrap([widget({ type: "toggle", id: "t1" }), widget({ id: "b1" })]), effects });
  assert.deepStrictEqual(validateConfig(cfg({ v_flightready: { t1: true } }), Key).errors, []);
  const errs = (effects) => validateConfig(cfg(effects), Key).errors;
  assert.ok(errs({ v_flightready: { nope: true } }).some((e) => e.includes('"nope" is not a toggle id')));
  assert.ok(errs({ v_flightready: { b1: true } }).some((e) => e.includes('"b1" is not a toggle id')), "buttons have no state");
  assert.ok(errs({ v_flightready: { t1: "on" } }).some((e) => e.includes("true or false")));
  assert.ok(errs({ "bad name": {} }).length > 0);
  assert.ok(errs([]).some((e) => e.includes('"effects"')));
});

test("input.actionmaps: path string or null", () => {
  const cfg = (actionmaps) => ({ ...wrap([widget()]), input: { keyboard: true, actionmaps } });
  assert.deepStrictEqual(validateConfig(cfg("C:\\x\\actionmaps.xml"), Key).errors, []);
  assert.deepStrictEqual(validateConfig(cfg(null), Key).errors, []);
  assert.ok(validateConfig(cfg(5), Key).errors.some((e) => e.includes('"input.actionmaps"')));
});

test("telemetry section: enabled, loopback address only, exe path", () => {
  const cfg = (telemetry) => ({ ...wrap([widget()]), telemetry });
  const errs = (t) => validateConfig(cfg(t), Key).errors;
  assert.deepStrictEqual(errs({ enabled: true }), []);
  assert.deepStrictEqual(errs({ enabled: true, address: "127.0.0.1:2942", exe: "C:\\x\\StarCitizen.exe" }), []);
  assert.deepStrictEqual(errs({ address: "localhost:2942" }), []);
  assert.ok(errs({ address: "192.168.1.5:2942" }).some((e) => e.includes('"telemetry.address"')));
  assert.ok(errs({ address: "0.0.0.0:2942" }).length > 0);
  assert.ok(errs({ enabled: "yes" }).some((e) => e.includes('"telemetry.enabled"')));
  assert.ok(errs({ exe: 5 }).length > 0);
  assert.ok(errs([]).some((e) => e.includes('"telemetry"')));
});

test("cycle: 2-6 unique state labels, initial = index, action allowed", () => {
  const cycle = (over = {}) => widget({ type: "cycle", states: ["1ST", "3RD"], ...over });
  const errs = (w) => validateConfig(wrap([w]), Key).errors;
  assert.deepStrictEqual(errs(cycle()), []);
  assert.deepStrictEqual(errs(cycle({ initial: 1, states: ["A", "B", "C"] })), []);
  assert.ok(errs(cycle({ states: ["ONLY"] })).some((e) => e.includes('"states"')));
  assert.ok(errs(cycle({ states: undefined })).some((e) => e.includes('"states"')));
  assert.ok(errs(cycle({ states: ["A", "A"] })).some((e) => e.includes("duplicates")));
  assert.ok(errs(cycle({ states: ["A", ""] })).length > 0);
  assert.ok(errs(cycle({ initial: 2 })).some((e) => e.includes('"initial"')));
  assert.ok(errs(cycle({ initial: true })).some((e) => e.includes('"initial"')));
  assert.deepStrictEqual(errs(cycle({ action: "v_view_cycle_fwd", global: true })), [], "F4 sync (v2.21)");
  assert.ok(errs(cycle({ telemetry: "vehicle.state.x.y" })).some((e) => e.includes("only supported on toggles")));
  assert.ok(errs(widget({ states: ["A", "B"] })).some((e) => e.includes("only supported on cycles")));
  assert.ok(errs(cycle({ keys: [] })).some((e) => e.includes('"keys"')));
});

test("indicator: toggle with telemetry may omit keys, nothing else may", () => {
  const errs = (w) => validateConfig(wrap([w]), Key).errors;
  const ind = { type: "toggle", id: "radar", label: "RADAR", telemetry: "vehicle.state.power.sensors" };
  assert.deepStrictEqual(errs(ind), []);
  assert.ok(errs({ ...ind, action: "v_power_toggle" }).some((e) => e.includes('"action" needs "keys"')));
  assert.ok(errs({ type: "toggle", id: "t", label: "T" }).some((e) => e.includes('"keys"')), "toggle without telemetry needs keys");
  assert.ok(errs({ type: "button", id: "b", label: "B", telemetry: "vehicle.state.x.y" }).length > 0);
});

test("global: boolean, toggles and cycles only", () => {
  const errs = (w) => validateConfig(wrap([w]), Key).errors;
  assert.deepStrictEqual(errs(widget({ type: "toggle", global: true })), []);
  assert.deepStrictEqual(errs(widget({ type: "cycle", states: ["A", "B"], global: true })), []);
  assert.ok(errs(widget({ global: true })).some((e) => e.includes('"global" is only supported')));
  assert.ok(errs(widget({ type: "toggle", global: "yes" })).some((e) => e.includes('"global" must be')));
});

test("annunciators: enabled, known lamps, labels, no duplicates", () => {
  const errs = (a) => validateConfig({ ...wrap([widget()]), annunciators: a }, Key).errors;
  assert.deepStrictEqual(errs({ enabled: true }), []);
  assert.deepStrictEqual(errs({ enabled: true, lamps: ["pwr", { key: "qdrv", label: "QT" }] }), []);
  assert.ok(errs({ lamps: ["pwr", "fuel"] }).some((e) => e.includes("unknown lamp")));
  assert.ok(errs({ lamps: ["pwr", "pwr"] }).some((e) => e.includes("twice")));
  assert.ok(errs({ lamps: [] }).length > 0);
  assert.ok(errs({ lamps: [{ key: "pwr", label: "" }] }).length > 0);
  assert.ok(errs({ enabled: "yes" }).length > 0);
  assert.ok(errs([]).some((e) => e.includes('"annunciators"')));
});

test("onFoot: boolean on buttons and toggles", () => {
  const errs = (w) => validateConfig(wrap([w]), Key).errors;
  assert.deepStrictEqual(errs(widget({ onFoot: true })), []);
  assert.deepStrictEqual(errs(widget({ type: "toggle", onFoot: false })), []);
  assert.ok(errs(widget({ onFoot: "yes" })).some((e) => e.includes('"onFoot"')));
});

test("widget telemetry binding: toggles only, path or { path, on }", () => {
  const toggle = (telemetry) => widget({ type: "toggle", telemetry });
  const errs = (w) => validateConfig(wrap([w]), Key).errors;
  assert.deepStrictEqual(errs(toggle("vehicle.state.power.weapons")), []);
  assert.deepStrictEqual(errs(toggle({ path: "vehicle.state.flight.state.gear", on: ["A", "B"] })), []);
  assert.deepStrictEqual(errs(toggle({ path: "vehicle.state.flight.state.gear", on: "A" })), []);
  assert.ok(errs(toggle("weapons")).some((e) => e.includes('"telemetry"')), "needs a dotted path");
  assert.ok(errs(toggle("vehicle.state.power.weapons[0]")).length > 0);
  assert.ok(errs(toggle({ path: "vehicle.state.flight.state.gear", on: [] })).length > 0);
  assert.ok(errs(toggle({ on: "A" })).length > 0);
  assert.ok(errs(widget({ telemetry: "vehicle.state.power.weapons" })).some((e) => e.includes("only supported on toggles")));
});

const namesPanel = (e) => e.includes("door-box") || e.includes("DOOR BOX");
const spreadErrors = (over) => {
  const cfg = wrap([widget()]);
  Object.assign(cfg.pages[0].panels[0], { id: "door-box", title: "DOOR BOX" }, over);
  return validateConfig(cfg, Key).errors;
};

test("panel spread: true and false are valid with columns, also with the default columns", () => {
  assert.deepStrictEqual(spreadErrors({ spread: true, columns: 2 }), []);
  assert.deepStrictEqual(spreadErrors({ spread: false, columns: 2 }), []);
  assert.deepStrictEqual(spreadErrors({ spread: true }), []);
  assert.deepStrictEqual(spreadErrors({ spread: true, columns: 2, gap: 4 }), []);
});

test("panel spread: anything but true/false is an error that names the panel", () => {
  for (const spread of ["true", "yes", 1, 0, null, {}, []]) {
    const errors = spreadErrors({ spread, columns: 2 });
    assert.ok(
      errors.some((e) => e.includes('"spread" must be true or false.') && namesPanel(e)),
      `${JSON.stringify(spread)}: ${JSON.stringify(errors)}`,
    );
  }
});

test("panel spread: true together with rows is an error that names the panel", () => {
  const errors = spreadErrors({ spread: true, rows: 3 });
  assert.ok(
    errors.some((e) => e.includes('"spread" only applies to panels with "columns".') && namesPanel(e)),
    JSON.stringify(errors),
  );
});

test("panel spread: false together with rows is valid", () => {
  assert.deepStrictEqual(spreadErrors({ spread: false, rows: 3 }), []);
});
