// Store slice: configuration, pages, app start and quit.
import { mergeRemembered } from "../gameEvents";
import { liveTogglesOf } from "../telemetryBinding";
import { flushDeckState } from "./persistence";

let initStarted = false;


export const configSlice = (set, get) => ({
  // ---- Configuration (from config.json via the main process) ----
  pages: [],
  loaded: false,
  configError: null,   // { path, errors: string[] } when the config is broken
  configWarnings: [],

  // ---- Navigation ----
  currentPageIndex: 0,
  autoPage: null,      // config.autoPage: { [operator mode]: page id } (src/autoPage.js)
  operatorMode: null,  // last known operator mode of the seat
  autoPageGuard: false, // true right after an automatic change (App.jsx)
  autoReturnPage: null, // page before the automatic change; null after manual paging
  annunciatorConfig: null,   // config.annunciators (warning lamp row, src/annunciators.js)
  inputConfig: {},           // config.input: { joystick, actionmaps }
  effects: {},               // config.effects: { [action]: { [toggleId]: boolean } }

  // Dev-only theme preview (StatusBar picker, `npm run dev`): a vehicle
  // class that overrides the detected ship for theming only.
  themePreview: null,
  setThemePreview: (vehicleClass) => set({ themePreview: vehicleClass }),

  // App start: config first (initial toggle values), then the persisted
  // snapshot, then the queued game events.
  init: async () => {
    if (initStarted) return; // StrictMode runs mount effects twice in dev
    initStarted = true;
    await get().loadConfig();
    let snapshot = null;
    try {
      if (window.scDeck.getDeckState) snapshot = await window.scDeck.getDeckState();
    } catch (err) {
      console.error("Failed to load deck state:", err);
    }
    try {
      // bindings may have been pushed before the page listened
      const bindings = await window.scDeck.getInputBindings?.();
      if (bindings) get().handleInputEvent(bindings);
    } catch (err) {
      console.error("Failed to load input bindings:", err);
    }
    try {
      // values that arrived before the page listened
      const t = await window.scDeck.getTelemetry?.();
      if (t) {
        get().handleTelemetryEvent({ type: "telemetry-status", ...t.status });
        get().handleTelemetryEvent({ type: "telemetry", changes: t.values, full: true });
      }
    } catch (err) {
      console.error("Failed to load telemetry:", err);
    }
    const queued = get().eventQueue;
    set({ ready: true, eventQueue: [], pendingSnapshot: snapshot || null });
    for (const event of queued) get().handleGameEvent(event);
  },

  loadConfig: async () => {
    let result;
    try {
      result = await window.scDeck.getConfig();
    } catch (err) {
      set({
        loaded: true,
        configError: { path: "?", errors: [String(err)] },
      });
      return;
    }

    if (!result.ok) {
      set({
        loaded: true,
        configError: { path: result.path, errors: result.errors || [] },
        configWarnings: result.warnings || [],
      });
      return;
    }

    // Toggle states: known widgets keep their current state (important
    // for config hot reload), new ones start with "initial". Once-flags
    // (Flight Ready done) belong to the ship and are kept too.
    // Cycles (v2.21) the same way; a value that no longer fits the widget
    // (type changed, fewer states) falls back to "initial".
    const toggleStates = mergeRemembered(result.config.pages, get().toggleStates);

    // Keep the current page, but clamp to the valid range
    // (in case the new config has fewer pages)
    const pageCount = result.config.pages.length;
    const currentPageIndex = Math.min(get().currentPageIndex, pageCount - 1);

    set({
      pages: result.config.pages,
      // bindings may have changed with the config
      liveToggles: liveTogglesOf(result.config.pages, get().telemetry),
      inputConfig: result.config.input ?? {},
      annunciatorConfig: result.config.annunciators ?? null,
      effects: result.config.effects ?? {},
      autoPage: result.config.autoPage ?? null,
      autoReturnPage: null, // page numbers may have changed
      toggleStates,
      loaded: true,
      configError: null,
      configWarnings: result.warnings || [],
      currentPageIndex,
    });
  },

  nextPage: () => {
    const { pages, currentPageIndex } = get();
    if (pages.length === 0) return;
    set({ currentPageIndex: (currentPageIndex + 1) % pages.length, autoReturnPage: null });
  },

  prevPage: () => {
    const { pages, currentPageIndex } = get();
    if (pages.length === 0) return;
    set({
      currentPageIndex: (currentPageIndex - 1 + pages.length) % pages.length,
      autoReturnPage: null,
    });
  },

  goToPage: (index) => set({ currentPageIndex: index, autoReturnPage: null }),

  // Game.log path, player name, telemetry passphrase (own window)
  openSettings: () => window.scDeck.openSettings?.(),

  quit: () => {
    flushDeckState(get()); // IPC is ordered: saved before the quit is handled
    window.scDeck.quitApp();
  },
});
