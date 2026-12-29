import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Box, Button, CssBaseline, ThemeProvider, Typography } from "@mui/material";
import ConfirmDialog, { deletionLines } from "./ConfirmDialog";
import WidgetForm from "./WidgetForm";
import WidgetList from "./WidgetList";
import { opsFor } from "./draft";
import theme from "./theme";

const api = window.scEditor;
const CONFLICT = "config.json was changed outside the editor. Nothing was saved, your input is kept. Please check it and try again.";

function find(pages, id) {
  for (const page of pages) {
    for (const panel of page.panels) {
      const widget = panel.widgets.find((w) => w.id === id);
      if (widget) return { page, panel, widget };
    }
  }
  return null;
}

const without = (drafts, id) => Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== id));

export default function Editor() {
  const [state, setState] = useState(null); // last answer of editor-get
  const [selectedId, setSelectedId] = useState(null);
  const [drafts, setDrafts] = useState({}); // widget id -> unsaved input
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState([]);
  const [dialog, setDialog] = useState(null); // "delete" | "reset"
  const busy = useRef(false);

  const reload = useCallback(async () => setState(await api.get()), []);

  useEffect(() => {
    const load = () => reload().catch((err) => setErrors([String(err)]));
    load();
    return api.onConfigChanged(load);
  }, [reload]);

  /** One call to the main process at a time, then read the file again. */
  async function run(call, onSuccess) {
    if (busy.current) return;
    busy.current = true;
    setStatus("");
    setErrors([]);
    try {
      const result = await call();
      await reload();
      if (result.ok) onSuccess(result);
      else setErrors(result.conflict ? [CONFLICT] : result.errors);
    } catch (err) {
      setErrors([String(err)]);
    } finally {
      busy.current = false;
    }
  }

  const pages = state?.ok ? state.pages : [];
  const revision = state?.revision;
  const selected = find(pages, selectedId);

  const save = () => {
    const draft = drafts[selectedId];
    run(() => api.apply({ revision, ops: opsFor(selected.widget, draft) }), () => {
      // typed on while saving: that input stays
      setDrafts((all) => (all[selectedId] === draft ? without(all, selectedId) : all));
      setStatus("Saved.");
    });
  };

  const undo = () => run(() => api.undo({ revision }), () => setStatus("Undone."));

  const remove = () => {
    setDialog(null);
    run(() => api.apply({ revision, ops: [{ op: "deleteWidget", id: selectedId }] }), () => {
      setDrafts((all) => without(all, selectedId));
      setSelectedId(null);
      setStatus("Deleted.");
    });
  };

  const reset = () => {
    setDialog(null);
    run(() => api.reset({ revision }), ({ backup }) => {
      setDrafts({});
      setStatus(backup ? `Reset to default. The previous version is saved as ${backup}.` : "Reset to default.");
    });
  };

  const change = (part) => {
    setStatus("");
    setDrafts((all) => ({ ...all, [selectedId]: { ...all[selectedId], ...part } }));
  };

  const problems = state && !state.ok ? [`${state.path} has errors. Fix the file to edit the deck.`, ...state.errors, ...errors] : errors;

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ height: "100vh", display: "flex", flexDirection: "column" }}>
        <Box component="header" sx={{ display: "flex", alignItems: "center", gap: 1, px: 2, py: 1.5, borderBottom: "1px solid", borderColor: "divider" }}>
          <Typography component="h1" sx={{ fontSize: "20px", fontWeight: 600 }}>Edit deck</Typography>
          <Typography role="status" color="success.main" sx={{ flex: 1, minWidth: 0, px: 2, overflowWrap: "anywhere" }}>{status}</Typography>
          <Button onClick={undo} disabled={!state?.canUndo}>Undo</Button>
          <Button onClick={() => setDialog("reset")} disabled={!state?.canReset}>Reset to default…</Button>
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
              selectedId={selectedId}
              isUnsaved={(w) => opsFor(w, drafts[w.id]).length > 0}
              onSelect={(id) => { setStatus(""); setErrors([]); setSelectedId(id); }}
            />
            {selected ? (
              <WidgetForm
                key={selectedId}
                widget={selected.widget}
                draft={drafts[selectedId]}
                keyNames={state.keyNames}
                onChange={change}
                onSave={save}
                onDiscard={() => { setErrors([]); setDrafts((all) => without(all, selectedId)); }}
                onDelete={() => setDialog("delete")}
              />
            ) : (
              <Typography color="text.secondary" sx={{ p: 3 }}>Select a widget on the left</Typography>
            )}
          </Box>
        )}
      </Box>
      {dialog === "delete" && selected && (
        <ConfirmDialog
          title={`Delete ${selected.widget.label ?? selected.widget.id}?`}
          lines={deletionLines(pages, selected)}
          action="Delete"
          onConfirm={remove}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog === "reset" && (
        <ConfirmDialog
          title="Reset to default?"
          lines={["Your deck is replaced by the one that comes with this app version.", "A backup of your config.json is kept in the same folder."]}
          action="Reset"
          onConfirm={reset}
          onCancel={() => setDialog(null)}
        />
      )}
    </ThemeProvider>
  );
}
