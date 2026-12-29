// Pure: further fields of a widget (configOptions.js) <-> what the form shows.
import { bindingKey } from "./telemetryList.js";

// Always visible in the form, the others are under "More options"
const MAIN = ["telemetry", "states", "value"];

const percentText = (ratio) => (ratio === null ? "" : String(Number((ratio * 100).toFixed(6))));
const listOf = (text) => text.split(",").map((s) => s.trim()).filter(Boolean);
const trimmedOrNull = (text) => text.trim() || null;

/** Number of a text; no number stays a text, the main process refuses it. */
function numberOf(text, toNumber = Number) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const number = Number(trimmed.replace(",", "."));
  return Number.isFinite(number) ? toNumber(number) : trimmed;
}
const ratioOf = (text) => numberOf(text, (n) => Number((n / 100).toFixed(8)));

function holdOf({ on, keys, holdMs, label }) {
  if (!on) return null;
  const hold = {};
  if (keys.length) hold.keys = keys;
  const ms = numberOf(holdMs);
  if (ms !== null) hold.holdMs = ms;
  if (label.trim()) hold.label = label.trim();
  return hold;
}

const flag = [(v) => Boolean(v), (v) => v];
const percent = [percentText, ratioOf];
const binding = [(v) => v, (v) => v];

// name -> [config value -> form value, form value -> config value]
const CONVERT = {
  hold: [
    (h) => ({ on: h !== null, keys: h?.keys ?? [], holdMs: h?.holdMs === undefined ? "" : String(h.holdMs), label: h?.label ?? "" }),
    holdOf,
  ],
  count: [(c) => (c === null ? [] : [c].flat()), (c) => (c.length > 1 ? c : c[0] ?? null)],
  telemetry: binding,
  requires: [(v) => v ?? "", (v) => v || null],
  initial: [(v, type) => (type === "cycle" ? v ?? 0 : Boolean(v)), (v) => v],
  segments: [
    (s) => ({ off: s?.[0] ?? "", on: s?.[1] ?? "" }),
    ({ off, on }) => (off.trim() || on.trim() ? [off.trim(), on.trim()] : null),
  ],
  readyWhen: binding,
  states: [(s) => (s ?? []).join(", "), listOf],
  action: [(v) => v ?? "", trimmedOrNull],
  global: flag,
  onFoot: flag,
  span: [(v) => v ?? 1, (v) => v],
  spaceBefore: flag,
  value: [(v) => v ?? "", trimmedOrNull],
  warn: percent,
  critical: percent,
};

const formValue = (widget, name, value = widget.options[name]) => CONVERT[name][0](value, widget.type);

/** Everything the form shows: the saved options with the draft on top. */
export function optionValues(widget, draft) {
  const names = Object.keys(widget.options);
  return Object.fromEntries(names.map((name) => [name, draft?.[name] ?? null]).map(([name, typed]) =>
    // null is a real value for bindings: "none"
    [name, typed === null && !(draft && Object.hasOwn(draft, name)) ? formValue(widget, name) : typed]));
}

/** Text to compare config values by, however they are written. */
const comparable = (name, value) =>
  (CONVERT[name] === binding ? bindingKey(value) : JSON.stringify(value));

function isChanged(widget, name, typed) {
  // through the form and back, so that "no field" and its default are the same
  const saved = CONVERT[name][1](formValue(widget, name));
  return comparable(name, CONVERT[name][1](typed)) !== comparable(name, saved);
}

/** Operation that saves the changed options, null = nothing changed. */
export function optionsOp(widget, draft) {
  const options = {};
  for (const name of Object.keys(widget.options)) {
    if (!draft || !Object.hasOwn(draft, name) || !isChanged(widget, name, draft[name])) continue;
    options[name] = CONVERT[name][1](draft[name]);
  }
  return Object.keys(options).length ? { op: "setOptions", id: widget.id, options } : null;
}

/** How many options under "More options" are set. */
export const moreCount = (widget) =>
  Object.keys(widget.options).filter((name) => !MAIN.includes(name) &&
    JSON.stringify(formValue(widget, name)) !== JSON.stringify(formValue(widget, name, null))).length;

// ---- "requires" ----

const togglesOf = (view) => view.flatMap((page) => page.panels).flatMap((panel) =>
  panel.widgets.filter((w) => w.type === "toggle").map((toggle) => ({ toggle, panel })));

/** Toggles this one can depend on: [id, text][]. */
export const masterOptions = (view, widget) =>
  togglesOf(view)
    .filter(({ toggle }) => toggle.id !== widget.id && toggle.options.requires === null)
    .map(({ toggle, panel }) => [toggle.id, `${toggle.label ?? toggle.id} (${panel.title ?? panel.id})`]);

export const hasDependents = (view, id) => togglesOf(view).some(({ toggle }) => toggle.options.requires === id);
