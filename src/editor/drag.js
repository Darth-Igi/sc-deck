// Pure: dropping an entry of the list on another one -> layout operation
// (configLayout.js) and where the list shows the line.
import { findPanel, findWidget, panelToPage, widgetToPanel } from "./structure.js";

const markAt = ({ kind, id }, after) => ({ kind, id, where: after ? "after" : "before" });
const into = (op, { kind, id }) => op && { op, mark: { kind, id, where: "into" } };

function widgetOnWidget(view, item, target, after) {
  const from = findWidget(view, item.id);
  const at = findWidget(view, target.id);
  if (!from || !at) return null;
  const isSamePanel = from.panel.id === at.panel.id;
  // Places count without the widget itself
  const index = at.index + (after ? 1 : 0) - (isSamePanel && from.index < at.index ? 1 : 0);
  if (isSamePanel && index === from.index) return null;
  return { op: { op: "moveWidget", id: item.id, to: { panel: at.panel.id, index } }, mark: markAt(target, after) };
}

/** Within its column: another row. Otherwise a column of its own, stacking takes the panel form. */
function panelOnPanel(view, item, target, after) {
  const from = findPanel(view, item.id);
  const at = findPanel(view, target.id);
  if (!from || !at) return null;
  const isSamePage = from.page.id === at.page.id;
  const moveTo = (column, row) => ({ op: "movePanel", id: item.id, to: { page: at.page.id, column, row } });
  if (isSamePage && from.column === at.column) {
    const row = at.row + (after ? 1 : 0) - (from.row < at.row ? 1 : 0);
    return row === from.row ? null : { op: moveTo(at.column, row), mark: markAt(target, after) };
  }
  // Alone in its column, that column is gone when the places are counted
  const isGoneBefore = isSamePage && from.alone && from.column < at.column;
  const column = at.column + (after ? 1 : 0) - (isGoneBefore ? 1 : 0);
  if (isSamePage && from.alone && column === from.column) return null;
  const edge = at.columns[at.column].at(after ? -1 : 0);
  return { op: moveTo(column, null), mark: markAt({ kind: "panel", id: edge.id }, after) };
}

function pageOnPage(view, item, target, after) {
  const from = view.findIndex((page) => page.id === item.id);
  const at = view.findIndex((page) => page.id === target.id);
  if (from < 0 || at < 0) return null;
  const index = at + (after ? 1 : 0) - (from < at ? 1 : 0);
  return index === from ? null : { op: { op: "movePage", id: item.id, index }, mark: markAt(target, after) };
}

const DROPS = {
  "widget on widget": widgetOnWidget,
  "widget on panel": (view, item, target) => into(widgetToPanel(view, item.id, target.id), target),
  "panel on panel": panelOnPanel,
  "panel on page": (view, item, target) => into(panelToPage(view, item.id, target.id), target),
  "page on page": pageOnPage,
};

/**
 * @param {{ kind: "widget" | "panel" | "page", id: string }} item  what is dragged
 * @param {{ kind: string, id: string }} target  what it is held over
 * @param {boolean} after  held over the lower half
 * @returns {{ op: object, mark: { kind: string, id: string, where: "before" | "after" | "into" } } | null}
 *   null = nothing would change
 */
export function dropAt(view, item, target, after) {
  if (item.kind === target.kind && item.id === target.id) return null;
  return DROPS[`${item.kind} on ${target.kind}`]?.(view, item, target, after) ?? null;
}

// What an entry can be dropped on, the innermost one counts
export const TARGETS = { widget: ["widget", "panel-title"], panel: ["panel", "page-title"], page: ["page"] };
