// Pure logic (v2.24): telemetry ratios for the gauge and shield widgets.
// Unit-tested with plain Node (test/gauges.test.mjs).

const SHIELDS = "vehicle.state.shields.";
const FACE_LOW = 0.25;
// order of the faces by their number (layout of the ship)
const SIDES = { 1: ["all"], 2: ["front", "back"], 4: ["front", "back", "left", "right"] };

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v) => Math.min(Math.max(v, 0), 1);

/** { ratio: 0..1, level: "ok" | "low" | "critical" }, null if unknown. */
export function gaugeOf(widget, values) {
  const v = values?.[widget.value];
  if (!isNumber(v)) return null;
  const { warn = 0.2, critical = 0.1 } = widget;
  const ratio = clamp(v);
  return { ratio, level: ratio < critical ? "critical" : ratio < warn ? "low" : "ok" };
}

/** { level, faces: [{ side, ratio, low }] }, null without shield data. */
export function shieldsOf(values) {
  const level = values?.[`${SHIELDS}level`];
  if (!isNumber(level)) return null;
  const ratios = [0, 1, 2, 3].map((i) => values[`${SHIELDS}faces.${i}`]).filter(isNumber).map(clamp);
  const faces = (SIDES[ratios.length] ?? []).map((side, i) => ({
    side,
    ratio: ratios[i],
    low: ratios[i] < FACE_LOW,
  }));
  return { level: clamp(level), faces };
}

export const percent = (ratio) => (isNumber(ratio) ? `${Math.round(ratio * 100)} %` : "--");
