// Mini test suite without a framework: node test/telemetryShip.test.mjs
// Ship + seat from telemetry values (src/telemetryShip.js).
import assert from "node:assert";
import {
  seatOf,
  vehicleOf,
  displayNameOf,
  themeClassOf,
  inputsBlockedBySeat,
  seatInfoOf,
  isLockedOnFoot,
} from "../src/telemetryShip.js";

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.error("  ✗", name, "\n   ", e.message); process.exitCode = 1; }
}

// as the game sends them (recording 2026-11-29, Aurora Mk2)
const onFoot = {
  "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT",
  "actor.state.seat_name": "",
  "actor.state.crew_role": "UNSPECIFIED",
};
const sitting = { // seated, vehicle block not there yet (5-7 s)
  ...onFoot,
  "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
  "actor.state.seat_name": "RSI_Aurora_Mk2_SeatDashboard_Pilot_961670027788",
};
const seated = {
  ...sitting,
  "actor.state.crew_role": "ACTOR_CREW_ROLE_PILOT",
  "vehicle.state.name": "RSI_Aurora_Mk2_961670027752",
  "vehicle.state.class_name": "RSI_Aurora_Mk2",
};

test("seatOf: unknown, on foot, seated with role", () => {
  assert.strictEqual(seatOf({}), null);
  assert.strictEqual(seatOf(null), null);
  assert.deepStrictEqual(seatOf(onFoot), { seated: false, role: null, seatName: null });
  assert.deepStrictEqual(seatOf(seated), {
    seated: true,
    role: "PILOT",
    seatName: "RSI_Aurora_Mk2_SeatDashboard_Pilot_961670027788",
  });
  assert.strictEqual(seatOf({ ...seated, "actor.state.crew_role": "ACTOR_CREW_ROLE_CREW" }).role, "CREW");
});

test("vehicleOf: class + instance id, null without the vehicle block", () => {
  assert.deepStrictEqual(vehicleOf(seated), { vehicleClass: "RSI_Aurora_Mk2", instanceId: "961670027752" });
  assert.strictEqual(vehicleOf(sitting), null);
  assert.strictEqual(vehicleOf({ ...seated, "vehicle.state.class_name": "" }), null);
  assert.strictEqual(vehicleOf({ ...seated, "vehicle.state.name": "" }).instanceId, null);
});

test("displayNameOf", () => {
  assert.strictEqual(displayNameOf("RSI_Aurora_Mk2"), "RSI Aurora Mk2");
});

test("themeClassOf: preview > seated > Game.log > last seat (only without Game.log)", () => {
  const base = { themePreview: null, telemetry: {}, gamelogState: "watching", currentVehicleClass: "ORIG_M80", lastSeatedClass: "RSI_Aurora_Mk2" };
  assert.strictEqual(themeClassOf(base), "ORIG_M80");
  assert.strictEqual(themeClassOf({ ...base, telemetry: seated }), "RSI_Aurora_Mk2", "seat beats the log");
  assert.strictEqual(themeClassOf({ ...base, telemetry: seated, themePreview: "DRAK" }), "DRAK");
  assert.strictEqual(themeClassOf({ ...base, currentVehicleClass: null }), null, "log says: no ship");
  assert.strictEqual(themeClassOf({ ...base, gamelogState: null, currentVehicleClass: null }), "RSI_Aurora_Mk2");
  assert.strictEqual(themeClassOf({ ...base, gamelogState: null, currentVehicleClass: null, lastSeatedClass: null }), null);
  // Game.log ship before the watcher status arrived (separate IPC messages)
  assert.strictEqual(themeClassOf({ ...base, gamelogState: null }), "ORIG_M80");
});

test("inputsBlockedBySeat: only when the telemetry knows we stand", () => {
  assert.strictEqual(inputsBlockedBySeat({}), false, "unknown: old rule");
  assert.strictEqual(inputsBlockedBySeat(onFoot), true);
  assert.strictEqual(inputsBlockedBySeat(sitting), false, "seated before the vehicle block");
  assert.strictEqual(inputsBlockedBySeat(seated), false);
});

test("seatInfoOf: status bar text", () => {
  assert.strictEqual(seatInfoOf(seated), "SHIP: RSI Aurora Mk2 · PILOT");
  assert.strictEqual(seatInfoOf({ ...seated, "actor.state.crew_role": "UNSPECIFIED" }), "SHIP: RSI Aurora Mk2");
  assert.strictEqual(seatInfoOf(sitting), null);
  assert.strictEqual(seatInfoOf(onFoot), null);
});

test("isLockedOnFoot: ship widgets locked only when known standing, onFoot exempt", () => {
  const thr = { id: "pwr-thr", label: "THR", keys: ["I"] };
  const ptt = { id: "ptt", label: "PTT", keys: ["LeftAlt", "P"], onFoot: true };
  const radar = { id: "pwr-radar", label: "RADAR", telemetry: "vehicle.state.power.sensors" };
  assert.strictEqual(isLockedOnFoot({ telemetry: onFoot }, radar), false, "indicator sends nothing");
  assert.strictEqual(isLockedOnFoot({ telemetry: onFoot }, thr), true);
  assert.strictEqual(isLockedOnFoot({ telemetry: onFoot }, ptt), false);
  assert.strictEqual(isLockedOnFoot({ telemetry: sitting }, thr), false, "unlocked right on sitting down");
  assert.strictEqual(isLockedOnFoot({ telemetry: seated }, thr), false);
  assert.strictEqual(isLockedOnFoot({ telemetry: {} }, thr), false, "no telemetry: never locked");
  const eva = { ...onFoot, "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_EVA" };
  assert.strictEqual(isLockedOnFoot({ telemetry: eva }, thr), true, "anything but seated");
});

console.log(`\n${passed} passed`);
