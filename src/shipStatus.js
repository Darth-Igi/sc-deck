// Pure logic (v2.24): ship status for the ship view in the shield widget -
// hull, shield state, gear, lights, hit detection and the shield arcs.
// Unit-tested with plain Node (test/shipStatus.test.mjs).
// Rules: docs/adr/0019 (hits), docs/adr/0020 (status).

const V = "vehicle.state.";
const S = `${V}shields.`;
const GEAR = `${V}flight.state.gear`;
const DEPLOY = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_";

export const HULL_WARN = 0.5;
export const HULL_CRITICAL = 0.25;
// one 1 % step (telemetry.js rounds to 0.01): under fire a face falls in steps
export const SHIELD_HIT_DROP = 0.01;
export const HULL_HIT_DROP = 0.01;
export const FLASH_MS = 600;
export const HULL_LOSS_MS = 1000;

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v) => Math.min(Math.max(v, 0), 1);
const round3 = (x) => Math.round(x * 1000) / 1000;
const numberOrNull = (v) => (isNumber(v) ? v : null);

/** { ratio, level: "ok" | "damaged" | "critical" }, null if unknown. */
export function hullOf(values) {
  const v = values?.[`${V}health`];
  if (!isNumber(v)) return null;
  const ratio = clamp(v);
  return { ratio, level: ratio < HULL_CRITICAL ? "critical" : ratio < HULL_WARN ? "damaged" : "ok" };
}

// panel lines of the silhouette: solid from here up, below it with gaps
export const HULL_DASH_FROM = 0.9;
export const HULL_DASH_PERIOD = 6; // dash + gap in px
export const HULL_DASH_MIN = 0.2;  // smallest share of the dash

/** stroke-dasharray of the panel lines: the dash is the hull's share of the period. null = solid. */
export function hullDash(ratio) {
  if (!isNumber(ratio) || ratio >= HULL_DASH_FROM) return null;
  const tenths = Math.round(HULL_DASH_PERIOD * 10 * Math.max(ratio, HULL_DASH_MIN));
  return `${tenths / 10} ${(HULL_DASH_PERIOD * 10 - tenths) / 10}`;
}

export const SHIELD_LOW = 0.4;
export const SHIELD_CRITICAL = 0.2;

/** Color tier of a shield ratio: "ok" | "low" | "critical" (limits inclusive), null if unknown. */
export function shieldTierOf(ratio) {
  if (!isNumber(ratio)) return null;
  return ratio <= SHIELD_CRITICAL ? "critical" : ratio <= SHIELD_LOW ? "low" : "ok";
}

/** "unknown" | "off" | "on" - switched off (NAV, quantum) is not shot down. */
export function shieldStateOf(values) {
  if (!isNumber(values?.[`${S}level`])) return "unknown";
  return values[`${V}power.shield_generators`] === false ? "off" : "on";
}

/** "down" | "moving" | "up", null if unknown. */
export function gearOf(values) {
  const v = values?.[GEAR];
  if (v === `${DEPLOY}DEPLOYED`) return "down";
  if (v === `${DEPLOY}DEPLOYING` || v === `${DEPLOY}RETRACTING`) return "moving";
  if (v === `${DEPLOY}RETRACTED`) return "up";
  return null;
}

/** true | false, null if unknown. */
export function lightsOf(values) {
  const v = values?.[`${V}lights_enabled`];
  return typeof v === "boolean" ? v : null;
}

// ---- Hit detection (docs/adr/0019) ----

export function initialHitTrack() {
  return {
    vehicleClass: null,
    generators: undefined,
    shield: null,
    faces: [null, null, null, null],
    hull: null,
    shieldHitAt: null,
    faceHitAt: [null, null, null, null],
    hullHitAt: null,
    hullLossFrom: null,
  };
}

const dropped = (before, now, min) => before !== null && now !== null && round3(before - now) >= min;

/**
 * Next track after a telemetry update. A drop of the shield (total or one
 * face) by SHIELD_HIT_DROP while the generators are not off, or of the hull
 * by HULL_HIT_DROP, is a hit. Same reference when nothing relevant changed.
 */
export function trackHits(prev, values, now) {
  const vehicleClass = values?.[`${V}class_name`] ?? null;
  const generators = values?.[`${V}power.shield_generators`];
  const shield = numberOrNull(values?.[`${S}level`]);
  const faces = [0, 1, 2, 3].map((i) => numberOrNull(values?.[`${S}faces.${i}`]));
  const hull = numberOrNull(values?.[`${V}health`]);

  const same =
    vehicleClass === prev.vehicleClass &&
    generators === prev.generators &&
    shield === prev.shield &&
    hull === prev.hull &&
    faces.every((f, i) => f === prev.faces[i]);
  if (same) return prev;

  const next = { ...prev, vehicleClass, generators, shield, faces, hull, faceHitAt: [...prev.faceHitAt] };
  // another ship: new base values, no hit; running flashes run out
  if (vehicleClass !== prev.vehicleClass) {
    next.hullLossFrom = null;
    return next;
  }

  const shieldsOn = prev.generators !== false && generators !== false;
  if (shieldsOn) {
    if (dropped(prev.shield, shield, SHIELD_HIT_DROP)) next.shieldHitAt = now;
    faces.forEach((f, i) => {
      if (dropped(prev.faces[i], f, SHIELD_HIT_DROP)) next.faceHitAt[i] = now;
    });
  }
  if (dropped(prev.hull, hull, HULL_HIT_DROP)) {
    const running = prev.hullHitAt !== null && now - prev.hullHitAt < HULL_LOSS_MS && prev.hullLossFrom !== null;
    next.hullLossFrom = running ? Math.max(prev.hullLossFrom, prev.hull) : prev.hull;
    next.hullHitAt = now;
  }
  return next;
}

const on = (hitAt, now, ms) => hitAt !== null && now - hitAt < ms;

/** What flashes right now: { shield, faces: [bool x4], hull, hullLossFrom }. */
export function flashesOf(track, now, ms = FLASH_MS) {
  const faces = track.faceHitAt.map((at) => on(at, now, ms));
  return {
    shield: on(track.shieldHitAt, now, ms) || faces.some(Boolean),
    faces,
    hull: on(track.hullHitAt, now, ms),
    hullLossFrom: on(track.hullHitAt, now, HULL_LOSS_MS) ? track.hullLossFrom : null,
  };
}

// ---- Shield arcs (docs/adr/0020) ----

// middle of each side in degrees, clockwise from the nose (up)
const CENTER = { all: 0, front: 0, right: 90, back: 180, left: 270 };
const GAP = 6;

/**
 * SVG path of the shield arc of one side on the ellipse `box`
 * ({ cx, cy, rx, ry }). The arc shrinks towards the middle of its side as
 * the ratio drops. count = number of faces (1, 2 or 4). "" for an empty one.
 */
export function arcPath(side, ratio, box, count) {
  if (!isNumber(ratio) || ratio <= 0 || !(side in CENTER)) return "";
  const n = side === "all" ? 1 : count === 4 ? 4 : 2;
  const span = 360 / n - (n === 1 ? 0 : GAP);
  const half = (span / 2) * clamp(ratio);
  const { cx, cy, rx, ry } = box;
  const at = (deg) => {
    const a = (deg * Math.PI) / 180;
    return `${(cx + rx * Math.sin(a)).toFixed(1)} ${(cy - ry * Math.cos(a)).toFixed(1)}`;
  };
  const c = CENTER[side];
  // four pieces: one SVG arc cannot close a full circle
  const points = [-1, -0.5, 0, 0.5, 1].map((k) => at(c + k * half));
  const arc = `A${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 1 `;
  return `M${points[0]}${points.slice(1).map((p) => `${arc}${p}`).join("")}`;
}
