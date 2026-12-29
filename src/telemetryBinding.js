// Pure logic (telemetry Phase 1): telemetry values -> toggle states.
// Kept free of Zustand/React so it can be unit-tested with plain Node
// (test/telemetryBinding.test.mjs).
//
// A toggle opts in with "telemetry" in the config:
//   "telemetry": "vehicle.state.power.weapons"            (bool field)
//   "telemetry": { "path": "vehicle.state.flight.state.gear",
//                  "on": ["VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED", ...] }
// Rules:
// - A known telemetry value always beats the assumed state (live).
// - Unknown (not seated, game not running, telemetry off) = the assumed state
//   as before (taps, joystick, Game.log resets).
// - The live value is also written into the assumed state, so the assumed state
//   continues from the real state and the per-ship memory stores it.
// - A deck tap shows the expected value right away (pending) until the game
//   confirms it, or PENDING_MS pass without confirmation - then the live
//   value shows again (the game ignored the key).

import { isIndicator } from "./gameActions.js";

export const PENDING_MS = 1000;

/** { path, on: Set | null } of a widget, or null without a binding. */
export function bindingOf(widget) {
  const b = widget?.telemetry;
  if (typeof b === "string") return { path: b, on: null };
  if (b && typeof b === "object" && typeof b.path === "string") {
    const on = b.on === undefined ? null : new Set(Array.isArray(b.on) ? b.on : [b.on]);
    return { path: b.path, on };
  }
  return null;
}

/** true / false from the telemetry values, null if unknown or unbound. */
export function liveValueOf(widget, values) {
  const binding = bindingOf(widget);
  if (!binding || !values) return null;
  const v = values[binding.path];
  if (v === undefined || v === null) return null;
  return binding.on ? binding.on.has(v) : Boolean(v);
}

function toggleWidgets(pages) {
  const out = [];
  for (const page of pages || []) {
    for (const panel of page.panels || []) {
      for (const w of panel.widgets || []) if (w.type === "toggle") out.push(w);
    }
  }
  return out;
}

/** { [toggleId]: boolean } for every bound toggle with a known value. */
export function liveTogglesOf(pages, values) {
  const live = {};
  for (const w of toggleWidgets(pages)) {
    const v = liveValueOf(w, values);
    if (v !== null) live[w.id] = v;
  }
  return live;
}

/** Same content? (avoids store updates that change nothing) */
export function sameStates(a, b) {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => k in b && a[k] === b[k]);
}

/**
 * Writes the live values into the assumed toggle states. Exception: a
 * subsystem reported off while its master is off keeps its remembered
 * value - SC restores it with the master (WPN after POWER on), and so
 * does the deck when the value becomes unknown in between.
 * @returns the same object if nothing changes
 */
export function syncToggleStates(toggleStates, pages, live) {
  let next = toggleStates;
  for (const w of toggleWidgets(pages)) {
    if (!Object.hasOwn(live, w.id)) continue;
    const value = live[w.id];
    if (!value && w.requires && live[w.requires] === false) continue;
    if (next[w.id] !== value) {
      if (next === toggleStates) next = { ...toggleStates };
      next[w.id] = value;
    }
  }
  return next;
}

/**
 * Indicators back to "initial": without telemetry a pure display knows
 * nothing, like a gauge. Toggles that send keep their last state.
 * @returns the same object if nothing changes
 */
export function resetIndicators(toggleStates, pages) {
  let next = toggleStates;
  for (const w of toggleWidgets(pages)) {
    const value = Boolean(w.initial);
    if (!isIndicator(w) || next[w.id] === value) continue;
    if (next === toggleStates) next = { ...toggleStates };
    next[w.id] = value;
  }
  return next;
}

/** Displayed raw value of a toggle id: pending > live > assumed. */
export function displayedValue(state, id) {
  const { pendingToggles = {}, liveToggles = {}, toggleStates = {} } = state;
  if (Object.hasOwn(pendingToggles, id)) return pendingToggles[id];
  if (Object.hasOwn(liveToggles, id)) return liveToggles[id];
  return Object.hasOwn(toggleStates, id) && Boolean(toggleStates[id]);
}

/** True while the "requires" master is shown OFF: the toggle is disabled then. */
export const isMasterOff = (state, widget) => Boolean(widget.requires) && !displayedValue(state, widget.requires);

/** Like isToggleOn, on the displayed values (master "requires" included). */
export function isDisplayedOn(state, widget) {
  return Boolean(
    displayedValue(state, widget.id) && !isMasterOff(state, widget)
  );
}

/** Pending entries the live values have confirmed are dropped. */
export function confirmPending(pending, live) {
  let next = pending;
  for (const [id, value] of Object.entries(pending)) {
    if (live[id] === value) {
      if (next === pending) next = { ...pending };
      delete next[id];
    }
  }
  return next;
}

/** Merge a telemetry event into the value map (null = unknown, removed). */
export function mergeTelemetry(values, event) {
  const next = event.full ? {} : { ...values };
  for (const [p, v] of Object.entries(event.changes || {})) {
    if (v === null || v === undefined) delete next[p];
    else next[p] = v;
  }
  return next;
}
