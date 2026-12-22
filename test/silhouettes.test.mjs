// Unit tests: node --test test/silhouettes.test.mjs
// Ship silhouette in the shield widget: base shapes, outlines of ship themes,
// local outlines from SVG files (ADR 0018).
// Spec: docs/plan-schiffsdarstellung.md, section 1 (and section 3 for the themes).
import { test } from "node:test";
import assert from "assert";
import defaultTheme from "../src/themes/default.js";
import { SHIP_THEMES } from "../src/themes/registry.js";
import { resolveTheme } from "../src/themes/resolve.js";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/themes/silhouettes.js");

const SPACESHIP = "VEHICLE_TYPE_SPACESHIP";
const NO_SLOT = { shape: null, outline: null };
const outline = (d = "M50 0 L100 100 L0 100 Z", details = []) => ({ viewBox: "0 0 100 100", hull: [d], details });
const A = outline("M50 0 L90 100 L10 100 Z", ["M50 10 L50 90"]);
const B = outline("M50 0 L70 100 L30 100 Z");
const slotOf = (cls) => resolveTheme(cls, SHIP_THEMES, defaultTheme).silhouette;

// ---- constants ---------------------------------------------------------------

test("SHAPES: fighter, freighter, capital, ground", async () => {
  const { SHAPES } = await load();
  assert.deepStrictEqual(SHAPES, ["fighter", "freighter", "capital", "ground"]);
});

test("BASE_SHAPES: one outline per shape, all pass isOutline", async () => {
  const { SHAPES, BASE_SHAPES, isOutline } = await load();
  assert.deepStrictEqual(Object.keys(BASE_SHAPES).sort(), [...SHAPES].sort());
  for (const s of SHAPES) assert.ok(isOutline(BASE_SHAPES[s]), s);
  assert.strictEqual(BASE_SHAPES.fighter.viewBox, "0 0 100 100");
});

test("SHAPE_BY_CLASS: the start entries, only exceptions from the fighter", async () => {
  const { SHAPES, SHAPE_BY_CLASS } = await load();
  for (const k of ["RSI_Constellation", "MISC_Starfarer", "MISC_Freelancer", "DRAK_Caterpillar", "CRUS_Starlifter"])
    assert.strictEqual(SHAPE_BY_CLASS[k], "freighter", k);
  for (const k of ["AEGS_Idris", "AEGS_Reclaimer", "RSI_Polaris", "ANVL_Carrack"])
    assert.strictEqual(SHAPE_BY_CLASS[k], "capital", k);
  for (const [k, v] of Object.entries(SHAPE_BY_CLASS)) {
    assert.ok(SHAPES.includes(v), `${k}: ${v}`);
    assert.notStrictEqual(v, "fighter", `${k}: fighter is the default, no entry needed`);
  }
});

// ---- isOutline ---------------------------------------------------------------

test("isOutline: a valid outline", async () => {
  const { isOutline } = await load();
  assert.strictEqual(isOutline(A), true);
  assert.strictEqual(isOutline(outline("M1e2 0 l-5.5,3.25 h1 v1 c1 1 2 2 3 3 s1 1 2 2 q1 1 2 2 t1 1 a5 5 0 0 1 2 2 z")), true);
  assert.strictEqual(isOutline({ viewBox: "-10 -20.5 30 40", hull: ["M0 0Z"], details: [] }), true);
});

test("isOutline: only plain objects", async () => {
  const { isOutline } = await load();
  class O { constructor() { Object.assign(this, A); } }
  for (const v of [null, undefined, "M0 0Z", 42, [A], new O(), Object.assign(new Map(), A)])
    assert.strictEqual(isOutline(v), false, String(v));
});

test("isOutline: viewBox of four finite numbers, width and height above 0", async () => {
  const { isOutline } = await load();
  for (const vb of ["0 0 100", "0 0 100 100 5", "0 0 0 100", "0 0 100 0", "0 0 -10 100", "0 0 a 100",
    "0 0 Infinity 100", "", undefined, null, [0, 0, 100, 100]])
    assert.strictEqual(isOutline({ ...A, viewBox: vb }), false, JSON.stringify(vb));
});

test("isOutline: hull 1 to 8 strings", async () => {
  const { isOutline } = await load();
  assert.strictEqual(isOutline({ ...A, hull: [] }), false, "no hull");
  assert.strictEqual(isOutline({ ...A, hull: Array(8).fill("M0 0Z") }), true, "8");
  assert.strictEqual(isOutline({ ...A, hull: Array(9).fill("M0 0Z") }), false, "9");
  assert.strictEqual(isOutline({ ...A, hull: "M0 0Z" }), false, "string instead of a list");
  assert.strictEqual(isOutline({ ...A, hull: [42] }), false, "number");
  assert.strictEqual(isOutline({ ...A, hull: undefined }), false, "missing");
});

test("isOutline: details 0 to 2000 strings", async () => {
  const { isOutline } = await load();
  assert.strictEqual(isOutline({ ...A, details: [] }), true, "none");
  assert.strictEqual(isOutline({ ...A, details: Array(2000).fill("M0 0L1 1") }), true, "2000");
  assert.strictEqual(isOutline({ ...A, details: Array(2001).fill("M0 0L1 1") }), false, "2001");
  assert.strictEqual(isOutline({ ...A, details: [null] }), false, "null");
  assert.strictEqual(isOutline({ ...A, details: "M0 0L1 1" }), false, "string instead of a list");
});

test("isOutline: path data only from path commands, digits and separators", async () => {
  const { isOutline } = await load();
  for (const d of ["M0 0 X10 10", "M0 0 url(#x)", "M0 0<script>", "M0 0;L1 1", "M0 0 L1 1\"", "M0 0 B1"]) {
    assert.strictEqual(isOutline({ ...A, hull: [d] }), false, `hull ${d}`);
    assert.strictEqual(isOutline({ ...A, details: [d] }), false, `detail ${d}`);
  }
});

test("isOutline: at most 200 000 characters of path data together", async () => {
  const { isOutline } = await load();
  const path = (n) => "M" + "0".repeat(n - 1);
  assert.strictEqual(isOutline({ ...A, hull: [path(100000)], details: [path(100000)] }), true, "200 000");
  assert.strictEqual(isOutline({ ...A, hull: [path(100000)], details: [path(100001)] }), false, "200 001");
});

// ---- parseShipSvg ------------------------------------------------------------

const SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="200" height="300">
  <path class="hull" d="M100 0 L200 300 L0 300 Z"/>
  <path class="detail" d="M100 50 L100 250"/>
  <path class="detail" d="M50 200 L150 200"/>
</svg>`;

test("parseShipSvg: viewBox, hull and details of a valid file", async () => {
  const { parseShipSvg } = await load();
  assert.deepStrictEqual(parseShipSvg(SVG), {
    viewBox: "0 0 200 300",
    hull: ["M100 0 L200 300 L0 300 Z"],
    details: ["M100 50 L100 250", "M50 200 L150 200"],
  });
});

test("parseShipSvg: the result passes isOutline", async () => {
  const { parseShipSvg, isOutline } = await load();
  assert.ok(isOutline(parseShipSvg(SVG)));
});

test("parseShipSvg: without viewBox -> null", async () => {
  const { parseShipSvg } = await load();
  assert.strictEqual(parseShipSvg(SVG.replace(' viewBox="0 0 200 300"', "")), null);
});

test("parseShipSvg: without a hull path -> null", async () => {
  const { parseShipSvg } = await load();
  assert.strictEqual(parseShipSvg(SVG.replace('class="hull"', 'class="detail"')), null);
  assert.strictEqual(parseShipSvg(`<svg viewBox="0 0 10 10"></svg>`), null);
  assert.strictEqual(parseShipSvg(""), null);
});

test("parseShipSvg: path data with letters outside the list -> null", async () => {
  const { parseShipSvg } = await load();
  assert.strictEqual(parseShipSvg(SVG.replace("L200 300", "X200 300")), null, "hull");
  assert.strictEqual(parseShipSvg(SVG.replace("L100 250", "url(#a)")), null, "detail");
});

test("parseShipSvg: script, style and onload are not taken over", async () => {
  const { parseShipSvg } = await load();
  const evil = `<svg viewBox="0 0 10 10" onload="alert(1)">
    <style>path { fill: red }</style>
    <script>alert(2)</script>
    <path class="hull" style="fill:url(javascript:alert(3))" onload="alert(4)" d="M5 0 L10 10 L0 10 Z"/>
  </svg>`;
  const o = parseShipSvg(evil);
  assert.deepStrictEqual(o, { viewBox: "0 0 10 10", hull: ["M5 0 L10 10 L0 10 Z"], details: [] });
  assert.ok(!/alert|script|style|onload/i.test(JSON.stringify(o)));
});

test("parseShipSvg: single and double quotes", async () => {
  const { parseShipSvg } = await load();
  const single = `<svg viewBox='0 0 10 10'><path class='hull' d='M5 0 L10 10 L0 10 Z'/><path class='detail' d='M5 2 L5 8'/></svg>`;
  assert.deepStrictEqual(parseShipSvg(single), { viewBox: "0 0 10 10", hull: ["M5 0 L10 10 L0 10 Z"], details: ["M5 2 L5 8"] });
});

test("parseShipSvg: attributes in any order", async () => {
  const { parseShipSvg } = await load();
  const text = `<svg width="10" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" height="10">
    <path d="M5 0 L10 10 L0 10 Z" fill="none" class="hull" />
    <path stroke="red" d="M5 2 L5 8" class="detail"></path>
  </svg>`;
  assert.deepStrictEqual(parseShipSvg(text), { viewBox: "0 0 10 10", hull: ["M5 0 L10 10 L0 10 Z"], details: ["M5 2 L5 8"] });
});

test("parseShipSvg: paths with transform and everything else are ignored", async () => {
  const { parseShipSvg } = await load();
  const text = `<svg viewBox="0 0 10 10">
    <path class="hull" transform="translate(5 5)" d="M1 1 L2 2 Z"/>
    <path class="hull" d="M5 0 L10 10 L0 10 Z"/>
    <path d="M0 0 L1 1"/>
    <path class="other" d="M0 0 L2 2"/>
    <polygon class="hull" points="0,0 1,1 0,1"/>
    <rect class="detail" x="1" y="1" width="2" height="2"/>
    <path class="detail" transform="rotate(10)" d="M0 0 L3 3"/>
  </svg>`;
  assert.deepStrictEqual(parseShipSvg(text), { viewBox: "0 0 10 10", hull: ["M5 0 L10 10 L0 10 Z"], details: [] });
});

test("parseShipSvg: the only hull has a transform -> null", async () => {
  const { parseShipSvg } = await load();
  assert.strictEqual(parseShipSvg(`<svg viewBox="0 0 10 10"><path class="hull" transform="scale(2)" d="M0 0 L5 5 Z"/></svg>`), null);
});

// ---- silhouetteOf ------------------------------------------------------------

test("silhouetteOf: KRIG_L21_Wolf as a spaceship -> fighter", async () => {
  const { silhouetteOf, BASE_SHAPES } = await load();
  assert.deepStrictEqual(silhouetteOf("KRIG_L21_Wolf", SPACESHIP, NO_SLOT), { shape: "fighter", ...BASE_SHAPES.fighter });
  assert.strictEqual(silhouetteOf("KRIG_L21_Wolf", SPACESHIP, slotOf("KRIG_L21_Wolf")).shape, "fighter");
});

test("silhouetteOf: ORIG_m80 with the M80 theme -> custom", async () => {
  const { silhouetteOf } = await load();
  const slot = slotOf("ORIG_m80");
  const s = silhouetteOf("ORIG_m80", SPACESHIP, slot);
  assert.strictEqual(s.shape, "custom");
  assert.deepStrictEqual({ viewBox: s.viewBox, hull: s.hull, details: s.details }, slot.outline);
});

test("silhouetteOf: RSI_Constellation_Andromeda with its theme -> custom", async () => {
  const { silhouetteOf } = await load();
  assert.strictEqual(silhouetteOf("RSI_Constellation_Andromeda", SPACESHIP, slotOf("RSI_Constellation_Andromeda")).shape, "custom");
});

test("silhouetteOf: a theme outline beats slot.shape and the class table", async () => {
  const { silhouetteOf } = await load();
  assert.deepStrictEqual(silhouetteOf("RSI_Constellation_Andromeda", SPACESHIP, { shape: "ground", outline: A }),
    { shape: "custom", ...A });
});

test("silhouetteOf: local AEGS_Gladius also applies to AEGS_Gladius_Valiant", async () => {
  const { silhouetteOf } = await load();
  assert.deepStrictEqual(silhouetteOf("AEGS_Gladius", SPACESHIP, NO_SLOT, { AEGS_Gladius: A }), { shape: "local", ...A });
  assert.deepStrictEqual(silhouetteOf("AEGS_Gladius_Valiant", SPACESHIP, NO_SLOT, { AEGS_Gladius: A }), { shape: "local", ...A });
  assert.strictEqual(silhouetteOf("AEGS_Sabre", SPACESHIP, NO_SLOT, { AEGS_Gladius: A }).shape, "fighter");
});

test("silhouetteOf: a local outline beats the theme outline", async () => {
  const { silhouetteOf } = await load();
  assert.deepStrictEqual(silhouetteOf("AEGS_Gladius_Valiant", SPACESHIP, { shape: "capital", outline: B }, { AEGS_Gladius: A }),
    { shape: "local", ...A });
  assert.strictEqual(silhouetteOf("ORIG_m80", SPACESHIP, slotOf("ORIG_m80"), { ORIG_m80: A }).shape, "local");
});

test("silhouetteOf: local outlines go by the longest prefix, case-insensitive", async () => {
  const { silhouetteOf } = await load();
  const local = { AEGS: B, AEGS_Gladius: A };
  assert.deepStrictEqual(silhouetteOf("AEGS_Gladius_Valiant", SPACESHIP, NO_SLOT, local).hull, A.hull);
  assert.deepStrictEqual(silhouetteOf("AEGS_Sabre", SPACESHIP, NO_SLOT, local).hull, B.hull);
  assert.strictEqual(silhouetteOf("aegs_gladius", SPACESHIP, NO_SLOT, { AEGS_Gladius: A }).shape, "local");
});

test("silhouetteOf: an invalid local entry is skipped", async () => {
  const { silhouetteOf } = await load();
  const bad = { viewBox: "0 0 0 0", hull: [] };
  assert.strictEqual(silhouetteOf("AEGS_Gladius", SPACESHIP, NO_SLOT, { AEGS_Gladius: bad }).shape, "fighter");
  assert.strictEqual(silhouetteOf("AEGS_Gladius", SPACESHIP, { shape: null, outline: B }, { AEGS_Gladius: bad }).shape, "custom");
  assert.strictEqual(silhouetteOf("AEGS_Gladius", SPACESHIP, NO_SLOT, { AEGS_Gladius: { ...A, hull: ["M0 0 <x>"] } }).shape, "fighter");
});

test("silhouetteOf: slot.shape from SHAPES beats the class table and the type", async () => {
  const { silhouetteOf, BASE_SHAPES } = await load();
  assert.deepStrictEqual(silhouetteOf("KRIG_L21_Wolf", SPACESHIP, { shape: "capital", outline: null }),
    { shape: "capital", ...BASE_SHAPES.capital });
  assert.strictEqual(silhouetteOf("RSI_Constellation_Andromeda", SPACESHIP, { shape: "fighter", outline: null }).shape, "fighter");
  assert.strictEqual(silhouetteOf("XXXX_Rover", "VEHICLE_TYPE_GROUND", { shape: "freighter", outline: null }).shape, "freighter");
});

test("silhouetteOf: an invalid outline or shape is skipped", async () => {
  const { silhouetteOf } = await load();
  assert.strictEqual(silhouetteOf("KRIG_L21_Wolf", SPACESHIP, { shape: "freighter", outline: { viewBox: "0 0 1", hull: [] } }).shape, "freighter");
  assert.strictEqual(silhouetteOf("KRIG_L21_Wolf", SPACESHIP, { shape: "banana", outline: null }).shape, "fighter");
  assert.strictEqual(silhouetteOf("AEGS_Idris_P", SPACESHIP, { shape: "custom", outline: "M0 0Z" }).shape, "capital");
  assert.strictEqual(silhouetteOf("AEGS_Idris_P", SPACESHIP, { shape: "local", outline: null }).shape, "capital");
});

test("silhouetteOf: the class table goes by the longest prefix at underscore boundaries, case-insensitive", async () => {
  const { silhouetteOf } = await load();
  const shape = (cls, type = SPACESHIP) => silhouetteOf(cls, type, NO_SLOT).shape;
  assert.strictEqual(shape("RSI_Constellation_Andromeda"), "freighter");
  assert.strictEqual(shape("rsi_constellation_phoenix"), "freighter");
  assert.strictEqual(shape("MISC_Freelancer_MIS"), "freighter");
  assert.strictEqual(shape("AEGS_Idris_P"), "capital");
  assert.strictEqual(shape("ANVL_Carrack"), "capital");
  assert.strictEqual(shape("RSI_ConstellationX"), "fighter", "no match inside a word");
  assert.strictEqual(shape("RSI_Aurora_Mk2"), "fighter");
});

test("silhouetteOf: ground, grav-lev and boat types -> ground", async () => {
  const { silhouetteOf, BASE_SHAPES } = await load();
  assert.deepStrictEqual(silhouetteOf("XXXX_Unknown_Rover", "VEHICLE_TYPE_GROUND", NO_SLOT), { shape: "ground", ...BASE_SHAPES.ground });
  assert.strictEqual(silhouetteOf("XXXX_Bike", "VEHICLE_TYPE_GRAVLEV", NO_SLOT).shape, "ground");
  assert.strictEqual(silhouetteOf("XXXX_Boat", "VEHICLE_TYPE_BOAT", NO_SLOT).shape, "ground");
});

test("silhouetteOf: the class table beats the vehicle type", async () => {
  const { silhouetteOf } = await load();
  assert.strictEqual(silhouetteOf("RSI_Constellation_Andromeda", "VEHICLE_TYPE_GROUND", NO_SLOT).shape, "freighter");
});

test("silhouetteOf: no class and no type -> fighter", async () => {
  const { silhouetteOf, BASE_SHAPES } = await load();
  assert.deepStrictEqual(silhouetteOf(null, "VEHICLE_TYPE_UNSPECIFIED", NO_SLOT), { shape: "fighter", ...BASE_SHAPES.fighter });
  assert.strictEqual(silhouetteOf(undefined, undefined, NO_SLOT).shape, "fighter");
  assert.strictEqual(silhouetteOf(null, null, NO_SLOT, {}).shape, "fighter");
});

test("silhouetteOf: the default theme slot leads to the fighter", async () => {
  const { silhouetteOf } = await load();
  assert.strictEqual(silhouetteOf("KRIG_L21_Wolf", SPACESHIP, defaultTheme.silhouette).shape, "fighter");
});
