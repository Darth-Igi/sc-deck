// Layout changes of the deck editor (docs/adr/0026): moving, adding and
// deleting widgets, panels and pages. Pure, used by configEdit.js. All
// functions that change something get a copy and may leave it half done when
// they return an error text: configEdit.js throws the copy away then.
"use strict";

const MAX_TITLE = 40;
const MAX_COLUMNS = 12;
const MAX_WEIGHT = 20;
const DEFAULT_COLUMNS = 3; // src/component/Panel.jsx
// control characters, line separators and marks that reverse the text direction
const UNPRINTABLE = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** True if obj has exactly these keys. */
const hasExactly = (obj, keys) =>
  isPlainObject(obj) && Object.keys(obj).length === keys.length && keys.every((k) => Object.hasOwn(obj, k));

const isWholeNumber = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/** Error text for a label or title, null if fine. Callers store it trimmed. */
function textProblem(value, max, name) {
  if (typeof value !== "string") return `The ${name} must be a text.`;
  const text = value.trim();
  if (!text) return `The ${name} must not be empty.`;
  if (text.length > max) return `The ${name} must not be longer than ${max} characters.`;
  if (UNPRINTABLE.test(text)) return `The ${name} must not contain control characters.`;
  return null;
}

// ---- Finding things ----

const allPanels = (config) => config.pages.flatMap((page) => page.panels);
const allWidgets = (config) => allPanels(config).flatMap((panel) => panel.widgets);

function locateWidget(config, id) {
  for (const page of config.pages) {
    for (const panel of page.panels) {
      const index = panel.widgets.findIndex((w) => w.id === id);
      if (index >= 0) return { page, panel, index, widget: panel.widgets[index] };
    }
  }
  return null;
}

function locatePanel(config, id) {
  for (const page of config.pages) {
    const panel = page.panels.find((p) => p.id === id);
    if (panel) return { page, panel };
  }
  return null;
}

const locatePage = (config, id) => {
  const page = config.pages.find((p) => p.id === id);
  return page ? { page } : null;
};

/** Panels of a page as columns: "stack" puts a panel below the previous one. */
function columnsOf(panels) {
  const columns = [];
  for (const panel of panels) {
    if (panel.stack === true && columns.length) columns.at(-1).push(panel);
    else columns.push([panel]);
  }
  return columns;
}

// ---- Ids ----

/**
 * Old configs may use a panel or page id twice. The first one keeps it, so
 * that "autoPage" means the same page as before. Changes the config.
 */
function makeIdsUnique(config) {
  for (const items of [config.pages, allPanels(config)]) {
    const taken = new Set(items.map((item) => item.id));
    const seen = new Set();
    for (const item of items) {
      if (seen.has(item.id)) {
        let n = 2;
        while (taken.has(`${item.id}-${n}`)) n += 1;
        item.id = `${item.id}-${n}`;
        taken.add(item.id);
      }
      seen.add(item.id);
    }
  }
  return config;
}

function freeId(items, prefix) {
  const taken = new Set(items.map((item) => item.id));
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

// ---- Consequences ----

/** Toggles outside of `widgets` that depend on them, actions that set them. */
function referencesTo(config, widgets) {
  const ids = new Set(widgets.map((w) => w.id));
  return {
    requires: allWidgets(config).filter((w) => ids.has(w.requires) && !ids.has(w.id)).map((w) => w.id),
    effects: Object.entries(config.effects ?? {})
      // "once" is a flag of the entry, not a toggle id
      .filter(([, sets]) => Object.keys(sets).some((id) => id !== "once" && ids.has(id)))
      .map(([action]) => action),
  };
}

const autoPageModes = (config, page) =>
  Object.entries(config.autoPage ?? {}).filter(([, id]) => id === page.id).map(([mode]) => mode);

/** What else changes when this widget is deleted, null = unknown id. */
function deletionImpact(config, id) {
  const found = locateWidget(config, id);
  if (!found) return null;
  const { page, panel, index, widget } = found;
  const removesPanel = panel.widgets.length === 1;
  const removesPage = removesPanel && page.panels.length === 1;
  return {
    ...referencesTo(config, [widget]),
    removesPanel,
    removesPage,
    autoPage: removesPage ? autoPageModes(config, page) : [],
    shiftsRows: panel.rows !== undefined && index < panel.widgets.length - 1,
    allowed: !(removesPage && config.pages.length === 1),
  };
}

/** The same for a whole panel. */
function panelImpact(config, id) {
  const found = locatePanel(config, id);
  if (!found) return null;
  const { page, panel } = found;
  const removesPage = page.panels.length === 1;
  return {
    widgets: panel.widgets.length,
    ...referencesTo(config, panel.widgets),
    removesPage,
    autoPage: removesPage ? autoPageModes(config, page) : [],
    allowed: !(removesPage && config.pages.length === 1),
  };
}

/** The same for a whole page. */
function pageImpact(config, id) {
  const found = locatePage(config, id);
  if (!found) return null;
  const { page } = found;
  const widgets = page.panels.flatMap((panel) => panel.widgets);
  return {
    panels: page.panels.length,
    widgets: widgets.length,
    ...referencesTo(config, widgets),
    autoPage: autoPageModes(config, page),
    allowed: config.pages.length > 1,
  };
}

// ---- Building blocks ----

/** Panels without widgets and pages without panels are no valid config. */
function removeEmpty(config) {
  for (const page of config.pages) {
    page.panels = page.panels.filter((panel, i, panels) => {
      if (panel.widgets.length) return true;
      const next = panels[i + 1];
      // The next panel takes over the column instead of sliding under another one
      if (panel.stack !== true && next?.stack === true) delete next.stack;
      return false;
    });
  }
  for (const page of config.pages.filter((p) => !p.panels.length)) {
    for (const mode of autoPageModes(config, page)) delete config.autoPage[mode];
  }
  config.pages = config.pages.filter((page) => page.panels.length);
}

function deleteWidgets(config, widgets) {
  const ids = new Set(widgets.map((w) => w.id));
  for (const action of referencesTo(config, widgets).effects) {
    const sets = config.effects[action];
    for (const id of ids) if (id !== "once") delete sets[id];
    if (Object.keys(sets).every((k) => k === "once")) delete config.effects[action];
  }
  for (const w of allWidgets(config)) if (ids.has(w.requires)) delete w.requires;
  for (const panel of allPanels(config)) panel.widgets = panel.widgets.filter((w) => !ids.has(w.id));
  removeEmpty(config);
}

/** Cuts the width of a widget to what its panel offers. */
function fitSpan(widget, panel) {
  if (widget.span === undefined) return;
  const span = panel.rows === undefined ? Math.min(widget.span, panel.columns ?? DEFAULT_COLUMNS) : 1;
  if (span === 1) delete widget.span;
  else widget.span = span;
}

function newPanelProblem(spec) {
  if (!hasExactly(spec, ["title", "columns"])) return "A new panel needs a title and columns.";
  return textProblem(spec.title, MAX_TITLE, "panel title") ?? columnsProblem(spec.columns);
}

const newPageProblem = (spec) =>
  hasExactly(spec, ["title"]) ? textProblem(spec.title, MAX_TITLE, "page title") : "A new page needs a title.";

const columnsProblem = (columns) =>
  isWholeNumber(columns, 1, MAX_COLUMNS) ? null : `A panel can have 1 to ${MAX_COLUMNS} columns.`;

const BAD_PLACE = "This place does not exist (any more).";

/** Adds a new page, its id has to be free even next to one that vanishes. */
function insertPage(config, { title }, index, panels) {
  const page = { id: freeId(config.pages, "page"), title: title.trim(), panels };
  config.pages.splice(index, 0, page);
  return page;
}

// ---- Operations ----
// Return an error text, or what they created: {}, { panel }, { page } or both.

/** Puts a widget that is in no panel to its place. `from` is its old panel. */
function placeWidget(config, widget, to, from = null) {
  const makePanel = () => ({
    id: freeId(allPanels(config), "panel"),
    title: to.newPanel.title.trim(),
    columns: to.newPanel.columns,
    widgets: [widget],
  });

  if (hasExactly(to, ["panel", "index"])) {
    const panel = locatePanel(config, to.panel)?.panel;
    if (!panel || !isWholeNumber(to.index, 0, panel.widgets.length)) return BAD_PLACE;
    panel.widgets.splice(to.index, 0, widget);
    if (panel !== from) fitSpan(widget, panel);
    return {};
  }
  if (hasExactly(to, ["page", "column", "newPanel"])) {
    const problem = newPanelProblem(to.newPanel);
    if (problem) return problem;
    const page = locatePage(config, to.page)?.page;
    if (!page) return BAD_PLACE;
    const columns = columnsOf(page.panels);
    if (!isWholeNumber(to.column, 0, columns.length)) return BAD_PLACE;
    const panel = makePanel();
    page.panels = columns.toSpliced(to.column, 0, [panel]).flat();
    fitSpan(widget, panel);
    return { panel: panel.id };
  }
  if (hasExactly(to, ["newPage", "index", "newPanel"])) {
    const problem = newPageProblem(to.newPage) ?? newPanelProblem(to.newPanel);
    if (problem) return problem;
    if (!isWholeNumber(to.index, 0, config.pages.length)) return BAD_PLACE;
    const panel = makePanel();
    const page = insertPage(config, to.newPage, to.index, [panel]);
    fitSpan(widget, panel);
    return { panel: panel.id, page: page.id };
  }
  return BAD_PLACE;
}

function moveWidget(config, { panel, index, widget }, { to }) {
  panel.widgets.splice(index, 1);
  const result = placeWidget(config, widget, to, panel);
  if (typeof result !== "string") removeEmpty(config);
  return result;
}

/** Writes the columns back, touching "stack" only where it has to change. */
function setColumns(page, columns) {
  page.panels = columns.flat();
  for (const column of columns) {
    column.forEach((panel, row) => {
      if ((panel.stack === true) === row > 0) return;
      if (row > 0) panel.stack = true;
      else delete panel.stack;
    });
  }
}

function movePanel(config, { page: source, panel }, { to }) {
  const rest = columnsOf(source.panels)
    .map((column) => column.filter((p) => p !== panel))
    .filter((column) => column.length);

  if (hasExactly(to, ["newPage", "index"])) {
    const problem = newPageProblem(to.newPage);
    if (problem) return problem;
    if (!isWholeNumber(to.index, 0, config.pages.length)) return BAD_PLACE;
    const page = insertPage(config, to.newPage, to.index, []);
    setColumns(source, rest);
    setColumns(page, [[panel]]);
    removeEmpty(config);
    return { page: page.id };
  }
  if (!hasExactly(to, ["page", "column", "row"])) return BAD_PLACE;
  const target = locatePage(config, to.page)?.page;
  if (!target) return BAD_PLACE;
  const columns = target === source ? rest : columnsOf(target.panels);
  if (to.row === null) {
    if (!isWholeNumber(to.column, 0, columns.length)) return BAD_PLACE;
    columns.splice(to.column, 0, [panel]);
  } else {
    if (!isWholeNumber(to.column, 0, columns.length - 1)) return BAD_PLACE;
    if (!isWholeNumber(to.row, 0, columns[to.column].length)) return BAD_PLACE;
    columns[to.column].splice(to.row, 0, panel);
  }
  if (target !== source) setColumns(source, rest);
  setColumns(target, columns);
  removeEmpty(config);
  return {};
}

function movePage(config, { page }, { index }) {
  if (!isWholeNumber(index, 0, config.pages.length - 1)) return BAD_PLACE;
  config.pages = config.pages.filter((p) => p !== page).toSpliced(index, 0, page);
  return {};
}

function setPageTitle(config, { page }, { title }) {
  const problem = textProblem(title, MAX_TITLE, "page title");
  if (problem) return problem;
  page.title = title.trim();
  return {};
}

function setPanel(config, { panel }, { values }) {
  if (!isPlainObject(values) || !Object.keys(values).length) return "Nothing to change.";
  for (const [name, value] of Object.entries(values)) {
    if (name === "title") {
      const problem = value === null ? null : textProblem(value, MAX_TITLE, "panel title");
      if (problem) return problem;
      if (value === null) delete panel.title;
      else panel.title = value.trim();
    } else if (name === "columns") {
      if (panel.rows !== undefined) return "This panel fills its columns by itself.";
      const problem = columnsProblem(value);
      if (problem) return problem;
      const changed = value !== (panel.columns ?? DEFAULT_COLUMNS);
      panel.columns = value;
      if (changed) for (const widget of panel.widgets) fitSpan(widget, panel);
    } else if (name === "weight") {
      if (value === null) delete panel.weight;
      else if (typeof value === "number" && value > 0 && value <= MAX_WEIGHT) panel.weight = value;
      else return `The width must be a number above 0, at most ${MAX_WEIGHT}.`;
    } else {
      return "Unknown panel setting.";
    }
  }
  return {};
}

const LAST = "The last page of the deck cannot be deleted.";

function deleteWidget(config, { widget }) {
  if (!deletionImpact(config, widget.id).allowed) return "The last widget of the deck cannot be deleted.";
  deleteWidgets(config, [widget]);
  return {};
}

function deletePanel(config, { panel }) {
  if (!panelImpact(config, panel.id).allowed) return LAST;
  deleteWidgets(config, panel.widgets);
  return {};
}

function deletePage(config, { page }) {
  if (!pageImpact(config, page.id).allowed) return LAST;
  deleteWidgets(config, page.panels.flatMap((panel) => panel.widgets));
  return {};
}

module.exports = {
  DEFAULT_COLUMNS,
  allWidgets,
  deletePage,
  deletePanel,
  deleteWidget,
  deletionImpact,
  freeId,
  hasExactly,
  isPlainObject,
  locatePage,
  locatePanel,
  locateWidget,
  makeIdsUnique,
  movePage,
  movePanel,
  moveWidget,
  pageImpact,
  panelImpact,
  placeWidget,
  setPageTitle,
  setPanel,
  textProblem,
};
