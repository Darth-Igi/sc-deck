// Further fields of a widget in the deck editor (docs/adr/0025): long press,
// live values, dependencies, width ... Pure, used by configEdit.js. Like there,
// a function that changes something gets a copy and returns an error text or null.
"use strict";

const { MAX_CYCLE_STATES, isActionName, isTelemetryPath, isWindowsKey } = require("./configValidation");
const { DEFAULT_COLUMNS, allWidgets, isPlainObject, textProblem } = require("./configLayout");
const { MAX_HOLD_MS, SCANCODES } = require("./scancodeSender");

const MAX_KEYS = 4;
const MAX_ACTION_NAME = 100;
const MAX_SHORT_TEXT = 20;
const MAX_PATH = 200;
const MIN_HOLD_MS = 100;
const MAX_SPAN = 6;
const MAX_COUNTS = 4;
const MAX_ON_VALUES = 20;

const OPTIONS = {
  button: ["hold", "count", "action", "onFoot", "span", "spaceBefore"],
  toggle: [
    "telemetry", "requires", "initial", "segments", "readyWhen", "action", "global", "onFoot", "span", "spaceBefore",
  ],
  cycle: ["states", "initial", "action", "global", "onFoot", "spaceBefore"],
  boost: ["onFoot", "spaceBefore"],
  gauge: ["value", "warn", "critical", "span", "spaceBefore"],
  shield: ["span", "spaceBefore"],
  quantum: ["onFoot", "span", "spaceBefore"],
};
// An indicator sends nothing, so nothing about sending applies to it
const NOT_ON_INDICATORS = ["action", "global", "onFoot"];

const isIndicator = (w) =>
  w.type === "toggle" && w.telemetry !== undefined && w.keys === undefined && w.actionOnly !== true;

/** Names of the further fields this widget may have in this panel. */
function optionFields(widget, panel) {
  if (!isPlainObject(widget) || typeof widget.type !== "string" || !Object.hasOwn(OPTIONS, widget.type)) return [];
  return OPTIONS[widget.type].filter((name) =>
    !(name === "span" && panel?.rows !== undefined) && !(isIndicator(widget) && NOT_ON_INDICATORS.includes(name)));
}

// ---- Checks ----

function keysProblem(keys) {
  if (!Array.isArray(keys) || keys.length === 0) return "At least one key is needed.";
  if (keys.length > MAX_KEYS) return `At most ${MAX_KEYS} keys at once.`;
  const unknown = keys.find((k) => typeof k !== "string" || !Object.hasOwn(SCANCODES, k));
  if (unknown !== undefined) return `Unknown key ${JSON.stringify(unknown)}.`;
  if (keys.some(isWindowsKey)) return "Windows keys are not allowed.";
  if (new Set(keys).size !== keys.length) return "Every key may only be used once.";
  return null;
}

const isTriggerName = (v) => isActionName(v) && v.length <= MAX_ACTION_NAME;
const isPath = (v) => isTelemetryPath(v) && v.length <= MAX_PATH;
const isRatio = (v) => typeof v === "number" && v >= 0 && v <= 1;
const isOnValue = (v) => ["string", "boolean"].includes(typeof v) || Number.isFinite(v);

/** Error text for a list of short texts that all have to differ. */
function textsProblem(texts, name) {
  for (const text of texts) {
    const problem = textProblem(text, MAX_SHORT_TEXT, name);
    if (problem) return problem;
  }
  const different = new Set(texts.map((text) => text.trim())).size === texts.length;
  return different ? null : `Every ${name} may only be used once.`;
}

// ---- Setters ----
// (widget, value, panel) -> error text or null; the value is never null.
// References to other fields are checked in relationProblem.

const setter = (name, isValid, problem) => (widget, value) => {
  if (!isValid(value)) return problem;
  widget[name] = structuredClone(value);
  return null;
};
const NOT_A_PATH = "must be a telemetry path like vehicle.state.health.";

/** Yes or no, "no" is the default and needs no field. */
const setFlag = (name) => (widget, value) => {
  if (typeof value !== "boolean") return `"${name}" must be yes or no.`;
  if (value) widget[name] = true;
  else delete widget[name];
  return null;
};

function setHold(widget, hold) {
  if (!isPlainObject(hold) || Object.keys(hold).some((k) => !["keys", "holdMs", "label"].includes(k))) {
    return "Invalid fields for the long press.";
  }
  const next = {};
  if (hold.keys !== undefined) {
    const problem = keysProblem(hold.keys);
    if (problem) return `Long press: ${problem}`;
    next.keys = [...hold.keys];
  }
  if (hold.holdMs !== undefined) {
    if (!Number.isInteger(hold.holdMs) || hold.holdMs < MIN_HOLD_MS || hold.holdMs > MAX_HOLD_MS) {
      return `The duration must be a whole number from ${MIN_HOLD_MS} to ${MAX_HOLD_MS} ms.`;
    }
    next.holdMs = hold.holdMs;
  }
  if (hold.label !== undefined) {
    const problem = textProblem(hold.label, MAX_SHORT_TEXT, "long press text");
    if (problem) return problem;
    next.label = hold.label.trim();
  }
  widget.hold = next;
  return null;
}

function isCount(count) {
  if (!Array.isArray(count)) return isPath(count);
  return count.length >= 1 && count.length <= MAX_COUNTS && count.every(isPath) && new Set(count).size === count.length;
}

function isBinding(binding) {
  if (!isPlainObject(binding)) return isPath(binding);
  const on = Array.isArray(binding.on) ? binding.on : [binding.on];
  return Object.keys(binding).length === 2 && isPath(binding.path) &&
    on.length >= 1 && on.length <= MAX_ON_VALUES && on.every(isOnValue);
}

function setSegments(widget, segments) {
  if (!Array.isArray(segments) || segments.length !== 2) return "Both halves need a text.";
  const problem = textsProblem(segments, "text of a half");
  if (!problem) widget.segments = segments.map((text) => text.trim());
  return problem;
}

function setStates(widget, states) {
  if (!Array.isArray(states) || states.length < 2 || states.length > MAX_CYCLE_STATES) {
    return `A cycle needs 2 to ${MAX_CYCLE_STATES} states.`;
  }
  const problem = textsProblem(states, "state");
  if (!problem) widget.states = states.map((text) => text.trim());
  return problem;
}

function setInitial(widget, initial) {
  if (widget.type === "toggle") return setFlag("initial")(widget, initial);
  if (!Number.isInteger(initial) || initial < 0 || initial >= widget.states.length) return "This first state does not exist.";
  if (initial) widget.initial = initial;
  else delete widget.initial;
  return null;
}

function setSpan(widget, span, panel) {
  const max = Math.min(MAX_SPAN, panel.columns ?? DEFAULT_COLUMNS);
  if (!Number.isInteger(span) || span < 1 || span > max) return `The width must be 1 to ${max} columns.`;
  if (span > 1) widget.span = span;
  else delete widget.span;
  return null;
}

const SETTERS = {
  hold: setHold,
  count: setter("count", isCount, `The counter ${NOT_A_PATH}`),
  telemetry: setter("telemetry", isBinding, `The live state ${NOT_A_PATH}`),
  requires: setter("requires", (v) => typeof v === "string", "Choose another toggle."),
  segments: setSegments,
  readyWhen: setter("readyWhen", isPath, `"Pulses until" ${NOT_A_PATH}`),
  states: setStates,
  initial: setInitial, // after the states
  action: setter("action", isTriggerName, "The linked action must be a name like v_lights_on."),
  global: setFlag("global"),
  onFoot: setFlag("onFoot"),
  span: setSpan,
  spaceBefore: setFlag("spaceBefore"),
  value: setter("value", isPath, `The value ${NOT_A_PATH}`),
  warn: setter("warn", isRatio, "The warning level must be 0 to 100 %."),
  critical: setter("critical", isRatio, "The critical level must be 0 to 100 %."),
};

/** Error text if the changed fields do not fit the rest, null if fine. */
function relationProblem(config, widget, changed) {
  const isSet = (name) => changed.includes(name) && widget[name] !== undefined;
  if (isSet("hold") && !widget.keys) return "A long press needs keys on the button.";
  if (isSet("readyWhen") && !widget.segments) return "Only a toggle with two halves can pulse.";
  if (isSet("requires")) {
    const toggles = allWidgets(config).filter((w) => w.type === "toggle");
    const master = toggles.find((w) => w.id === widget.requires);
    if (!master || master === widget) return "Choose another toggle.";
    if (master.requires !== undefined) return "The other toggle depends on a toggle itself.";
    if (toggles.some((w) => w.requires === widget.id)) return "Other toggles depend on this one, so it cannot depend on another.";
  }
  if ((changed.includes("warn") || changed.includes("critical")) && (widget.critical ?? 0.1) > (widget.warn ?? 0.2)) {
    return "The critical level must not be above the warning level (without a value: 10 % and 20 %).";
  }
  return null;
}

function setOptions(config, { widget, panel }, { options }) {
  if (!isPlainObject(options) || !Object.keys(options).length) return "Nothing to change.";
  const changed = Object.keys(options);
  const allowed = optionFields(widget, panel);
  if (!changed.every((name) => allowed.includes(name))) return "This widget does not have this setting.";
  const required = ["states", "value", ...(isIndicator(widget) ? ["telemetry"] : [])];
  // in a fixed order: "initial" needs the new states
  for (const name of Object.keys(SETTERS).filter((n) => changed.includes(n))) {
    if (options[name] !== null) {
      const problem = SETTERS[name](widget, options[name], panel);
      if (problem) return problem;
    } else {
      if (required.includes(name)) return "This widget does not work without this setting.";
      delete widget[name];
      if (name === "segments") delete widget.readyWhen;
    }
  }
  if (widget.type === "cycle" && widget.initial >= widget.states.length) delete widget.initial;
  return relationProblem(config, widget, changed);
}

/** The widget only runs its game action from now on. */
function removeKeys(_config, { widget }) {
  if (!["button", "toggle"].includes(widget.type) || !widget.trigger || !widget.keys) {
    return "Only a widget with a game action can go without keys.";
  }
  delete widget.keys;
  delete widget.hold;
  widget.actionOnly = true;
  return null;
}

module.exports = { SETTERS, isIndicator, isTriggerName, keysProblem, optionFields, removeKeys, setOptions };
