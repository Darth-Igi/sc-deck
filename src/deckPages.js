// Pure: pages of the deck and their columns, for the deck and its editor.

/** Panels of a page as columns: a panel with "stack" goes below the previous
 * one. A column is as wide as its widest panel (App.jsx). */
export function pageColumns(panels) {
  const columns = [];
  for (const panel of panels) {
    if (panel.stack && columns.length) columns.at(-1).push(panel);
    else columns.push([panel]);
  }
  return columns;
}

/**
 * Page to show after the config was reloaded: the wanted one, otherwise the
 * same page as before, even if it moved.
 * @param {string | null} wantedId
 */
export function pageIndexAfter(oldPages, oldIndex, newPages, wantedId) {
  const indexOf = (id) => newPages.findIndex((page) => page.id === id);
  const wanted = wantedId === null ? -1 : indexOf(wantedId);
  if (wanted >= 0) return wanted;
  const id = oldPages[oldIndex]?.id;
  if (id !== undefined && newPages[oldIndex]?.id !== id && indexOf(id) >= 0) return indexOf(id);
  return Math.min(oldIndex, newPages.length - 1);
}
