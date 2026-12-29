import { Autocomplete, TextField } from "@mui/material";
import { GAME_ACTIONS } from "./gameActionList";

const CATEGORY = new Map(Object.entries(GAME_ACTIONS).flatMap(([category, names]) => names.map((n) => [n, category])));
const OPTIONS = [...CATEGORY.keys()];

/** Name of a game action: suggestions from the list, other names are allowed. */
export default function ActionField({ label, value, onChange }) {
  const name = value.trim();
  const unknown = name !== "" && !CATEGORY.has(name);
  return (
    <Autocomplete
      freeSolo
      size="small"
      sx={{ maxWidth: "480px" }}
      options={OPTIONS}
      groupBy={(option) => CATEGORY.get(option).replaceAll("_", " ")}
      value={value}
      inputValue={value}
      onInputChange={(_e, text) => onChange(text)}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          helperText={unknown ? "This name is not in the list. It only works if the game knows it." : undefined}
        />
      )}
    />
  );
}
