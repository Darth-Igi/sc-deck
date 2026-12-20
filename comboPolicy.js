// Which key combinations the main process may send: exactly the ones the
// loaded config defines (docs/adr/0015). Pure, unit-tested.

const idOf = (keys) =>
  Array.isArray(keys) && keys.length > 0 && keys.every((k) => typeof k === "string")
    ? JSON.stringify(keys)
    : null;

/**
 * @param {object | null} config  validated config.json
 * @returns {{ isAllowed: (keys: unknown) => boolean }}
 */
function allowedCombos(config) {
  const allowed = new Set();
  for (const page of config?.pages ?? []) {
    for (const panel of page?.panels ?? []) {
      for (const w of panel?.widgets ?? []) {
        for (const keys of [w?.keys, w?.hold?.keys]) {
          const id = idOf(keys);
          if (id) allowed.add(id);
        }
      }
    }
  }
  return {
    isAllowed: (keys) => {
      const id = idOf(keys);
      return id !== null && allowed.has(id);
    },
  };
}

module.exports = { allowedCombos };
