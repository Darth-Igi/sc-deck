import { create } from "zustand";
import { syncToggleStates } from "./telemetryBinding";
import { configSlice } from "./store/config";
import { gamelogSlice } from "./store/gamelog";
import { telemetrySlice } from "./store/telemetry";
import { inputSlice } from "./store/input";
import { widgetsSlice } from "./store/widgets";
import { saveOnChange } from "./store/persistence";
import { watchTelemetryNotice } from "./store/notice";

// The one store of the deck page, put together from slices by topic
// (src/store/). The slices share state and reach each other through get().
export const useDeckStore = create((set, get) => ({
  ...configSlice(set, get),
  ...gamelogSlice(set, get),
  ...telemetrySlice(set, get),
  ...inputSlice(set, get),
  ...widgetsSlice(set, get),
}));

// order matters: subscribers run in this order
watchTelemetryNotice(useDeckStore);

// ---- Telemetry beats the assumed state ----
// Whenever the assumed states change (Game.log reset, physical input, deck
// tap, config reload) or new live values arrive, the live values are written
// back. syncToggleStates returns the same object when nothing differs, so
// this settles after one round.
useDeckStore.subscribe((state, prev) => {
  if (state.toggleStates === prev.toggleStates && state.liveToggles === prev.liveToggles) return;
  const synced = syncToggleStates(state.toggleStates, state.pages, state.liveToggles);
  if (synced !== state.toggleStates) useDeckStore.setState({ toggleStates: synced });
});

saveOnChange(useDeckStore);
