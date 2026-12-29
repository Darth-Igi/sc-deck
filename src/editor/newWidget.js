// Pure: the form for a new widget. Its draft holds what the player touched.
import { sendValue } from "./draft.js";
import { NEW_TITLES, placeOf } from "./structure.js";

export const WIDGET_TYPES = [
  ["button", "Button"],
  ["toggle", "Toggle"],
  ["cycle", "Cycle"],
  ["boost", "Boost"],
  ["gauge", "Gauge"],
  ["shield", "Shields"],
  ["quantum", "Quantum drive"],
];

// Like FIELDS in configEdit.js; a cycle always needs keys
const SEND_FIELDS = {
  button: ["keys", "trigger"],
  toggle: ["keys", "trigger", "triggerPerState"],
  cycle: ["keys"],
  boost: ["keys"],
  quantum: ["trigger"],
};
export const fieldsOf = (type) => SEND_FIELDS[type] ?? [];

/** Ratios (0-1) of the game telemetry that make sense as a bar. */
export const GAUGE_VALUES = [
  ["vehicle.state.health", "Hull"],
  ["vehicle.state.flight.instruments.hydrogen_fuel", "Hydrogen fuel"],
  ["vehicle.state.flight.instruments.quantum_fuel", "Quantum fuel"],
  ["vehicle.state.shields.level", "Shields"],
];

const NO_SEND = { mode: "keys", keys: [], perState: false, trigger: "", on: "", off: "" };

/** Everything the form shows. The send setting always fits the type. */
export function newWidgetValues(draft) {
  const values = { type: "button", label: "", place: "", ...NEW_TITLES, states: "", value: GAUGE_VALUES[0][0], telemetry: null, ...draft };
  const send = { ...NO_SEND, ...draft?.send };
  const fields = fieldsOf(values.type);
  if (!fields.includes("trigger")) send.mode = "keys";
  else if (!fields.includes("keys")) send.mode = "action";
  else if (send.mode === "none" && values.type !== "toggle") send.mode = "keys";
  if (!fields.includes("triggerPerState")) send.perState = false;
  return { ...values, send };
}

/** Operation that creates it (configEdit.js: addWidget), null = place is gone. */
export function newWidgetOp(view, draft) {
  const { type, label, place, send, states, value, telemetry, ...titles } = newWidgetValues(draft);
  const to = placeOf(view, place, titles);
  if (!to) return null;
  const widget = { type, label };
  if (fieldsOf(type).length && send.mode !== "none") widget.send = sendValue(send);
  if (type === "toggle" && (telemetry || send.mode === "none")) widget.options = { telemetry };
  if (type === "cycle") widget.options = { states: states.split(",").map((s) => s.trim()).filter(Boolean) };
  if (type === "gauge") widget.options = { value };
  return { op: "addWidget", to, widget };
}
