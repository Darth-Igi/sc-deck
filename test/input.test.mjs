// Unit tests: node --test test/input.test.mjs
// Pure parts of the joystick reading (src/joystick.js, renderer).
import { test } from "node:test";
import assert from "assert";
import { parseGamepadId, diffGamepadButtons } from "../src/joystick.js";

test("gamepad id -> name + vendor/product (matches actionmaps GUID parts)", () => {
  assert.deepStrictEqual(
    parseGamepadId("VKBsim Gladiator EVO  R  (Vendor: 231d Product: 0200)"),
    { name: "VKBsim Gladiator EVO  R", vendor: "231d", product: "0200" }
  );
  assert.deepStrictEqual(parseGamepadId("Some Pad"), { name: "Some Pad", vendor: null, product: null });
});

const pad = (index, pressed, id = "Stick (Vendor: 231d Product: 0200)") => ({
  index, id, buttons: pressed.map((p) => ({ pressed: p })),
});

test("joystick diff: 1-based button numbers, press and release once", () => {
  const prev = new Map();
  assert.deepStrictEqual(diffGamepadButtons(prev, [pad(0, [false, false, false])]), []);
  const down = diffGamepadButtons(prev, [pad(0, [false, false, true])]);
  assert.deepStrictEqual(down.map((e) => [e.slot, e.button, e.down, e.product]), [[0, 3, true, "0200"]]);
  assert.deepStrictEqual(diffGamepadButtons(prev, [pad(0, [false, false, true])]), [], "held = no event");
  const up = diffGamepadButtons(prev, [pad(0, [false, false, false])]);
  assert.deepStrictEqual(up.map((e) => [e.button, e.down]), [[3, false]]);
});

test("joystick diff: several devices, empty slots, unplug forgets state", () => {
  const prev = new Map();
  diffGamepadButtons(prev, [pad(0, [true]), null, pad(2, [false], "Other")]);
  assert.strictEqual(prev.size, 2);
  const evs = diffGamepadButtons(prev, [null, null, pad(2, [true], "Other")]);
  assert.deepStrictEqual(evs.map((e) => [e.slot, e.button, e.down]), [[2, 1, true]], "no fake release on unplug");
  assert.strictEqual(prev.size, 1);
});
