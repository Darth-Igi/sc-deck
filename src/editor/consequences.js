// Pure: what the confirmation dialogs say.

const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const nameOf = (item) => item.title ?? item.id;

function sharedLines(pages, impact) {
  const labels = new Map(pages.flatMap((p) => p.panels).flatMap((p) => p.widgets).map((w) => [w.id, w.label ?? w.id]));
  const lines = [];
  if (impact.autoPage.length) lines.push(`These modes no longer open a page by themselves: ${impact.autoPage.join(", ")}.`);
  if (impact.requires.length) lines.push(`These toggles no longer depend on it: ${impact.requires.map((id) => labels.get(id)).join(", ")}.`);
  if (impact.effects.length) lines.push(`These actions no longer switch it: ${impact.effects.join(", ")}.`);
  return lines;
}

const emptyPanel = (panel) => `The panel ${nameOf(panel)} is empty then and goes too.`;
const emptyPage = (page) => `The page ${nameOf(page)} is empty then and goes too.`;

/** Deletion dialog of the selected item: { title, lines }. */
export function deletionDialog(pages, { kind, page, panel, widget }) {
  if (kind === "page") {
    const { panels, widgets } = page.impact;
    return {
      title: `Delete page ${nameOf(page)}?`,
      lines: [`${count(panels, "panel")} with ${count(widgets, "widget")} will be deleted.`, ...sharedLines(pages, page.impact)],
    };
  }
  if (kind === "panel") {
    const { impact } = panel;
    return {
      title: `Delete panel ${nameOf(panel)}?`,
      lines: [
        `${count(impact.widgets, "widget")} will be deleted.`,
        ...(impact.removesPage ? [emptyPage(page)] : []),
        ...sharedLines(pages, impact),
      ],
    };
  }
  const { impact } = widget;
  const lines = [
    ...(impact.removesPanel ? [emptyPanel(panel)] : []),
    ...(impact.removesPage ? [emptyPage(page)] : []),
    ...sharedLines(pages, impact),
    ...(impact.shiftsRows ? ["The widgets after it move up, which can break up the columns."] : []),
  ];
  return { title: `Delete ${widget.label ?? widget.id}?`, lines: lines.length ? lines : ["Nothing else changes."] };
}

/** Dialog before something moves away as the last one, null = just move it. */
export function moveDialog({ kind, page, panel, widget }) {
  if (kind === "page") return null;
  const { impact } = kind === "widget" ? widget : panel;
  const lines = [
    ...(kind === "widget" && impact.removesPanel ? [emptyPanel(panel)] : []),
    ...(impact.removesPage ? [emptyPage(page)] : []),
    ...(impact.autoPage.length ? [`These modes no longer open a page by themselves: ${impact.autoPage.join(", ")}.`] : []),
  ];
  return lines.length ? { title: `Move ${kind === "widget" ? widget.label ?? widget.id : nameOf(panel)}?`, lines } : null;
}
