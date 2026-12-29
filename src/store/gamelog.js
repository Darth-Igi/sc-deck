// Store slice: Game.log events, ship memory and the restored snapshot.
import {
  applyGameEvent,
  applySeatChange,
  cursorAfter,
  describeGameEvent,
  endsSeatShip,
  isAlreadyApplied,
  restoreSnapshot,
} from "../gameEvents";

// Snapshot restored after the telemetry already knew the seat: the restored
// toggles belong to the snapshot's seat ship, move them to the current one.
function restoredWithSeat(state, restored) {
  const { seatVehicleKey, ...rest } = restored;
  const cur = state.seatVehicle;
  if (!seatModeOf(state)) {
    // seat not known yet: the snapshot's ship stays the seat ship
    return seatVehicleKey && !cur
      ? { ...rest, seatVehicle: { key: seatVehicleKey, vehicleClass: null, name: null } }
      : rest;
  }
  const change = applySeatChange(
    { toggleStates: rest.toggleStates, seatVehicleKey, vehicleMemory: rest.vehicleMemory },
    cur?.key ?? null,
    state.pages,
  );
  return change ? { ...rest, toggleStates: change.toggleStates, vehicleMemory: change.vehicleMemory } : rest;
}

const seatModeOf = (state) => Boolean(state.seatState && state.seatState.phase !== "unknown");

export const gamelogSlice = (set, get) => ({
  // ---- Game.log tracking (see src/gameEvents.js) ----
  currentVehicleId: null,    // ship key "<class>:<owner>" we are (assumed to be) in
  currentVehicleClass: null, // e.g. "MISC_Starlancer_TAC" (Game.log, only kept in the snapshot)
  currentVehicleName: null,  // e.g. "MISC Starlancer TAC" - shown in the status bar
  vehicleMemory: {},         // { [vehicleId]: toggleStates } per-ship memory
  gameStatus: null,          // { message, time } last game event, status bar
  gamelogState: null,        // "watching" | "missing" - tailer status
  gamelogCursor: null,       // { session, line } of the last applied event

  // Startup: game events are queued until config AND the persisted
  // snapshot are loaded (the replay starts right after page load and would
  // otherwise race both). The snapshot waits for the first event, which
  // tells whether it belongs to the current Game.log session.
  ready: false,
  eventQueue: [],
  pendingSnapshot: null,

  // Semantic events from the main process (Game.log watcher). A freshly
  // retrieved instance of the seat ship, destruction, death or a game restart
  // resets the toggles to "initial"; which ship we are in decides the seat.
  handleGameEvent: (event) => {
    if (event.type === "gamelog-status") {
      set({ gamelogState: event.state });
      return;
    }
    if (!get().ready) {
      set((state) => ({ eventQueue: [...state.eventQueue, event] }));
      return;
    }

    const snapshot = get().pendingSnapshot;
    if (snapshot) {
      // First event after startup: restore if same session, else drop it
      const restored = restoreSnapshot(snapshot, event, get().pages);
      set({ pendingSnapshot: null, ...(restored ? restoredWithSeat(get(), restored) : {}) });
    }
    if (isAlreadyApplied(get().gamelogCursor, event)) return;

    const { toggleStates, currentVehicleId, vehicleMemory, pages, seatVehicle } = get();
    const seatVehicleKey = seatVehicle?.key ?? null;
    const update = applyGameEvent(
      { toggleStates, currentVehicleId, vehicleMemory, seatVehicleKey },
      event,
      pages
    );
    if (update && endsSeatShip(event, seatVehicleKey)) update.seatVehicle = null;
    const gamelogCursor = cursorAfter(event);
    if (!update) {
      set({ gamelogCursor });
      return;
    }
    update.gamelogCursor = gamelogCursor;
    const message = describeGameEvent(event);
    if (message) {
      update.gameStatus = { message, time: new Date().toLocaleTimeString() };
    }
    set(update);
  },
});
