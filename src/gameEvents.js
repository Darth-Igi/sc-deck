// Pure logic: how game events (from Game.log via the main process) affect
// the deck's toggle states. Kept free of Zustand/React so it can be
// unit-tested with plain Node (test/gameEvents.test.mjs).
//
// Model: toggle state is per SHIP, and only the seat (telemetry) decides
// which ship that is: applySeatChange (docs/adr/0021, 0022). The Game.log
// names the ship we boarded (key "<class>:<owner>") and reports freshly
// retrieved instances, destruction, death and game restarts.

import { isFlagKey } from "./inputActions.js";

// Initial widget states as declared in the config: toggles -> boolean,
// cycles (v2.21) -> state index. Both live in `toggleStates`, so per-ship
// memory, snapshot and resets cover cycles without extra plumbing.
export function initialToggleStates(pages) {
  const states = {};
  for (const page of pages || []) {
    for (const panel of page.panels || []) {
      for (const w of panel.widgets || []) {
        if (w.type === "toggle") states[w.id] = Boolean(w.initial);
        else if (w.type === "cycle") states[w.id] = Number.isInteger(w.initial) ? w.initial : 0;
      }
    }
  }
  return states;
}

// Number of states per cycle id (to validate remembered indexes)
function cycleSizes(pages) {
  const sizes = {};
  for (const page of pages || []) {
    for (const panel of page.panels || []) {
      for (const w of panel.widgets || []) {
        if (w.type === "cycle" && Array.isArray(w.states)) sizes[w.id] = w.states.length;
      }
    }
  }
  return sizes;
}

/**
 * Remembered states over the config's initial values. A remembered value
 * only counts if it still fits the widget (the config may have changed
 * since: toggle became cycle, fewer cycle states, ...); once-flags are
 * kept as they are.
 */
export function mergeRemembered(pages, saved) {
  const initial = initialToggleStates(pages);
  const sizes = cycleSizes(pages);
  const out = { ...initial };
  for (const [id, v] of Object.entries(saved || {})) {
    if (isFlagKey(id)) {
      if (typeof v === "boolean") out[id] = v;
    } else if (id in sizes) {
      if (Number.isInteger(v) && v >= 0 && v < sizes[id]) out[id] = v;
    } else if (id in initial && typeof v === "boolean") {
      out[id] = v;
    }
  }
  return out;
}

// Store fields describing the current ship (drive status bar + ship theme)
const NO_VEHICLE = {
  currentVehicleId: null,
  currentVehicleClass: null,
  currentVehicleName: null,
};

function currentVehicleFrom(event) {
  return {
    currentVehicleId: event.vehicleId,
    currentVehicleClass: event.vehicleClass,
    currentVehicleName: event.shipName || event.vehicleClass,
  };
}

/**
 * @param {object} prev  { toggleStates, currentVehicleId, vehicleMemory, seatVehicleKey }
 * @param {object} event semantic event from the main process
 * @param {Array}  pages current config pages (source of "initial" values)
 * @returns {object|null} partial state update, or null if nothing changes
 */
export function applyGameEvent(prev, event, pages) {
  const update = applyShipEvent(prev, event, pages);
  // "global" widgets (v2.21, e.g. the camera view: SC keeps it when you
  // stand up and take it into the next ship) are player state, not ship
  // state: ship changes leave them alone. Death and game restart still
  // reset them (the game does too).
  if (update?.toggleStates && SHIP_EVENTS.has(event.type)) {
    update.toggleStates = keepGlobal(pages, prev.toggleStates, update.toggleStates);
  }
  return update;
}

/**
 * The ship we (last) sat in is gone or was replaced by a new instance: its
 * toggles were reset and must not be remembered on standing up. Counts with
 * an unknown seat too - the seat ship outlives a telemetry dropout.
 */
export function endsSeatShip(event, seatVehicleKey) {
  switch (event.type) {
    case "player-killed":
    case "session-reset":
      return true;
    case "vehicle-destroyed":
      return Boolean(event.isCurrent);
    case "vehicle-changed":
      return Boolean(event.fresh && seatVehicleKey && event.vehicleId === seatVehicleKey);
    default:
      return false;
  }
}

const SHIP_EVENTS = new Set(["vehicle-changed", "vehicle-destroyed"]);

/**
 * Seat ship changed (docs/adr/0021): remember the toggles of the old ship,
 * restore the remembered ones of the new ship. Without memory the current
 * toggles stay when there was no ship before (taps while boarding, app
 * start), else "initial". Standing up (nextKey null) shows "initial".
 * "global" widgets keep their value. null if the ship is the same.
 * @param {object} prev { toggleStates, seatVehicleKey, vehicleMemory }
 */
export function applySeatChange(prev, nextKey, pages) {
  const { toggleStates, seatVehicleKey, vehicleMemory } = prev;
  if (nextKey === seatVehicleKey) return null;
  const memory = { ...vehicleMemory };
  if (seatVehicleKey) memory[seatVehicleKey] = { ...toggleStates };
  let next;
  if (nextKey && memory[nextKey]) next = mergeRemembered(pages, memory[nextKey]);
  else if (nextKey && !seatVehicleKey) next = toggleStates;
  else next = initialToggleStates(pages);
  return {
    seatVehicleKey: nextKey,
    vehicleMemory: memory,
    toggleStates: next === toggleStates ? next : keepGlobal(pages, toggleStates, next),
  };
}

function keepGlobal(pages, from, to) {
  let out = to;
  for (const page of pages || []) {
    for (const panel of page.panels || []) {
      for (const w of panel.widgets || []) {
        if (w.global && w.id in (from || {}) && out[w.id] !== from[w.id]) {
          if (out === to) out = { ...to };
          out[w.id] = from[w.id];
        }
      }
    }
  }
  return out;
}

function applyShipEvent(prev, event, pages) {
  const { currentVehicleId, vehicleMemory, seatVehicleKey } = prev;

  switch (event.type) {
    case "vehicle-changed": {
      // Only names the ship; a new instance voids what we remember of it
      const update = currentVehicleFrom(event);
      if (event.fresh) {
        update.vehicleMemory = { ...vehicleMemory };
        delete update.vehicleMemory[event.vehicleId];
        if (endsSeatShip(event, seatVehicleKey)) update.toggleStates = initialToggleStates(pages);
      }
      return update;
    }

    case "vehicle-left":
      return event.vehicleId === currentVehicleId ? { ...NO_VEHICLE } : null;

    case "vehicle-destroyed": {
      // A destroyed ship's remembered state is worthless either way.
      const memory = { ...vehicleMemory };
      if (event.vehicleId) delete memory[event.vehicleId];
      if (!event.isCurrent) {
        return { vehicleMemory: memory }; // someone else's / an old instance
      }
      return {
        ...NO_VEHICLE,
        vehicleMemory: memory,
        toggleStates: initialToggleStates(pages),
      };
    }

    case "player-killed":
      // We respawn elsewhere.
      // Ship memory is kept - the ship may still exist with its state.
      return {
        ...NO_VEHICLE,
        toggleStates: initialToggleStates(pages),
      };

    case "session-reset":
      // Game restarted: every old instance ID is invalid.
      return {
        ...NO_VEHICLE,
        vehicleMemory: {},
        toggleStates: initialToggleStates(pages),
      };

    default:
      return null;
  }
}

// ---- Log position + persistence ----
// Events carry { session, line } (see createGameLogPipeline in gamelog.js).
// The cursor is the position of the last event the deck applied. Every
// watcher start replays the whole log - after a config reload into the live
// UI, after an app restart into the restored snapshot - so events at or
// before the cursor of the same session must be skipped, otherwise e.g. the
// first boarding (fresh) would wipe the current ship's state again.
export function isAlreadyApplied(cursor, event) {
  return Boolean(
    cursor &&
      event.session &&
      event.session === cursor.session &&
      event.line <= cursor.line
  );
}

// Cursor after applying an event; events without a session (session-reset
// on truncation) start over.
export function cursorAfter(event) {
  return event.session ? { session: event.session, line: event.line } : null;
}

export const SNAPSHOT_VERSION = 1;

// What survives an app restart. Only meaningful together with a cursor:
// the snapshot reflects the log up to exactly that position.
export function snapshotOf(state) {
  return {
    version: SNAPSHOT_VERSION,
    cursor: state.gamelogCursor,
    currentVehicleId: state.currentVehicleId,
    currentVehicleClass: state.currentVehicleClass,
    currentVehicleName: state.currentVehicleName,
    toggleStates: state.toggleStates,
    vehicleMemory: state.vehicleMemory,
    seatVehicleKey: state.seatVehicle?.key ?? state.seatVehicleKey ?? null,
  };
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const strOrNull = (v) => (typeof v === "string" ? v : null);

// booleans (toggles, once-flags) and state indexes (cycles)
function stateMap(v) {
  const out = {};
  if (isObject(v)) {
    for (const [k, b] of Object.entries(v)) {
      if (typeof b === "boolean" || (Number.isInteger(b) && b >= 0)) out[k] = b;
    }
  }
  return out;
}

/**
 * Snapshot -> store update, if it belongs to the session of `event` (the
 * first event after app start). A snapshot of another session is stale: the
 * game was restarted meanwhile, every ship state is void (as session-reset).
 * Toggles are merged over the config's initial values, so widgets added or
 * removed since then are handled like on a config reload.
 * @returns {object|null} store update, or null if not restorable
 */
export function restoreSnapshot(snapshot, event, pages) {
  if (!isObject(snapshot) || snapshot.version !== SNAPSHOT_VERSION) return null;
  const { cursor } = snapshot;
  if (!isObject(cursor) || typeof cursor.session !== "string") return null;
  if (!Number.isInteger(cursor.line) || cursor.session !== event.session) return null;

  // once-flags (Flight Ready done) are no widgets, mergeRemembered keeps them
  const toggleStates = mergeRemembered(pages, stateMap(snapshot.toggleStates));

  const vehicleMemory = {};
  if (isObject(snapshot.vehicleMemory)) {
    for (const [id, states] of Object.entries(snapshot.vehicleMemory)) {
      vehicleMemory[id] = stateMap(states);
    }
  }

  return {
    gamelogCursor: { session: cursor.session, line: cursor.line },
    currentVehicleId: strOrNull(snapshot.currentVehicleId),
    currentVehicleClass: strOrNull(snapshot.currentVehicleClass),
    currentVehicleName: strOrNull(snapshot.currentVehicleName),
    toggleStates,
    vehicleMemory,
    seatVehicleKey: strOrNull(snapshot.seatVehicleKey),
  };
}

// Short human-readable summary for the status bar
export function describeGameEvent(event) {
  switch (event.type) {
    case "vehicle-destroyed":
      return event.isCurrent ? "SHIP DESTROYED - RESET" : null;
    case "player-killed":
      return "PILOT DOWN - RESET";
    case "session-reset":
      return "GAME RESTARTED - RESET";
    default:
      return null;
  }
}

/** Current state index of a cycle widget (0 if unknown/out of range). */
export function cycleIndexOf(toggleStates, widget) {
  const i = toggleStates?.[widget.id];
  const n = widget.states?.length || 0;
  return Number.isInteger(i) && i >= 0 && i < n ? i : 0;
}

/** Index after one press of the cycle's key (wraps around). */
export function nextCycleIndex(toggleStates, widget) {
  const n = widget.states?.length || 1;
  return (cycleIndexOf(toggleStates, widget) + 1) % n;
}
