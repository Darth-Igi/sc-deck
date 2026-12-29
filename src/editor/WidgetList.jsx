import { useEffect, useRef, useState } from "react";
import { Box, List, ListItemButton, TextField, Typography } from "@mui/material";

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

/** Entry of the list: { kind: "page" | "panel" | "widget", id }. */
function Entry({ kind, item, text, hint = "", selected, unsaved, onSelect, sx }) {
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
      sx={{ width: "100%", py: 0.5, gap: 1, justifyContent: "space-between", textAlign: "left", font: "inherit", ...sx }}
    >
      <span>{text}</span>
      <Typography component="span" color={unsaved ? "primary" : "text.secondary"} sx={{ fontSize: "12px" }}>
        {unsaved ? "unsaved" : hint}
      </Typography>
    </ListItemButton>
  );
}

export default function WidgetList({ pages, selected, isUnsaved, onSelect }) {
  const [search, setSearch] = useState("");
  const shown = filterPages(pages, search);
  // keeps the selected item in sight while it moves through the deck
  const listRef = useRef(null);
  useEffect(() => {
    listRef.current.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [pages, selected]);
  const entry = (kind, item) => ({ kind, item, selected, onSelect, unsaved: isUnsaved(kind, item) });
  return (
    <Box
      component="nav"
      aria-label="Widgets"
      sx={{ width: "320px", flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid", borderColor: "divider" }}
    >
      <Box sx={{ p: 2, pb: 1 }}>
        <TextField label="Search" size="small" fullWidth value={search} onChange={(e) => setSearch(e.target.value)} />
      </Box>
      <Box ref={listRef} sx={{ flex: 1, overflowY: "auto", pb: 2 }}>
        {shown.length === 0 && <Typography sx={{ px: 2, py: 1 }} color="text.secondary">No matches</Typography>}
        {shown.map((page) => (
          <Box key={page.id} sx={{ mt: 1 }}>
            <Entry {...entry("page", page)} text={nameOf(page, "title")} sx={{ fontSize: "15px", fontWeight: 600 }} />
            {page.panels.map((panel) => (
              <Box key={panel.id}>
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
