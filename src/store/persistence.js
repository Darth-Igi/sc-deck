import { snapshotOf } from "../gameEvents";

// ---- Persistence: save the snapshot (debounced) whenever it changes ----
// Only with a cursor: without a Game.log session there is nothing a later
// start could validate the snapshot against (gamelog disabled, or right
// after a game restart until the first line of the new log).
const SAVE_DEBOUNCE_MS = 400;
let saveTimer = null;

export function flushDeckState(state) {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!state.gamelogCursor || !window.scDeck.saveDeckState) return;
  window.scDeck.saveDeckState(snapshotOf(state)).catch((err) =>
    console.error("Failed to save deck state:", err)
  );
}

export function saveOnChange(store) {
  store.subscribe((state, prev) => {
    const changed =
      state.gamelogCursor !== prev.gamelogCursor ||
      state.toggleStates !== prev.toggleStates ||
      state.vehicleMemory !== prev.vehicleMemory ||
      state.currentVehicleId !== prev.currentVehicleId ||
      state.seatVehicle !== prev.seatVehicle;
    if (!changed || !state.ready || !state.gamelogCursor) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => flushDeckState(store.getState()), SAVE_DEBOUNCE_MS);
  });
}
