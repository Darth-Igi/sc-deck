import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Box, Button, CssBaseline, ThemeProvider, Typography } from "@mui/material";
import ConfirmDialog from "./ConfirmDialog";
import NewWidgetForm from "./NewWidgetForm";
import PageForm from "./PageForm";
import PanelForm from "./PanelForm";
import WidgetForm from "./WidgetForm";
import WidgetList from "./WidgetList";
import { deletionDialog, moveDialog } from "./consequences";
import { dropAt } from "./drag";
import { opsFor, pageOps, panelOps } from "./draft";
import { newWidgetOp, newWidgetValues } from "./newWidget";
import { pageMoves, panelMoves, panelToNewPage, panelToPage, placeOf, widgetMoves, widgetToPlace } from "./structure";
import theme from "./theme";

const api = window.scEditor;
const CONFLICT = "config.json was changed outside the editor. Nothing was saved, your input is kept. Please check it and try again.";

// kind of the selected item -> operations that save its draft / delete it
const SAVE_OPS = { widget: opsFor, panel: panelOps, page: pageOps };
const DELETE_OP = { widget: "deleteWidget", panel: "deletePanel", page: "deletePage" };

// "selected" while the form for a new widget is open, also the key of its draft
const NEW = { kind: "new", id: "widget" };
const NEW_KEY = "new:widget";

/** The selected item with what it is in: { kind, page, panel?, widget?, item }. */
function find(pages, selected) {
  if (!selected) return null;
  const { kind, id } = selected;
  for (const page of pages) {
    if (kind === "page" && page.id === id) return { kind, page, item: page };
    for (const panel of page.panels) {
      if (kind === "panel" && panel.id === id) return { kind, page, panel, item: panel };
      const widget = kind === "widget" && panel.widgets.find((w) => w.id === id);
      if (widget) return { kind, page, panel, widget, item: widget };
    }
  }
  return null;
}

const draftKey = ({ kind, id }) => `${kind}:${id}`;
const without = (drafts, key) => Object.fromEntries(Object.entries(drafts).filter(([k]) => k !== key));

/** State whose latest value is also there between two renders. */
function useLatest(initial) {
  const [value, setValue] = useState(initial);
  const ref = useRef(value);
  const set = useCallback((next) => {
    ref.current = typeof next === "function" ? next(ref.current) : next;
    setValue(ref.current);
  }, []);
  return [value, set, ref];
}

export default function Editor() {
  const [state, setState, stateRef] = useLatest(null); // last answer of editor-get
  const [drafts, setDrafts, draftsRef] = useLatest({}); // draftKey -> unsaved input
  const [selected, setSelected] = useState(null); // { kind, id } or NEW
  const [moreOpen, setMoreOpen] = useState(false); // "More options", stays open for the next widget
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState([]);
  const [dialog, setDialog] = useState(null); // { title, lines, action, onConfirm }
  const queue = useRef([]);
  const busy = useRef(false);

  const reload = useCallback(async () => setState(await api.get()), [setState]);

  useEffect(() => {
    const load = () => reload().catch((err) => setErrors([String(err)]));
    load();
    return api.onConfigChanged(load);
  }, [reload]);

  /**
   * Calls the main process one after the other, so fast clicks neither get
   * lost nor work on an old state. After an error the waiting ones are dropped.
   * @param {(state: object) => Promise<object> | null} call  null = nothing to do (any more)
   */
  async function run(call, onSuccess) {
    queue.current.push({ call, onSuccess });
    if (busy.current) return;
    busy.current = true;
    setStatus("");
    setErrors([]);
    try {
      while (queue.current.length) {
        const task = queue.current.shift();
        const answer = task.call(stateRef.current);
        if (!answer) continue;
        const result = await answer;
        await reload();
        if (!result.ok) {
          queue.current = [];
          setErrors(result.conflict ? [CONFLICT] : result.errors);
          break;
        }
        task.onSuccess(result);
      }
    } catch (err) {
      queue.current = [];
      setErrors([String(err)]);
    } finally {
      busy.current = false;
    }
  }

  /** One operation, worked out from the pages as they are when it runs. */
  const change = (opFrom, done, onSuccess) =>
    run(({ pages: latest, revision }) => {
      const op = opFrom(latest);
      return op && api.apply({ revision, ops: [op] });
    }, () => { onSuccess?.(); setStatus(done); });

  const pages = state?.ok ? state.pages : [];
  const current = find(pages, selected);
  const key = selected && draftKey(selected);

  // The deck is the preview: it pages to where the selected item is
  const isNew = selected === NEW;
  const newPlace = isNew ? placeOf(pages, newWidgetValues(drafts[NEW_KEY]).place) : null;
  const pageId = newPlace?.page ?? find(pages, newPlace?.panel ? { kind: "panel", id: newPlace.panel } : selected)?.page.id;
  useEffect(() => {
    const show = async () => api.showPage?.(pageId);
    if (pageId !== undefined) show().catch(() => {}); // only a convenience
  }, [pageId]);

  const save = () => {
    let draft;
    run((latest) => {
      const { kind, item } = find(latest.pages, selected) ?? {};
      draft = draftsRef.current[key];
      const ops = item && draft ? SAVE_OPS[kind](item, draft) : [];
      return ops.length ? api.apply({ revision: latest.revision, ops }) : null;
    }, () => {
      // typed on while saving: that input stays
      setDrafts((all) => (all[key] === draft ? without(all, key) : all));
      setStatus("Saved.");
    });
  };

  const create = () => {
    let draft;
    run(({ pages: latest, revision }) => {
      draft = draftsRef.current[NEW_KEY];
      const op = newWidgetOp(latest, draft);
      return op && api.apply({ revision, ops: [op] });
    }, ({ created }) => {
      setDrafts((all) => (all[NEW_KEY] === draft ? without(all, NEW_KEY) : all));
      setSelected((now) => (now === NEW ? { kind: "widget", id: created.widget } : now));
      setMoreOpen(true); // the form for a new widget has none of these
      setStatus("Added.");
    });
  };

  /** Opens the form for a new widget, input from before is still there. */
  const add = (place) => {
    select(NEW);
    setDrafts((all) => ({ ...all, [NEW_KEY]: { ...all[NEW_KEY], place } }));
  };
  const addWidget = () => {
    const panel = current?.panel ?? (current?.page ?? pages[0]).panels.at(current ? -1 : 0);
    add(`panel:${panel.id}`);
  };

  const undo = () => run(({ canUndo, revision }) => (canUndo ? api.undo({ revision }) : null), () => setStatus("Undone."));

  const ask = (content, action, onConfirm) => setDialog({ ...content, action, onConfirm });

  const askDelete = () => ask(deletionDialog(pages, current), "Delete", () =>
    change((latest) => find(latest, selected) && { op: DELETE_OP[selected.kind], id: selected.id }, "Deleted.", () => {
      setDrafts((all) => without(all, key));
      setSelected((now) => (now === selected ? null : now));
    }));

  /** Moves at once, or asks first if that leaves something empty. */
  const moveAway = (opFrom, item = current, onSuccess = undefined) => {
    const move = () => change(opFrom, "Moved.", onSuccess);
    const content = moveDialog(item);
    if (content) ask(content, "Move", move);
    else move();
  };

  const askReset = () => ask({
    title: "Reset to default?",
    lines: ["Your deck is replaced by the one that comes with this app version.", "A backup of your config.json is kept in the same folder."],
  }, "Reset", () => run(({ revision }) => api.reset({ revision }), ({ backup }) => {
    setDrafts({});
    setStatus(backup ? `Reset to default. The previous version is saved as ${backup}.` : "Reset to default.");
  }));

  const select = (next) => {
    setStatus("");
    setErrors([]);
    setSelected(next);
  };

  const drop = (item, target, after) =>
    moveAway((latest) => dropAt(latest, item, target, after)?.op, find(pages, item), () => setSelected(item));

  const changeColumns = (by) => change((latest) => {
    const { panel } = find(latest, selected) ?? {};
    const columns = (panel?.columns ?? 0) + by;
    return panel && panel.rows === null && columns >= 1 && columns <= 12
      ? { op: "setPanel", id: panel.id, values: { columns } }
      : null;
  }, "Saved.");

  const formProps = current && {
    key,
    pages,
    page: current.page,
    draft: drafts[key],
    onChange: (part) => {
      setStatus("");
      setDrafts((all) => ({ ...all, [key]: { ...all[key], ...part } }));
    },
    onSave: save,
    onDiscard: () => { setErrors([]); setDrafts((all) => without(all, key)); },
    onDelete: askDelete,
  };
  const { key: formKey, ...form } = formProps ?? {};

  const problems = state && !state.ok ? [`${state.path} has errors. Fix the file to edit the deck.`, ...state.errors, ...errors] : errors;

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ height: "100vh", display: "flex", flexDirection: "column" }}>
        <Box component="header" sx={{ display: "flex", alignItems: "center", gap: 1, px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
          <Typography component="h1" sx={{ fontSize: "20px", fontWeight: 600 }}>Edit deck</Typography>
          <Typography role="status" color="success.main" sx={{ flex: 1, minWidth: 0, px: 2, overflowWrap: "anywhere" }}>{status}</Typography>
          <Button onClick={addWidget} disabled={!pages.length}>Add widget</Button>
          <Button onClick={() => add("new-page")} disabled={!pages.length}>Add page</Button>
          <Button onClick={undo} disabled={!state?.canUndo}>Undo</Button>
          <Button onClick={askReset} disabled={!state?.canReset}>Reset to default…</Button>
        </Box>
        {state?.isDev && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 0.5, overflowWrap: "anywhere" }}>
            Development: this edits {state.path}
          </Typography>
        )}
        {problems.length > 0 && (
          <Alert severity="error" sx={{ borderRadius: 0, maxHeight: "40vh", overflowWrap: "anywhere" }}>
            {problems.map((text, i) => <div key={i}>{text}</div>)}
          </Alert>
        )}
        {state?.ok && (
          <Box component="main" sx={{ flex: 1, minHeight: 0, display: "flex" }}>
            <WidgetList
              pages={pages}
              selected={selected}
              isUnsaved={(kind, item) => {
                const draft = drafts[draftKey({ kind, id: item.id })];
                return Boolean(draft) && SAVE_OPS[kind](item, draft).length > 0;
              }}
              onSelect={select}
              onDrop={drop}
            />
            {!current && !isNew && <Typography color="text.secondary" sx={{ p: 3 }}>Select a widget on the left</Typography>}
            {isNew && (
              <NewWidgetForm
                pages={pages}
                draft={drafts[NEW_KEY]}
                keyNames={state.keyNames}
                onChange={(part) => {
                  setStatus("");
                  setDrafts((all) => ({ ...all, [NEW_KEY]: { ...all[NEW_KEY], ...part } }));
                }}
                onSave={create}
                onDiscard={() => { select(null); setDrafts((all) => without(all, NEW_KEY)); }}
              />
            )}
            {current?.kind === "widget" && (
              <WidgetForm
                key={formKey}
                {...form}
                panel={current.panel}
                widget={current.widget}
                keyNames={state.keyNames}
                moreOpen={moreOpen}
                onToggleMore={() => setMoreOpen((open) => !open)}
                onRemoveKeys={() => change((latest) => find(latest, selected) && { op: "removeKeys", id: selected.id }, "Saved.")}
                onMove={(way) => change((latest) => widgetMoves(latest, selected.id)[way], "Moved.")}
                onMoveToPlace={(place) => moveAway((latest) => widgetToPlace(latest, selected.id, place))}
              />
            )}
            {current?.kind === "panel" && (
              <PanelForm
                key={formKey}
                {...form}
                panel={current.panel}
                onColumns={changeColumns}
                onMove={(way) => change((latest) => panelMoves(latest, selected.id)[way], "Moved.")}
                onMoveToPage={(target) => moveAway((latest) => (target === "new-page"
                  ? panelToNewPage(latest, selected.id)
                  : panelToPage(latest, selected.id, target.slice("page:".length))))}
                onAdd={() => add(`panel:${selected.id}`)}
              />
            )}
            {current?.kind === "page" && (
              <PageForm
                key={formKey}
                {...form}
                onMove={(way) => change((latest) => pageMoves(latest, selected.id)[way], "Moved.")}
                onAdd={() => add(`new-panel:${selected.id}`)}
              />
            )}
          </Box>
        )}
      </Box>
      {dialog && (
        <ConfirmDialog
          title={dialog.title}
          lines={dialog.lines}
          action={dialog.action}
          onConfirm={() => { setDialog(null); dialog.onConfirm(); }}
          onCancel={() => setDialog(null)}
        />
      )}
    </ThemeProvider>
  );
}
