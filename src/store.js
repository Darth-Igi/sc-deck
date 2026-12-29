import { create } from "zustand";
import {
  applyGameEvent,
  applySeatChange,
  cursorAfter,
  describeGameEvent,
  endsSeatShip,
  initialToggleStates,
  isAlreadyApplied,
  mergeRemembered,
  nextCycleIndex,
  restoreSnapshot,
  snapshotOf,
} from "./gameEvents";
import {
  applyActions,
  createActionMatcher,
  describeChanges,
} from "./inputActions";
import {
  confirmPending,
  displayedValue,
  isDisplayedOn,
  liveTogglesOf,
  mergeTelemetry,
  PENDING_MS,
  resetIndicators,
  sameStates,
  syncToggleStates,
} from "./telemetryBinding";
import { isIndicator, triggerFor } from "./gameActions";
import { autoPageStep } from "./autoPage";
import { canEngage, quantumOf } from "./quantum";
import { inputsBlockedBySeat, isLockedOnFoot, nextSeatState, seatShipOf } from "./telemetryShip";
import { noticeDelayOf, telemetryProblemOf } from "./telemetryNotice";
import { FLASH_MS, HULL_LOSS_MS, flashesOf, initialHitTrack, trackHits } from "./shipStatus";

// Default key hold for a button's "hold" action. SC's hold threshold is not
// documented; per widget overridable via "hold.holdMs" (config.json).
export const DEFAULT_BUTTON_HOLD_MS = 800;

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
let initStarted = false;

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

// Physical input -> SC actions; rebuilt whenever new bindings arrive
let matchActions = createActionMatcher({});

export const useDeckStore = create((set, get) => ({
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

  // ---- Widget state ----
  pressedId: null,     // which button is visually pressed right now
  errorId: null,       // last widget whose hotkey dispatch failed
  lastError: null,     // { message, time } for the status bar
  toggleStates: {},    // { [widgetId]: boolean } - local "assumed" state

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
  annunciatorConfig: null,   // config.annunciators (warning lamp row, src/annunciators.js)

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

  // ---- Physical input (see src/inputActions.js) ----
  inputConfig: {},           // config.input: { joystick, actionmaps }
  effects: {},               // config.effects: { [action]: { [toggleId]: boolean } }
  inputBindings: null,       // { path, state, bindings, warnings } from actionmaps.js
  joystickDevices: [],       // [{ slot, name, vendor, product, buttons }]

  // Button transitions from the joystick poller. A press bound to an SC action the deck tracks
  // updates the toggles - only while seated (telemetry), otherwise a press
  // on foot would flip WPN.
  handleInputEvent: (event) => {
    if (event.type === "input-bindings") {
      matchActions = createActionMatcher(event.bindings);
      set({ inputBindings: event });
      return;
    }
    const actions = matchActions(event);
    const { toggleStates, pages, effects, telemetry, seatState } = get();
    if (!actions.length || inputsBlockedBySeat(telemetry, seatState?.phase)) return;
    const result = applyActions(toggleStates, actions, pages, effects);
    if (!result) return;
    set({ toggleStates: result.toggleStates });
    if (result.changes.length) {
      set({ gameStatus: { message: describeChanges("INPUT", result.changes), time: new Date().toLocaleTimeString() } });
    }
  },
  setJoystickDevices: (devices) => set({ joystickDevices: devices }),

  // Dev-only theme preview (StatusBar picker, `npm run dev`): a vehicle
  // class that overrides the detected ship for theming only.
  themePreview: null,
  setThemePreview: (vehicleClass) => set({ themePreview: vehicleClass }),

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
    flushDeckState(); // IPC is ordered: saved before the quit is handled
    window.scDeck.quitApp();
  },

  // ---- Shared trigger logic: send keys + pressed/error feedback ----
  // `keys`/`holdMs` override the widget's combo (button long press)
  // `target`: the state a toggle should get, picks its on/off trigger
  _sendKeys: async (widget, keys = widget.keys, holdMs, target) => {
    // on foot or no telemetry: ship controls send nothing, see isLockedOnFoot
    if (isLockedOnFoot(get(), widget)) {
      set({
        errorId: widget.id,
        gameStatus: { message: `${telemetryProblemOf(get()) ? "NO TELEMETRY" : "ON FOOT"} - SHIP CONTROLS LOCKED`, time: new Date().toLocaleTimeString() },
      });
      setTimeout(() => {
        if (get().errorId === widget.id) set({ errorId: null });
      }, 500);
      return false;
    }
    set({ pressedId: widget.id, errorId: null });

    // a long press is a different function: always keys
    const action = holdMs === undefined ? triggerFor(widget, target) : null;
    const result = action
      ? await window.scDeck.triggerAction(action, keys ?? null) // null: "actionOnly"
      : await window.scDeck.sendHotkey(keys, holdMs);

    if (!result.ok) {
      console.error("Hotkey error:", result.error);
      set({
        errorId: widget.id,
        lastError: {
          message: `${widget.label}: ${result.error}`,
          time: new Date().toLocaleTimeString(),
        },
      });
      setTimeout(() => {
        if (get().errorId === widget.id) set({ errorId: null });
      }, 500);
    }

    setTimeout(() => {
      if (get().pressedId === widget.id) set({ pressedId: null });
    }, 120);

    return result.ok;
  },

  // Deck tap of a widget with "action": the game runs that action, so its
  // effects (and other toggles bound to it) apply like a physical press
  _applyWidgetAction: (widget) => {
    const { toggleStates, pages, effects } = get();
    const result = applyActions(toggleStates, [widget.action], pages, effects);
    if (result) set({ toggleStates: result.toggleStates });
  },

  // BOOST (v2.23): key down while the finger is on the widget. Only one
  // held combo at a time (main/keyDispatch.js); the main process releases it after 15 s
  // at the latest. heldId lights the widget meanwhile.
  heldId: null,
  holdKeysDown: async (widget) => {
    if (isLockedOnFoot(get(), widget)) {
      await get()._sendKeys(widget); // only shows the lock (sends nothing)
      return;
    }
    set({ heldId: widget.id, errorId: null });
    const result = await window.scDeck.holdKeys(widget.keys);
    if (!result.ok) {
      set({
        heldId: null,
        errorId: widget.id,
        lastError: { message: `${widget.label}: ${result.error}`, time: new Date().toLocaleTimeString() },
      });
      setTimeout(() => {
        if (get().errorId === widget.id) set({ errorId: null });
      }, 500);
    }
  },
  holdKeysUp: async (widget) => {
    if (get().heldId !== widget.id) return;
    set({ heldId: null });
    await window.scDeck.releaseKeys();
  },

  // Momentary button: just send the keys
  triggerButton: async (widget) => {
    const ok = await get()._sendKeys(widget);
    if (ok && widget.action) get()._applyWidgetAction(widget);
  },

  // Long press on a button with "hold": the hold combo (default: the same
  // keys) is held down holdMs long, so game actions bound to HOLD trigger
  // (power MAX/MIN on the same key as +1/-1)
  triggerButtonHold: async (widget) => {
    const { keys = widget.keys, holdMs = DEFAULT_BUTTON_HOLD_MS } = widget.hold;
    // no _applyWidgetAction: holding triggers a DIFFERENT SC action (MAX)
    await get()._sendKeys(widget, keys, holdMs);
  },

  // Quantum drive: only a tap that does something in the current phase goes
  // to the game, a mistap just shows why nothing happens
  triggerQuantum: async (widget) => {
    const { phase } = quantumOf(get().telemetry);
    if (canEngage(phase) || isLockedOnFoot(get(), widget)) {
      await get()._sendKeys(widget);
      return;
    }
    set({
      errorId: widget.id,
      gameStatus: {
        message: `${widget.label}: ${phase === "unknown" ? "NO DATA FROM THE GAME" : `NOT READY (${phase.toUpperCase()})`}`,
        time: new Date().toLocaleTimeString(),
      },
    });
    setTimeout(() => {
      if (get().errorId === widget.id) set({ errorId: null });
    }, 500);
  },

  // Toggle: state only flips on successful dispatch, so the UI and the
  // (assumed) game state don't drift apart when key dispatch fails.
  // With a live telemetry value the expected state shows at once (pending)
  // and is confirmed or reverted by the game, see src/telemetryBinding.js.
  triggerToggle: async (widget) => {
    // indicator (telemetry, no keys - v2.22): shows the game state only
    if (isIndicator(widget)) {
      set({ gameStatus: { message: `${widget.label}: DISPLAY ONLY (SET IN THE GAME)`, time: new Date().toLocaleTimeString() } });
      return;
    }
    const masterOn = !widget.requires || displayedValue(get(), widget.requires);
    const expected = !displayedValue(get(), widget.id);
    const ok = await get()._sendKeys(widget, undefined, undefined, !isDisplayedOn(get(), widget));
    // an "onFoot" toggle bound to ship state: on foot the key does not reach
    // the ship, so its (assumed) ship state must not change either
    if (ok && widget.telemetry && inputsBlockedBySeat(get().telemetry, get().seatState?.phase)) return;
    if (ok && masterOn && Object.hasOwn(get().liveToggles, widget.id)) {
      set((state) => ({ pendingToggles: { ...state.pendingToggles, [widget.id]: expected } }));
      setTimeout(() => {
        const { pendingToggles } = get();
        if (pendingToggles[widget.id] !== expected) return;
        const { [widget.id]: _drop, ...rest } = pendingToggles;
        set({ pendingToggles: rest });
      }, PENDING_MS);
    }
    if (ok && widget.action) {
      get()._applyWidgetAction(widget); // flips this toggle too
    } else if (ok && masterOn) {
      set((state) => ({
        toggleStates: {
          ...state.toggleStates,
          [widget.id]: !state.toggleStates[widget.id],
        },
      }));
    }
  },

  // Manual reset (⟲ button in the nav bar): back to the config's
  // "initial" values WITHOUT sending any keys. Covers the known gap where
  // the game changed state without us noticing (e.g. ship power-off in the
  // same ship, keys pressed on the physical keyboard). Vehicle tracking is
  // untouched - on the next ship change the reset state is what gets
  // remembered for this ship, which is exactly right.
  resetToggles: () =>
    set((state) => ({
      toggleStates: initialToggleStates(state.pages),
      gameStatus: {
        message: "MANUAL RESET",
        time: new Date().toLocaleTimeString(),
      },
    })),

  // Manual correction (e.g. when the game changed state without us
  // noticing): a long press could use this later
  setToggleState: (widgetId, value) =>
    set((state) => ({
      toggleStates: { ...state.toggleStates, [widgetId]: value },
    })),

  // Cycle (v2.21, e.g. camera view 1ST/3RD on F4): each tap sends the key
  // and steps to the next state - assumed, the game reports no camera view.
  // Like toggles: only on successful dispatch (and not while locked).
  triggerCycle: async (widget) => {
    const ok = await get()._sendKeys(widget);
    if (!ok) return;
    if (widget.action) {
      get()._applyWidgetAction(widget); // steps this cycle (and anything else on the action)
      return;
    }
    set((state) => ({
      toggleStates: { ...state.toggleStates, [widget.id]: nextCycleIndex(state.toggleStates, widget) },
    }));
  },

  // Long press on a cycle: step WITHOUT sending keys (drift correction,
  // e.g. the view was changed on the physical keyboard)
  correctCycle: (widget) =>
    set((state) => {
      const next = nextCycleIndex(state.toggleStates, widget);
      return {
        toggleStates: { ...state.toggleStates, [widget.id]: next },
        gameStatus: {
          message: `MANUAL: ${widget.label} → ${widget.states[next]}`,
          time: new Date().toLocaleTimeString(),
        },
      };
    }),

  // Long press on a toggle: flip the LOCAL assumed state WITHOUT sending
  // any keys. Covers per-widget drift (ship power-off resets components
  // in-game, keys pressed on the physical keyboard) without the shotgun
  // of a full manual reset. Reported in the status bar so an accidental
  // hold is noticeable.
  // A toggle whose "requires" master is off keeps showing OFF - the hint
  // tells why nothing visible happened.
  // A live (telemetry) toggle needs no correction: only report its state.
  correctToggle: (widget) =>
    set((state) => {
      if (isIndicator(widget)) return {}; // indicator: nothing to correct
      if (Object.hasOwn(state.liveToggles, widget.id)) {
        return {
          gameStatus: {
            message: `LIVE: ${widget.label} IS ${isDisplayedOn(state, widget) ? "ON" : "OFF"} (TELEMETRY)`,
            time: new Date().toLocaleTimeString(),
          },
        };
      }
      const next = !state.toggleStates[widget.id];
      const masterOff = widget.requires && !state.toggleStates[widget.requires];
      return {
        toggleStates: { ...state.toggleStates, [widget.id]: next },
        gameStatus: {
          message: `MANUAL: ${widget.label} → ${next ? "ON" : "OFF"}${masterOff ? " (MASTER OFF)" : ""}`,
          time: new Date().toLocaleTimeString(),
        },
      };
    }),
}));

// ---- Persistence: save the snapshot (debounced) whenever it changes ----
// Only with a cursor: without a Game.log session there is nothing a later
// start could validate the snapshot against (gamelog disabled, or right
// after a game restart until the first line of the new log).
const SAVE_DEBOUNCE_MS = 400;
let saveTimer = null;

function flushDeckState() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const state = useDeckStore.getState();
  if (!state.gamelogCursor || !window.scDeck.saveDeckState) return;
  window.scDeck.saveDeckState(snapshotOf(state)).catch((err) =>
    console.error("Failed to save deck state:", err)
  );
}

// ---- Warning bar: telemetry missing (docs/adr/0022) ----
// Locking and dimming act at once, the bar waits (noticeDelayOf) so a short
// reconnect does not flash it. A changed reason does not restart the wait.
let noticeTimer = null;

function updateNotice(now = false) {
  const state = useDeckStore.getState();
  if (!state.ready) return; // app start: the real status is not known yet
  const problem = telemetryProblemOf(state);
  if (problem && !now && !state.telemetryNotice && noticeDelayOf(problem) > 0) {
    noticeTimer ??= setTimeout(() => updateNotice(true), noticeDelayOf(problem));
    return;
  }
  clearTimeout(noticeTimer);
  noticeTimer = null;
  if (problem !== state.telemetryNotice) useDeckStore.setState({ telemetryNotice: problem });
}

useDeckStore.subscribe((state, prev) => {
  if (state.telemetryState !== prev.telemetryState || state.telemetry !== prev.telemetry || state.ready !== prev.ready) {
    updateNotice();
  }
});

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

useDeckStore.subscribe((state, prev) => {
  const changed =
    state.gamelogCursor !== prev.gamelogCursor ||
    state.toggleStates !== prev.toggleStates ||
    state.vehicleMemory !== prev.vehicleMemory ||
    state.currentVehicleId !== prev.currentVehicleId ||
    state.seatVehicle !== prev.seatVehicle;
  if (!changed || !state.ready || !state.gamelogCursor) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDeckState, SAVE_DEBOUNCE_MS);
});
