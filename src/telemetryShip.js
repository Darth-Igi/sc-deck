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

/**
 * Seated vehicle: { vehicleClass, instanceId, name } or null (not
 * seated/unknown). 4.x: name "<class>_<instance id>" -> instanceId; 5.0:
 * name is the display name ("RSI Constellation Mk IV Andromeda") -> name.
 */
export function vehicleOf(values) {
  const vehicleClass = values?.[V + "class_name"];
  if (!vehicleClass) return null;
  const raw = values[V + "name"] || "";
  const id = raw.startsWith(`${vehicleClass}_`) ? raw.slice(vehicleClass.length + 1) : null;
  const instanceId = id && /^\d+$/.test(id) ? id : null;
  return { vehicleClass, instanceId, name: instanceId || !raw ? null : raw };
}

const nameKey = (n) => (typeof n === "string" ? n.toLowerCase().replace(/[^a-z0-9]/g, "") : "");

/** Same ship name, ignoring case, spaces and punctuation. */
export function sameShipName(a, b) {
  const ka = nameKey(a);
  return ka !== "" && ka === nameKey(b);
}

/**
 * Ship of the seat (docs/adr/0021): { key, vehicleClass, name } or null
 * without vehicle block. The Game.log key "<class>:<owner>" when the
 * display names match (owner, "fresh", destruction stay valid), else
 * "seat:<class_name>". gamelogShip = { vehicleId, shipName } | null.
 */
export function seatShipOf(values, gamelogShip) {
  const v = vehicleOf(values);
  if (!v) return null;
  const bridged = gamelogShip?.vehicleId && sameShipName(v.name, gamelogShip.shipName);
  return {
    key: bridged ? gamelogShip.vehicleId : `seat:${v.vehicleClass}`,
    vehicleClass: v.vehicleClass,
    name: v.name,
  };
}

const ENTER_SEAT = "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT";
const LEAVE_SEAT = "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT";

/**
 * Seat phase from one telemetry update (docs/adr/0021):
 * { phase: "unknown"|"none"|"boarding"|"seated"|"leaving", seatName, blockGone }.
 * "leaving" starts with LEAVE_SEAT: the game still reports SEATED for ~6 s
 * and the vehicle block for ~0.5 s. Same reference if nothing changed.
 */
export function nextSeatState(prev, values, events = []) {
  const loco = values?.[A + "locomotion"];
  const seatName = values?.[A + "seat_name"] || null;
  const block = Boolean(values?.[V + "class_name"]);
  let next;
  if (loco === undefined || loco === null) next = { phase: "unknown", seatName: null, blockGone: false };
  else if (loco !== SEATED) next = { phase: "none", seatName, blockGone: false };
  else {
    const has = (type) => Array.isArray(events) && events.includes(type);
    let leaving = has(LEAVE_SEAT);
    let blockGone = leaving ? !block : false;
    if (!leaving && prev?.phase === "leaving") {
      const ended =
        has(ENTER_SEAT) ||
        (seatName !== null && prev.seatName !== null && seatName !== prev.seatName) ||
        (prev.blockGone && block);
      if (!ended) {
        leaving = true;
        blockGone = prev.blockGone || !block;
      }
    }
    // the seat name of the leaving state stays the one we stood up from
    if (leaving) next = { phase: "leaving", seatName: seatName ?? prev?.seatName ?? null, blockGone };
    else next = { phase: block ? "seated" : "boarding", seatName, blockGone: false };
  }
  if (prev && prev.phase === next.phase && prev.seatName === next.seatName && prev.blockGone === next.blockGone) {
    return prev;
  }
  return next;
}

/** "RSI_Aurora_Mk2" -> "RSI Aurora Mk2" (status bar; telemetry has no display name) */
export const displayNameOf = (vehicleClass) => vehicleClass.replace(/_/g, " ");

/**
 * Vehicle class (or prefix) that selects the ship theme (docs/adr/0021):
 * dev preview > seat (seated: ship class, boarding: seat name, leaving/on
 * foot: default) > Game.log ship > last seat ship (only without Game.log).
 */
export function themeClassOf(state) {
  if (state.themePreview) return state.themePreview;
  const phase = state.seatState?.phase ?? "unknown";
  if (phase === "seated") return state.seatVehicle?.vehicleClass ?? vehicleOf(state.telemetry)?.vehicleClass ?? null;
  // "RSI_Constellation_GS_Pilot_..." resolves like a class prefix
  if (phase === "boarding") return vehicleOf(state.telemetry)?.vehicleClass ?? state.seatState.seatName ?? null;
  if (phase === "leaving" || phase === "none") return null;
  // a Game.log ship always counts - even before the watcher status arrived
  // (events and status travel separately; found by gamelog.render.test.py)
  if (state.currentVehicleClass) return state.currentVehicleClass;
  if (state.gamelogState) return null; // the log says: no ship
  return state.seatVehicle?.vehicleClass ?? null;
}

/**
 * Physical inputs count unless the telemetry KNOWS the player is not in a
 * seat (on foot, EVA, ...) - then P/U/... cannot reach a ship. Unknown
 * (no telemetry) keeps the old rule (Game.log: in a ship).
 */
export function inputsBlockedBySeat(values, phase) {
  if (phase === "leaving") return true; // stood up, the game still says SEATED
  const seat = seatOf(values);
  return Boolean(seat && !seat.seated);
}

/** Status bar text: "SHIP: RSI Aurora Mk2 · PILOT", null if not seated. */
export function seatInfoOf(values) {
  const seat = seatOf(values);
  const vehicle = vehicleOf(values);
  if (!seat?.seated || !vehicle) return null;
  return `SHIP: ${vehicle.name ?? displayNameOf(vehicle.vehicleClass)}${seat.role ? ` · ${seat.role}` : ""}`;
}

/**
 * Deck lock (v2.20): while the telemetry KNOWS the player is not seated,
 * ship widgets send no keys - on foot the same keys do other things (THR on
 * I opens the inventory). Widgets with "onFoot": true stay usable (PTT,
 * HAIL, HUD, lights). Unknown seat (no telemetry, game off) = never locked.
 */
export function isLockedOnFoot(state, widget) {
  // an indicator sends nothing, so there is nothing to lock
  return !isIndicator(widget) && !widget.onFoot && inputsBlockedBySeat(state.telemetry, state.seatState?.phase);
}
