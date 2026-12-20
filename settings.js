// Personal settings next to the config (docs/adr/0014): Game.log path and
// player name. Pure, unit-tested; main.js does the file access and keeps the
// telemetry passphrase.

const crypto = require("crypto");
const path = require("path");

const MAX_PATH = 400;

/**
 * Why a path from the settings or the config is not acceptable, or null.
 * Only absolute drive paths: opening a network path (\\host\share) would make
 * Windows log in there and leak the user's NTLM hash.
 */
function localPathProblem(p, fileName) {
  if (typeof p !== "string" || !p) return "must be a path.";
  if (p.length > MAX_PATH) return `must not be longer than ${MAX_PATH} characters.`;
  if (/[\x00-\x1f]/.test(p)) return "must not contain control characters.";
  if (!/^[A-Za-z]:[\\/]/.test(p)) return 'must be an absolute path on a drive, like "C:\\...".';
  if (p.split(/[\\/]/).includes("..")) return 'must not contain "..".';
  if (fileName && path.win32.basename(p).toLowerCase() !== fileName.toLowerCase()) {
    return `must point to ${fileName}.`;
  }
  return null;
}

function readSettings(input) {
  const errors = [];
  const settings = {};
  const read = (key, label, problemOf) => {
    const raw = input[key];
    if (raw === undefined || raw === null) return;
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value === "") return;
    const problem = problemOf(value);
    if (problem) errors.push(`${label} ${problem}`);
    else settings[key] = value;
  };
  read("gamelogPath", "Game.log path", (v) => localPathProblem(v, "Game.log"));
  read("playerName", "Player name", (v) =>
    typeof v === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(v)
      ? null
      : "may only contain letters, digits, _ and - (at most 60)."
  );
  return { settings, errors };
}

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** @returns {{ ok: true, settings: object } | { ok: false, errors: string[] }} */
function validateSettings(input) {
  if (!isPlainObject(input)) return { ok: false, errors: ["Invalid settings."] };
  const { settings, errors } = readSettings(input);
  return errors.length ? { ok: false, errors } : { ok: true, settings };
}

/** Config with the personal settings on top; neither input is modified.
 * An invalid setting is ignored, the others still count. */
function applySettings(config, settings) {
  const { gamelogPath, playerName } = isPlainObject(settings) ? readSettings(settings).settings : {};
  if (!gamelogPath && !playerName) return config;
  return {
    ...config,
    gamelog: {
      ...config.gamelog,
      ...(gamelogPath ? { path: gamelogPath } : {}),
      ...(playerName ? { playerName } : {}),
    },
  };
}

const configHash = (text) => crypto.createHash("sha256").update(text).digest("hex");

/**
 * What to do with the user's copy of the bundled config at app start.
 * @param {object} o
 * @param {string | null} o.userText     the copy in userData, null = none yet
 * @param {string}        o.bundledText  config.json of this app version
 * @param {string | null} o.baseHash     configHash of the last copied default
 * @returns {"copy" | "keep" | "keep-edited" | "replace-with-backup"}
 *   keep-edited: the user changed the copy AND there is a newer default
 *   replace-with-backup: copied by a version before 2.24, unknown if edited
 */
function planConfigUpdate({ userText, bundledText, baseHash }) {
  if (userText === null) return "copy";
  const base = baseHash?.trim() || null;
  const user = configHash(userText);
  const bundled = configHash(bundledText);
  if (user === bundled) return base === bundled ? "keep" : "copy";
  if (!base) return "replace-with-backup";
  if (user === base) return "copy";
  return base === bundled ? "keep" : "keep-edited";
}

module.exports = {
  applySettings,
  configHash,
  localPathProblem,
  planConfigUpdate,
  validateSettings,
};
