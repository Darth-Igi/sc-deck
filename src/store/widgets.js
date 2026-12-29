// Store slice: what a touch on a widget does - keys, game actions, assumed states.
import { initialToggleStates, nextCycleIndex } from "../gameEvents";
import { applyActions } from "../inputActions";
import { displayedValue, isDisplayedOn, isMasterOff, PENDING_MS } from "../telemetryBinding";
import { isIndicator, triggerFor } from "../gameActions";
import { canEngage, quantumOf } from "../quantum";
import { inputsBlockedBySeat, isLockedOnFoot } from "../telemetryShip";
import { telemetryProblemOf } from "../telemetryNotice";

// Default key hold for a button's "hold" action. SC's hold threshold is not
// documented; per widget overridable via "hold.holdMs" (config.json).
export const DEFAULT_BUTTON_HOLD_MS = 800;

export const widgetsSlice = (set, get) => ({
  // ---- Widget state ----
  pressedId: null,     // which button is visually pressed right now
  errorId: null,       // last widget whose hotkey dispatch failed
  lastError: null,     // { message, time } for the status bar
  toggleStates: {},    // { [widgetId]: boolean } - local "assumed" state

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

  // Tap or long press on a toggle whose "requires" master is off: nothing is
  // sent or changed, SC ignores the subsystem then
  _refuseMasterOff: (widget) => {
    const master = get().pages.flatMap((p) => p.panels).flatMap((p) => p.widgets).find((w) => w.id === widget.requires);
    set({
      errorId: widget.id,
      gameStatus: { message: `${widget.label}: DISABLED WHILE ${master?.label ?? widget.requires} IS OFF`, time: new Date().toLocaleTimeString() },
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
    // on foot the lock is the reason to show (_sendKeys)
    if (isMasterOff(get(), widget) && !isLockedOnFoot(get(), widget)) {
      get()._refuseMasterOff(widget);
      return;
    }
    const expected = !displayedValue(get(), widget.id);
    const ok = await get()._sendKeys(widget, undefined, undefined, !isDisplayedOn(get(), widget));
    // an "onFoot" toggle bound to ship state: on foot the key does not reach
    // the ship, so its (assumed) ship state must not change either
    if (ok && widget.telemetry && inputsBlockedBySeat(get().telemetry, get().seatState?.phase)) return;
    if (ok && Object.hasOwn(get().liveToggles, widget.id)) {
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
    } else if (ok) {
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
  // A live (telemetry) toggle needs no correction: only report its state.
  correctToggle: (widget) => {
    if (isIndicator(widget)) return; // indicator: nothing to correct
    if (isMasterOff(get(), widget)) {
      get()._refuseMasterOff(widget);
      return;
    }
    set((state) => {
      if (Object.hasOwn(state.liveToggles, widget.id)) {
        return {
          gameStatus: {
            message: `LIVE: ${widget.label} IS ${isDisplayedOn(state, widget) ? "ON" : "OFF"} (TELEMETRY)`,
            time: new Date().toLocaleTimeString(),
          },
        };
      }
      const next = !state.toggleStates[widget.id];
      return {
        toggleStates: { ...state.toggleStates, [widget.id]: next },
        gameStatus: {
          message: `MANUAL: ${widget.label} → ${next ? "ON" : "OFF"}`,
          time: new Date().toLocaleTimeString(),
        },
      };
    });
  },
});
