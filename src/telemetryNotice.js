// Pure logic: is the telemetry missing, and what does the warning bar say
// (docs/adr/0022). Unit-tested in test/telemetryNotice.test.mjs.

const STATES = ["off", "schema", "connecting", "waiting", "live", "schema-failed", "unauthorized"];

// A short reconnect must not flash the bar. These problems never go away on
// their own, so they show at once:
const AT_ONCE = ["off", "schema-failed", "unauthorized"];
export const NOTICE_DELAY_MS = 3000;

/**
 * Why the deck has no telemetry, null if it has: "live" and the seat known.
 * "no-player": connected, but no actor block (main menu, loading screen).
 */
export function telemetryProblemOf({ telemetryState, telemetry }) {
  if (!STATES.includes(telemetryState)) return "off";
  if (telemetryState !== "live") return telemetryState;
  return (telemetry?.["actor.state.locomotion"] ?? null) === null ? "no-player" : null;
}

export const noticeDelayOf = (problem) => (AT_ONCE.includes(problem) ? 0 : NOTICE_DELAY_MS);

const TEXTS = {
  off: ["SWITCHED OFF", 'SET "telemetry.enabled" IN config.json'],
  schema: ["READING SCHEMA", "PLEASE WAIT"],
  connecting: ["GAME NOT REACHABLE", 'START THE GAME, SET "GAME TELEMETRY" TO YES'],
  waiting: ["NO DATA YET", "LOAD INTO THE GAME (MENU OR LOADING SCREEN)"],
  "no-player": ["NO PLAYER DATA", "WAIT FOR THE SPAWN"],
  "schema-failed": ["SCHEMA NOT READABLE", "CHECK THE GAME.LOG PATH (HOLD ⚙)"],
  unauthorized: ["PASSPHRASE REJECTED", "CHECK IT IN THE SETTINGS (HOLD ⚙)"],
};

/** { title, hint } of the warning bar; detail = detail of the status. */
export function noticeTextOf(problem, detail) {
  const [reason, hint] =
    problem === "unauthorized" && detail === "passphrase missing"
      ? ["PASSPHRASE MISSING", "ENTER IT IN THE SETTINGS (HOLD ⚙)"]
      : TEXTS[problem] ?? TEXTS.off;
  return { title: `NO TELEMETRY · ${reason}`, hint };
}
