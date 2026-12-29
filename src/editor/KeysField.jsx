import { useEffect, useRef, useState } from "react";
import { Autocomplete, Box, Button, TextField, Typography } from "@mui/material";
import { addKey, withKey } from "./keyCapture";

const PROBLEMS = {
  windows: "Windows keys are not allowed.",
  unsupported: "This key is not supported.",
  "too-many": "At most 4 keys at once.",
};

/** Key combo: record it by pressing the keys or pick them from the list. */
export default function KeysField({ keys, keyNames, empty = "None", onChange }) {
  const [recording, setRecording] = useState(false);
  const [problem, setProblem] = useState(null);
  const [search, setSearch] = useState("");
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });

  useEffect(() => {
    if (!recording) return undefined;
    let combo = []; // the first key replaces the old combo
    const down = new Set();
    const keepFromPage = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const onKeyDown = (e) => {
      keepFromPage(e);
      if (e.repeat) return; // also the Enter key that started the recording
      const result = addKey(combo, e);
      setProblem(result.problem);
      if (result.problem) return;
      down.add(e.code);
      combo = result.keys;
      onChangeRef.current(combo);
    };
    const onKeyUp = (e) => {
      keepFromPage(e);
      if (down.delete(e.code) && down.size === 0) setRecording(false);
    };
    // Without the focus the key-up would never arrive (Alt+Tab)
    const onBlur = () => setRecording(false);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [recording]);

  const toggleRecording = () => {
    setProblem(null);
    setRecording((on) => !on);
  };

  const pick = (name) => {
    if (!name) return;
    const result = withKey(keys, name);
    setProblem(result.problem);
    if (!result.problem) onChange(result.keys);
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
        <Box
          data-testid="combo"
          sx={{ minWidth: "200px", px: 1.5, py: 1, border: "1px solid", borderRadius: 1, borderColor: recording ? "primary.main" : "divider" }}
        >
          {keys.length ? keys.join(" + ") : empty}
        </Box>
        <Button variant="outlined" onClick={toggleRecording}>{recording ? "Stop recording" : "Record keys"}</Button>
        <Button onClick={() => { setProblem(null); onChange([]); }} disabled={!keys.length}>Clear keys</Button>
      </Box>
      <Typography variant="body2" color={problem ? "error" : "text.secondary"}>
        {problem ? PROBLEMS[problem] : recording
          ? "Press the keys together, then let go."
          : "Names follow the position on a US keyboard, like in the game: the German Z key is called Y."}
      </Typography>
      <Autocomplete
        size="small"
        sx={{ width: "320px" }}
        options={keyNames}
        value={null}
        inputValue={search}
        onInputChange={(_e, text, reason) => setSearch(reason === "input" ? text : "")}
        onChange={(_e, name) => pick(name)}
        autoHighlight
        renderInput={(params) => <TextField {...params} label="Add key" />}
      />
    </Box>
  );
}
