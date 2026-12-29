// Pure: unsaved input of the editor. A draft only holds the fields the player
// touched ({ label?, accent?, send?, options? }), the others follow the saved widget.

import { optionsOp } from "./options.js";

const sendOf = ({ trigger, fields }) => {
  const perState = typeof trigger === "object" && trigger !== null;
  return {
    mode: fields.includes("trigger") && (trigger || !fields.includes("keys")) ? "action" : "keys",
    perState,
    trigger: perState ? "" : trigger ?? "",
    on: perState ? trigger.on : "",
    off: perState ? trigger.off : "",
  };
};

/** Everything the form shows: the saved widget with the draft on top. */
export const formValues = (widget, draft) => ({
  label: widget.label ?? "",
  accent: widget.accent,
  send: { ...sendOf(widget), keys: widget.keys ?? [] },
  ...draft,
});

/** What the main process gets for the send setting (configEdit.js: setSend). */
export function sendValue({ mode, keys, perState, trigger, on, off }) {
  if (mode === "keys") return { keys };
  return { trigger: perState ? { on: on.trim(), off: off.trim() } : trigger.trim() };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** True if the draft sends something else than the saved widget. */
export const sendChanged = (widget, draft) =>
  Boolean(draft?.send) && !same(sendValue(draft.send), sendValue(formValues(widget).send));

/** Operations that save the draft, empty = nothing changed. */
export function opsFor(widget, draft) {
  if (!draft) return [];
  const { id } = widget;
  const saved = formValues(widget);
  const ops = [];
  if (draft.label !== undefined && draft.label.trim() !== saved.label) ops.push({ op: "setLabel", id, label: draft.label });
  if (draft.accent !== undefined && draft.accent !== saved.accent) ops.push({ op: "setAccent", id, accent: draft.accent });
  if (sendChanged(widget, draft)) ops.push({ op: "setSend", id, send: sendValue(draft.send) });
  // after the send setting: a long press needs keys
  const options = optionsOp(widget, draft.options);
  return options ? [...ops, options] : ops;
}

// ---- Panels and pages ----

export const panelValues = (panel, draft) => ({
  title: panel.title ?? "",
  weight: panel.weight === null ? "" : String(panel.weight),
  ...draft,
});

export const pageValues = (page, draft) => ({ title: page.title ?? "", ...draft });

/** Empty = null (automatic). No number: the text itself, so that the main
 * process refuses it (NaN could turn into null on the way). */
function weightOf(text) {
  if (!text) return null;
  const number = Number(text.replace(",", "."));
  return Number.isFinite(number) ? number : text;
}

export function panelOps(panel, draft) {
  const { title, weight } = panelValues(panel, draft);
  const values = {};
  const newTitle = title.trim() || null;
  const newWeight = weightOf(weight.trim());
  if (newTitle !== panel.title) values.title = newTitle;
  if (newWeight !== panel.weight) values.weight = newWeight;
  return Object.keys(values).length ? [{ op: "setPanel", id: panel.id, values }] : [];
}

export function pageOps(page, draft) {
  const { title } = pageValues(page, draft);
  return title.trim() === (page.title ?? "") ? [] : [{ op: "setPageTitle", id: page.id, title }];
}
