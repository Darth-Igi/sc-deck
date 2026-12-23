// Which key combinations and game actions the main process may send: exactly
// the ones the loaded config defines (docs/adr/0015, 0016, 0022). Pure, unit-tested.

const idOf = (keys) =>
  Array.isArray(keys) && keys.length > 0 && keys.every((k) => typeof k === "string")
    ? JSON.stringify(keys)
    : null;

/**
 * @param {object | null} config  validated config.json
 * @returns {{
 *   isAllowed: (keys: unknown) => boolean,
 *   isTriggerAllowed: (action: unknown, keys: unknown) => boolean, // pair of one widget;
 *                              // keys null: widget without keys (docs/adr/0017)
 * }}
 */
function allowedCombos(config) {
  const allowed = new Set();
  const triggers = new Set(); // JSON [action, keys]
  const keyless = new Set(); // actions of widgets without keys
  for (const page of config?.pages ?? []) {
    for (const panel of page?.panels ?? []) {
      for (const w of panel?.widgets ?? []) {
        // a widget with "trigger" never sends its keys on a tap, only as the
        // combo of a "hold" without keys of its own
        const sendsKeys = !w?.trigger || (w.hold && !w.hold.keys);
        for (const keys of [sendsKeys ? w?.keys : null, w?.hold?.keys]) {
          const id = idOf(keys);
          if (id) allowed.add(id);
        }
        const keysId = idOf(w?.keys);
        for (const action of [w?.trigger, w?.trigger?.on, w?.trigger?.off]) {
          if (!action || typeof action !== "string") continue;
          if (keysId) triggers.add(JSON.stringify([action, keysId]));
          else if (w.keys === undefined && (w.actionOnly === true || w.type === "quantum")) keyless.add(action);
        }
      }
    }
  }
  return {
    isAllowed: (keys) => {
      const id = idOf(keys);
      return id !== null && allowed.has(id);
    },
    isTriggerAllowed: (action, keys) => {
      if (keys === null) return typeof action === "string" && keyless.has(action);
      const id = idOf(keys);
      return id !== null && typeof action === "string" && triggers.has(JSON.stringify([action, id]));
    },
  };
}

module.exports = { allowedCombos };
