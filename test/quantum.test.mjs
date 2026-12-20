// Unit tests: node --test test/quantum.test.mjs
// Telemetry values -> phase and figures of the quantum widget.
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/quantum.js");

const QT = "vehicle.state.quantum_travel.";
const MODE = "vehicle.state.master_mode.mode";
const NAV = "VEHICLE_MASTER_MODE_NAVIGATION";
const NAME = "destination.display_name";
const values = (state, qt = {}, mode) => ({
  [`${QT}state`]: `QUANTUM_TRAVEL_STATE_${state}`,
  ...Object.fromEntries(Object.entries(qt).map(([k, v]) => [QT + k, v])),
  ...(mode && { [MODE]: mode }),
});

test("quantumOf: without values an object with phase unknown", async () => {
  const { quantumOf } = await load();
  assert.deepStrictEqual(quantumOf({}), {
    phase: "unknown", spool: 0, calibration: 0, destination: null, eta: null, distance: null,
  });
});

test("quantumOf: states that are the phase themselves", async () => {
  const { quantumOf } = await load();
  for (const [state, phase] of [
    ["UNSPECIFIED", "unknown"], ["OFF", "off"], ["ALIGNING", "aligning"], ["TRAVELING", "traveling"], ["COOLDOWN", "cooldown"],
  ]) {
    assert.strictEqual(quantumOf(values(state)).phase, phase);
    const full = values(state, { spool_ratio: 1, calibration_ratio: 1 }, "VEHICLE_MASTER_MODE_SCM");
    assert.strictEqual(quantumOf(full).phase, phase, `${state}, whatever the other values`);
  }
});

test("quantumOf: idle outside of NAV is standby, whatever is spooled", async () => {
  const { quantumOf } = await load();
  for (const mode of ["SCM", "STEALTH"])
    for (const qt of [{}, { spool_ratio: 0.5 }, { spool_ratio: 1, calibration_ratio: 1 }])
      assert.strictEqual(quantumOf(values("IDLE", qt, `VEHICLE_MASTER_MODE_${mode}`)).phase, "standby", mode);
});

test("quantumOf: idle in NAV or with unknown master mode, from spooling to ready", async () => {
  const { quantumOf } = await load();
  for (const mode of [NAV, undefined])
    for (const [qt, phase] of [
      [{}, "spooling"],
      [{ spool_ratio: 0.99, calibration_ratio: 1, [NAME]: "Example" }, "spooling"],
      [{ spool_ratio: 1 }, "spooled"],
      [{ spool_ratio: 1, calibration_ratio: 0, [NAME]: "" }, "spooled"],
      [{ spool_ratio: 1, calibration_ratio: 0, [NAME]: "Example" }, "calibrating"],
      [{ spool_ratio: 1, calibration_ratio: 0.01 }, "calibrating"],
      [{ spool_ratio: 1, calibration_ratio: 0.99, [NAME]: "Example" }, "calibrating"],
      [{ spool_ratio: 1, calibration_ratio: 1 }, "ready"],
    ]) assert.strictEqual(quantumOf(values("IDLE", qt, mode)).phase, phase, `${mode} ${JSON.stringify(qt)}`);
});

test("quantumOf: figures are passed on, 0 is known", async () => {
  const { quantumOf } = await load();
  const qt = { spool_ratio: 1, calibration_ratio: 0.5, [NAME]: "Example Station", eta_seconds: 12, remaining_distance_m: 5e8 };
  assert.deepStrictEqual(quantumOf(values("TRAVELING", qt)), {
    phase: "traveling", spool: 1, calibration: 0.5, destination: "Example Station", eta: 12, distance: 5e8,
  });
  const zero = quantumOf(values("TRAVELING", { eta_seconds: 0, remaining_distance_m: 0 }));
  assert.deepStrictEqual([zero.eta, zero.distance], [0, 0]);
});

test("quantumOf: spool and calibration stay in 0..1, an empty name is null", async () => {
  const { quantumOf } = await load();
  const high = quantumOf(values("IDLE", { spool_ratio: 1.2, calibration_ratio: 1.2, [NAME]: "" }, NAV));
  assert.deepStrictEqual([high.spool, high.calibration, high.destination], [1, 1, null]);
  const low = quantumOf(values("IDLE", { spool_ratio: -0.2, calibration_ratio: -0.2 }, NAV));
  assert.deepStrictEqual([low.spool, low.calibration], [0, 0]);
});

test("canEngage: only ready, aligning and traveling", async () => {
  const { canEngage } = await load();
  for (const phase of ["ready", "aligning", "traveling"]) assert.strictEqual(canEngage(phase), true, phase);
  for (const phase of ["unknown", "off", "cooldown", "standby", "spooling", "calibrating", "spooled", undefined, null])
    assert.strictEqual(canEngage(phase), false, String(phase));
});

test("formatEta: minutes and seconds, with hours from 3600 s", async () => {
  const { formatEta } = await load();
  for (const [s, text] of [
    [0, "0:00"], [7, "0:07"], [60, "1:00"], [725, "12:05"], [3599, "59:59"], [3600, "1:00:00"], [3725, "1:02:05"], [null, "--:--"],
  ]) assert.strictEqual(formatEta(s), text, String(s));
});

test("formatDistance: Gm, Mm and km", async () => {
  const { formatDistance } = await load();
  for (const [m, text] of [
    [1.25e9, "1.25 Gm"], [1e9, "1.00 Gm"], [42.5e9, "42.50 Gm"], [999e6, "999 Mm"], [340e6, "340 Mm"], [1e6, "1 Mm"],
    [900000, "900 km"], [0, "0 km"], [null, "--"],
  ]) assert.strictEqual(formatDistance(m), text, String(m));
});
