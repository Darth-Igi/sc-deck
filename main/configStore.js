// Everything the main process keeps on disk: config.json (loading, update,
// hot reload), the personal settings and the deck state.
// Free of Electron, app and safeStorage come in as parameters
// (test/configStore.test.js).
"use strict";

const fs = require("fs");
const path = require("path");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES } = require("../scancodeSender");
const { allowedCombos } = require("../comboPolicy");
const { applySettings, configHash, planConfigUpdate, validateSettings } = require("../settings");
const { passphraseProblem } = require("../telemetry");
const { createConfigEditor } = require("./configEditor");
const { readTextFile, writeFileAtomic } = require("./files");

/**
 * @param {object} o
 * @param {string} o.userDataDir
 * @param {string} o.bundledConfigPath  config.json shipped with the app
 * @param {boolean} o.isPackaged
 * @param {object} o.safeStorage        Electron safeStorage
 * @param {string|null} o.senderError   shown as a config warning
 */
function createConfigStore({ userDataDir, bundledConfigPath, isPackaged, safeStorage, senderError }) {
  // ---- Config path ----
  // Development (npm run dev / npm start without packaging): config.json in
  // the project folder is read DIRECTLY - no copy to userData, so edits take
  // effect immediately.
  // Packaged app (.exe): config lives in userData (the install directory is
  // read-only). The bundled default is copied there on first launch and again
  // after an app update, as long as the user has not edited the copy
  // (settings.js: planConfigUpdate). config.base holds the hash of the last copy.
  let configNotice = null;

  function getActiveConfigPath() {
    return isPackaged
      ? path.join(userDataDir, "config.json")
      : bundledConfigPath;
  }

  // Hash of the default the user's copy started from (planConfigUpdate)
  const basePath = path.join(userDataDir, "config.base");

  function prepareUserConfig() {
    try {
      updateUserConfig();
    } catch (err) {
      configNotice = `Default config could not be copied: ${err.message}`;
      console.error(configNotice);
    }
  }

  function updateUserConfig() {
    if (!isPackaged) return;
    const userPath = getActiveConfigPath();
    const readOrNull = (file) => {
      try { return readTextFile(file); } catch { return null; }
    };
    const bundled = readTextFile(bundledConfigPath);
    const userText = fs.existsSync(userPath) ? readOrNull(userPath) ?? "" : null;
    const plan = planConfigUpdate({ userText, bundledText: bundled, baseHash: readOrNull(basePath) });
    if (plan === "keep-edited") {
      configNotice = "Your edited config.json was kept - this app version ships a newer default";
    }
    if (plan === "keep" || plan === "keep-edited") return;
    if (plan === "replace-with-backup") {
      const backup = `${userPath}.backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;
      fs.copyFileSync(userPath, backup);
      adoptPersonalValues(userText);
      configNotice = `config.json updated, previous version saved as ${path.basename(backup)}`;
    }
    writeFileAtomic(userPath, bundled);
    writeFileAtomic(basePath, configHash(bundled));
  }

  // ---- Personal settings (settings window) ----
  // Game.log path, player name and the telemetry passphrase are no part of
  // config.json: that file is checked in and shipped. The passphrase is
  // encrypted for this Windows user (safeStorage/DPAPI) and never sent to a page.
  const settingsPath = () => path.join(userDataDir, "settings.json");

  function readSettingsFile() {
    try {
      const raw = JSON.parse(readTextFile(settingsPath()));
      return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    } catch {
      return {}; // missing or corrupt -> start without
    }
  }

  function personalSettings() {
    const { path: gamelogPath, playerName } = applySettings({}, readSettingsFile()).gamelog ?? {};
    return { gamelogPath, playerName };
  }

  // Values that older versions kept in the user's config.json
  function adoptPersonalValues(configText) {
    if (fs.existsSync(settingsPath())) return;
    try {
      const old = JSON.parse(configText).gamelog || {};
      // each value counts on its own, an invalid one stays in the backup only
      const { path: gamelogPath, playerName } =
        applySettings({}, { gamelogPath: old.path, playerName: old.playerName }).gamelog ?? {};
      if (gamelogPath || playerName) {
        writeFileAtomic(settingsPath(), JSON.stringify({ gamelogPath, playerName }, null, 2));
      }
    } catch (err) {
      console.error("Could not take over settings from the old config:", err.message);
    }
  }

  // Enter it again if Windows cannot decrypt it (other user, copied file)
  function telemetryPassphrase() {
    const stored = readSettingsFile().telemetryPassphrase;
    if (typeof stored !== "string" || !stored) return null;
    try {
      return safeStorage.decryptString(Buffer.from(stored, "base64"));
    } catch {
      console.error("Stored telemetry passphrase cannot be decrypted - enter it again");
      return null;
    }
  }

  // ---- Editor window ----
  const editor = createConfigEditor({
    file: getActiveConfigPath(),
    bundledConfigPath,
    isPackaged,
    onBeforeReset: adoptPersonalValues,
    onReset: (bundled) => {
      writeFileAtomic(basePath, configHash(bundled));
      configNotice = null;
    },
  });

  // Combinations the loaded config defines - nothing else is ever sent
  let combos = allowedCombos(null);

  // Loads + validates the config. Never throws - returns a result object
  // the renderer can display instead.
  function loadConfigSafe() {
    const activePath = getActiveConfigPath();
    let raw;
    try {
      raw = readTextFile(activePath);
    } catch (err) {
      return { ok: false, path: activePath, errors: [`File not readable: ${err.message}`] };
    }

    let config;
    try {
      config = JSON.parse(raw);
    } catch (err) {
      return { ok: false, path: activePath, errors: [`JSON error: ${err.message}`] };
    }

    // Key names are validated against the scancode table - platform-
    // independent, so config editing on a dev machine validates identically.
    // A failed sender init is a warning: config and UI still work, only
    // dispatch will error (visible in the status bar per press).
    const { errors, warnings } = validateConfig(config, SCANCODE_KEY_NAMES);
    if (senderError) warnings.unshift(senderError);
    if (configNotice) warnings.unshift(configNotice);

    if (errors.length > 0) {
      return { ok: false, path: activePath, errors, warnings };
    }
    combos = allowedCombos(config);
    return { ok: true, path: activePath, config: applySettings(config, personalSettings()), warnings };
  }

  // passphrase: undefined = keep the stored one, "" = remove it
  function saveSettings(input) {
    const result = validateSettings(input);
    if (!result.ok) return { ok: false, errors: result.errors };
    const next = { ...result.settings };
    const passphrase = input.passphrase;
    if (passphrase === undefined) {
      const stored = readSettingsFile().telemetryPassphrase;
      if (stored) next.telemetryPassphrase = stored;
    } else if (passphrase !== "") {
      const problem = passphraseProblem(passphrase);
      if (problem) return { ok: false, errors: [problem] };
      if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, errors: ["Windows encryption is not available - the passphrase was not saved."] };
      }
      next.telemetryPassphrase = safeStorage.encryptString(passphrase).toString("base64");
    }
    try {
      writeFileAtomic(settingsPath(), JSON.stringify(next, null, 2));
    } catch (err) {
      return { ok: false, errors: [`Could not save: ${err.message}`] };
    }
    return { ok: true };
  }

  // ---- Hot reload ----
  let configWatcher = null;
  let watchDebounce = null;

  function watchConfig(onChange) {
    const activePath = getActiveConfigPath();
    // Watch the DIRECTORY, not the file: editors like Notepad++ often save
    // via rename-replace, which leaves a file watcher attached to a dead
    // handle - hot reload would silently stop working. Directory watching
    // survives that; we filter events down to our config file name.
    const dir = path.dirname(activePath);
    const base = path.basename(activePath);
    try {
      configWatcher = fs.watch(dir, (_eventType, filename) => {
        // filename may be null on some platforms -> react anyway (debounced)
        if (filename && filename !== base) return;
        clearTimeout(watchDebounce);
        watchDebounce = setTimeout(onChange, 150);
      });
    } catch (err) {
      console.error("Failed to start config watcher:", err);
    }
  }

  function stopWatching() {
    clearTimeout(watchDebounce); // pending debounce must not fire into teardown
    if (configWatcher) configWatcher.close();
  }

  // ---- Persisted deck state (per-ship toggle memory) ----
  // The renderer owns the state and its validation (src/gameEvents.js); the
  // main process only stores the snapshot as JSON in userData - dev and
  // packaged builds alike. The snapshot is bound to a Game.log session, so a
  // stale file is simply ignored by the renderer.
  const DECK_STATE_MAX_BYTES = 1024 * 1024;

  function deckStatePath() {
    return path.join(userDataDir, "deck-state.json");
  }

  function loadDeckState() {
    try {
      return JSON.parse(readTextFile(deckStatePath()));
    } catch {
      return null; // missing or corrupt -> start without memory
    }
  }

  function saveDeckState(snapshot) {
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
      return { ok: false, error: "Invalid snapshot" };
    }
    const json = JSON.stringify(snapshot);
    if (json.length > DECK_STATE_MAX_BYTES) {
      return { ok: false, error: "Snapshot too large" };
    }
    try {
      writeFileAtomic(deckStatePath(), json);
      return { ok: true };
    } catch (err) {
      console.error("Failed to save deck state:", err);
      return { ok: false, error: String(err) };
    }
  }

  return {
    prepareUserConfig,
    loadConfigSafe,
    watchConfig,
    stopWatching,
    policy: () => combos,
    personalSettings,
    hasPassphrase: () => Boolean(readSettingsFile().telemetryPassphrase),
    telemetryPassphrase,
    saveSettings,
    loadDeckState,
    saveDeckState,
    ...editor,
  };
}

module.exports = { createConfigStore };
