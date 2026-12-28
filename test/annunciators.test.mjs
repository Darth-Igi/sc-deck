// Unit tests: node --test test/annunciators.test.mjs
// Warning lamp row (src/annunciators.js, v2.22).
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { ANNUNCIATOR_KEYS, lampsOf, lampStateOf } from "../src/annunciators.js";

const A = "vehicle.state.annunciators.";

test("lampsOf: all ten by default, own selection + labels, off when disabled", () => {
  assert.deepStrictEqual(lampsOf({ enabled: true }).map((l) => l.label),
    ["PWR", "WPN", "THR", "SHLD", "COOL", "QDRV", "RADR", "PROX", "HIT", "MISL"]);
  assert.deepStrictEqual(lampsOf({ lamps: ["shld", { key: "qdrv", label: "QT" }] }),
    [{ key: "shld", label: "SHLD" }, { key: "qdrv", label: "QT" }]);
  assert.deepStrictEqual(lampsOf({ enabled: false }), []);
  assert.deepStrictEqual(lampsOf(null), []);
  assert.strictEqual(ANNUNCIATOR_KEYS.length, 10);
});

test("lampStateOf: game values -> lamp states, missing = unknown", () => {
  // values as recorded 2026-11-29 (Aurora/m80)
  const values = {
    [A + "pwr"]: "ANNUNCIATOR_STATE_NOMINAL",
    [A + "wpn"]: "ANNUNCIATOR_STATE_OFF",
    [A + "shld"]: "ANNUNCIATOR_STATE_MINOR_ON",
    [A + "thr"]: "ANNUNCIATOR_STATE_MAJOR_ON",
    [A + "radr"]: "UNSPECIFIED",
  };
  assert.strictEqual(lampStateOf(values, "pwr"), "nominal");
  assert.strictEqual(lampStateOf(values, "wpn"), "off");
  assert.strictEqual(lampStateOf(values, "shld"), "minor");
  assert.strictEqual(lampStateOf(values, "thr"), "major");
  assert.strictEqual(lampStateOf(values, "radr"), "unknown");
  assert.strictEqual(lampStateOf(values, "misl"), "unknown", "not seated: no vehicle block");
  assert.strictEqual(lampStateOf(null, "pwr"), "unknown");
});

test("lampStateOf: 5.0 flashing states -> minor / major", () => {
  const values = {
    [A + "hit"]: "ANNUNCIATOR_STATE_MAJOR_FLASHING",
    [A + "shld"]: "ANNUNCIATOR_STATE_MINOR_FLASHING",
  };
  assert.strictEqual(lampStateOf(values, "hit"), "major");
  assert.strictEqual(lampStateOf(values, "shld"), "minor");
});

test("config.json: lamp row enabled with all ten in cockpit order", () => {
  const cfg = JSON.parse(readFileSync(new URL("../config.json", import.meta.url), "utf-8"));
  assert.deepStrictEqual(lampsOf(cfg.annunciators).map((l) => l.key), ANNUNCIATOR_KEYS);
});
