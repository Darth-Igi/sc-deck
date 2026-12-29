import { Button, Checkbox, FormControlLabel, TextField, Typography } from "@mui/material";
import { ButtonRow, FormFrame, MoveButton, MoveTo, Section } from "./FormParts";
import { panelOps, panelValues } from "./draft";
import { isStacked, panelMoves } from "./structure";

const MAX_COLUMNS = 12; // configLayout.js

/** Panel: title and width with Save, columns and position at once. */
export default function PanelForm({ pages, page, panel, draft, onChange, onColumns, onMove, onMoveToPage, onAdd, ...actions }) {
  const values = panelValues(panel, draft);
  const moves = panelMoves(pages, panel.id);
  const stacked = isStacked(pages, panel.id);
  const otherPages = pages.filter((p) => p.id !== page.id).map((p) => [`page:${p.id}`, p.title ?? p.id]);
  return (
    <FormFrame unsaved={panelOps(panel, draft).length > 0} canDelete={panel.impact.allowed} {...actions}>
      <TextField label="Title" size="small" sx={{ maxWidth: "480px" }} value={values.title} onChange={(e) => onChange({ title: e.target.value })} />
      <TextField
        label="Width"
        size="small"
        sx={{ maxWidth: "480px" }}
        value={values.weight}
        onChange={(e) => onChange({ weight: e.target.value })}
        helperText="Compared with the other panels of the page, like 1.5. Empty = as wide as its columns."
      />
      <Section title="Widgets">
        <ButtonRow><Button variant="outlined" size="small" onClick={onAdd}>Add widget here</Button></ButtonRow>
      </Section>
      <Section title="Columns">
        <ButtonRow>
          <MoveButton label="Fewer columns" possible={panel.rows === null && panel.columns > 1} onClick={() => onColumns(-1)} />
          <MoveButton label="More columns" possible={panel.rows === null && panel.columns < MAX_COLUMNS} onClick={() => onColumns(1)} />
          <Typography>
            {panel.rows !== null
              ? `Fills column by column, ${panel.rows} per column.`
              : panel.columns === 1 ? "1 column" : `${panel.columns} columns`}
          </Typography>
        </ButtonRow>
      </Section>
      <Section title="Position">
        <ButtonRow>
          {["left", "right", "up", "down"].map((way) => (
            <MoveButton key={way} label={`Move ${way}`} possible={moves[way]} onClick={() => onMove(way)} />
          ))}
        </ButtonRow>
        <FormControlLabel
          control={(
            <Checkbox
              size="small"
              checked={stacked}
              disabled={!stacked && !moves.below}
              onChange={() => onMove(stacked ? "right" : "below")}
            />
          )}
          label="Below the previous panel"
        />
        <MoveTo label="Move to page" options={[...otherPages, ["new-page", "New page"]]} onMove={onMoveToPage} />
      </Section>
    </FormFrame>
  );
}
