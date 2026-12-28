// Unit tests: node --test test/gauges.test.mjs
// Telemetry values -> gauge and shield display.
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/gauges.js");

const PATH = "vehicle.state.health";
const LEVEL = "vehicle.state.shields.level";
const widget = (over) => ({ type: "gauge", id: "g", label: "G", value: PATH, ...over });
const shields = (level, faces = []) =>
  Object.fromEntries([[LEVEL, level], ...faces.map((v, i) => [`vehicle.state.shields.faces.${i}`, v])]);

test("gaugeOf: levels with the defaults 0.2 and 0.1, a limit itself belongs to the better level", async () => {
  const { gaugeOf } = await load();
  for (const [ratio, level] of [[1, "ok"], [0.2, "ok"], [0.19, "low"], [0.1, "low"], [0.09, "critical"], [0, "critical"]])
    assert.deepStrictEqual(gaugeOf(widget(), { [PATH]: ratio }), { ratio, level });
});

test("gaugeOf: warn and critical of the widget", async () => {
  const { gaugeOf } = await load();
  const w = widget({ warn: 0.5, critical: 0.3 });
  for (const [ratio, level] of [[0.5, "ok"], [0.49, "low"], [0.3, "low"], [0.29, "critical"]])
    assert.deepStrictEqual(gaugeOf(w, { [PATH]: ratio }), { ratio, level });
  assert.strictEqual(gaugeOf(widget({ warn: 0, critical: 0 }), { [PATH]: 0 }).level, "ok", "0 is a limit, not missing");
});

test("gaugeOf: the ratio is limited to 0..1", async () => {
  const { gaugeOf } = await load();
  assert.deepStrictEqual(gaugeOf(widget(), { [PATH]: 1.3 }), { ratio: 1, level: "ok" });
  assert.deepStrictEqual(gaugeOf(widget(), { [PATH]: -0.3 }), { ratio: 0, level: "critical" });
});

test("gaugeOf: null when unknown or no finite number", async () => {
  const { gaugeOf } = await load();
  assert.strictEqual(gaugeOf(widget(), {}), null);
  for (const v of [null, undefined, NaN, Infinity, -Infinity, "0.5", true])
    assert.strictEqual(gaugeOf(widget(), { [PATH]: v }), null, String(v));
});

test("shieldsOf: null without a level", async () => {
  const { shieldsOf } = await load();
  assert.strictEqual(shieldsOf({}), null);
  assert.strictEqual(shieldsOf({ "vehicle.state.shields.faces.0": 1 }), null);
});

test("shieldsOf: one, two and four faces with their sides", async () => {
  const { shieldsOf } = await load();
  const sides = (faces) => shieldsOf(shields(1, faces)).faces.map((f) => [f.side, f.ratio]);
  assert.deepStrictEqual(sides([0.9]), [["all", 0.9]]);
  assert.deepStrictEqual(sides([0.9, 0.8]), [["front", 0.9], ["back", 0.8]]);
  assert.deepStrictEqual(sides([0.9, 0.8, 0.7, 0.6]), [["front", 0.9], ["back", 0.8], ["left", 0.7], ["right", 0.6]]);
});

test("shieldsOf: no faces for any other count", async () => {
  const { shieldsOf } = await load();
  assert.deepStrictEqual(shieldsOf(shields(0.5)), { level: 0.5, faces: [] });
  assert.deepStrictEqual(shieldsOf(shields(0.5, [1, 1, 1])), { level: 0.5, faces: [] });
});

test("shieldsOf: a face is low below 0.25", async () => {
  const { shieldsOf } = await load();
  assert.deepStrictEqual(shieldsOf(shields(0.5, [0.25, 0.24, 0, 1])).faces, [
    { side: "front", ratio: 0.25, low: false },
    { side: "back", ratio: 0.24, low: true },
    { side: "left", ratio: 0, low: true },
    { side: "right", ratio: 1, low: false },
  ]);
});

test("shieldsOf: the level is limited to 0..1, 0 is known", async () => {
  const { shieldsOf } = await load();
  for (const [raw, level] of [[1.2, 1], [-0.2, 0], [0, 0]])
    assert.deepStrictEqual(shieldsOf(shields(raw)), { level, faces: [] });
});

test("percent: whole number with a space, null as --", async () => {
  const { percent } = await load();
  for (const [ratio, text] of [
    [0.62, "62 %"], [0.29, "29 %"], [1, "100 %"], [0, "0 %"], [0.004, "0 %"], [0.0049, "0 %"], [null, "--"],
  ]) assert.strictEqual(percent(ratio), text, String(ratio));
});
