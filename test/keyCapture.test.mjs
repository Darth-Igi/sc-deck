// Unit tests: node --test test/keyCapture.test.mjs
// Key presses in the editor window -> key names of the config (docs/adr/0025).
import { test } from "node:test";
import assert from "assert";
import scancodeSender from "../scancodeSender.js";

const { SCANCODES } = scancodeSender;
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/editor/keyCapture.js");

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const SAME_NAME = [
  "Escape", "Minus", "Equal", "Backspace", "Tab", "Semicolon", "Quote", "Backslash", "Comma", "Period",
  "Slash", "Space", "CapsLock", "NumLock", "ScrollLock", "Home", "End", "PageUp", "PageDown", "Insert", "Delete",
];
const RENAMED = {
  Enter: "Return", NumpadEnter: "Enter",
  ControlLeft: "LeftControl", ControlRight: "RightControl",
  ShiftLeft: "LeftShift", ShiftRight: "RightShift",
  AltLeft: "LeftAlt", AltRight: "RightAlt",
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
  NumpadAdd: "Add", NumpadSubtract: "Subtract", NumpadMultiply: "Multiply",
  NumpadDivide: "Divide", NumpadDecimal: "Decimal",
  Backquote: "Grave", BracketLeft: "LeftBracket", BracketRight: "RightBracket",
  PrintScreen: "Print", ContextMenu: "Menu",
};
const EXPECTED = {
  ...Object.fromEntries(LETTERS.map((l) => [`Key${l}`, l])),
  ...Object.fromEntries(range(0, 9).map((n) => [`Digit${n}`, `Num${n}`])),
  ...Object.fromEntries(range(0, 9).map((n) => [`Numpad${n}`, `NumPad${n}`])),
  ...Object.fromEntries(range(1, 24).map((n) => [`F${n}`, `F${n}`])),
  ...Object.fromEntries(SAME_NAME.map((n) => [n, n])),
  ...RENAMED,
};
const WINDOWS_CODES = ["MetaLeft", "MetaRight", "OSLeft", "OSRight"];

async function assertNames(codes) {
  const { keyNameOf } = await load();
  for (const code of codes) assert.strictEqual(keyNameOf(code), EXPECTED[code], code);
}

/** addKey with a frozen input: a mutation throws or shows up in the copy. */
async function add(keys, code, key = "") {
  const { addKey } = await load();
  const input = Object.freeze([...keys]);
  return addKey(input, { code, key });
}

// --- keyNameOf ---------------------------------------------------------

test("letters map by US position, independent of the layout", async () => {
  await assertNames(LETTERS.map((l) => `Key${l}`));
});

test("digit row and numpad digits get different names", async () => {
  await assertNames(range(0, 9).flatMap((n) => [`Digit${n}`, `Numpad${n}`]));
});

test("F1 to F24 keep their name", async () => {
  await assertNames(range(1, 24).map((n) => `F${n}`));
});

test("the main Enter key is Return, the numpad one is Enter", async () => {
  await assertNames(["Enter", "NumpadEnter"]);
});

test("modifiers, arrows, numpad operators and special keys are renamed", async () => {
  await assertNames(Object.keys(RENAMED));
});

test("keys with the same name in both schemes are passed through", async () => {
  await assertNames(SAME_NAME);
});

test("Windows keys have no name", async () => {
  const { keyNameOf } = await load();
  for (const code of WINDOWS_CODES) assert.strictEqual(keyNameOf(code), null, code);
});

test("unknown codes and invalid values have no name", async () => {
  const { keyNameOf } = await load();
  const invalid = [
    "IntlBackslash", "Pause", "", undefined, null, 65, "toString", "__proto__", "constructor",
    // names of the config and near misses are not codes
    "A", "Return", "LeftControl", "LeftWin", "keyA", "Keya", "KeyAB", "KeyÄ", "Digit10", "Numpad10", "F0", "F25", "F01",
  ];
  for (const code of invalid) assert.strictEqual(keyNameOf(code), null, String(code));
});

test("every name exists in SCANCODES and is no Windows key", async () => {
  const { keyNameOf } = await load();
  for (const code of Object.keys(EXPECTED)) {
    const name = keyNameOf(code);
    assert.ok(Object.hasOwn(SCANCODES, name), `${code} -> ${name}`);
    assert.doesNotMatch(name, /Win|Super|Meta|Cmd/, code);
  }
});

// --- addKey ------------------------------------------------------------

test("the first key starts the combo", async () => {
  assert.deepStrictEqual(await add([], "KeyZ", "y"), { keys: ["Z"], problem: null });
});

test("a new key is added and modifiers move to the front", async () => {
  assert.deepStrictEqual(await add(["LeftControl"], "KeyA", "a"), { keys: ["LeftControl", "A"], problem: null });
  assert.deepStrictEqual(await add(["A"], "ShiftLeft", "Shift"), { keys: ["LeftShift", "A"], problem: null });
});

test("the fourth key still fits", async () => {
  assert.deepStrictEqual(await add(["LeftControl", "LeftShift", "A"], "KeyB", "b"), {
    keys: ["LeftControl", "LeftShift", "A", "B"], problem: null,
  });
});

test("a repeated key changes nothing, even with four keys", async () => {
  assert.deepStrictEqual(await add(["LeftShift", "A"], "KeyA", "A"), { keys: ["LeftShift", "A"], problem: null });
  const full = ["LeftControl", "LeftShift", "A", "B"];
  assert.deepStrictEqual(await add(full, "KeyB", "b"), { keys: full, problem: null });
});

test("a Windows key is refused with the problem windows", async () => {
  for (const code of WINDOWS_CODES) {
    assert.deepStrictEqual(await add(["LeftShift"], code, "Meta"), { keys: ["LeftShift"], problem: "windows" }, code);
  }
});

test("an unknown key is refused with the problem unsupported", async () => {
  for (const code of ["IntlBackslash", "Pause", "", undefined, "toString"]) {
    assert.deepStrictEqual(await add(["A"], code), { keys: ["A"], problem: "unsupported" }, String(code));
  }
});

test("a fifth key is refused with the problem too-many", async () => {
  const full = ["LeftControl", "LeftShift", "A", "B"];
  assert.deepStrictEqual(await add(full, "KeyC", "c"), { keys: full, problem: "too-many" });
  assert.deepStrictEqual(await add(full, "AltLeft", "Alt"), { keys: full, problem: "too-many" });
});

test("a full combo still reports Windows and unknown keys as such", async () => {
  const full = ["A", "B", "C", "D"];
  assert.deepStrictEqual(await add(full, "MetaLeft", "Meta"), { keys: full, problem: "windows" });
  assert.deepStrictEqual(await add(full, "Pause", "Pause"), { keys: full, problem: "unsupported" });
});

test("AltGr replaces the LeftControl that Windows reports first", async () => {
  const first = await add([], "ControlLeft", "Control");
  assert.deepStrictEqual(first, { keys: ["LeftControl"], problem: null });
  assert.deepStrictEqual(await add(first.keys, "AltRight", "AltGraph"), { keys: ["RightAlt"], problem: null });
});

test("AltGr removes only LeftControl and works without it", async () => {
  assert.deepStrictEqual(await add(["RightControl", "LeftControl", "A"], "AltRight", "AltGraph"), {
    keys: ["RightControl", "RightAlt", "A"], problem: null,
  });
  assert.deepStrictEqual(await add(["A"], "AltRight", "AltGraph"), { keys: ["RightAlt", "A"], problem: null });
});

test("AltGr counts towards the limit after LeftControl is removed", async () => {
  assert.deepStrictEqual(await add(["LeftControl", "A", "B", "C"], "AltRight", "AltGraph"), {
    keys: ["RightAlt", "A", "B", "C"], problem: null,
  });
  const full = ["A", "B", "C", "D"];
  assert.deepStrictEqual(await add(full, "AltRight", "AltGraph"), { keys: full, problem: "too-many" });
});

test("a plain right Alt keeps LeftControl", async () => {
  assert.deepStrictEqual(await add(["LeftControl"], "AltRight", "Alt"), {
    keys: ["LeftControl", "RightAlt"], problem: null,
  });
});

test("LeftControl after RightAlt is added like any key", async () => {
  assert.deepStrictEqual(await add(["RightAlt"], "ControlLeft", "Control"), {
    keys: ["RightAlt", "LeftControl"], problem: null,
  });
});

test("addKey never changes the given array", async () => {
  const { addKey } = await load();
  const cases = [
    [["A"], "ShiftLeft", "Shift"], [["A"], "KeyA", "a"], [["A"], "MetaLeft", "Meta"], [["A"], "Pause", "Pause"],
    [["A", "B", "C", "D"], "KeyE", "e"], [["LeftControl", "A"], "AltRight", "AltGraph"],
  ];
  for (const [keys, code, key] of cases) {
    const before = [...keys];
    addKey(keys, { code, key });
    assert.deepStrictEqual(keys, before, code);
  }
});

// --- orderCombo --------------------------------------------------------

test("orderCombo puts modifiers first and keeps the order within both groups", async () => {
  const { orderCombo } = await load();
  assert.deepStrictEqual(orderCombo(["B", "LeftShift", "A", "LeftControl"]), ["LeftShift", "LeftControl", "B", "A"]);
  const modifiers = ["RightAlt", "LeftAlt", "RightShift", "LeftShift", "RightControl", "LeftControl"];
  for (const mod of modifiers) assert.deepStrictEqual(orderCombo(["Z", mod]), [mod, "Z"], mod);
  assert.deepStrictEqual(orderCombo(["Z", ...modifiers, "A"]), [...modifiers, "Z", "A"]);
});

test("orderCombo returns a new array and leaves the input unchanged", async () => {
  const { orderCombo } = await load();
  for (const input of [["A", "LeftShift"], ["LeftShift", "A"], []]) {
    const before = [...input];
    const result = orderCombo(input);
    assert.notStrictEqual(result, input);
    assert.deepStrictEqual(input, before);
  }
});

test("orderCombo of an empty combo is empty", async () => {
  const { orderCombo } = await load();
  assert.deepStrictEqual(orderCombo([]), []);
});
