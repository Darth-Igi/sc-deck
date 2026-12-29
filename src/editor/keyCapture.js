// Pure: key presses in the editor window -> key names of the config
// (SCANCODES in scancodeSender.js). Both are position based, so on a German
// keyboard the key printed "Z" is "Y", exactly as the game sees it.

const MAX_KEYS = 4;
const MODIFIERS = ["LeftControl", "RightControl", "LeftShift", "RightShift", "LeftAlt", "RightAlt"];
const WINDOWS_CODES = ["MetaLeft", "MetaRight", "OSLeft", "OSRight"];

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const NAMES = new Map([
  ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c) => [`Key${c}`, c]),
  ...range(0, 9).flatMap((n) => [[`Digit${n}`, `Num${n}`], [`Numpad${n}`, `NumPad${n}`]]),
  ...range(1, 24).map((n) => [`F${n}`, `F${n}`]),
  ...["Add", "Subtract", "Multiply", "Divide", "Decimal"].map((n) => [`Numpad${n}`, n]),
  ...["Up", "Down", "Left", "Right"].map((n) => [`Arrow${n}`, n]),
  ...["Control", "Shift", "Alt"].flatMap((n) => [[`${n}Left`, `Left${n}`], [`${n}Right`, `Right${n}`]]),
  ...[
    "Escape", "Minus", "Equal", "Backspace", "Tab", "Semicolon", "Quote", "Backslash", "Comma", "Period", "Slash",
    "Space", "CapsLock", "NumLock", "ScrollLock", "Home", "End", "PageUp", "PageDown", "Insert", "Delete",
  ].map((n) => [n, n]),
  ["Enter", "Return"], // main key, the config name "Enter" is the numpad one
  ["NumpadEnter", "Enter"],
  ["Backquote", "Grave"],
  ["BracketLeft", "LeftBracket"],
  ["BracketRight", "RightBracket"],
  ["PrintScreen", "Print"],
  ["ContextMenu", "Menu"],
]);

/** KeyboardEvent.code -> key name of the config, null = not usable. */
export const keyNameOf = (code) => NAMES.get(code) ?? null;

/** Modifiers first, otherwise in the order they were pressed. */
export const orderCombo = (keys) => [
  ...keys.filter((k) => MODIFIERS.includes(k)),
  ...keys.filter((k) => !MODIFIERS.includes(k)),
];

/** Adds a key by its config name, same result as addKey. */
export function withKey(keys, name) {
  if (keys.includes(name)) return { keys, problem: null };
  if (keys.length >= MAX_KEYS) return { keys, problem: "too-many" };
  return { keys: orderCombo([...keys, name]), problem: null };
}

/**
 * Adds a pressed key to the combo captured so far. Skip repeated events.
 * @param {string[]} keys
 * @param {{ code: string, key: string }} event
 * @returns {{ keys: string[], problem: null | "windows" | "unsupported" | "too-many" }}
 */
export function addKey(keys, { code, key }) {
  if (WINDOWS_CODES.includes(code)) return { keys, problem: "windows" };
  const name = keyNameOf(code);
  if (!name) return { keys, problem: "unsupported" };
  // Windows reports AltGr as LeftControl followed by RightAlt
  const base = name === "RightAlt" && key === "AltGraph" ? keys.filter((k) => k !== "LeftControl") : keys;
  const result = withKey(base, name);
  return result.problem ? { keys, problem: result.problem } : result;
}
