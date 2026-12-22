// Pure logic (v2.22): cockpit warning lamps from the telemetry
// (vehicle.state.annunciators.*). Kept free of React so it can be
// unit-tested with plain Node (test/annunciators.test.mjs).
//
// Config (optional, top level):
//   "annunciators": { "enabled": true,
//                     "lamps": ["pwr", "wpn", { "key": "qdrv", "label": "QT" }] }
// Without "lamps" all ten are shown in cockpit order.

export const ANNUNCIATOR_KEYS = [
  "pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl",
];

const PREFIX = "vehicle.state.annunciators.";

/** Lamps to show: [{ key, label }], [] if disabled/absent. */
export function lampsOf(config) {
  if (!config || config.enabled === false) return [];
  const list = Array.isArray(config.lamps) ? config.lamps : ANNUNCIATOR_KEYS;
  return list.map((l) =>
    typeof l === "string"
      ? { key: l, label: l.toUpperCase() }
      : { key: l.key, label: l.label || l.key.toUpperCase() }
  );
}

/**
 * Lamp state from the telemetry: "unknown" (no data - not seated, no
 * game), "off", "nominal", "minor", "major".
 */
export function lampStateOf(values, key) {
  const v = values?.[PREFIX + key];
  switch (v) {
    case "ANNUNCIATOR_STATE_OFF": return "off";
    case "ANNUNCIATOR_STATE_NOMINAL": return "nominal";
    // 5.0 also flashes; the deck shows minor steady and lets major blink anyway
    case "ANNUNCIATOR_STATE_MINOR_ON":
    case "ANNUNCIATOR_STATE_MINOR_FLASHING": return "minor";
    case "ANNUNCIATOR_STATE_MAJOR_ON":
    case "ANNUNCIATOR_STATE_MAJOR_FLASHING": return "major";
    default: return "unknown"; // missing, null, UNSPECIFIED
  }
}
