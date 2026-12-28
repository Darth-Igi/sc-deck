// Pure logic (v2.24): which top view the ship view draws (docs/adr/0018).
// Unit-tested with plain Node (test/silhouettes.test.mjs).
//
// An outline is path data, never markup: { viewBox, hull: [d], details: [d] }.
// `hull` is the silhouette (fill, contour, clip path for the hull level),
// `details` are panel lines without fill. Nose up.
//
// Order: local outline (src/ships/assets/<CLASS>.svg, gitignored, by prefix
// like the logos) -> outline of the ship theme -> silhouette.shape of the
// theme -> SHAPE_BY_CLASS -> vehicle type -> fighter.
import { isPlainObject, themeChain } from "./resolve.js";

export const SHAPES = ["fighter", "freighter", "capital", "ground"];

// Own drawings, viewBox 0 0 100 100, the nose touches the middle of the top
// edge (anchor of the light cone)
export const BASE_SHAPES = {
  fighter: {
    viewBox: "0 0 100 100",
    hull: [
      "M50 0L56 22L58 44L90 70L92 80L62 78L60 92L54 100L46 100L40 92L38 78L8 80L10 70L42 44L44 22Z",
    ],
    details: ["M50 10L50 60", "M42 44L58 44", "M44 78L56 78"],
  },
  freighter: {
    viewBox: "0 0 100 100",
    hull: [
      "M50 0L60 6L64 20L64 40L80 44L84 60L80 76L66 78L66 92L58 100L42 100L34 92L34 78L20 76L16 60L20 44L36 40L36 20L40 6Z",
    ],
    details: ["M40 20L60 20", "M36 40L64 40", "M36 78L64 78", "M50 20L50 92"],
  },
  capital: {
    viewBox: "0 0 100 100",
    hull: [
      "M50 0L58 10L62 30L64 60L74 70L74 86L64 90L62 100L38 100L36 90L26 86L26 70L36 60L38 30L42 10Z",
    ],
    details: ["M42 30L58 30", "M40 60L60 60", "M50 10L50 96", "M36 86L64 86"],
  },
  ground: {
    viewBox: "0 0 100 100",
    hull: [
      "M50 0L66 6L70 14L70 88L64 98L36 98L30 88L30 14L34 6Z",
      "M18 18L30 18L30 38L18 38Z",
      "M70 18L82 18L82 38L70 38Z",
      "M18 66L30 66L30 86L18 86Z",
      "M70 66L82 66L82 86L70 86Z",
    ],
    details: ["M34 30L66 30", "M34 60L66 60"],
  },
};

// Vehicle class prefix -> base shape, only the exceptions from the fighter
export const SHAPE_BY_CLASS = {
  RSI_Constellation: "freighter",
  MISC_Starfarer: "freighter",
  MISC_Freelancer: "freighter",
  DRAK_Caterpillar: "freighter",
  CRUS_Starlifter: "freighter",
  AEGS_Idris: "capital",
  AEGS_Reclaimer: "capital",
  RSI_Polaris: "capital",
  ANVL_Carrack: "capital",
};

const GROUND_TYPES = new Set(["VEHICLE_TYPE_GROUND", "VEHICLE_TYPE_GRAVLEV", "VEHICLE_TYPE_BOAT"]);
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;
const MAX_HULL = 8;
const MAX_DETAILS = 2000;
const MAX_CHARS = 200000;
// whole file, checked before any parsing (the regexes are not linear on odd input)
export const MAX_SVG_CHARS = 1000000;

function viewBoxOk(v) {
  if (typeof v !== "string") return false;
  const n = v.trim().split(/[\s,]+/).map(Number);
  return n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0;
}

const pathsOk = (list, min, max) =>
  Array.isArray(list) &&
  list.length >= min &&
  list.length <= max &&
  list.every((d) => typeof d === "string" && PATH_DATA.test(d));

/** A valid outline: { viewBox: "x y w h", hull: 1-8 paths, details: 0-2000 paths }. */
export function isOutline(o) {
  if (!isPlainObject(o) || !viewBoxOk(o.viewBox)) return false;
  const details = o.details ?? [];
  if (!pathsOk(o.hull, 1, MAX_HULL) || !pathsOk(details, 0, MAX_DETAILS)) return false;
  return [...o.hull, ...details].reduce((sum, d) => sum + d.length, 0) <= MAX_CHARS;
}

const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
function attrsOf(tag) {
  const out = {};
  for (const m of tag.matchAll(ATTR)) out[m[1]] = m[2] ?? m[3];
  return out;
}

/**
 * Ship SVG (own drawing or converter output) -> outline, null if unusable.
 * No DOM: only the viewBox of <svg> and the d of <path class="hull|detail">
 * are taken over, paths with a transform are skipped, everything else
 * (scripts, styles, handlers) is ignored.
 */
export function parseShipSvg(text) {
  if (typeof text !== "string" || text.length > MAX_SVG_CHARS) return null;
  const svgTag = text.match(/<svg\b[^>]*>/i);
  if (!svgTag) return null;
  const viewBox = attrsOf(svgTag[0]).viewBox;
  const hull = [];
  const details = [];
  for (const m of text.matchAll(/<path\b[^>]*>/gi)) {
    const a = attrsOf(m[0]);
    if (a.transform !== undefined || typeof a.d !== "string") continue;
    const classes = (a.class ?? "").split(/\s+/);
    if (classes.includes("hull")) hull.push(a.d.trim());
    else if (classes.includes("detail")) details.push(a.d.trim());
  }
  const outline = { viewBox: viewBox?.trim(), hull, details };
  return isOutline(outline) ? outline : null;
}

const withDetails = (o) => ({ viewBox: o.viewBox, hull: o.hull, details: o.details ?? [] });

/**
 * Top view for a vehicle: { shape: "fighter"|…|"custom"|"local", viewBox, hull, details }.
 * slot = theme.silhouette ({ shape, outline }), local = { [class prefix]: outline }.
 */
export function silhouetteOf(vehicleClass, vehicleType, slot, local = {}) {
  const localKeys = themeChain(vehicleClass, local ?? {}).filter((k) => isOutline(local[k]));
  if (localKeys.length) return { shape: "local", ...withDetails(local[localKeys[localKeys.length - 1]]) };
  if (isOutline(slot?.outline)) return { shape: "custom", ...withDetails(slot.outline) };
  let shape = SHAPES.includes(slot?.shape) ? slot.shape : null;
  if (!shape) {
    const chain = themeChain(vehicleClass, SHAPE_BY_CLASS);
    shape = chain.length ? SHAPE_BY_CLASS[chain[chain.length - 1]] : null;
  }
  if (!shape) shape = GROUND_TYPES.has(vehicleType) ? "ground" : "fighter";
  return { shape, ...withDetails(BASE_SHAPES[shape]) };
}
