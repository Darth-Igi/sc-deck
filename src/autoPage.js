// Pure logic (v2.24): the page follows the operator mode of the seat
// (config.autoPage: { "MINING": "<page id>" }). Changes the display only,
// never sends anything. Unit-tested with plain Node (test/autoPage.test.mjs).

const PREFIX = "ACTOR_OPERATOR_MODE_";

/**
 * @param {object} o
 * @param {object | null} o.map       operator mode -> page id
 * @param {{ id: string }[]} o.pages
 * @param {string | null} o.prevMode  last known raw mode
 * @param {string | null} o.mode      raw mode, null = unknown
 * @param {number} o.current          current page index
 * @param {number | null} o.returnTo  page to go back to
 * @returns {{ index: number, returnTo: number | null }}
 */
export function autoPageStep({ map, pages, prevMode, mode, current, returnTo }) {
  const stay = { index: current, returnTo };
  // an enum value the schema does not know arrives as a number
  if (!map || typeof mode !== "string" || !mode || mode === prevMode) return stay;
  const name = mode.replace(PREFIX, "");
  if (Object.hasOwn(map, name)) {
    const index = pages.findIndex((p) => p.id === map[name]);
    if (index < 0) return stay;
    return { index, returnTo: returnTo ?? (index === current ? null : current) };
  }
  if (returnTo === null || returnTo === undefined) return stay;
  return { index: pages[returnTo] ? returnTo : current, returnTo: null };
}
