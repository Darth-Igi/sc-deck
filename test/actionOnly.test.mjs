// Unit tests: node --test test/actionOnly.test.mjs
// Widgets that only run a game action: indicator check and lock on foot.
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the export is missing
const loadIndicator = async () => (await import("../src/gameActions.js")).isIndicator;
const loadLock = async () => (await import("../src/telemetryShip.js")).isLockedOnFoot;

const PATH = "vehicle.state.power.sensors";
const keyButton = { type: "button", id: "a", label: "A", keys: ["N"] };
const actionButton = { type: "button", id: "b", label: "B", actionOnly: true, trigger: "v_alpha" };
const actionToggle = { ...actionButton, type: "toggle", telemetry: PATH };
const quantum = { type: "quantum", id: "q", label: "Q", trigger: "v_jump" };
const indicator = { type: "toggle", id: "i", label: "I", telemetry: PATH };
const gauge = { type: "gauge", id: "g", label: "G", value: "vehicle.state.health" };
const shield = { type: "shield", id: "s", label: "S" };

const locomotion = (name) => ({
  telemetry: {
    "actor.state.locomotion": `ACTOR_LOCOMOTION_STATE_${name}`,
    "actor.state.seat_name": name === "SEATED" ? "seat_pilot" : "",
    "actor.state.crew_role": name === "SEATED" ? "PILOT" : "UNSPECIFIED",
  },
});

test("isIndicator: true for widgets that cannot send anything", async () => {
  const isIndicator = await loadIndicator();
  for (const w of [indicator, gauge, shield, { ...indicator, actionOnly: false }])
    assert.strictEqual(isIndicator(w), true, JSON.stringify(w));
});

test("isIndicator: false with keys, actionOnly or type quantum", async () => {
  const isIndicator = await loadIndicator();
  const others = ["toggle", "cycle", "boost"].map((type) => ({ ...keyButton, type }));
  for (const w of [keyButton, ...others, { ...keyButton, telemetry: PATH }, actionButton, actionToggle, quantum])
    assert.strictEqual(isIndicator(w), false, JSON.stringify(w));
});

test("isLockedOnFoot: actionOnly and quantum are locked on foot like widgets with keys", async () => {
  const isLockedOnFoot = await loadLock();
  for (const w of [keyButton, actionButton, actionToggle, quantum])
    for (const where of ["ON_FOOT", "EVA"])
      assert.strictEqual(isLockedOnFoot(locomotion(where), w), true, `${w.type} ${where}`);
});

test("isLockedOnFoot: actionOnly and quantum free when seated or onFoot: true, locked when unknown", async () => {
  const isLockedOnFoot = await loadLock();
  for (const w of [actionButton, actionToggle, quantum]) {
    assert.strictEqual(isLockedOnFoot(locomotion("ON_FOOT"), w), true, `${w.type} on foot`);
    assert.strictEqual(isLockedOnFoot(locomotion("ON_FOOT"), { ...w, onFoot: true }), false, `${w.type} onFoot`);
    assert.strictEqual(isLockedOnFoot(locomotion("SEATED"), w), false, `${w.type} seated`);
    assert.strictEqual(isLockedOnFoot({ telemetry: {} }, w), true, `${w.type} unknown`);
    assert.strictEqual(isLockedOnFoot({ telemetry: {} }, { ...w, onFoot: true }), false, `${w.type} unknown, onFoot`);
  }
});

test("isLockedOnFoot: gauge, shield and indicators are never locked", async () => {
  const isLockedOnFoot = await loadLock();
  for (const w of [gauge, shield, indicator])
    for (const where of ["ON_FOOT", "EVA", "SEATED"])
      assert.strictEqual(isLockedOnFoot(locomotion(where), w), false, `${w.type} ${where}`);
});
