// Further fields of a widget: live state, states, value (always visible) and
// the rest under "More options".
import { Box, Button, Checkbox, FormControlLabel, ListSubheader, MenuItem, TextField, Typography } from "@mui/material";
import ActionField from "./ActionField";
import { ButtonRow, RadioField, Section } from "./FormParts";
import KeysField from "./KeysField";
import { GAUGE_VALUES } from "./newWidget";
import { hasDependents, masterOptions, moreCount } from "./options";
import { bindingKey, COUNTS, READY, STATES } from "./telemetryList";

const OWN = "Own setting from config.json";
const MAX_SPAN = 6; // configOptions.js
export const STATES_HELP = "2 to 6, separated by commas, in the order the keys step through them. Like 1ST, 3RD";

const Text = ({ label, value, onChange, ...more }) => (
  <TextField label={label} size="small" sx={{ maxWidth: "480px" }} value={value} onChange={(e) => onChange(e.target.value)} {...more} />
);

const Check = ({ label, checked, onChange, disabled }) => (
  <FormControlLabel
    label={label}
    disabled={disabled}
    control={<Checkbox size="small" checked={checked} onChange={(e) => onChange(e.target.checked)} />}
  />
);

/** options: [key, text][], a third entry starts a group. */
function Choice({ id, label, value, options, onChange, ...more }) {
  const items = options.flatMap(([key, text, group], i) => [
    ...(group && group !== options[i - 1]?.[2] ? [<ListSubheader key={`group ${group}`}>{group}</ListSubheader>] : []),
    <MenuItem key={key} value={key}>{text}</MenuItem>,
  ]);
  return (
    <TextField
      select
      id={id}
      label={label}
      size="small"
      sx={{ maxWidth: "480px" }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      SelectProps={{ displayEmpty: true }}
      InputLabelProps={{ shrink: true }}
      {...more}
    >
      {items}
    </TextField>
  );
}

/** Choice of a binding from the list. `saved`: may be one that is not in it. */
function BindingChoice({ list, saved, value, canBeNone = true, onChange, ...more }) {
  const known = new Map(list.map((entry) => [bindingKey(entry.binding), entry]));
  const savedKey = bindingKey(saved);
  const own = savedKey && !known.has(savedKey) ? [[savedKey, OWN]] : [];
  return (
    <Choice
      value={bindingKey(value)}
      options={[
        ...(canBeNone ? [["", "None"]] : []),
        ...own,
        ...[...known].map(([key, { label, group }]) => [key, label, group]),
      ]}
      onChange={(key) => onChange(key === "" ? null : key === savedKey ? saved : known.get(key).binding)}
      {...more}
    />
  );
}

export const LiveState = ({ saved = null, value, canBeNone, onChange }) => (
  <BindingChoice
    id="live-state"
    label="Live state"
    list={STATES}
    saved={saved}
    value={value}
    canBeNone={canBeNone}
    onChange={onChange}
    helperText="Shows the real state from the game instead of an assumed one."
  />
);

/** The fields a widget of this type is about. */
export function MainOptions({ widget, values, onChange }) {
  const has = (name) => Object.hasOwn(widget.options, name);
  const ownValue = has("value") && !GAUGE_VALUES.some(([path]) => path === widget.options.value);
  return (
    <>
      {has("telemetry") && (
        <LiveState
          saved={widget.options.telemetry}
          value={values.telemetry}
          canBeNone={widget.fields.includes("keys")}
          onChange={(telemetry) => onChange({ telemetry })}
        />
      )}
      {has("states") && <Text label="States" value={values.states} onChange={(states) => onChange({ states })} helperText={STATES_HELP} />}
      {has("value") && (
        <RadioField
          id="value-label"
          label="Shows"
          value={values.value}
          options={ownValue ? [...GAUGE_VALUES, [widget.options.value, OWN]] : GAUGE_VALUES}
          onChange={(value) => onChange({ value })}
        />
      )}
    </>
  );
}

function LongPress({ hold, hasKeys, keyNames, onChange }) {
  const set = (part) => onChange({ ...hold, ...part });
  return (
    <Section title="Long press">
      <Check label="Long press sends keys" checked={hold.on} disabled={!hasKeys && !hold.on} onChange={(on) => set({ on })} />
      {!hasKeys && <Typography variant="body2" color="text.secondary">Only for buttons with keys. Save the keys first.</Typography>}
      {hold.on && (
        <>
          <KeysField keys={hold.keys} keyNames={keyNames} empty="Same as a tap" onChange={(keys) => set({ keys })} />
          <Text label="Duration (ms)" value={hold.holdMs} onChange={(holdMs) => set({ holdMs })} helperText="100 to 5000. Empty = 800." />
          <Text label="Text on the button" value={hold.label} onChange={(label) => set({ label })} helperText='Like MAX, shown as "HOLD: MAX"' />
        </>
      )}
    </Section>
  );
}

function Counter({ count, saved, onChange }) {
  const own = saved.filter((path) => !COUNTS.some(([known]) => known === path)).map((path) => [path, path]);
  const paths = [...COUNTS, ...own];
  const toggle = (path, on) => onChange(paths.map(([p]) => p).filter((p) => (p === path ? on : count.includes(p))));
  return (
    <Section title="Counter">
      <ButtonRow>
        {paths.map(([path, text]) => (
          <Check key={path} label={text} checked={count.includes(path)} onChange={(on) => toggle(path, on)} />
        ))}
      </ButtonRow>
    </Section>
  );
}

export function MoreOptions({ pages, panel, widget, values, keyNames, open, onToggle, onChange }) {
  const has = (name) => Object.hasOwn(widget.options, name);
  const set = (name) => (value) => onChange({ [name]: value });
  const count = moreCount(widget);
  const states = has("states") ? values.states.split(",").map((s) => s.trim()).filter(Boolean) : [];
  const isMaster = has("requires") && hasDependents(pages, widget.id);
  const hasHalves = has("segments") && Boolean(values.segments.off.trim() && values.segments.on.trim());
  const maxSpan = Math.max(Math.min(MAX_SPAN, panel.columns ?? 1), has("span") ? values.span : 1);
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
      <Button onClick={onToggle} aria-expanded={open} sx={{ alignSelf: "flex-start" }}>
        {count ? `More options (${count} set)` : "More options"}
      </Button>
      {open && (
        <>
          {has("hold") && <LongPress hold={values.hold} hasKeys={Boolean(widget.keys)} keyNames={keyNames} onChange={set("hold")} />}
          {has("count") && <Counter count={values.count} saved={[widget.options.count ?? []].flat()} onChange={set("count")} />}
          {has("requires") && (
            <Choice
              id="requires"
              label="Only on together with"
              value={values.requires}
              options={[["", "None"], ...masterOptions(pages, widget)]}
              onChange={set("requires")}
              disabled={isMaster}
              helperText={isMaster ? "Other toggles depend on this one, so it cannot depend on another." : "Shows off and is disabled while the other toggle is off."}
            />
          )}
          {has("initial") && (widget.type === "cycle" ? (
            <Choice
              id="initial"
              label="Starts with"
              value={values.initial < states.length ? values.initial : 0}
              options={(states.length ? states : ["–"]).map((state, i) => [i, state])}
              onChange={set("initial")}
            />
          ) : <Check label="Starts switched on" checked={values.initial} onChange={set("initial")} />)}
          {has("segments") && (
            <Section title="Two halves">
              <Text label="Text for off" value={values.segments.off} onChange={(off) => onChange({ segments: { ...values.segments, off } })} />
              <Text
                label="Text for on"
                value={values.segments.on}
                onChange={(on) => onChange({ segments: { ...values.segments, on } })}
                helperText="Shows both states side by side, like SCM and NAV. Both empty = a normal switch."
              />
              <BindingChoice
                id="ready-when"
                label="Pulses until"
                list={READY}
                saved={widget.options.readyWhen}
                value={hasHalves ? values.readyWhen : null}
                onChange={set("readyWhen")}
                disabled={!hasHalves}
              />
            </Section>
          )}
          {has("action") && (
            <Box>
              <ActionField label="Linked action" value={values.action} onChange={set("action")} />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                The deck follows when you trigger this action with the joystick.
              </Typography>
            </Box>
          )}
          {["global", "onFoot", "spaceBefore"].some(has) && (
            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
              {has("global") && <Check label="Keeps its state when the ship changes" checked={values.global} onChange={set("global")} />}
              {has("onFoot") && <Check label="Usable on foot" checked={values.onFoot} onChange={set("onFoot")} />}
              {has("spaceBefore") && <Check label="Extra space above" checked={values.spaceBefore} onChange={set("spaceBefore")} />}
            </Box>
          )}
          {has("span") && (
            <Choice
              id="span"
              label="Width"
              value={values.span}
              options={Array.from({ length: maxSpan }, (_, i) => [i + 1, i === 0 ? "1 column" : `${i + 1} columns`])}
              onChange={set("span")}
            />
          )}
          {has("warn") && <Text label="Warn below (%)" value={values.warn} onChange={set("warn")} helperText="Empty = 20" />}
          {has("critical") && <Text label="Critical below (%)" value={values.critical} onChange={set("critical")} helperText="Empty = 10" />}
        </>
      )}
    </Box>
  );
}
