import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";

export default function ConfirmDialog({ title, lines, action, onConfirm, onCancel }) {
  return (
    <Dialog open onClose={onCancel} aria-labelledby="confirm-title">
      <DialogTitle id="confirm-title">{title}</DialogTitle>
      <DialogContent>
        {lines.map((line) => <Typography key={line} sx={{ mb: 1 }}>{line}</Typography>)}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} autoFocus>Cancel</Button>
        <Button onClick={onConfirm} color="error">{action}</Button>
      </DialogActions>
    </Dialog>
  );
}

/** What else goes when the widget is deleted, as sentences. */
export function deletionLines(pages, { page, panel, widget }) {
  const { impact } = widget;
  const labels = new Map(pages.flatMap((p) => p.panels).flatMap((p) => p.widgets).map((w) => [w.id, w.label ?? w.id]));
  const lines = [];
  if (impact.removesPanel) lines.push(`The panel ${panel.title ?? panel.id} is empty then and goes too.`);
  if (impact.removesPage) lines.push(`The page ${page.title ?? page.id} is empty then and goes too.`);
  if (impact.autoPage.length) lines.push(`These modes no longer open a page by themselves: ${impact.autoPage.join(", ")}.`);
  if (impact.requires.length) lines.push(`These toggles no longer depend on it: ${impact.requires.map((id) => labels.get(id)).join(", ")}.`);
  if (impact.effects.length) lines.push(`These actions no longer switch it: ${impact.effects.join(", ")}.`);
  if (impact.shiftsRows) lines.push("The widgets after it move up, which can break up the columns.");
  return lines.length ? lines : ["Nothing else changes."];
}
