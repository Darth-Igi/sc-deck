// Unit tests: node --test test/shipStatus.test.mjs
// Ship view in the shield widget: hull, shield state, gear, lights, hit
// detection (ADR 0019) and the shield arcs (ADR 0020).
// Spec: docs/adr/0019, docs/adr/0020, docs/telemetry.md ("Schiffsdarstellung").
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/shipStatus.js");

const V = "vehicle.state.";
const HEALTH = V + "health";
const LEVEL = V + "shields.level";
const FACE = V + "shields.faces.";
const GEN = V + "power.shield_generators";
const GEAR = V + "flight.state.gear";
const LIGHTS = V + "lights_enabled";
const CLASS = V + "class_name";
const DEPLOY = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_";

const ship = (over = {}, cls = "KRIG_L21_Wolf") => ({ [CLASS]: cls, [GEN]: true, ...over });

// feeds a list of [values, now] through trackHits, starting from a fresh track
async function run(steps) {
  const { initialHitTrack, trackHits } = await load();
  let track = initialHitTrack();
  for (const [values, now] of steps) track = trackHits(track, values, now);
  return track;
}

// ---- constants -------------------------------------------------------------

test("constants: limits, hit drops and durations from the plan", async () => {
  const m = await load();
  assert.strictEqual(m.HULL_WARN, 0.5);
  assert.strictEqual(m.HULL_CRITICAL, 0.25);
  assert.strictEqual(m.SHIELD_HIT_DROP, 0.01);
  assert.strictEqual(m.HULL_HIT_DROP, 0.01);
  assert.strictEqual(m.FLASH_MS, 600);
  assert.strictEqual(m.HULL_LOSS_MS, 1000);
});

// ---- hullOf ------------------------------------------------------------------

test("hullOf: below 0.25 critical, below 0.5 damaged, a limit belongs to the better level", async () => {
  const { hullOf } = await load();
  for (const [ratio, level] of [
    [1, "ok"], [0.5, "ok"], [0.49, "damaged"], [0.25, "damaged"], [0.24, "critical"], [0, "critical"],
  ]) assert.deepStrictEqual(hullOf({ [HEALTH]: ratio }), { ratio, level }, String(ratio));
});

test("hullOf: the ratio is limited to 0..1", async () => {
  const { hullOf } = await load();
  assert.deepStrictEqual(hullOf({ [HEALTH]: 1.4 }), { ratio: 1, level: "ok" });
  assert.deepStrictEqual(hullOf({ [HEALTH]: -0.2 }), { ratio: 0, level: "critical" });
});

test("hullOf: null without a finite number", async () => {
  const { hullOf } = await load();
  assert.strictEqual(hullOf({}), null);
  for (const v of [null, undefined, NaN, Infinity, -Infinity, "0.5", true])
    assert.strictEqual(hullOf({ [HEALTH]: v }), null, String(v));
});

// ---- shieldTierOf ------------------------------------------------------------

test("shieldTierOf: <= 0.2 critical, <= 0.4 low, otherwise ok, limits inclusive", async () => {
  const { shieldTierOf } = await load();
  for (const [ratio, tier] of [
    [-0.1, "critical"], [0, "critical"], [0.1, "critical"], [0.2, "critical"],
    [0.21, "low"], [0.3, "low"], [0.4, "low"],
    [0.41, "ok"], [0.6, "ok"], [1, "ok"],
  ]) assert.strictEqual(shieldTierOf(ratio), tier, String(ratio));
});

test("shieldTierOf: null without a number", async () => {
  const { shieldTierOf } = await load();
  for (const v of [null, undefined, NaN, "0.5", true]) assert.strictEqual(shieldTierOf(v), null, String(v));
});

// ---- shieldStateOf -----------------------------------------------------------

test("shieldStateOf: unknown without a shield level", async () => {
  const { shieldStateOf } = await load();
  assert.strictEqual(shieldStateOf({}), "unknown");
  assert.strictEqual(shieldStateOf({ [LEVEL]: null }), "unknown");
  assert.strictEqual(shieldStateOf({ [LEVEL]: "0.5" }), "unknown");
  assert.strictEqual(shieldStateOf({ [GEN]: false }), "unknown", "no level beats generators off");
  assert.strictEqual(shieldStateOf({ [GEN]: true, [FACE + 0]: 1 }), "unknown");
});

test("shieldStateOf: generators false is off, even with a level above 0", async () => {
  const { shieldStateOf } = await load();
  assert.strictEqual(shieldStateOf({ [LEVEL]: 0.5, [GEN]: false }), "off");
  assert.strictEqual(shieldStateOf({ [LEVEL]: 0, [GEN]: false }), "off");
});

test("shieldStateOf: on with generators true or unknown, an empty shield is still on", async () => {
  const { shieldStateOf } = await load();
  assert.strictEqual(shieldStateOf({ [LEVEL]: 0.5, [GEN]: true }), "on");
  assert.strictEqual(shieldStateOf({ [LEVEL]: 0.5 }), "on", "generators undefined count as on");
  assert.strictEqual(shieldStateOf({ [LEVEL]: 0.5, [GEN]: null }), "on", "only === false is off");
  assert.strictEqual(shieldStateOf({ [LEVEL]: 0, [GEN]: true }), "on");
});

// ---- gearOf / lightsOf -------------------------------------------------------

test("gearOf: deployed down, deploying and retracting moving, retracted up", async () => {
  const { gearOf } = await load();
  assert.strictEqual(gearOf({ [GEAR]: DEPLOY + "DEPLOYED" }), "down");
  assert.strictEqual(gearOf({ [GEAR]: DEPLOY + "DEPLOYING" }), "moving");
  assert.strictEqual(gearOf({ [GEAR]: DEPLOY + "RETRACTING" }), "moving");
  assert.strictEqual(gearOf({ [GEAR]: DEPLOY + "RETRACTED" }), "up");
});

test("gearOf: anything else is null, UNSPECIFIED included", async () => {
  const { gearOf } = await load();
  assert.strictEqual(gearOf({}), null);
  for (const v of [DEPLOY + "UNSPECIFIED", null, "DEPLOYED", "deployed", 1, true])
    assert.strictEqual(gearOf({ [GEAR]: v }), null, String(v));
});

test("lightsOf: a bool as it is, anything else null", async () => {
  const { lightsOf } = await load();
  assert.strictEqual(lightsOf({ [LIGHTS]: true }), true);
  assert.strictEqual(lightsOf({ [LIGHTS]: false }), false);
  assert.strictEqual(lightsOf({}), null);
  for (const v of [null, "true", 1, 0]) assert.strictEqual(lightsOf({ [LIGHTS]: v }), null, String(v));
});

// ---- initialHitTrack ---------------------------------------------------------

test("initialHitTrack: no base values, no hits, four faces", async () => {
  const { initialHitTrack } = await load();
  const t = initialHitTrack();
  assert.strictEqual(t.shieldHitAt, null);
  assert.strictEqual(t.hullHitAt, null);
  assert.strictEqual(t.hullLossFrom, null);
  assert.deepStrictEqual(t.faceHitAt, [null, null, null, null]);
  assert.strictEqual(t.faces.length, 4);
  for (const k of ["vehicleClass", "generators", "shield", "faces", "hull"]) assert.ok(k in t, k);
});

test("initialHitTrack: a fresh object each time", async () => {
  const { initialHitTrack } = await load();
  assert.notStrictEqual(initialHitTrack(), initialHitTrack());
  assert.notStrictEqual(initialHitTrack().faceHitAt, initialHitTrack().faceHitAt);
});

// ---- trackHits: shield -------------------------------------------------------

test("trackHits: the first known values are only the base, no hit", async () => {
  const t = await run([[ship({ [LEVEL]: 0.7, [FACE + 0]: 0.7, [HEALTH]: 0.9 }), 0]]);
  assert.strictEqual(t.shieldHitAt, null);
  assert.strictEqual(t.hullHitAt, null);
  assert.deepStrictEqual(t.faceHitAt, [null, null, null, null]);
});

test("trackHits: shield 0.70 -> 0.67 is a hit at now", async () => {
  const t = await run([[ship({ [LEVEL]: 0.7 }), 0], [ship({ [LEVEL]: 0.67 }), 100]]);
  assert.strictEqual(t.shieldHitAt, 100);
});

test("trackHits: shield 0.70 -> 0.69 is a hit (1 % step under fire)", async () => {
  const t = await run([[ship({ [LEVEL]: 0.7 }), 0], [ship({ [LEVEL]: 0.69 }), 100]]);
  assert.strictEqual(t.shieldHitAt, 100);
});

test("trackHits: shield 0.70 -> 0.68 is a hit", async () => {
  const t = await run([[ship({ [LEVEL]: 0.7 }), 0], [ship({ [LEVEL]: 0.68 }), 100]]);
  assert.strictEqual(t.shieldHitAt, 100);
});

test("trackHits: shield 0.70 -> 0.70 is no hit", async () => {
  const t = await run([[ship({ [LEVEL]: 0.7 }), 0], [ship({ [LEVEL]: 0.7, [HEALTH]: 0.5 }), 100]]);
  assert.strictEqual(t.shieldHitAt, null);
});

test("trackHits: shield 0.705 -> 0.70 (drop 0.005) is no hit", async () => {
  const t = await run([[ship({ [LEVEL]: 0.705 }), 0], [ship({ [LEVEL]: 0.7 }), 100]]);
  assert.strictEqual(t.shieldHitAt, null);
});

test("trackHits: shield falling in 1 % steps is a hit on every step", async () => {
  const { initialHitTrack, trackHits } = await load();
  let t = trackHits(initialHitTrack(), ship({ [LEVEL]: 0.6 }), 0);
  t = trackHits(t, ship({ [LEVEL]: 0.59 }), 100);
  assert.strictEqual(t.shieldHitAt, 100);
  t = trackHits(t, ship({ [LEVEL]: 0.58 }), 200);
  assert.strictEqual(t.shieldHitAt, 200);
});

test("trackHits: shield 0.53 -> 0.50 is a hit", async () => {
  const t = await run([[ship({ [LEVEL]: 0.53 }), 0], [ship({ [LEVEL]: 0.5 }), 100]]);
  assert.strictEqual(t.shieldHitAt, 100);
});

test("trackHits: shield 1 -> 0.99 is a hit, the limit is inclusive", async () => {
  const t = await run([[ship({ [LEVEL]: 1 }), 0], [ship({ [LEVEL]: 0.99 }), 100]]);
  assert.strictEqual(t.shieldHitAt, 100);
});

test("trackHits: shield 0 -> 0 is no hit", async () => {
  const t = await run([[ship({ [LEVEL]: 0 }), 0], [ship({ [LEVEL]: 0, [HEALTH]: 0.5 }), 100]]);
  assert.strictEqual(t.shieldHitAt, null);
});

test("trackHits: a rising shield is no hit", async () => {
  const t = await run([[ship({ [LEVEL]: 0.3 }), 0], [ship({ [LEVEL]: 1 }), 100]]);
  assert.strictEqual(t.shieldHitAt, null);
});

test("trackHits: generators false with a drop is no hit", async () => {
  const t = await run([
    [ship({ [LEVEL]: 0.7, [GEN]: false }), 0],
    [ship({ [LEVEL]: 0.6, [GEN]: false }), 100],
  ]);
  assert.strictEqual(t.shieldHitAt, null);
});

test("trackHits: generators false with a 1 % drop is no hit", async () => {
  const t = await run([
    [ship({ [LEVEL]: 0.7, [FACE + 0]: 0.7, [GEN]: false }), 0],
    [ship({ [LEVEL]: 0.69, [FACE + 0]: 0.69, [GEN]: false }), 100],
  ]);
  assert.strictEqual(t.shieldHitAt, null);
  assert.deepStrictEqual(t.faceHitAt, [null, null, null, null]);
});

test("trackHits: generators false -> true with a drop is no hit", async () => {
  const t = await run([
    [ship({ [LEVEL]: 0.7, [GEN]: false }), 0],
    [ship({ [LEVEL]: 0.6, [GEN]: true }), 100],
  ]);
  assert.strictEqual(t.shieldHitAt, null);
});

test("trackHits: generators true -> false with a drop is no hit", async () => {
  const t = await run([
    [ship({ [LEVEL]: 0.7, [GEN]: true }), 0],
    [ship({ [LEVEL]: 0.6, [GEN]: false }), 100],
  ]);
  assert.strictEqual(t.shieldHitAt, null);
});

test("trackHits: generators unknown count as on, a drop is a hit", async () => {
  const t = await run([[{ [CLASS]: "KRIG_L21_Wolf", [LEVEL]: 0.7 }, 0], [{ [CLASS]: "KRIG_L21_Wolf", [LEVEL]: 0.6 }, 100]]);
  assert.strictEqual(t.shieldHitAt, 100);
});

test("trackHits: four faces, only face 2 drops -> only faceHitAt[2]", async () => {
  const faces = (a, b, c, d) => ({ [FACE + 0]: a, [FACE + 1]: b, [FACE + 2]: c, [FACE + 3]: d });
  const t = await run([
    [ship({ [LEVEL]: 1, ...faces(1, 1, 1, 1) }), 0],
    [ship({ [LEVEL]: 1, ...faces(1, 1, 0.8, 1) }), 100],
  ]);
  assert.deepStrictEqual(t.faceHitAt, [null, null, 100, null]);
  assert.strictEqual(t.shieldHitAt, null, "the level did not drop");
});

test("trackHits: face 2 drops 0.50 -> 0.49 -> only faceHitAt[2]", async () => {
  const faces = (a, b, c, d) => ({ [FACE + 0]: a, [FACE + 1]: b, [FACE + 2]: c, [FACE + 3]: d });
  const t = await run([
    [ship({ [LEVEL]: 0.8, ...faces(0.9, 0.9, 0.5, 0.9) }), 0],
    [ship({ [LEVEL]: 0.8, ...faces(0.9, 0.9, 0.49, 0.9) }), 100],
  ]);
  assert.deepStrictEqual(t.faceHitAt, [null, null, 100, null]);
});

test("trackHits: face 2 drops 0.505 -> 0.50 (0.005) is no hit", async () => {
  const faces = (a, b, c, d) => ({ [FACE + 0]: a, [FACE + 1]: b, [FACE + 2]: c, [FACE + 3]: d });
  const t = await run([
    [ship({ [LEVEL]: 0.8, ...faces(0.9, 0.9, 0.505, 0.9) }), 0],
    [ship({ [LEVEL]: 0.8, ...faces(0.9, 0.9, 0.5, 0.9) }), 100],
  ]);
  assert.deepStrictEqual(t.faceHitAt, [null, null, null, null]);
});

test("trackHits: a face drop with generators off is no hit", async () => {
  const t = await run([
    [ship({ [LEVEL]: 1, [FACE + 0]: 1, [GEN]: false }), 0],
    [ship({ [LEVEL]: 1, [FACE + 0]: 0.5, [GEN]: false }), 100],
  ]);
  assert.deepStrictEqual(t.faceHitAt, [null, null, null, null]);
});

test("trackHits: null -> 0.5 is no hit, the known value is the new base", async () => {
  const t = await run([
    [ship({ [LEVEL]: 0.9, [FACE + 0]: 0.9, [HEALTH]: 0.9 }), 0],
    [ship({ [LEVEL]: null, [FACE + 0]: null, [HEALTH]: null }), 100],
    [ship({ [LEVEL]: 0.5, [FACE + 0]: 0.5, [HEALTH]: 0.5 }), 200],
  ]);
  assert.strictEqual(t.shieldHitAt, null);
  assert.deepStrictEqual(t.faceHitAt, [null, null, null, null]);
  assert.strictEqual(t.hullHitAt, null);
});

test("trackHits: after unknown the next drop from the new base is a hit", async () => {
  const t = await run([
    [ship({ [LEVEL]: 0.9 }), 0],
    [ship({}), 100],
    [ship({ [LEVEL]: 0.6 }), 200],
    [ship({ [LEVEL]: 0.5 }), 300],
  ]);
  assert.strictEqual(t.shieldHitAt, 300);
});

test("trackHits: nothing relevant changed -> the same reference", async () => {
  const { initialHitTrack, trackHits } = await load();
  const values = ship({ [LEVEL]: 0.7, [FACE + 0]: 0.7, [HEALTH]: 0.8 });
  const t1 = trackHits(initialHitTrack(), values, 0);
  assert.strictEqual(trackHits(t1, values, 100), t1, "same values");
  assert.strictEqual(trackHits(t1, { ...values }, 200), t1, "equal copy");
  assert.strictEqual(trackHits(t1, { ...values, [V + "quantum_travel.spool_ratio"]: 0.5 }, 300), t1, "other path");
});

test("trackHits: the previous track is not mutated", async () => {
  const { initialHitTrack, trackHits } = await load();
  const t1 = trackHits(initialHitTrack(), ship({ [LEVEL]: 0.7, [FACE + 0]: 0.7, [HEALTH]: 0.8 }), 0);
  const copy = structuredClone(t1);
  const t2 = trackHits(t1, ship({ [LEVEL]: 0.6, [FACE + 0]: 0.6, [HEALTH]: 0.7 }), 100);
  assert.notStrictEqual(t2, t1);
  assert.deepStrictEqual(t1, copy);
});

// ---- trackHits: hull ---------------------------------------------------------

test("trackHits: health 1 -> 0.099 is a hull hit, loss from 1", async () => {
  const t = await run([[ship({ [HEALTH]: 1 }), 0], [ship({ [HEALTH]: 0.099 }), 100]]);
  assert.strictEqual(t.hullHitAt, 100);
  assert.strictEqual(t.hullLossFrom, 1);
});

test("trackHits: health 0.3 -> 1 is no hit", async () => {
  const t = await run([[ship({ [HEALTH]: 0.3 }), 0], [ship({ [HEALTH]: 1 }), 100]]);
  assert.strictEqual(t.hullHitAt, null);
  assert.strictEqual(t.hullLossFrom, null);
});

test("trackHits: a hull drop of 0.01 is a hit, less is not", async () => {
  const hit = await run([[ship({ [HEALTH]: 0.5 }), 0], [ship({ [HEALTH]: 0.49 }), 100]]);
  assert.strictEqual(hit.hullHitAt, 100);
  const none = await run([[ship({ [HEALTH]: 0.5 }), 0], [ship({ [HEALTH]: 0.495 }), 100]]);
  assert.strictEqual(none.hullHitAt, null);
});

test("trackHits: a hull hit counts with generators off", async () => {
  const t = await run([
    [ship({ [HEALTH]: 0.8, [GEN]: false }), 0],
    [ship({ [HEALTH]: 0.7, [GEN]: false }), 100],
  ]);
  assert.strictEqual(t.hullHitAt, 100);
});

test("trackHits: a running loss keeps the higher start, a later one starts anew", async () => {
  const { initialHitTrack, trackHits } = await load();
  let t = trackHits(initialHitTrack(), ship({ [HEALTH]: 0.8 }), -5000);
  t = trackHits(t, ship({ [HEALTH]: 0.7 }), 0);
  assert.strictEqual(t.hullLossFrom, 0.8);
  t = trackHits(t, ship({ [HEALTH]: 0.6 }), 500);
  assert.strictEqual(t.hullHitAt, 500);
  assert.strictEqual(t.hullLossFrom, 0.8, "loss of t=0 still running");
  t = trackHits(t, ship({ [HEALTH]: 0.5 }), 2000);
  assert.strictEqual(t.hullHitAt, 2000);
  assert.strictEqual(t.hullLossFrom, 0.6, "the loss of t=500 has run out");
});

// ---- trackHits: ship change --------------------------------------------------

test("trackHits: another class name is a new base without hit, old hit times run out", async () => {
  const { initialHitTrack, trackHits } = await load();
  let t = trackHits(initialHitTrack(), ship({ [LEVEL]: 1, [FACE + 0]: 1, [HEALTH]: 1 }), 0);
  t = trackHits(t, ship({ [LEVEL]: 0.9, [FACE + 0]: 0.9, [HEALTH]: 0.9 }), 100);
  assert.strictEqual(t.shieldHitAt, 100);
  t = trackHits(t, ship({ [LEVEL]: 0.3, [FACE + 0]: 0.3, [HEALTH]: 0.3 }, "AEGS_Gladius"), 200);
  assert.strictEqual(t.vehicleClass, "AEGS_Gladius");
  assert.strictEqual(t.shieldHitAt, 100, "no new shield hit, the old one runs out");
  assert.strictEqual(t.faceHitAt[0], 100);
  assert.strictEqual(t.hullHitAt, 100);
  assert.strictEqual(t.hullLossFrom, null);
  t = trackHits(t, ship({ [LEVEL]: 0.2, [FACE + 0]: 0.3, [HEALTH]: 0.3 }, "AEGS_Gladius"), 300);
  assert.strictEqual(t.shieldHitAt, 300, "drop from the new base");
});

// ---- flashesOf ---------------------------------------------------------------

test("flashesOf: nothing without hits", async () => {
  const { initialHitTrack, flashesOf } = await load();
  assert.deepStrictEqual(flashesOf(initialHitTrack(), 1000), {
    shield: false, faces: [false, false, false, false], hull: false, hullLossFrom: null,
  });
});

test("flashesOf: a hit flashes for FLASH_MS, the end is exclusive", async () => {
  const { initialHitTrack, flashesOf } = await load();
  const t = { ...initialHitTrack(), shieldHitAt: 1000, hullHitAt: 1000, faceHitAt: [null, 1000, null, null] };
  const at = (now) => flashesOf(t, now);
  assert.strictEqual(at(1000).shield, true);
  assert.strictEqual(at(1599).shield, true);
  assert.strictEqual(at(1600).shield, false);
  assert.strictEqual(at(1599).hull, true);
  assert.strictEqual(at(1600).hull, false);
  assert.deepStrictEqual(at(1599).faces, [false, true, false, false]);
  assert.deepStrictEqual(at(1600).faces, [false, false, false, false]);
});

test("flashesOf: own duration as third parameter", async () => {
  const { initialHitTrack, flashesOf } = await load();
  const t = { ...initialHitTrack(), shieldHitAt: 1000 };
  assert.strictEqual(flashesOf(t, 1099, 100).shield, true);
  assert.strictEqual(flashesOf(t, 1100, 100).shield, false);
});

test("flashesOf: the shield flashes on a face hit alone", async () => {
  const { initialHitTrack, flashesOf } = await load();
  const t = { ...initialHitTrack(), faceHitAt: [null, null, 500, null] };
  const f = flashesOf(t, 600);
  assert.strictEqual(f.shield, true);
  assert.deepStrictEqual(f.faces, [false, false, true, false]);
  assert.strictEqual(f.hull, false);
});

test("flashesOf: hullLossFrom while the loss runs (HULL_LOSS_MS), then null", async () => {
  const { initialHitTrack, flashesOf } = await load();
  const t = { ...initialHitTrack(), hullHitAt: 500, hullLossFrom: 0.8 };
  assert.strictEqual(flashesOf(t, 500).hullLossFrom, 0.8);
  assert.strictEqual(flashesOf(t, 1499).hullLossFrom, 0.8);
  assert.strictEqual(flashesOf(t, 1500).hullLossFrom, null);
});

test("flashesOf: end to end, a hit seen by trackHits flashes", async () => {
  const { initialHitTrack, trackHits, flashesOf } = await load();
  let t = trackHits(initialHitTrack(), ship({ [LEVEL]: 0.7, [HEALTH]: 0.8 }), 0);
  t = trackHits(t, ship({ [LEVEL]: 0.6, [HEALTH]: 0.7 }), 1000);
  const f = flashesOf(t, 1100);
  assert.strictEqual(f.shield, true);
  assert.strictEqual(f.hull, true);
  assert.strictEqual(f.hullLossFrom, 0.8);
});

// ---- arcPath -----------------------------------------------------------------

const BOX = { cx: 50, cy: 50, rx: 40, ry: 40 };

// "M x y A rx ry rot large sweep x y A ..." -> { start, arcs: [{ rx, ry, end }] }
function parseArc(d) {
  assert.strictEqual(typeof d, "string");
  const cmds = [...d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)].map(([, c, args]) => [
    c, (args.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number),
  ]);
  assert.ok(cmds.length >= 2, d);
  assert.strictEqual(cmds[0][0], "M", d);
  const start = cmds[0][1].slice(0, 2);
  const arcs = [];
  for (const [c, n] of cmds.slice(1)) {
    assert.strictEqual(c, "A", `only absolute arcs after M: ${d}`);
    assert.strictEqual(n.length % 7, 0, d);
    for (let i = 0; i < n.length; i += 7) arcs.push({ rx: n[i], ry: n[i + 1], end: [n[i + 5], n[i + 6]] });
  }
  return { start, arcs, end: arcs[arcs.length - 1].end };
}

// clockwise from the bow (top), in degrees, -180..180
const angleOf = ([x, y], box = BOX) =>
  (Math.atan2((x - box.cx) / box.rx, -(y - box.cy) / box.ry) * 180) / Math.PI;
// center angle between both endpoints and half the span between them
function spanOf(d, box = BOX) {
  const { start, end } = parseArc(d);
  const a = angleOf(start, box), b = angleOf(end, box);
  const rad = (x) => (x * Math.PI) / 180;
  const mid = (Math.atan2(Math.sin(rad(a)) + Math.sin(rad(b)), Math.cos(rad(a)) + Math.cos(rad(b))) * 180) / Math.PI;
  let half = Math.abs(a - b) / 2;
  if (half > 90) half = 180 - half;
  return { a, b, mid, half };
}
const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: ${actual} not near ${expected}`);
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

test("arcPath: front, ratio 1, four faces -> endpoints symmetric to 0°", async () => {
  const { arcPath } = await load();
  const d = arcPath("front", 1, BOX, 4);
  const { start, end } = parseArc(d);
  near(angleOf(start), -angleOf(end), 0.5, "symmetric");
  near(start[0] + end[0], 2 * BOX.cx, 0.2, "x mirrored at the center");
  near(start[1], end[1], 0.2, "same height");
  assert.ok(start[1] < BOX.cy && end[1] < BOX.cy, "front is on top");
});

test("arcPath: with four faces a side spans at most 90° minus a gap", async () => {
  const { arcPath } = await load();
  const { half } = spanOf(arcPath("front", 1, BOX, 4));
  assert.ok(half < 45 && half > 35, `half span ${half}`);
});

test("arcPath: with two faces front and back span at most 180° minus a gap", async () => {
  const { arcPath } = await load();
  for (const side of ["front", "back"]) {
    const { half } = spanOf(arcPath(side, 1, BOX, 2));
    assert.ok(half < 90 && half > 80, `${side}: half span ${half}`);
  }
});

test("arcPath: the arc is centered on its side, clockwise from the bow", async () => {
  const { arcPath } = await load();
  for (const [side, center] of [["front", 0], ["right", 90], ["back", 180], ["left", 270]]) {
    const { mid } = spanOf(arcPath(side, 1, BOX, 4));
    assert.ok(angleDiff(mid, center) <= 0.5, `${side}: center ${mid}, wanted ${center}`);
  }
  const right = parseArc(arcPath("right", 1, BOX, 4)).start;
  const left = parseArc(arcPath("left", 1, BOX, 4)).start;
  const back = parseArc(arcPath("back", 1, BOX, 4)).start;
  assert.ok(right[0] > BOX.cx && left[0] < BOX.cx && back[1] > BOX.cy, "right right, left left, back below");
});

test("arcPath: ratio 0.5 halves the angle, around the same center", async () => {
  const { arcPath } = await load();
  for (const [side, count] of [["front", 4], ["right", 4], ["back", 2]]) {
    const full = spanOf(arcPath(side, 1, BOX, count));
    const half = spanOf(arcPath(side, 0.5, BOX, count));
    near(half.half, full.half / 2, 0.5, `${side}/${count}`);
    assert.ok(angleDiff(half.mid, full.mid) <= 0.5, `${side}: same center`);
  }
});

test("arcPath: the ratio is limited to 1", async () => {
  const { arcPath } = await load();
  assert.strictEqual(arcPath("front", 1.5, BOX, 4), arcPath("front", 1, BOX, 4));
  assert.strictEqual(arcPath("all", 2, BOX, 1), arcPath("all", 1, BOX, 1));
});

test("arcPath: ratio <= 0 or no number -> empty string", async () => {
  const { arcPath } = await load();
  for (const r of [0, -0.5, null, undefined, NaN, "0.5"])
    assert.strictEqual(arcPath("front", r, BOX, 4), "", String(r));
  assert.strictEqual(arcPath("all", 0, BOX, 1), "");
});

test("arcPath: all with ratio 1 closes the circle from several arc pieces", async () => {
  const { arcPath } = await load();
  const { start, end, arcs } = parseArc(arcPath("all", 1, BOX, 1));
  assert.ok(arcs.length >= 2, `full circle needs several arcs, got ${arcs.length}`);
  near(start[0], end[0], 0.15, "closed x");
  near(start[1], end[1], 0.15, "closed y");
});

test("arcPath: all with ratio 0.5 is the upper half, centered on the bow", async () => {
  const { arcPath } = await load();
  const { mid, half } = spanOf(arcPath("all", 0.5, BOX, 1));
  near(half, 90, 0.5, "no gap for all");
  assert.ok(angleDiff(mid, 0) <= 0.5, `center ${mid}`);
});

test("arcPath: points and radii lie on the ellipse of the box", async () => {
  const { arcPath } = await load();
  const box = { cx: 120, cy: 85, rx: 70, ry: 50 };
  for (const [side, count] of [["front", 4], ["left", 4], ["back", 2], ["all", 1]]) {
    const { start, arcs } = parseArc(arcPath(side, 0.8, box, count));
    for (const p of [start, ...arcs.map((a) => a.end)]) {
      const r = ((p[0] - box.cx) / box.rx) ** 2 + ((p[1] - box.cy) / box.ry) ** 2;
      near(r, 1, 0.01, `${side}: point ${p} on the ellipse`);
    }
    for (const a of arcs) assert.deepStrictEqual([a.rx, a.ry], [box.rx, box.ry], side);
  }
});

test("arcPath: numbers with at most one decimal", async () => {
  const { arcPath } = await load();
  const box = { cx: 120.33, cy: 85.77, rx: 70.123, ry: 50.456 };
  for (const [side, count, r] of [["front", 4, 0.73], ["right", 4, 0.31], ["back", 2, 0.9], ["all", 1, 1], ["all", 1, 0.37]]) {
    const d = arcPath(side, r, box, count);
    const nums = d.match(/-?[\d.]+(?:e[-+]?\d+)?/gi);
    assert.ok(nums.length > 0, d);
    for (const n of nums) assert.match(n, /^-?\d+(\.\d)?$/, `${side}: ${n} in ${d}`);
  }
});

// ---- hullDash: panel lines break up with a falling hull ---------------------

// "<dash> <gap>" as numbers; at most one decimal each, no trailing ".0"
function parseDash(value, label) {
  assert.match(String(value), /^\d+(\.[1-9])? \d+(\.[1-9])?$/, `${label}: ${value}`);
  return value.split(" ").map(Number);
}

test("hullDash constants: start, period and smallest share", async () => {
  const m = await load();
  assert.strictEqual(m.HULL_DASH_FROM, 0.9);
  assert.strictEqual(m.HULL_DASH_PERIOD, 6);
  assert.strictEqual(m.HULL_DASH_MIN, 0.2);
});

test("hullDash: solid lines from 0.9 up, limit inclusive", async () => {
  const { hullDash } = await load();
  for (const r of [0.9, 0.901, 0.95, 1, 1.2]) assert.strictEqual(hullDash(r), null, `ratio ${r}`);
});

test("hullDash: dashed right below 0.9", async () => {
  const { hullDash } = await load();
  assert.strictEqual(hullDash(0.899), "5.4 0.6");
});

test("hullDash: the dash is the hull share of the period, one decimal at most", async () => {
  const { hullDash } = await load();
  const cases = [[0.75, "4.5 1.5"], [0.7, "4.2 1.8"], [0.6, "3.6 2.4"], [0.5, "3 3"], [0.4, "2.4 3.6"],
    [0.333, "2 4"], [0.3, "1.8 4.2"]];
  for (const [r, want] of cases) assert.strictEqual(hullDash(r), want, `ratio ${r}`);
});

test("hullDash: the dash never falls below the smallest share", async () => {
  const { hullDash } = await load();
  for (const r of [0.2, 0.199, 0.1, 0, -0.5, -10]) assert.strictEqual(hullDash(r), "1.2 4.8", `ratio ${r}`);
});

test("hullDash: dash and gap always add up to the period", async () => {
  const { hullDash } = await load();
  for (let i = 0; i < 900; i++) {
    const [dash, gap] = parseDash(hullDash(i / 1000), `ratio ${i / 1000}`);
    assert.ok(Math.abs(dash + gap - 6) < 1e-9, `ratio ${i / 1000}: ${dash} + ${gap}`);
  }
});

test("hullDash: a falling hull never makes the dash longer", async () => {
  const { hullDash } = await load();
  let last = Infinity;
  for (let i = 899; i >= -100; i--) {
    const [dash] = parseDash(hullDash(i / 1000), `ratio ${i / 1000}`);
    assert.ok(dash <= last, `ratio ${i / 1000}: ${dash} after ${last}`);
    last = dash;
  }
});

test("hullDash: anything but a finite number means solid lines", async () => {
  const { hullDash } = await load();
  for (const v of [null, undefined, NaN, Infinity, -Infinity, "0.5", "", true, false])
    assert.strictEqual(hullDash(v), null, `${typeof v} ${String(v)}`);
});
