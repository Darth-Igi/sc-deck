import { MenuItem, TextField, Typography } from "@mui/material";
import { FormFrame } from "./FormParts";
import { RadioField, SendFields } from "./WidgetForm";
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
        <SendFields widget={{ fields: fieldsOf(type) }} send={send} keyNames={keyNames} onChange={(next) => onChange({ send: next })} />
      )}
      {type === "cycle" && text("states", "States", { helperText: "2 to 6, separated by commas, in the order the keys step through them. Like 1ST, 3RD" })}
      {type === "gauge" && (
        <RadioField id="value-label" label="Shows" value={values.value} options={GAUGE_VALUES} onChange={(value) => onChange({ value })} />
      )}
    </FormFrame>
  );
}
