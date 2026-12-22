// Unit tests: node --test test/telemetryShip.test.mjs
// Ship + seat from telemetry values (src/telemetryShip.js).
import { test } from "node:test";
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
// namespace import: new exports (docs/adr/0021) fail per test, not the whole file
import * as ship from "../src/telemetryShip.js";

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
  // 4.x name "<class_name>_<digits>" is no display name (docs/adr/0021)
  assert.deepStrictEqual(vehicleOf(seated), { vehicleClass: "RSI_Aurora_Mk2", instanceId: "961670027752", name: null });
  assert.strictEqual(vehicleOf(sitting), null);
  assert.strictEqual(vehicleOf({ ...seated, "vehicle.state.class_name": "" }), null);
  assert.strictEqual(vehicleOf({ ...seated, "vehicle.state.name": "" }).instanceId, null);
});

test("displayNameOf", () => {
  assert.strictEqual(displayNameOf("RSI_Aurora_Mk2"), "RSI Aurora Mk2");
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

// ---- docs/adr/0021: with telemetry the seat decides the ship ----
// as the game sends them (recording SC 5.0, 2026-12-22, Constellation Andromeda)
const SEAT_GS = "RSI_Constellation_GS_Pilot_SCItem_SeatDashboard_1014386072918";
const LEAVE = "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT";
const ENTER = "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT";
const foot5 = {
  "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT",
  "actor.state.seat_name": "",
  "actor.state.crew_role": "UNSPECIFIED",
};
const sitting5 = { // sat down, vehicle block ~7 s later
  ...foot5,
  "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
  "actor.state.seat_name": SEAT_GS,
};
const seated5 = {
  ...sitting5,
  "actor.state.crew_role": "ACTOR_CREW_ROLE_PILOT",
  "vehicle.state.name": "RSI Constellation Mk IV Andromeda",
  "vehicle.state.class_name": "RSI_Constellation_Andromeda_GS",
};
const standing5 = { ...seated5, "actor.state.crew_role": "UNSPECIFIED" }; // after LEAVE_SEAT, block still there
const blockGone5 = { ...standing5, "vehicle.state.name": null, "vehicle.state.class_name": null }; // ~0.5 s later
const gamelogAndromeda = {
  vehicleId: "RSI_Constellation_Mk_IV_Andromeda:TestPilot",
  shipName: "RSI Constellation Mk IV Andromeda",
};

test("vehicleOf: 5.0 display name is the name, 4.x instance form is not, empty is null", () => {
  const v = vehicleOf(seated5);
  assert.strictEqual(v.vehicleClass, "RSI_Constellation_Andromeda_GS");
  assert.strictEqual(v.name, "RSI Constellation Mk IV Andromeda");
  assert.strictEqual(vehicleOf(seated).name, null, "4.x <class_name>_<digits>");
  assert.strictEqual(vehicleOf(seated).instanceId, "961670027752", "4.x instance id as before");
  assert.strictEqual(vehicleOf({ ...seated5, "vehicle.state.name": "" }).name, null);
  assert.strictEqual(vehicleOf(blockGone5), null);
});

test("sameShipName: equal ignoring case and everything but letters/digits", () => {
  assert.strictEqual(ship.sameShipName("RSI Constellation Mk IV Andromeda", "RSI Constellation Mk IV Andromeda"), true);
  assert.strictEqual(ship.sameShipName("RSI_Constellation_Mk_IV_Andromeda", "rsi constellation mk-iv andromeda"), true);
  assert.strictEqual(ship.sameShipName("Origin M80", "RSI Constellation Mk IV Andromeda"), false);
  assert.strictEqual(ship.sameShipName("RSI Aurora Mk2", "RSI Aurora Mk II"), false, "no fuzzy matching");
});

test("sameShipName: null or empty never matches", () => {
  assert.strictEqual(ship.sameShipName(null, null), false);
  assert.strictEqual(ship.sameShipName("", ""), false);
  assert.strictEqual(ship.sameShipName(null, "RSI Constellation Mk IV Andromeda"), false);
  assert.strictEqual(ship.sameShipName("RSI Constellation Mk IV Andromeda", ""), false);
  assert.strictEqual(ship.sameShipName(undefined, undefined), false);
});

test("seatShipOf: Game.log key when the names match", () => {
  assert.deepStrictEqual(ship.seatShipOf(seated5, gamelogAndromeda), {
    key: "RSI_Constellation_Mk_IV_Andromeda:TestPilot",
    vehicleClass: "RSI_Constellation_Andromeda_GS",
    name: "RSI Constellation Mk IV Andromeda",
  });
});

test("seatShipOf: seat:<class_name> without a matching Game.log ship", () => {
  const own = { key: "seat:RSI_Constellation_Andromeda_GS", vehicleClass: "RSI_Constellation_Andromeda_GS", name: "RSI Constellation Mk IV Andromeda" };
  assert.deepStrictEqual(ship.seatShipOf(seated5, null), own);
  assert.deepStrictEqual(ship.seatShipOf(seated5, { vehicleId: "ORIG_M80:TestPilot", shipName: "Origin M80" }), own);
  // 4.x: no display name -> never the Game.log key
  assert.deepStrictEqual(
    ship.seatShipOf(seated, { vehicleId: "RSI_Aurora_Mk_II:TestPilot", shipName: "RSI Aurora Mk II" }),
    { key: "seat:RSI_Aurora_Mk2", vehicleClass: "RSI_Aurora_Mk2", name: null }
  );
});

test("seatShipOf: null without the vehicle block", () => {
  assert.strictEqual(ship.seatShipOf(sitting5, gamelogAndromeda), null);
  assert.strictEqual(ship.seatShipOf(blockGone5, gamelogAndromeda), null);
  assert.strictEqual(ship.seatShipOf({}, null), null);
});

test("nextSeatState: unknown, none, boarding, seated from scratch", () => {
  const n = ship.nextSeatState;
  assert.deepStrictEqual(n(null, {}), { phase: "unknown", seatName: null, blockGone: false });
  assert.strictEqual(n(null, { "actor.state.locomotion": null }).phase, "unknown");
  assert.deepStrictEqual(n(null, foot5), { phase: "none", seatName: null, blockGone: false });
  assert.strictEqual(n(null, { ...foot5, "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_EVA" }).phase, "none");
  assert.deepStrictEqual(n(null, sitting5), { phase: "boarding", seatName: SEAT_GS, blockGone: false });
  assert.deepStrictEqual(n(null, seated5), { phase: "seated", seatName: SEAT_GS, blockGone: false });
});

test("nextSeatState: LEAVE_SEAT while seated -> leaving", () => {
  const seatedState = ship.nextSeatState(null, seated5);
  const s = ship.nextSeatState(seatedState, standing5, [LEAVE]);
  assert.strictEqual(s.phase, "leaving");
  assert.strictEqual(s.blockGone, false, "block still there");
  // LEAVE_SEAT does not beat a locomotion that is no longer SEATED
  assert.strictEqual(ship.nextSeatState(seatedState, foot5, [LEAVE]).phase, "none");
});

test("nextSeatState: real stand-up sequence stays leaving until ON_FOOT", () => {
  const n = ship.nextSeatState;
  let s = n(null, foot5);
  s = n(s, sitting5);
  assert.strictEqual(s.phase, "boarding");
  s = n(s, seated5, [ENTER]);
  assert.strictEqual(s.phase, "seated");
  s = n(s, standing5, [LEAVE]);
  assert.strictEqual(s.phase, "leaving");
  s = n(s, standing5); // next frame, block still there
  assert.strictEqual(s.phase, "leaving", "block of the old seat does not count as seated again");
  s = n(s, blockGone5);
  assert.deepStrictEqual(s, { phase: "leaving", seatName: SEAT_GS, blockGone: true });
  s = n(s, { ...blockGone5, "actor.state.seat_name": "" }); // seat name cleared, still SEATED
  assert.strictEqual(s.phase, "leaving", "empty seat name is no new seat");
  s = n(s, foot5); // ~6 s later
  assert.strictEqual(s.phase, "none");
  assert.strictEqual(s.seatName, null);
});

test("nextSeatState: leaving ends with ENTER_SEAT", () => {
  const leaving = ship.nextSeatState(ship.nextSeatState(null, seated5), standing5, [LEAVE]);
  assert.strictEqual(ship.nextSeatState(leaving, seated5, [ENTER]).phase, "seated");
  assert.strictEqual(ship.nextSeatState(leaving, blockGone5, [ENTER]).phase, "boarding");
});

test("nextSeatState: leaving ends when the seat name changes to another seat", () => {
  const leaving = ship.nextSeatState(ship.nextSeatState(null, seated5), standing5, [LEAVE]);
  const other = "RSI_Constellation_GS_Copilot_SCItem_SeatDashboard_1014386072999";
  const s = ship.nextSeatState(leaving, { ...blockGone5, "actor.state.seat_name": other });
  assert.strictEqual(s.phase, "boarding");
  assert.strictEqual(s.seatName, other);
  assert.strictEqual(ship.nextSeatState(leaving, { ...seated5, "actor.state.seat_name": other }).phase, "seated");
});

test("nextSeatState: leaving ends when the vehicle block comes back after it was gone", () => {
  let s = ship.nextSeatState(ship.nextSeatState(null, seated5), standing5, [LEAVE]);
  s = ship.nextSeatState(s, blockGone5);
  assert.strictEqual(s.blockGone, true);
  s = ship.nextSeatState(s, seated5);
  assert.strictEqual(s.phase, "seated");
});

test("nextSeatState: leaving -> unknown when locomotion disappears", () => {
  const leaving = ship.nextSeatState(ship.nextSeatState(null, seated5), standing5, [LEAVE]);
  assert.strictEqual(ship.nextSeatState(leaving, { ...standing5, "actor.state.locomotion": null }).phase, "unknown");
});

test("nextSeatState: same reference when nothing changes", () => {
  const n = ship.nextSeatState;
  const seatedState = n(null, seated5);
  assert.strictEqual(n(seatedState, seated5), seatedState);
  assert.strictEqual(n(seatedState, seated5, []), seatedState);
  assert.strictEqual(n(seatedState, seated5, ["GAME_EVENT_TYPE_SOMETHING_ELSE"]), seatedState);
  const leaving = n(seatedState, standing5, [LEAVE]);
  assert.strictEqual(n(leaving, standing5), leaving);
  const gone = n(leaving, blockGone5);
  assert.strictEqual(n(gone, blockGone5), gone);
  const foot = n(null, foot5);
  assert.strictEqual(n(foot, foot5), foot);
});

test("themeClassOf: theme preview wins over every phase", () => {
  const st = { themePreview: "DRAK", telemetry: seated5, seatState: { phase: "seated", seatName: SEAT_GS, blockGone: false },
    seatVehicle: { key: "seat:X", vehicleClass: "RSI_Constellation_Andromeda_GS", name: null }, currentVehicleClass: "ORIG_M80", gamelogState: "watching" };
  assert.strictEqual(themeClassOf(st), "DRAK");
  assert.strictEqual(themeClassOf({ ...st, seatState: { phase: "leaving", seatName: SEAT_GS, blockGone: false } }), "DRAK");
});

const themeBase = {
  themePreview: null,
  telemetry: seated5,
  seatVehicle: { key: "RSI_Constellation_Mk_IV_Andromeda:TestPilot", vehicleClass: "RSI_Constellation_Andromeda_GS", name: "RSI Constellation Mk IV Andromeda" },
  currentVehicleClass: "ORIG_M80", // Game.log missed the exit from the m80
  gamelogState: "watching",
};
const phase = (p, extra = {}) => ({ phase: p, seatName: SEAT_GS, blockGone: false, ...extra });

test("themeClassOf: seated -> seat ship class, else telemetry class", () => {
  assert.strictEqual(themeClassOf({ ...themeBase, seatState: phase("seated") }), "RSI_Constellation_Andromeda_GS");
  assert.strictEqual(themeClassOf({ ...themeBase, seatState: phase("seated"), seatVehicle: null }), "RSI_Constellation_Andromeda_GS");
  // the seat ship comes first, even in a frame without telemetry values
  assert.strictEqual(themeClassOf({ ...themeBase, telemetry: {}, seatState: phase("seated") }), "RSI_Constellation_Andromeda_GS");
});

test("themeClassOf: boarding -> seat name before the vehicle block", () => {
  assert.strictEqual(themeClassOf({ ...themeBase, telemetry: sitting5, seatVehicle: null, seatState: phase("boarding") }), SEAT_GS);
  assert.strictEqual(themeClassOf({ ...themeBase, telemetry: seated5, seatVehicle: null, seatState: phase("boarding") }),
    "RSI_Constellation_Andromeda_GS", "vehicle class beats the seat name");
});

test("themeClassOf: leaving and none -> default at once, despite Game.log and seat ship", () => {
  assert.strictEqual(themeClassOf({ ...themeBase, telemetry: standing5, seatState: phase("leaving") }), null);
  assert.strictEqual(themeClassOf({ ...themeBase, telemetry: foot5, seatState: phase("none", { seatName: null }) }), null);
});

test("themeClassOf: unknown or no seat state -> Game.log rules", () => {
  const unk = { ...themeBase, telemetry: {}, seatState: phase("unknown", { seatName: null }) };
  assert.strictEqual(themeClassOf(unk), "ORIG_M80");
  assert.strictEqual(themeClassOf({ ...unk, seatState: undefined }), "ORIG_M80");
  assert.strictEqual(themeClassOf({ ...unk, currentVehicleClass: null }), null, "log says: no ship");
  assert.strictEqual(themeClassOf({ ...unk, currentVehicleClass: null, gamelogState: null }), "RSI_Constellation_Andromeda_GS",
    "no Game.log: seat ship stays (telemetry dropped out)");
  assert.strictEqual(themeClassOf({ ...unk, currentVehicleClass: null, gamelogState: null, seatVehicle: null }), null);
  // Game.log ship before the watcher status arrived (separate IPC messages)
  assert.strictEqual(themeClassOf({ ...unk, gamelogState: null }), "ORIG_M80");
});

test("themeClassOf: no lastSeatedClass fallback any more", () => {
  const st = { themePreview: null, telemetry: {}, seatState: null, seatVehicle: null,
    currentVehicleClass: null, gamelogState: null, lastSeatedClass: "RSI_Aurora_Mk2" };
  assert.strictEqual(themeClassOf(st), null);
});

test("seatInfoOf: 5.0 display name and role", () => {
  const sv = { key: "seat:RSI_Constellation_Andromeda_GS", vehicleClass: "RSI_Constellation_Andromeda_GS", name: "RSI Constellation Mk IV Andromeda" };
  assert.strictEqual(seatInfoOf(seated5, sv), "SHIP: RSI Constellation Mk IV Andromeda · PILOT");
  assert.strictEqual(seatInfoOf(seated5), "SHIP: RSI Constellation Mk IV Andromeda · PILOT");
  assert.strictEqual(seatInfoOf(standing5, sv), "SHIP: RSI Constellation Mk IV Andromeda");
  assert.strictEqual(seatInfoOf(sitting5, null), null);
  assert.strictEqual(seatInfoOf(blockGone5, sv), null, "block gone: no ship line");
  assert.strictEqual(seatInfoOf(foot5, sv), null);
});

test("inputsBlockedBySeat: blocked from LEAVE_SEAT on, although still SEATED", () => {
  assert.strictEqual(inputsBlockedBySeat(standing5, "leaving"), true);
  assert.strictEqual(inputsBlockedBySeat(blockGone5, "leaving"), true);
  assert.strictEqual(inputsBlockedBySeat(seated5, "seated"), false);
  assert.strictEqual(inputsBlockedBySeat(sitting5, "boarding"), false);
  assert.strictEqual(inputsBlockedBySeat(foot5, "none"), true);
  assert.strictEqual(inputsBlockedBySeat({}, "unknown"), false);
});

test("isLockedOnFoot: locked from LEAVE_SEAT on, exceptions unchanged", () => {
  const thr = { id: "pwr-thr", label: "THR", keys: ["I"] };
  const ptt = { id: "ptt", label: "PTT", keys: ["LeftAlt", "P"], onFoot: true };
  const radar = { id: "pwr-radar", label: "RADAR", telemetry: "vehicle.state.power.sensors" };
  const leaving = { telemetry: standing5, seatState: phase("leaving") };
  assert.strictEqual(isLockedOnFoot(leaving, thr), true);
  assert.strictEqual(isLockedOnFoot({ telemetry: blockGone5, seatState: phase("leaving", { blockGone: true }) }, thr), true);
  assert.strictEqual(isLockedOnFoot(leaving, ptt), false, "onFoot widget stays usable");
  assert.strictEqual(isLockedOnFoot(leaving, radar), false, "indicator sends nothing");
  assert.strictEqual(isLockedOnFoot({ telemetry: seated5, seatState: phase("seated") }, thr), false);
  assert.strictEqual(isLockedOnFoot({ telemetry: sitting5, seatState: phase("boarding") }, thr), false);
});
