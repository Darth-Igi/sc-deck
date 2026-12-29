import {
  Box, Button, Checkbox, FormControl, FormControlLabel, FormLabel, Radio, RadioGroup, TextField, Typography,
} from "@mui/material";
import ActionField from "./ActionField";
import KeysField from "./KeysField";
import { formValues, opsFor, sendChanged } from "./draft";

const ROLES = ["line", "active", "warn", "danger"]; // configEdit.js: ACCENT_ROLES
const CUSTOM_START = "#58c4e8";

function RadioField({ id, label, value, options, onChange }) {
  return (
    <FormControl>
      <FormLabel id={id}>{label}</FormLabel>
      <RadioGroup row aria-labelledby={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([key, text]) => <FormControlLabel key={key} value={key} control={<Radio size="small" />} label={text} />)}
      </RadioGroup>
    </FormControl>
  );
}

function ColorField({ accent, onChange }) {
  const choice = accent === null ? "default" : ROLES.includes(accent) ? accent : "custom";
  const choose = (key) => onChange(key === "default" ? null : key === "custom" ? CUSTOM_START : key);
  return (
    <Box>
      <RadioField
        id="color-label"
        label="Color"
        value={choice}
        onChange={choose}
        options={[["default", "Default"], ["line", "Line"], ["active", "Active"], ["warn", "Warn"], ["danger", "Danger"], ["custom", "Custom"]]}
      />
      {choice === "custom" && (
        <Box sx={{ mt: 1 }}>
          <TextField label="Color code" size="small" value={accent} onChange={(e) => onChange(e.target.value)} helperText="Like #ff4d4d" />
        </Box>
      )}
    </Box>
  );
}

function SendFields({ widget, send, changed, keyNames, onChange }) {
  const canKeys = widget.fields.includes("keys");
  const canAction = widget.fields.includes("trigger");
  const set = (part) => onChange({ ...send, ...part });
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      {canKeys && canAction && (
        <RadioField
          id="sends-label"
          label="Sends"
          value={send.mode}
          onChange={(mode) => set({ mode })}
          options={[["keys", "Keys"], ["action", "Game action"]]}
        />
      )}
      {send.mode === "keys" ? (
        <KeysField keys={send.keys} keyNames={keyNames} onChange={(keys) => set({ keys })} />
      ) : (
        <>
          {widget.fields.includes("triggerPerState") && (
            <FormControlLabel
              control={<Checkbox size="small" checked={send.perState} onChange={(e) => set({ perState: e.target.checked })} />}
              label="Separate actions for on and off"
            />
          )}
          {send.perState ? (
            <>
              <ActionField label="Action for on" value={send.on} onChange={(on) => set({ on })} />
              <ActionField label="Action for off" value={send.off} onChange={(off) => set({ off })} />
            </>
          ) : (
            <ActionField label="Game action" value={send.trigger} onChange={(trigger) => set({ trigger })} />
          )}
        </>
      )}
      {widget.hasHold && send.mode === "keys" && (
        <Typography variant="body2" color="text.secondary">
          Holding the button sends these keys too, unless config.json names others for it.
        </Typography>
      )}
      {widget.hasTelemetry && changed && (
        <Typography variant="body2" color="text.secondary">
          The widget still shows the state of its old function, as reported by the game.
        </Typography>
      )}
    </Box>
  );
}

/** Form of one widget, only the fields its type allows. */
export default function WidgetForm({ widget, draft, keyNames, onChange, onSave, onDiscard, onDelete }) {
  const values = formValues(widget, draft);
  const unsaved = opsFor(widget, draft).length > 0;
  const has = (field) => widget.fields.includes(field);
  const submit = (e) => {
    e.preventDefault();
    if (unsaved) onSave();
  };
  return (
    <Box component="form" onSubmit={submit} autoComplete="off" sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
      <Box sx={{ flex: 1, overflowY: "auto", p: 3, display: "flex", flexDirection: "column", gap: 3 }}>
        {has("label") && (
          <TextField
            label="Label"
            size="small"
            sx={{ maxWidth: "480px" }}
            value={values.label}
            onChange={(e) => onChange({ label: e.target.value })}
          />
        )}
        {has("accent") && <ColorField accent={values.accent} onChange={(accent) => onChange({ accent })} />}
        {(has("keys") || has("trigger")) && (
          <SendFields
            widget={widget}
            send={values.send}
            changed={sendChanged(widget, draft)}
            keyNames={keyNames}
            onChange={(send) => onChange({ send })}
          />
        )}
      </Box>
      <Box sx={{ display: "flex", gap: 1, px: 3, py: 2, borderTop: "1px solid", borderColor: "divider" }}>
        <Button color="error" onClick={onDelete} disabled={!widget.impact.allowed} sx={{ mr: "auto" }}>Delete…</Button>
        <Button onClick={onDiscard} disabled={!unsaved}>Discard</Button>
        <Button type="submit" variant="contained" disabled={!unsaved}>Save</Button>
      </Box>
    </Box>
  );
}
