import { MenuItem, TextField, Typography } from "@mui/material";
import { FormFrame, RadioField } from "./FormParts";
import { LiveState, STATES_HELP } from "./OptionFields";
import { SendFields } from "./WidgetForm";
import { fieldsOf, GAUGE_VALUES, newWidgetValues, WIDGET_TYPES } from "./newWidget";
import { placeOf, placeOptions } from "./structure";

/** Form for a new widget. A new panel or page starts with its first widget. */
export default function NewWidgetForm({ pages, draft, keyNames, onChange, ...actions }) {
  const values = newWidgetValues(draft);
  const { type, place, send } = values;
  const to = placeOf(pages, place);
  const text = (name, label, more) => (
    <TextField
      label={label}
      size="small"
      sx={{ maxWidth: "480px" }}
      value={values[name]}
      onChange={(e) => onChange({ [name]: e.target.value })}
      {...more}
    />
  );
  return (
    <FormFrame unsaved={to !== null} saveLabel="Create" {...actions}>
      <Typography component="h2" sx={{ fontSize: "18px", fontWeight: 600 }}>New widget</Typography>
      <RadioField id="type-label" label="Type" value={type} options={WIDGET_TYPES} onChange={(next) => onChange({ type: next })} />
      {text("label", "Label")}
      <TextField
        select
        id="new-place"
        label="Place"
        size="small"
        sx={{ maxWidth: "480px" }}
        value={to ? place : ""}
        onChange={(e) => onChange({ place: e.target.value })}
        helperText={to ? undefined : "Choose a place."}
      >
        {placeOptions(pages).map(([key, name]) => <MenuItem key={key} value={key}>{name}</MenuItem>)}
      </TextField>
      {to?.newPage && text("pageTitle", "Page title")}
      {to?.newPanel && text("panelTitle", "Panel title")}
      {fieldsOf(type).length > 0 && (
        <SendFields
          widget={{ fields: fieldsOf(type) }}
          send={send}
          keyNames={keyNames}
          canSendNothing={type === "toggle"}
          onChange={(next) => onChange({ send: next })}
        />
      )}
      {type === "toggle" && <LiveState value={values.telemetry} onChange={(telemetry) => onChange({ telemetry })} />}
      {type === "cycle" && text("states", "States", { helperText: STATES_HELP })}
      {type === "gauge" && (
        <RadioField id="value-label" label="Shows" value={values.value} options={GAUGE_VALUES} onChange={(value) => onChange({ value })} />
      )}
      <Typography variant="body2" color="text.secondary">
        More options, like a long press or a dependency, appear after you create the widget.
      </Typography>
    </FormFrame>
  );
}
