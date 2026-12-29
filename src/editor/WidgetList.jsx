import { useState } from "react";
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

export default function WidgetList({ pages, selectedId, isUnsaved, onSelect }) {
  const [search, setSearch] = useState("");
  const shown = filterPages(pages, search);
  return (
    <Box
      component="nav"
      aria-label="Widgets"
      sx={{ width: "320px", flexShrink: 0, display: "flex", flexDirection: "column", borderRight: "1px solid", borderColor: "divider" }}
    >
      <Box sx={{ p: 2, pb: 1 }}>
        <TextField label="Search" size="small" fullWidth value={search} onChange={(e) => setSearch(e.target.value)} />
      </Box>
      <Box sx={{ flex: 1, overflowY: "auto", pb: 2 }}>
        {shown.length === 0 && <Typography sx={{ px: 2, py: 1 }} color="text.secondary">No matches</Typography>}
        {shown.map((page) => (
          <Box key={page.id} sx={{ mt: 1.5 }}>
            <Typography component="h2" sx={{ px: 2, fontSize: "15px", fontWeight: 600 }}>{nameOf(page, "title")}</Typography>
            {page.panels.map((panel) => (
              <Box key={panel.id} sx={{ mt: 1 }}>
                <Typography component="h3" color="text.secondary" sx={{ px: 2, fontSize: "13px" }}>{nameOf(panel, "title")}</Typography>
                <List dense disablePadding>
                  {panel.widgets.map((w) => (
                    <ListItemButton
                      key={w.id}
                      component="button"
                      type="button"
                      selected={w.id === selectedId}
                      aria-current={w.id === selectedId ? "true" : undefined}
                      onClick={() => onSelect(w.id)}
                      sx={{ width: "100%", pl: 3, gap: 1, justifyContent: "space-between", textAlign: "left", font: "inherit" }}
                    >
                      <span>{nameOf(w, "label")}</span>
                      <Typography component="span" color={isUnsaved(w) ? "primary" : "text.secondary"} sx={{ fontSize: "12px" }}>
                        {isUnsaved(w) ? "unsaved" : keysHint(w)}
                      </Typography>
                    </ListItemButton>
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
