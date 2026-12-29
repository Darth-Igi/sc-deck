// Changes of the deck editor to a parsed config.json (docs/adr/0025).
// Pure, unit-tested. The editor window sends single operations, never a whole
// config: sections like "gamelog" or "telemetry" stay out of its reach.
// Moving, adding and deleting: configLayout.js, further fields: configOptions.js.
"use strict";

const layout = require("./configLayout");
const {
  SETTERS, isIndicator, isTriggerName, keysProblem, optionFields, removeKeys, setOptions,
} = require("./configOptions");

const { deletionImpact, hasExactly, isPlainObject, pageImpact, panelImpact, textProblem } = layout;

const ACCENT_ROLES = ["line", "active", "warn", "danger"];
const MAX_LABEL = 40;

const FIELDS = {
  button: ["label", "accent", "keys", "trigger"],
  toggle: ["label", "accent", "keys", "trigger", "triggerPerState"],
  cycle: ["label", "accent", "keys", "trigger"],
  boost: ["label", "accent", "keys"],
  gauge: ["label", "accent"],
  shield: ["label", "accent"],
  quantum: ["label", "trigger"],
};

/** What the editor may change on a widget. */
function editableFields(widget) {
  if (!isPlainObject(widget) || !Object.hasOwn(FIELDS, widget.type)) return [];
  return isIndicator(widget) ? ["label", "accent"] : [...FIELDS[widget.type]];
}

// ---- Operations ----
// Each one changes the config (already a copy) and returns an error text or null,
// the ones of configLayout.js an error text or the ids they created.

function setLabel(config, { widget }, { label }) {
  const problem = textProblem(label, MAX_LABEL, "label");
  if (!problem) widget.label = label.trim();
  return problem;
}

function setAccent(config, { widget }, { accent }) {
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

function setSend(config, { widget }, { send }) {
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

// ---- New widgets ----

// Options a new widget cannot do without
const REQUIRED_OPTION = { cycle: "states", gauge: "value" };

function newWidget(config, spec) {
  if (!isPlainObject(spec) || typeof spec.type !== "string" || !Object.hasOwn(FIELDS, spec.type)) return "Unknown type of widget.";
  const { type } = spec;
  // a toggle without "send" only displays the live state
  const isLive = type === "toggle" && Object.hasOwn(spec, "options");
  const sends = isLive
    ? Object.hasOwn(spec, "send")
    : FIELDS[type].includes("keys") || FIELDS[type].includes("trigger");
  const option = isLive ? "telemetry" : Object.hasOwn(REQUIRED_OPTION, type) ? REQUIRED_OPTION[type] : null;
  if (!hasExactly(spec, ["type", "label", ...(sends ? ["send"] : []), ...(option ? ["options"] : [])])) {
    return `Invalid fields for a new ${type}.`;
  }
  const widget = { type, id: layout.freeId(layout.allWidgets(config), type) };
  let problem = setLabel(config, { widget }, spec);
  if (!problem && sends) problem = setSend(config, { widget }, spec);
  if (!problem && type === "cycle" && !widget.keys) problem = "A cycle needs keys.";
  if (!problem && option) {
    problem = hasExactly(spec.options, [option])
      ? SETTERS[option](widget, spec.options[option])
      : `A new ${type} needs ${option}.`;
  }
  return problem ?? widget;
}

function addWidget(config, _found, { to, widget: spec }) {
  const widget = newWidget(config, spec);
  if (typeof widget === "string") return widget;
  const result = layout.placeWidget(config, widget, to);
  return typeof result === "string" ? result : { ...result, widget: widget.id };
}

// target: what "id" names (none: a new thing); fields: next to "op" and "id"; needs: editable field
const WIDGET = { locate: layout.locateWidget, unknown: "This widget does not exist (any more)." };
const PANEL = { locate: layout.locatePanel, unknown: "This panel does not exist (any more)." };
const PAGE = { locate: layout.locatePage, unknown: "This page does not exist (any more)." };
const OPS = {
  setLabel: { target: WIDGET, fields: ["label"], needs: "label", run: setLabel },
  setAccent: { target: WIDGET, fields: ["accent"], needs: "accent", run: setAccent },
  setSend: { target: WIDGET, fields: ["send"], run: setSend },
  setOptions: { target: WIDGET, fields: ["options"], run: setOptions },
  removeKeys: { target: WIDGET, fields: [], run: removeKeys },
  addWidget: { fields: ["to", "widget"], run: addWidget },
  moveWidget: { target: WIDGET, fields: ["to"], run: layout.moveWidget },
  deleteWidget: { target: WIDGET, fields: [], run: layout.deleteWidget },
  setPanel: { target: PANEL, fields: ["values"], run: layout.setPanel },
  movePanel: { target: PANEL, fields: ["to"], run: layout.movePanel },
  deletePanel: { target: PANEL, fields: [], run: layout.deletePanel },
  setPageTitle: { target: PAGE, fields: ["title"], run: layout.setPageTitle },
  movePage: { target: PAGE, fields: ["index"], run: layout.movePage },
  deletePage: { target: PAGE, fields: [], run: layout.deletePage },
};

function runOp(config, op) {
  if (!isPlainObject(op) || typeof op.op !== "string" || !Object.hasOwn(OPS, op.op)) return "Unknown change.";
  const { target, fields, needs, run } = OPS[op.op];
  if (!hasExactly(op, ["op", ...(target ? ["id"] : []), ...fields])) return `Invalid fields in "${op.op}".`;
  if (!target) return run(config, null, op);
  const found = typeof op.id === "string" ? target.locate(config, op.id) : null;
  if (!found) return target.unknown;
  if (needs && !editableFields(found.widget).includes(needs)) return `This widget has no editable ${needs}.`;
  return run(config, found, op);
}

/**
 * Applies the operations in order, all or none. The input is not modified.
 * @param {object} config  valid config
 * @param {object[]} ops   { op, id, ... } as listed in OPS:
 *   setLabel { label }, setAccent { accent }, setSend { send: { keys } | { trigger } },
 *   setOptions { options: { [name]: value | null } } (names: optionFields), removeKeys,
 *   setPanel { values }, setPageTitle { title }, movePage { index },
 *   moveWidget { to: { panel, index } | { page, column, newPanel } | { newPage, index, newPanel } },
 *   addWidget { to, widget: { type, label, send?, options? } } (no id, "to" like moveWidget),
 *   movePanel { to: { page, column, row } | { newPage, index } }, deleteWidget, deletePanel, deletePage
 * @returns {{ ok: true, config: object, created?: { widget?: string, panel?: string, page?: string } } | { ok: false, errors: string[] }}
 */
function applyEdits(config, ops) {
  if (!Array.isArray(ops) || ops.length === 0) return { ok: false, errors: ["Nothing to change."] };
  const next = layout.makeIdsUnique(structuredClone(config));
  const created = {};
  for (const op of ops) {
    const result = runOp(next, op);
    if (typeof result === "string") return { ok: false, errors: [result] };
    Object.assign(created, result);
  }
  return { ok: true, config: next, ...(Object.keys(created).length ? { created } : {}) };
}

/** What the editor window gets to see: pages, panels and widgets, no settings. */
function editorView(original) {
  const config = layout.makeIdsUnique(structuredClone(original));
  return structuredClone(config.pages.map((page) => ({
    id: page.id,
    title: page.title ?? null,
    impact: pageImpact(config, page.id),
    panels: page.panels.map((panel) => ({
      id: panel.id,
      title: panel.title ?? null,
      columns: panel.rows === undefined ? panel.columns ?? layout.DEFAULT_COLUMNS : null,
      rows: panel.rows ?? null,
      weight: panel.weight ?? null,
      stack: panel.stack === true,
      impact: panelImpact(config, panel.id),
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
        options: Object.fromEntries(optionFields(w, panel).map((name) => [name, w[name] ?? null])),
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

module.exports = {
  ACCENT_ROLES, applyEdits, deletionImpact, editableFields, editorView, optionFields, pageImpact, panelImpact, stringifyLike,
};
