// Regressions from the security review of 2026-12-20.
// Unit tests: node --test test/statusReview.test.mjs
import { test } from "node:test";
import assert from "assert";
import { createRequire } from "module";
import { autoPageStep } from "../src/autoPage.js";
import { displayedValue, syncToggleStates } from "../src/telemetryBinding.js";

const require = createRequire(import.meta.url);

test("autoPage: an unknown enum value (number) changes nothing and does not throw", () => {
  const step = autoPageStep({ map: { MINING: "b" }, pages: [{ id: "a" }, { id: "b" }], prevMode: null, mode: 99, current: 0, returnTo: null });
  assert.deepStrictEqual(step, { index: 0, returnTo: null });
});

test("toggle ids like constructor do not hit the object prototype", () => {
  assert.strictEqual(displayedValue({}, "constructor"), false);
  const states = {};
  const pages = [{ panels: [{ widgets: [{ type: "toggle", id: "constructor" }] }] }];
  assert.strictEqual(syncToggleStates(states, pages, {}), states);
});

const root = (destination) => {
  const protobuf = require("protobufjs");
  return protobuf.parse(`syntax = "proto3"; package sc.game.telemetry.v1;
    message Place { string id = 1; string display_name = 2; }
    message Quantum { int32 state = 1; ${destination} destination = 4; }
    message State { Quantum quantum_travel = 13; }
    message Vehicle { State state = 2; }
    message TelemetryStreamResponse { Vehicle vehicle = 3; }`, { keepCase: true }).root;
};
const leaves = (r) => Object.keys(require("../telemetry.js").createFrameDiffer(r).blocks.vehicle);
const D = "vehicle.state.quantum_travel.destination";

test("destination: only the name is forwarded", () => {
  assert.deepStrictEqual(leaves(root("Place")).filter((p) => p.startsWith(D)), [`${D}.display_name`]);
});

test("destination as a plain field after a patch is not forwarded", () => {
  assert.deepStrictEqual(leaves(root("string")).filter((p) => p.startsWith(D)), []);
});
