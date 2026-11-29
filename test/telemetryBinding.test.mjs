// Mini test suite without a framework: node test/telemetryBinding.test.mjs
// Telemetry values -> toggle states (src/telemetryBinding.js).
import assert from "node:assert";
import {
  bindingOf,
  liveValueOf,
  liveTogglesOf,
  syncToggleStates,
  displayedValue,
  isDisplayedOn,
  confirmPending,
  mergeTelemetry,
  sameStates,
} from "../src/telemetryBinding.js";

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.error("  ✗", name, "\n   ", e.message); process.exitCode = 1; }
}

const P = "vehicle.state.power.";
const GEAR = "vehicle.state.flight.state.gear";
const DEPLOYED = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED";
const DEPLOYING = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING";
const RETRACTING = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING";

const power = { type: "toggle", id: "pwr-all", label: "POWER", telemetry: P + "powerplants" };
const wpn = { type: "toggle", id: "pwr-wpn", label: "WPN", requires: "pwr-all", telemetry: P + "weapons" };
const gear = { type: "toggle", id: "gear", label: "GEAR", telemetry: { path: GEAR, on: [DEPLOYED, DEPLOYING] } };
const ptt = { type: "toggle", id: "ptt", label: "PTT" }; // no field in the telemetry
const pages = [{ panels: [{ widgets: [power, wpn, gear, ptt, { type: "button", id: "b" }] }] }];

test("bindingOf: path string, object with on, none", () => {
  assert.deepStrictEqual(bindingOf(wpn), { path: P + "weapons", on: null });
  assert.deepStrictEqual([...bindingOf(gear).on], [DEPLOYED, DEPLOYING]);
  assert.deepStrictEqual([...bindingOf({ telemetry: { path: GEAR, on: DEPLOYED } }).on], [DEPLOYED]);
  assert.strictEqual(bindingOf(ptt), null);
});

test("liveValueOf: bool, enum match, unknown", () => {
  assert.strictEqual(liveValueOf(wpn, { [P + "weapons"]: false }), false);
  assert.strictEqual(liveValueOf(wpn, { [P + "weapons"]: true }), true);
  assert.strictEqual(liveValueOf(wpn, {}), null);
  assert.strictEqual(liveValueOf(gear, { [GEAR]: DEPLOYING }), true);
  assert.strictEqual(liveValueOf(gear, { [GEAR]: RETRACTING }), false);
  assert.strictEqual(liveValueOf(ptt, { [P + "weapons"]: true }), null);
});

test("liveTogglesOf: only bound toggles with a known value", () => {
  const live = liveTogglesOf(pages, { [P + "powerplants"]: true, [GEAR]: RETRACTING });
  assert.deepStrictEqual(live, { "pwr-all": true, gear: false });
});

test("displayed: pending > live > assumed, master included", () => {
  const state = {
    toggleStates: { "pwr-all": false, "pwr-wpn": true, ptt: true },
    liveToggles: { "pwr-all": true },
    pendingToggles: {},
  };
  assert.strictEqual(displayedValue(state, "pwr-all"), true, "live beats assumed");
  assert.strictEqual(isDisplayedOn(state, wpn), true, "assumed WPN under live POWER");
  assert.strictEqual(isDisplayedOn(state, ptt), true);
  state.pendingToggles = { "pwr-all": false };
  assert.strictEqual(isDisplayedOn(state, wpn), false, "pending POWER off");
});

test("sync: live values are written into the assumed state", () => {
  const states = { "pwr-all": false, "pwr-wpn": false, gear: true, ptt: true };
  const synced = syncToggleStates(states, pages, { "pwr-all": true, "pwr-wpn": true, gear: false });
  assert.deepStrictEqual(synced, { "pwr-all": true, "pwr-wpn": true, gear: false, ptt: true });
  assert.notStrictEqual(synced, states);
});

test("sync: unchanged returns the same object (no update loop)", () => {
  const states = { "pwr-all": true, "pwr-wpn": true, gear: true, ptt: false };
  assert.strictEqual(syncToggleStates(states, pages, { "pwr-all": true, gear: true }), states);
  assert.strictEqual(syncToggleStates(states, pages, {}), states);
});

test("sync: WPN off under POWER off keeps the remembered WPN", () => {
  // SC brings WPN back with POWER; the fallback must not forget it
  const states = { "pwr-all": true, "pwr-wpn": true };
  const synced = syncToggleStates(states, pages, { "pwr-all": false, "pwr-wpn": false });
  assert.deepStrictEqual(synced, { "pwr-all": false, "pwr-wpn": true });
  // with POWER on, a reported WPN off is real
  assert.strictEqual(syncToggleStates(states, pages, { "pwr-all": true, "pwr-wpn": false })["pwr-wpn"], false);
});

test("confirmPending: dropped once the game reports the value", () => {
  const pending = { "pwr-wpn": false, gear: true };
  assert.strictEqual(confirmPending(pending, { "pwr-wpn": true }), pending, "not confirmed yet");
  assert.deepStrictEqual(confirmPending(pending, { "pwr-wpn": false, gear: false }), { gear: true });
});

test("mergeTelemetry: changes, null = unknown, full replaces", () => {
  const v1 = mergeTelemetry({}, { changes: { a: true, b: "X" } });
  assert.deepStrictEqual(v1, { a: true, b: "X" });
  assert.deepStrictEqual(mergeTelemetry(v1, { changes: { a: null, c: 0 } }), { b: "X", c: 0 });
  assert.deepStrictEqual(mergeTelemetry(v1, { changes: { c: 1 }, full: true }), { c: 1 });
});

test("sameStates", () => {
  assert.ok(sameStates({ a: true }, { a: true }));
  assert.ok(!sameStates({ a: true }, { a: false }));
  assert.ok(!sameStates({ a: true }, { a: true, b: false }));
});

console.log(`\n${passed} passed`);
