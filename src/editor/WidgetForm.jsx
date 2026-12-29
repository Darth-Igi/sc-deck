import {
  Box, Checkbox, FormControl, FormControlLabel, FormLabel, Radio, RadioGroup, TextField, Typography,
} from "@mui/material";
import ActionField from "./ActionField";
import { ButtonRow, FormFrame, MoveButton, MoveTo, Section } from "./FormParts";
import KeysField from "./KeysField";
import { formValues, opsFor, sendChanged } from "./draft";
import { widgetMoves } from "./structure";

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
export default function WidgetForm({ pages, panel, widget, draft, keyNames, onChange, onMove, onMoveToPanel, ...actions }) {
  const values = formValues(widget, draft);
  const has = (field) => widget.fields.includes(field);
  const moves = widgetMoves(pages, widget.id);
  const otherPanels = pages.flatMap((page) =>
    page.panels.filter((p) => p.id !== panel.id).map((p) => [p.id, `${page.title ?? page.id} → ${p.title ?? p.id}`]));
  return (
    <FormFrame unsaved={opsFor(widget, draft).length > 0} canDelete={widget.impact.allowed} {...actions}>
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
      <Section title="Position">
        <ButtonRow>
          {["up", "down"].map((way) => (
            <MoveButton key={way} label={`Move ${way}`} possible={moves[way]} onClick={() => onMove(way)} />
          ))}
        </ButtonRow>
        <MoveTo label="Move to panel" options={otherPanels} onMove={onMoveToPanel} />
        {panel.rows !== null && (
          <Typography variant="body2" color="text.secondary">
            This panel fills column by column, {panel.rows} per column. The widgets after it shift.
          </Typography>
        )}
      </Section>
    </FormFrame>
  );
}
