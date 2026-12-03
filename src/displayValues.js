// Pure logic (v2.23): display values from the telemetry for BOOST and the
// countermeasure counts. Kept free of Zustand/React so it can be unit-tested
// with plain Node (test/displayValues.test.mjs).

export const BOOST_PATH = "vehicle.state.flight.instruments.boost";

/**
 * Boost state of the seated ship, or null if unknown (not seated, no game):
 * { reserves: 0..1, engaged, critical }.
 */
export function boostOf(values) {
  const reserves = values?.[`${BOOST_PATH}.reserves`];
  if (typeof reserves !== "number") return null;
  return {
    reserves: Math.min(Math.max(reserves, 0), 1),
    engaged: Boolean(values[`${BOOST_PATH}.engaged`]),
    critical: Boolean(values[`${BOOST_PATH}.critical`]),
  };
}

/** The "count" paths of a button as a list ("count": path | [paths]). */
export const countPathsOf = (widget) =>
  widget?.count === undefined ? [] : Array.isArray(widget.count) ? widget.count : [widget.count];

/**
 * Counts of a button with "count" (FLARE 48): one number per path, null
 * where unknown. Returns null for a button without "count".
 */
export function countsOf(widget, values) {
  const paths = countPathsOf(widget);
  if (!paths.length) return null;
  return paths.map((p) => {
    const v = values?.[p];
    return typeof v === "number" ? v : null;
  });
}

/** All known counts are 0 (nothing left to launch) - unknown is not empty. */
export const isEmpty = (counts) =>
  Boolean(counts?.length) && counts.every((n) => n === 0);

/** "48", "48 · 5", "--" for unknown. */
export const formatCounts = (counts) => counts.map((n) => (n === null ? "--" : String(n))).join(" · ");
