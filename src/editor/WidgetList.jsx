import { useEffect, useRef, useState } from "react";
import { Box, List, ListItemButton, TextField, Typography } from "@mui/material";
import { dropAt, TARGETS } from "./drag";

const nameOf = (item, key) => item[key] || item.id;

// Tells widgets with the same label apart (+1 / -1 of the power page)
const keysHint = (w) => (w.keys && !w.trigger ? w.keys.join(" + ") : "");

/** Pages without the widgets the search does not match, empty groups are gone. */
function filterPages(pages, search) {
  const text = search.trim().toLowerCase();
  const matches = (w) => [w.label ?? "", w.id].some((s) => s.toLowerCase().includes(text));
  return pages
    .map((page) => ({
      ...page,
      panels: page.panels
        .map((panel) => ({ ...panel, widgets: panel.widgets.filter(matches) }))
        .filter((panel) => panel.widgets.length > 0),
    }))
    .filter((page) => page.panels.length > 0);
}

const LINE = { content: '""', position: "absolute", left: 0, right: 0, height: "2px", bgcolor: "primary.main", zIndex: 1 };
/** Shows where the dragged entry goes to. */
const DROP_SX = {
  position: "relative",
  '&[data-drop="before"]::before': { ...LINE, top: "-1px" },
  '&[data-drop="after"]::after': { ...LINE, bottom: "-1px" },
  '&[data-drop="into"]': { outline: "2px solid", outlineColor: "primary.main", outlineOffset: "-2px" },
};

/**
 * Dragging with the mouse (HTML5). The elements name themselves as targets with
 * data-target="<kind>" or "<kind>-title" and data-id.
 * @param {(item: object, target: object, after: boolean) => void} onDrop
 */
function useDrag(pages, onDrop) {
  const dragged = useRef(null); // { kind, id }
  const [mark, setMark] = useState(null);
  const end = () => { dragged.current = null; setMark(null); };

  /** What the mouse is over: { target, after, mark }, null = no place to drop. */
  function placeUnder(e) {
    const item = dragged.current;
    if (!item) return null;
    const element = e.target.closest(TARGETS[item.kind].map((name) => `[data-target="${name}"]`).join());
    if (!element) return null;
    const { top, height } = element.getBoundingClientRect();
    const target = { kind: element.dataset.target.replace("-title", ""), id: element.dataset.id };
    const after = e.clientY > top + height / 2;
    const drop = dropAt(pages, item, target, after);
    return drop && { target, after, mark: drop.mark };
  }

  return {
    source: (item) => ({
      onDragStart: (e) => {
        dragged.current = item;
        e.dataTransfer.effectAllowed = "move";
        // a type of its own, so that text fields do not take it
        e.dataTransfer.setData("application/x-sc-deck", item.id);
      },
      onDragEnd: end,
    }),
    list: {
      onDragOver: (e) => {
        const place = placeUnder(e);
        if (place) e.preventDefault(); // allows the drop
        const next = place?.mark ?? null;
        setMark((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
      },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMark(null); },
      onDrop: (e) => {
        const item = dragged.current;
        const place = placeUnder(e);
        end();
        if (!place) return;
        e.preventDefault();
        onDrop(item, place.target, place.after);
      },
    },
    dropOf: (kind, id, wheres) =>
      (mark?.kind === kind && mark.id === id && wheres.includes(mark.where) ? mark.where : undefined),
  };
}

const EDGES = ["before", "after"];

/** Entry of the list: { kind: "page" | "panel" | "widget", id }. */
function Entry({ kind, item, text, hint = "", selected, unsaved, canDrag, drag, onSelect, sx }) {
  const isSelected = selected?.kind === kind && selected.id === item.id;
  const prefix = { page: "Page: ", panel: "Panel: " }[kind];
  return (
    <ListItemButton
      component="button"
      type="button"
      selected={isSelected}
      aria-current={isSelected ? "true" : undefined}
      aria-label={prefix && `${prefix}${text}${unsaved ? ", unsaved" : ""}`}
      onClick={() => onSelect({ kind, id: item.id })}
      draggable={canDrag}
      {...drag.source({ kind, id: item.id })}
      data-target={kind === "widget" ? "widget" : `${kind}-title`}
      data-id={item.id}
      data-drop={drag.dropOf(kind, item.id, kind === "widget" ? EDGES : ["into"])}
      sx={{ ...DROP_SX, width: "100%", py: 0.5, gap: 1, justifyContent: "space-between", textAlign: "left", font: "inherit", ...sx }}
    >
      <span>{text}</span>
      <Typography component="span" color={unsaved ? "primary" : "text.secondary"} sx={{ fontSize: "12px" }}>
        {unsaved ? "unsaved" : hint}
      </Typography>
    </ListItemButton>
  );
}

export default function WidgetList({ pages, selected, isUnsaved, onSelect, onDrop }) {
  const [search, setSearch] = useState("");
  const shown = filterPages(pages, search);
  // keeps the selected item in sight while it moves through the deck
  const listRef = useRef(null);
  useEffect(() => {
    listRef.current.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [pages, selected]);
  const drag = useDrag(pages, onDrop);
  // The search hides entries, the place between two of them would be unclear
  const canDrag = !search.trim();
  const entry = (kind, item) => ({ kind, item, selected, onSelect, canDrag, drag, unsaved: isUnsaved(kind, item) });
  const block = (kind, { id }) => ({ "data-target": kind, "data-id": id, "data-drop": drag.dropOf(kind, id, EDGES) });
  return (
    <Box
      component="nav"
      aria-label="Widgets"
      sx={{ width: "320px", flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid", borderColor: "divider" }}
    >
      <Box sx={{ p: 2, pb: 1 }}>
        <TextField label="Search" size="small" fullWidth value={search} onChange={(e) => setSearch(e.target.value)} />
      </Box>
      <Box ref={listRef} {...drag.list} sx={{ flex: 1, overflowY: "auto", pb: 2 }}>
        {shown.length === 0 && <Typography sx={{ px: 2, py: 1 }} color="text.secondary">No matches</Typography>}
        {shown.map((page) => (
          <Box key={page.id} {...block("page", page)} sx={{ ...DROP_SX, mt: 1 }}>
            <Entry {...entry("page", page)} text={nameOf(page, "title")} sx={{ fontSize: "15px", fontWeight: 600 }} />
            {page.panels.map((panel) => (
              <Box key={panel.id} {...block("panel", panel)} sx={DROP_SX}>
                <Entry {...entry("panel", panel)} text={nameOf(panel, "title")} sx={{ pl: 3, fontSize: "13px", color: "text.secondary" }} />
                <List dense disablePadding>
                  {panel.widgets.map((w) => (
                    <Entry key={w.id} {...entry("widget", w)} text={nameOf(w, "label")} hint={keysHint(w)} sx={{ pl: 5 }} />
                  ))}
                </List>
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
