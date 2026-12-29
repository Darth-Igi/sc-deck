// Store slice: telemetry values, seat ship, hits and the automatic page change.
import { applySeatChange } from "../gameEvents";
import { confirmPending, liveTogglesOf, mergeTelemetry, resetIndicators, sameStates } from "../telemetryBinding";
import { autoPageStep } from "../autoPage";
import { nextSeatState, seatShipOf } from "../telemetryShip";
import { FLASH_MS, HULL_LOSS_MS, flashesOf, initialHitTrack, trackHits } from "../shipStatus";

// After an automatic page change taps are ignored this long: the finger was
// aiming at the old page
const AUTO_PAGE_GUARD_MS = 400;
const OPERATOR_MODE = "actor.state.operator_mode";

let autoPageGuardTimer = null;

// Ship view: hits flash for FLASH_MS, the lost hull part stays HULL_LOSS_MS
// (docs/adr/0019). One timer recomputes the flashes when the next one ends.
const NO_FLASHES = flashesOf(initialHitTrack(), 0);
let flashTimer = null;

function scheduleFlashes(get, set, track, now) {
  clearTimeout(flashTimer);
  const ends = [track.shieldHitAt, track.hullHitAt, ...track.faceHitAt]
    .filter((at) => at !== null)
    .map((at) => at + FLASH_MS);
  if (track.hullHitAt !== null) ends.push(track.hullHitAt + HULL_LOSS_MS);
  const next = Math.min(...ends.filter((end) => end > now));
  if (!Number.isFinite(next)) return;
  flashTimer = setTimeout(() => {
    const t = Date.now();
    set({ flashes: flashesOf(get().hitTrack, t) });
    scheduleFlashes(get, set, get().hitTrack, t);
  }, next - now + 20);
}

function hitUpdate(get, set, full, telemetry) {
  const prev = full ? initialHitTrack() : get().hitTrack;
  const now = Date.now();
  const track = trackHits(prev, telemetry, now);
  if (track === get().hitTrack) return {};
  scheduleFlashes(get, set, track, now);
  return { hitTrack: track, flashes: flashesOf(track, now) };
}

// With telemetry the seat decides the ship (docs/adr/0021): sitting down in a
// ship swaps the toggles to that ship, standing up remembers them and shows
// "initial". The key is fixed when the ship is entered.
function seatUpdate(state, telemetry, events) {
  const seatState = nextSeatState(state.seatState, telemetry, events);
  const update = seatState === state.seatState ? {} : { seatState };
  const cur = state.seatVehicle;
  let target = cur;
  if (seatState.phase === "seated") {
    const ship = seatShipOf(telemetry, { vehicleId: state.currentVehicleId, shipName: state.currentVehicleName });
    if (ship && (!cur || (cur.vehicleClass !== null && cur.vehicleClass !== ship.vehicleClass))) target = ship;
    // restored from a snapshot (class unknown): the same key keeps its toggles
    else if (ship && cur.vehicleClass === null) target = cur.key === ship.key ? { ...ship } : ship;
  } else if (seatState.phase === "leaving" || seatState.phase === "none") {
    target = null;
  }
  if (target === cur) return update;
  update.seatVehicle = target;
  const change = applySeatChange(
    { toggleStates: state.toggleStates, seatVehicleKey: cur?.key ?? null, vehicleMemory: state.vehicleMemory },
    target?.key ?? null,
    state.pages,
  );
  if (change) {
    update.toggleStates = change.toggleStates;
    update.vehicleMemory = change.vehicleMemory;
    const message = target ? `SEATED: ${target.name ?? target.vehicleClass.replace(/_/g, " ")}` : "LEFT SEAT";
    update.gameStatus = { message, time: new Date().toLocaleTimeString() };
  }
  return update;
}

export const telemetrySlice = (set, get) => ({
  // ---- Telemetry (see src/telemetryBinding.js) ----
  telemetryState: "off",     // "off" | "schema" | "connecting" | "waiting" | "live" | "schema-failed"
  telemetryNotice: null,     // problem code of the warning bar (src/telemetryNotice.js, docs/adr/0022)
  telemetryDetail: null,     // reason text of the last state (error, decode problem)
  telemetry: {},             // { [path]: value } known values, flat paths
  telemetryEvents: [],       // newest first, last few game events (ENTER_SEAT, ...)
  liveToggles: {},           // { [toggleId]: boolean } bound toggles with a known value
  pendingToggles: {},        // { [toggleId]: boolean } deck tap waiting for confirmation
  seatState: null,           // { phase, seatName, blockGone } (src/telemetryShip.js, docs/adr/0021)
  seatVehicle: null,         // { key, vehicleClass, name } ship of the seat, owns the toggles
  hitTrack: initialHitTrack(), // hit detection of the ship view (src/shipStatus.js, docs/adr/0019)
  flashes: NO_FLASHES,       // { shield, faces: [bool x4], hull, hullLossFrom } right now

  // Status + changed values from the main process. Bound toggles follow
  // the live values; the assumed state is synced along (store subscription
  // below), so the last real state stays (dimmed) when the telemetry drops.
  handleTelemetryEvent: (event) => {
    if (event.type === "telemetry-status") {
      const update = { telemetryState: event.state, telemetryDetail: event.detail ?? null };
      // not live: no old value may keep the deck unlocked. The seat ship stays
      // until the telemetry is back, it owns the toggles.
      if (event.state !== "live") {
        clearTimeout(flashTimer);
        Object.assign(update, {
          telemetry: {},
          liveToggles: {},
          pendingToggles: {},
          toggleStates: resetIndicators(get().toggleStates, get().pages),
          seatState: null,
          hitTrack: initialHitTrack(),
          flashes: NO_FLASHES,
        });
      }
      set(update);
      return;
    }
    if (event.type !== "telemetry") return;
    const telemetry = mergeTelemetry(get().telemetry, event);
    const update = { telemetry, ...hitUpdate(get, set, event.full, telemetry) };
    Object.assign(update, seatUpdate(get(), telemetry, event.events));
    const live = liveTogglesOf(get().pages, telemetry);
    if (!sameStates(live, get().liveToggles)) update.liveToggles = live;
    const pending = confirmPending(get().pendingToggles, live);
    if (pending !== get().pendingToggles) update.pendingToggles = pending;
    if (event.events?.length) {
      update.telemetryEvents = [...[...event.events].reverse(), ...get().telemetryEvents].slice(0, 4);
    }
    const mode = telemetry[OPERATOR_MODE];
    if (mode !== undefined && mode !== get().operatorMode) {
      const step = autoPageStep({
        map: get().autoPage,
        pages: get().pages,
        prevMode: get().operatorMode,
        mode,
        current: get().currentPageIndex,
        returnTo: get().autoReturnPage,
      });
      if (step.index !== get().currentPageIndex) {
        update.autoPageGuard = true;
        clearTimeout(autoPageGuardTimer);
        autoPageGuardTimer = setTimeout(() => set({ autoPageGuard: false }), AUTO_PAGE_GUARD_MS);
      }
      Object.assign(update, { operatorMode: mode, currentPageIndex: step.index, autoReturnPage: step.returnTo });
    }
    set(update);
  },
});
