// Changes of the deck editor to a parsed config.json (docs/adr/0025).
// Pure, unit-tested. The editor window sends single operations, never a whole
// config: everything that is no widget stays out of its reach.
"use strict";

const { isActionName, isWindowsKey } = require("./configValidation");
const { SCANCODES } = require("./scancodeSender");

const ACCENT_ROLES = ["line", "active", "warn", "danger"];
const MAX_LABEL = 40;
const MAX_KEYS = 4;
const MAX_ACTION_NAME = 100;
// control characters, line separators and marks that reverse the text direction
const UNPRINTABLE = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

const FIELDS = {
  button: ["label", "accent", "keys", "trigger"],
  toggle: ["label", "accent", "keys", "trigger", "triggerPerState"],
  cycle: ["label", "accent", "keys", "trigger"],
  boost: ["label", "accent", "keys"],
  gauge: ["label", "accent"],
  shield: ["label", "accent"],
  quantum: ["label", "trigger"],
};

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** True if obj has exactly these keys. */
const hasExactly = (obj, keys) =>
  isPlainObject(obj) && Object.keys(obj).length === keys.length && keys.every((k) => Object.hasOwn(obj, k));

const isIndicator = (w) =>
  w.type === "toggle" && w.telemetry !== undefined && w.keys === undefined && w.actionOnly !== true;

/** What the editor may change on a widget. */
function editableFields(widget) {
  if (!isPlainObject(widget) || !Object.hasOwn(FIELDS, widget.type)) return [];
  return isIndicator(widget) ? ["label", "accent"] : [...FIELDS[widget.type]];
}

const allWidgets = (config) => config.pages.flatMap((page) => page.panels.flatMap((panel) => panel.widgets));

function locate(config, id) {
  for (const page of config.pages) {
    for (const panel of page.panels) {
      const index = panel.widgets.findIndex((w) => w.id === id);
      if (index >= 0) return { page, panel, index, widget: panel.widgets[index] };
    }
  }
  return null;
}

/** What else changes when this widget is deleted, null = unknown id. */
function deletionImpact(config, id) {
  const found = locate(config, id);
  if (!found) return null;
  const { page, panel, index } = found;
  const removesPanel = panel.widgets.length === 1;
  const removesPage = removesPanel && page.panels.length === 1;
  return {
    requires: allWidgets(config).filter((w) => w.requires === id && w.id !== id).map((w) => w.id),
    // "once" is a flag of the entry, not a toggle id
    effects: id === "once" ? [] : Object.entries(config.effects ?? {})
      .filter(([, sets]) => Object.hasOwn(sets, id))
      .map(([action]) => action),
    removesPanel,
    removesPage,
    autoPage: removesPage
      ? Object.entries(config.autoPage ?? {}).filter(([, pageId]) => pageId === page.id).map(([mode]) => mode)
      : [],
    shiftsRows: panel.rows !== undefined && index < panel.widgets.length - 1,
    allowed: !(removesPage && config.pages.length === 1),
  };
}

// ---- Operations ----
// Each one changes the config (already a copy) and returns an error text or null.

function setLabel(config, widget, { label }) {
  if (typeof label !== "string") return "The label must be a text.";
  const text = label.trim();
  if (!text) return "The label must not be empty.";
  if (text.length > MAX_LABEL) return `The label must not be longer than ${MAX_LABEL} characters.`;
  if (UNPRINTABLE.test(text)) return "The label must not contain control characters.";
  widget.label = text;
  return null;
}

function setAccent(config, widget, { accent }) {
  if (accent === null) {
    delete widget.accent;
    return null;
  }
  if (typeof accent !== "string" || !(ACCENT_ROLES.includes(accent) || /^#[0-9a-f]{6}$/i.test(accent))) {
    return `The color must be ${ACCENT_ROLES.join(", ")} or look like #ff4d4d.`;
  }
  widget.accent = accent;
  return null;
}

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

function setSend(config, widget, { send }) {
  const fields = editableFields(widget);
  if (hasExactly(send, ["keys"])) {
    if (!fields.includes("keys")) return "This widget cannot send keys.";
    const problem = keysProblem(send.keys);
    if (problem) return problem;
    widget.keys = [...send.keys];
    delete widget.trigger;
    delete widget.actionOnly;
    return null;
  }
  if (!hasExactly(send, ["trigger"])) return "Choose either keys or a game action.";
  if (!fields.includes("trigger")) return "This widget cannot run a game action.";
  const { trigger } = send;
  if (isPlainObject(trigger)) {
    if (!fields.includes("triggerPerState")) return "Only toggles can have one game action per state.";
    if (!hasExactly(trigger, ["on", "off"]) || !isTriggerName(trigger.on) || !isTriggerName(trigger.off)) {
      return "Both states need the name of a game action.";
    }
    widget.trigger = { on: trigger.on, off: trigger.off };
  } else {
    if (!isTriggerName(trigger)) return "The game action must be a name like v_lights_on.";
    widget.trigger = trigger;
  }
  // The keys stay: "hold" uses them, and switching back is easier
  if (widget.keys === undefined && widget.type !== "quantum") widget.actionOnly = true;
  return null;
}

function deleteWidget(config, widget, { id }) {
  const impact = deletionImpact(config, id);
  if (!impact.allowed) return "The last widget of the deck cannot be deleted.";
  const { page, panel, index } = locate(config, id);

  for (const w of allWidgets(config)) if (w.requires === id) delete w.requires;
  for (const action of impact.effects) {
    const sets = config.effects[action];
    delete sets[id];
    if (Object.keys(sets).every((k) => k === "once")) delete config.effects[action];
  }
  panel.widgets.splice(index, 1);

  if (impact.removesPanel) {
    const at = page.panels.indexOf(panel);
    const next = page.panels[at + 1];
    // The next panel takes over the column instead of sliding under another one
    if (panel.stack !== true && next?.stack === true) delete next.stack;
    page.panels.splice(at, 1);
  }
  if (impact.removesPage) {
    for (const mode of impact.autoPage) delete config.autoPage[mode];
    config.pages.splice(config.pages.indexOf(page), 1);
  }
  return null;
}

// op -> its fields next to "op" and "id", the editable field it needs, function
const OPS = {
  setLabel: { fields: ["label"], needs: "label", run: setLabel },
  setAccent: { fields: ["accent"], needs: "accent", run: setAccent },
  setSend: { fields: ["send"], needs: null, run: setSend },
  deleteWidget: { fields: [], needs: null, run: deleteWidget },
};

function runOp(config, op) {
  if (!isPlainObject(op) || typeof op.op !== "string" || !Object.hasOwn(OPS, op.op)) return "Unknown change.";
  const { fields, needs, run } = OPS[op.op];
  if (!hasExactly(op, ["op", "id", ...fields])) return `Invalid fields in "${op.op}".`;
  const found = typeof op.id === "string" ? locate(config, op.id) : null;
  if (!found) return "This widget does not exist (any more).";
  if (needs && !editableFields(found.widget).includes(needs)) return `This widget has no editable ${needs}.`;
  return run(config, found.widget, op);
}

/**
 * Applies the operations in order, all or none. The input is not modified.
 * @param {object} config  valid config
 * @param {object[]} ops   { op: "setLabel", id, label } | { op: "setAccent", id, accent }
 *   | { op: "setSend", id, send: { keys } | { trigger } } | { op: "deleteWidget", id }
 * @returns {{ ok: true, config: object } | { ok: false, errors: string[] }}
 */
function applyEdits(config, ops) {
  if (!Array.isArray(ops) || ops.length === 0) return { ok: false, errors: ["Nothing to change."] };
  const next = structuredClone(config);
  for (const op of ops) {
    const problem = runOp(next, op);
    if (problem) return { ok: false, errors: [problem] };
  }
  return { ok: true, config: next };
}

/** What the editor window gets to see: pages, panels and widgets, no settings. */
function editorView(config) {
  return structuredClone(config.pages.map((page) => ({
    id: page.id,
    title: page.title ?? null,
    panels: page.panels.map((panel) => ({
      id: panel.id,
      title: panel.title ?? null,
      widgets: panel.widgets.map((w) => ({
        id: w.id,
        type: w.type,
        label: w.label ?? null,
        accent: w.accent ?? null,
        keys: w.keys ?? null,
        trigger: w.trigger ?? null,
        hasHold: w.hold !== undefined,
        hasTelemetry: w.telemetry !== undefined,
        hasAction: w.action !== undefined,
        fields: editableFields(w),
        impact: deletionImpact(config, w.id),
      })),
    })),
  })));
}

/** JSON text with the indentation and line ends of the original file. */
function stringifyLike(config, originalText) {
  const indent = /\n([ \t]+)\S/.exec(originalText)?.[1] ?? "  ";
  const eol = originalText.includes("\r\n") ? "\r\n" : "\n";
  const text = JSON.stringify(config, null, indent) + (/\n$/.test(originalText) ? "\n" : "");
  return eol === "\n" ? text : text.replace(/\n/g, eol);
}

module.exports = { ACCENT_ROLES, applyEdits, deletionImpact, editableFields, editorView, stringifyLike };
