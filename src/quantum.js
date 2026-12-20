// Pure logic (v2.24): phase of the quantum drive from the telemetry.
// Unit-tested with plain Node (test/quantum.test.mjs).

const Q = "vehicle.state.quantum_travel.";
const MASTER_MODE = "vehicle.state.master_mode.mode";
const STATE = "QUANTUM_TRAVEL_STATE_";

const PHASES = { OFF: "off", ALIGNING: "aligning", TRAVELING: "traveling", COOLDOWN: "cooldown" };

const numberOr = (v, fallback) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

const clamp = (v) => Math.min(Math.max(v, 0), 1);

// The game only says IDLE until the jump starts: spooling needs NAV mode,
// calibrating a target
function idlePhase(mode, spool, calibration, destination) {
  if (mode && mode !== "VEHICLE_MASTER_MODE_NAVIGATION") return "standby";
  if (spool < 1) return "spooling";
  if (calibration >= 1) return "ready";
  return calibration > 0 || destination ? "calibrating" : "spooled";
}

/** { phase, spool, calibration, destination, eta, distance } */
export function quantumOf(values) {
  const v = values ?? {};
  const spool = clamp(numberOr(v[`${Q}spool_ratio`], 0));
  const calibration = clamp(numberOr(v[`${Q}calibration_ratio`], 0));
  const destination = v[`${Q}destination.display_name`] || null;
  const state = String(v[`${Q}state`] ?? "").replace(STATE, "");
  const phase = state === "IDLE"
    ? idlePhase(v[MASTER_MODE], spool, calibration, destination)
    : PHASES[state] ?? "unknown";
  return {
    phase,
    spool,
    calibration,
    destination,
    eta: numberOr(v[`${Q}eta_seconds`], null),
    distance: numberOr(v[`${Q}remaining_distance_m`], null),
  };
}

/** Phases in which the engage action does something: jump or abort. */
export const canEngage = (phase) => ["ready", "aligning", "traveling"].includes(phase);

const two = (n) => String(n).padStart(2, "0");

export function formatEta(seconds) {
  if (seconds === null || seconds === undefined) return "--:--";
  const s = Math.max(Math.round(seconds), 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

export function formatDistance(m) {
  if (m === null || m === undefined) return "--";
  // thresholds on the rounded value: never "1000 Mm"
  if (Math.round(m / 1e6) >= 1000) return `${(m / 1e9).toFixed(2)} Gm`;
  if (Math.round(m / 1e3) >= 1000) return `${Math.round(m / 1e6)} Mm`;
  return `${Math.round(m / 1e3)} km`;
}
