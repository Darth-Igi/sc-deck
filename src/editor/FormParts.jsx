// Parts all three forms of the editor share.
import { useId } from "react";
import {
  Box, Button, FormControl, FormControlLabel, FormLabel, MenuItem, Radio, RadioGroup, TextField,
} from "@mui/material";

/** Form with the fields on top and Delete / Discard / Save below (no Delete without onDelete). */
export function FormFrame({ children, unsaved, canDelete, saveLabel = "Save", onSave, onDiscard, onDelete }) {
  const submit = (e) => {
    e.preventDefault();
    if (unsaved) onSave();
  };
  return (
    <Box component="form" onSubmit={submit} autoComplete="off" sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
      <Box sx={{ flex: 1, overflowY: "auto", p: 3, display: "flex", flexDirection: "column", gap: 3 }}>{children}</Box>
      <Box sx={{ display: "flex", gap: 1, px: 3, py: 2, borderTop: "1px solid", borderColor: "divider" }}>
        <Box sx={{ mr: "auto" }}>
          {onDelete && <Button color="error" onClick={onDelete} disabled={!canDelete}>Delete…</Button>}
        </Box>
        <Button onClick={onDiscard} disabled={!unsaved}>Discard</Button>
        <Button type="submit" variant="contained" disabled={!unsaved}>{saveLabel}</Button>
      </Box>
    </Box>
  );
}

export function RadioField({ id, label, value, options, onChange }) {
  return (
    <FormControl>
      <FormLabel id={id}>{label}</FormLabel>
      <RadioGroup row aria-labelledby={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([key, text]) => <FormControlLabel key={key} value={key} control={<Radio size="small" />} label={text} />)}
      </RadioGroup>
    </FormControl>
  );
}

/** Named group of controls that take effect at once. */
export function Section({ title, children }) {
  const id = useId();
  return (
    <Box role="group" aria-labelledby={id} sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <FormLabel component="div" id={id}>{title}</FormLabel>
      {children}
    </Box>
  );
}

export const ButtonRow = ({ children }) => <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>{children}</Box>;

export const MoveButton = ({ label, possible, onClick }) => (
  <Button variant="outlined" size="small" disabled={!possible} onClick={onClick}>{label}</Button>
);

/** Selection that runs at once and stays empty. options: [id, text][] */
export function MoveTo({ label, options, onMove }) {
  const id = useId();
  return (
    <TextField
      select
      id={id}
      label={label}
      size="small"
      sx={{ maxWidth: "480px" }}
      value=""
      disabled={!options.length}
      onChange={(e) => onMove(e.target.value)}
    >
      {options.map(([key, text]) => <MenuItem key={key} value={key}>{text}</MenuItem>)}
    </TextField>
  );
}
