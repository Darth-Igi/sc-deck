import { Button, TextField } from "@mui/material";
import { ButtonRow, FormFrame, MoveButton, Section } from "./FormParts";
import { pageOps, pageValues } from "./draft";
import { pageMoves } from "./structure";

export default function PageForm({ pages, page, draft, onChange, onMove, onAdd, ...actions }) {
  const moves = pageMoves(pages, page.id);
  return (
    <FormFrame unsaved={pageOps(page, draft).length > 0} canDelete={page.impact.allowed} {...actions}>
      <TextField
        label="Title"
        size="small"
        sx={{ maxWidth: "480px" }}
        value={pageValues(page, draft).title}
        onChange={(e) => onChange({ title: e.target.value })}
      />
      <Section title="Panels">
        <ButtonRow><Button variant="outlined" size="small" onClick={onAdd}>Add panel</Button></ButtonRow>
      </Section>
      <Section title="Position">
        <ButtonRow>
          {["up", "down"].map((way) => (
            <MoveButton key={way} label={`Move ${way}`} possible={moves[way]} onClick={() => onMove(way)} />
          ))}
        </ButtonRow>
      </Section>
    </FormFrame>
  );
}
