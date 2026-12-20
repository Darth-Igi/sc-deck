// Pure logic (telemetry Phase 2): ship + seat from the telemetry values.
// Kept free of Zustand/React so it can be unit-tested with plain Node
// (test/telemetryShip.test.mjs).
//
// What the game reports (docs/telemetry.md):
// - actor block always while spawned: locomotion (ON_FOOT / SEATED / ...),
//   seat_name, crew_role (PILOT / CREW, blinks UNSPECIFIED once on sitting)
// - vehicle block only while seated, 5-7 s after sitting down:
//   name "<class>_<instance id>", class_name (entity class, e.g.
//   "RSI_Aurora_Mk2" - Game.log says "RSI_Aurora_Mk_II" for the same ship)
// Game.log stays the source while standing (boarding is in the log as soon
// as the ship is opened, telemetry only knows the seat).

import { isIndicator } from "./gameActions.js";

const A = "actor.state.";
const V = "vehicle.state.";
const SEATED = "ACTOR_LOCOMOTION_STATE_SEATED";

/**
 * Seat from the actor block: null if unknown (no telemetry / not spawned),
 * else { seated, role, seatName }. role: "PILOT" | "CREW" | null.
 */
export function seatOf(values) {
  const loco = values?.[A + "locomotion"];
  if (loco === undefined || loco === null) return null;
  const role = values[A + "crew_role"];
  return {
    seated: loco === SEATED,
    role: typeof role === "string" && role.startsWith("ACTOR_CREW_ROLE_")
      ? role.slice("ACTOR_CREW_ROLE_".length)
      : null,
    seatName: values[A + "seat_name"] || null,
  };
}

/** Seated vehicle: { vehicleClass, instanceId } or null (not seated/unknown). */
export function vehicleOf(values) {
  const vehicleClass = values?.[V + "class_name"];
  if (!vehicleClass) return null;
  const name = values[V + "name"] || "";
  const id = name.startsWith(`${vehicleClass}_`) ? name.slice(vehicleClass.length + 1) : null;
  return { vehicleClass, instanceId: id && /^\d+$/.test(id) ? id : null };
}

/** "RSI_Aurora_Mk2" -> "RSI Aurora Mk2" (status bar; telemetry has no display name) */
export const displayNameOf = (vehicleClass) => vehicleClass.replace(/_/g, " ");

/**
 * Vehicle class that selects the ship theme:
 * dev preview > seated ship (telemetry) > Game.log ship > last seated ship
 * (only without Game.log tracking - with it, "no ship" from the log counts).
 */
export function themeClassOf(state) {
  if (state.themePreview) return state.themePreview;
  const seated = vehicleOf(state.telemetry);
  if (seated) return seated.vehicleClass;
  // a Game.log ship always counts - even before the watcher status arrived
  // (events and status travel separately; found by gamelog.render.test.py)
  if (state.currentVehicleClass) return state.currentVehicleClass;
  if (state.gamelogState) return null; // the log says: no ship
  return state.lastSeatedClass ?? null;
}

/**
 * Physical inputs count unless the telemetry KNOWS the player is not in a
 * seat (on foot, EVA, ...) - then P/U/... cannot reach a ship. Unknown
 * (no telemetry) keeps the old rule (Game.log: in a ship).
 */
export function inputsBlockedBySeat(values) {
  const seat = seatOf(values);
  return Boolean(seat && !seat.seated);
}

/** Status bar text: "SHIP: RSI Aurora Mk2 · PILOT", null if not seated. */
export function seatInfoOf(values) {
  const seat = seatOf(values);
  const vehicle = vehicleOf(values);
  if (!seat?.seated || !vehicle) return null;
  return `SHIP: ${displayNameOf(vehicle.vehicleClass)}${seat.role ? ` · ${seat.role}` : ""}`;
}

/**
 * Deck lock (v2.20): while the telemetry KNOWS the player is not seated,
 * ship widgets send no keys - on foot the same keys do other things (THR on
 * I opens the inventory). Widgets with "onFoot": true stay usable (PTT,
 * HAIL, HUD, lights). Unknown seat (no telemetry, game off) = never locked.
 */
export function isLockedOnFoot(state, widget) {
  // an indicator sends nothing, so there is nothing to lock
  return !isIndicator(widget) && !widget.onFoot && inputsBlockedBySeat(state.telemetry);
}
