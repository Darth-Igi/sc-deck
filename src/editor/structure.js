// Pure: clicks in the editor -> layout operations (configLayout.js). `view` is
// what the main process sent (configEdit.js: editorView). null = not possible.
import { pageColumns } from "../deckPages.js";

export function findWidget(view, id) {
  for (const panel of view.flatMap((page) => page.panels)) {
    const index = panel.widgets.findIndex((w) => w.id === id);
    if (index >= 0) return { panel, index };
  }
  return null;
}

/** Page, column and row of a panel; `alone` = nothing else in its column. */
export function findPanel(view, id) {
  for (const page of view) {
    const columns = pageColumns(page.panels);
    const column = columns.findIndex((panels) => panels.some((p) => p.id === id));
    if (column < 0) continue;
    const row = columns[column].findIndex((p) => p.id === id);
    return { page, columns, column, row, alone: columns[column].length === 1 };
  }
  return null;
}

/** One place up or down in the panel. */
export function widgetMoves(view, id) {
  const found = findWidget(view, id);
  if (!found) return { up: null, down: null };
  const { panel, index } = found;
  const to = (place) => ({ op: "moveWidget", id, to: { panel: panel.id, index: place } });
  return {
    up: index > 0 ? to(index - 1) : null,
    down: index < panel.widgets.length - 1 ? to(index + 1) : null,
  };
}

/** To the end of another panel. */
export function widgetToPanel(view, id, panelId) {
  const found = findWidget(view, id);
  const panel = view.flatMap((page) => page.panels).find((p) => p.id === panelId);
  if (!found || !panel || panel.id === found.panel.id) return null;
  return { op: "moveWidget", id, to: { panel: panelId, index: panel.widgets.length } };
}

// ---- Places: "panel:<id>", "new-panel:<page id>", "new-page" ----

const NEW_COLUMNS = 3; // a common start, the panel form changes it
const NEW_PAGE_TITLE = "NEW PAGE";
export const NEW_TITLES = { panelTitle: "NEW PANEL", pageTitle: NEW_PAGE_TITLE };
const nameOf = (item) => item.title ?? item.id;

/** Every place a widget can go to: [key, text][]. */
export function placeOptions(view, exceptPanelId) {
  return [
    ...view.flatMap((page) => [
      ...page.panels
        .filter((panel) => panel.id !== exceptPanelId)
        .map((panel) => [`panel:${panel.id}`, `${nameOf(page)} → ${nameOf(panel)}`]),
      [`new-panel:${page.id}`, `New panel on ${nameOf(page)}`],
    ]),
    ["new-page", "New panel on a new page"],
  ];
}

/** Target of moveWidget and addWidget, always at the end. null = place is gone. */
export function placeOf(view, key, { panelTitle, pageTitle } = NEW_TITLES) {
  const newPanel = { title: panelTitle, columns: NEW_COLUMNS };
  if (key === "new-page") return { newPage: { title: pageTitle }, index: view.length, newPanel };
  for (const page of view) {
    if (key === `new-panel:${page.id}`) return { page: page.id, column: pageColumns(page.panels).length, newPanel };
    const panel = page.panels.find((p) => key === `panel:${p.id}`);
    if (panel) return { panel: panel.id, index: panel.widgets.length };
  }
  return null;
}

export function widgetToPlace(view, id, key) {
  const found = findWidget(view, id);
  const to = placeOf(view, key);
  if (!found || !to || to.panel === found.panel.id) return null;
  return { op: "moveWidget", id, to };
}

export const panelToNewPage = (view, id) =>
  findPanel(view, id) && { op: "movePanel", id, to: { newPage: { title: NEW_PAGE_TITLE }, index: view.length } };

/** left/right: a column of its own; below: end of the column to the left. */
export function panelMoves(view, id) {
  const found = findPanel(view, id);
  if (!found) return { left: null, right: null, up: null, down: null, below: null };
  const { page, columns, column, row, alone } = found;
  const to = (c, r) => ({ op: "movePanel", id, to: { page: page.id, column: c, row: r } });
  // Places count without the panel: alone, its own column is gone then
  return {
    left: alone ? (column > 0 ? to(column - 1, null) : null) : to(column, null),
    right: alone ? (column < columns.length - 1 ? to(column + 1, null) : null) : to(column + 1, null),
    up: row > 0 ? to(column, row - 1) : null,
    down: row < columns[column].length - 1 ? to(column, row + 1) : null,
    below: row === 0 && column > 0 ? to(column - 1, columns[column - 1].length) : null,
  };
}

/** True if the panel stands below another one. */
export const isStacked = (view, id) => (findPanel(view, id)?.row ?? 0) > 0;

/** To the end of another page. */
export function panelToPage(view, id, pageId) {
  const found = findPanel(view, id);
  const page = view.find((p) => p.id === pageId);
  if (!found || !page || page.id === found.page.id) return null;
  return { op: "movePanel", id, to: { page: pageId, column: pageColumns(page.panels).length, row: null } };
}

export function pageMoves(view, id) {
  const index = view.findIndex((page) => page.id === id);
  if (index < 0) return { up: null, down: null };
  return {
    up: index > 0 ? { op: "movePage", id, index: index - 1 } : null,
    down: index < view.length - 1 ? { op: "movePage", id, index: index + 1 } : null,
  };
}
