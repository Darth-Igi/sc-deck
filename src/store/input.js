// Store slice: joystick buttons -> SC actions -> toggles.
import { applyActions, createActionMatcher, describeChanges } from "../inputActions";
import { inputsBlockedBySeat } from "../telemetryShip";

// Physical input -> SC actions; rebuilt whenever new bindings arrive
let matchActions = createActionMatcher({});

export const inputSlice = (set, get) => ({
  // ---- Physical input (see src/inputActions.js) ----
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
});
