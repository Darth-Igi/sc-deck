import { Box, Button, Checkbox, FormControlLabel, TextField, Typography } from "@mui/material";
import ActionField from "./ActionField";
import { ButtonRow, FormFrame, MoveButton, MoveTo, RadioField, Section } from "./FormParts";
import KeysField from "./KeysField";
import { MainOptions, MoreOptions } from "./OptionFields";
import { formValues, opsFor, sendChanged } from "./draft";
import { optionValues } from "./options";
import { placeOptions, widgetMoves } from "./structure";

const ROLES = ["line", "active", "warn", "danger"]; // configEdit.js: ACCENT_ROLES
const CUSTOM_START = "#58c4e8";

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

export function SendFields({ widget, send, changed, keyNames, canSendNothing = false, onChange }) {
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
          options={[["keys", "Keys"], ["action", "Game action"], ...(canSendNothing ? [["none", "Nothing (display only)"]] : [])]}
        />
      )}
      {send.mode === "keys" ? (
        <KeysField keys={send.keys} keyNames={keyNames} onChange={(keys) => set({ keys })} />
      ) : send.mode === "action" && (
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
export default function WidgetForm({ pages, panel, widget, draft, keyNames, moreOpen, onToggleMore, onChange, onMove, onMoveToPlace, onRemoveKeys, ...actions }) {
  const values = formValues(widget, draft);
  const has = (field) => widget.fields.includes(field);
  const moves = widgetMoves(pages, widget.id);
  const options = {
    widget,
    values: optionValues(widget, draft?.options),
    onChange: (part) => onChange({ options: { ...draft?.options, ...part } }),
  };
  const hasSpareKeys = Boolean(widget.keys && widget.trigger) && ["button", "toggle"].includes(widget.type);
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
      {hasSpareKeys && (
        <Box>
          <Typography variant="body2" color="text.secondary">
            {widget.keys.join(" + ")} is still stored, a tap runs the game action only.
          </Typography>
          <Button size="small" onClick={onRemoveKeys}>Remove keys</Button>
        </Box>
      )}
      <MainOptions {...options} />
      <MoreOptions {...options} pages={pages} panel={panel} keyNames={keyNames} open={moreOpen} onToggle={onToggleMore} />
      <Section title="Position">
        <ButtonRow>
          {["up", "down"].map((way) => (
            <MoveButton key={way} label={`Move ${way}`} possible={moves[way]} onClick={() => onMove(way)} />
          ))}
        </ButtonRow>
        <MoveTo label="Move to panel" options={placeOptions(pages, panel.id)} onMove={onMoveToPlace} />
        {panel.rows !== null && (
          <Typography variant="body2" color="text.secondary">
            This panel fills column by column, {panel.rows} per column. The widgets after it shift.
          </Typography>
        )}
      </Section>
    </FormFrame>
  );
}
