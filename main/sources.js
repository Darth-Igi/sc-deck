// The sources of the deck's state: Game.log, joystick bindings
// (actionmaps.xml) and telemetry. Starts and stops them by the config and
// forwards their events to the deck page. Free of Electron.
"use strict";

const fs = require("fs");
const { createGameLogPipeline, createGameLogTailer, DEFAULT_LOG_PATH } = require("../gamelog");
const { createTelemetryClient, DEFAULT_ADDRESS: DEFAULT_TELEMETRY_ADDRESS } = require("../telemetry");
const { loadSchemaFromExeAsync, exePathFromGameLog } = require("../telemetrySchema");
const { parseActionMaps, resolveBindings, actionmapsPathFor, actionsOfConfig } = require("../actionmaps");
const { readTextFile } = require("./files");

/**
 * @param {object} o
 * @param {() => object} o.loadConfig          result of configStore.loadConfigSafe
 * @param {() => string|null} o.getPassphrase  telemetry passphrase
 * @param {(channel: string, payload: object) => void} o.send  to the deck page
 */
function createSources({ loadConfig, getPassphrase, send }) {
  // ---- Game.log watcher ----
  // Feeds Game.log lines through the parser and forwards the resulting
  // semantic events to the renderer, which resets/restores toggle states.
  // On startup the existing log is replayed from the beginning so the parser
  // knows which ship the player is already sitting in - at that point the UI
  // is still at its initial state, so the replayed events are harmless.
  let gamelogTailer = null;
  let gamelogKey = null;

  const sendGameEvent = (payload) => send("game-event", payload);

  const gamelogConfig = () => {
    const result = loadConfig();
    return (result.ok && result.config.gamelog) || null;
  };

  /** Most config changes do not touch this section, the editor saves often. */
  function updateGameLog() {
    if (JSON.stringify(gamelogConfig()) !== gamelogKey) restartGameLog();
  }

  function restartGameLog() {
    if (gamelogTailer) {
      gamelogTailer.stop();
      gamelogTailer = null;
    }

    const gamelog = gamelogConfig();
    gamelogKey = JSON.stringify(gamelog);
    if (!gamelog || !gamelog.enabled) return;

    const logPath = gamelog.path || DEFAULT_LOG_PATH;
    // Events carry { session, line }: the renderer skips what it already
    // applied, so this replay is harmless for a live UI too (config reload).
    const pipeline = createGameLogPipeline({
      patterns: gamelog.patterns,
      playerName: gamelog.playerName,
      onEvent: (event) => {
        // no details: ship owners are names of other players
        console.log("[gamelog]", event.type);
        sendGameEvent(event);
      },
    });

    gamelogTailer = createGameLogTailer({
      filePath: logPath,
      pollMs: gamelog.pollMs || 750,
      onLine: (line, lineNo) => pipeline.feedLine(line, lineNo),
      onTruncate: () => pipeline.truncate(),
      onStatus: (state) => sendGameEvent({ type: "gamelog-status", state, path: logPath }),
    });
  }

  // ---- Physical input ----
  // Joystick buttons are read in the renderer (Gamepad API); the main process
  // only hands over the bindings. Keys pressed in other programs are never read
  // (docs/adr/0013).
  const sendInputEvent = (payload) => send("input-event", payload);

  // ---- SC bindings (actionmaps.xml) for the actions the config tracks ----
  // The game rewrites actionmaps.xml when keybindings change (menu, exit), so
  // the file is polled: fs.watchFile also copes with a file that does not
  // exist yet. Missing file = no bindings.
  let inputBindings = null;  // last payload, for get-input-bindings
  let watchedActionmaps = null;

  function loadInputBindings(file, actions) {
    let parsed = null;
    let state = "default";
    const warnings = [];
    try {
      parsed = parseActionMaps(readTextFile(file));
      state = "loaded";
    } catch (err) {
      if (err.code !== "ENOENT") warnings.push(`actionmaps.xml not readable: ${err.message}`);
      state = err.code === "ENOENT" ? "missing" : "failed";
    }
    const resolved = resolveBindings(parsed, actions);
    return {
      type: "input-bindings",
      path: file,
      state,
      bindings: resolved.bindings,
      warnings: [...warnings, ...resolved.warnings],
    };
  }

  function updateInputBindings() {
    const result = loadConfig();
    const input = result.ok ? result.config.input : null;
    const tracking = Boolean(input && input.joystick);
    const gamelogPath = (result.ok && result.config.gamelog?.path) || DEFAULT_LOG_PATH;
    const file = tracking ? input.actionmaps || actionmapsPathFor(gamelogPath) : null;

    if (watchedActionmaps !== file) {
      if (watchedActionmaps) fs.unwatchFile(watchedActionmaps);
      watchedActionmaps = file;
      if (file) fs.watchFile(file, { interval: 2000 }, () => updateInputBindings());
    }
    inputBindings = file
      ? loadInputBindings(file, actionsOfConfig(result.config))
      : { type: "input-bindings", path: null, state: "off", bindings: {}, warnings: [] };
    for (const w of inputBindings.warnings) console.warn("[input]", w);
    sendInputEvent(inputBindings);
  }

  // ---- Telemetry (opt-in: config.telemetry.enabled) ----
  // Live ship state from the game's local gRPC API (telemetry.js). The main
  // process holds the current values and forwards only changes; widgets bound
  // via "telemetry" show the real state instead of the assumed one.
  // The schema is read from StarCitizen.exe (next to the Game.log) and cached
  // per exe size + mtime, so a game patch brings its new schema on reconnect.
  let telemetryClient = null;
  let telemetryKey = null;
  let telemetryValues = {};
  let telemetryStatus = { state: "off" };
  let schemaCache = null; // { key, root }

  const sendTelemetryEvent = (payload) => send("telemetry-event", payload);

  function setTelemetryStatus(state, detail) {
    telemetryStatus = detail ? { state, detail } : { state };
    if (detail) console.log("[telemetry]", state, detail);
    sendTelemetryEvent({ type: "telemetry-status", ...telemetryStatus });
  }

  async function loadTelemetrySchema(exePath) {
    const st = await fs.promises.stat(exePath);
    const key = `${exePath}|${st.size}|${st.mtimeMs}`;
    if (schemaCache?.key !== key) {
      const { version, root } = await loadSchemaFromExeAsync(exePath);
      console.log("[telemetry] schema", version, "from", exePath);
      schemaCache = { key, root };
    }
    return schemaCache.root;
  }

  function updateTelemetry() {
    const result = loadConfig();
    const cfg = result.ok ? result.config.telemetry : null;
    const wanted = Boolean(cfg && cfg.enabled);
    const gamelogPath = (result.ok && result.config.gamelog?.path) || DEFAULT_LOG_PATH;
    const settings = wanted
      ? {
          address: cfg.address || DEFAULT_TELEMETRY_ADDRESS,
          exe: cfg.exe || exePathFromGameLog(gamelogPath),
          passphrase: getPassphrase(),
        }
      : null;
    const key = JSON.stringify(settings);
    if (key === telemetryKey) return; // unchanged: keep the stream running
    telemetryKey = key;

    if (telemetryClient) {
      telemetryClient.stop();
      telemetryClient = null;
    }
    if (Object.keys(telemetryValues).length) {
      const unknown = Object.fromEntries(Object.keys(telemetryValues).map((p) => [p, null]));
      telemetryValues = {};
      sendTelemetryEvent({ type: "telemetry", changes: unknown, events: [] });
    }
    if (!settings) {
      setTelemetryStatus("off");
      return;
    }
    telemetryClient = createTelemetryClient({
      address: settings.address,
      passphrase: settings.passphrase,
      loadSchema: () => loadTelemetrySchema(settings.exe),
      onStatus: (state, detail) => {
        if (state !== "stopped") setTelemetryStatus(state, detail);
      },
      onChange: ({ changes, events }) => {
        for (const [p, v] of Object.entries(changes)) {
          if (v === null) delete telemetryValues[p];
          else telemetryValues[p] = v;
        }
        sendTelemetryEvent({ type: "telemetry", changes, events });
      },
    });
  }

  /** Config or settings changed: every source follows. */
  function update() {
    updateGameLog();
    updateInputBindings();
    updateTelemetry();
  }

  /** The page was (re)loaded and starts empty: hand it everything known so far. */
  function replay() {
    restartGameLog();
    updateInputBindings();
    sendTelemetryEvent({ type: "telemetry-status", ...telemetryStatus });
    sendTelemetryEvent({ type: "telemetry", changes: { ...telemetryValues }, events: [], full: true });
  }

  function stop() {
    if (telemetryClient) telemetryClient.stop();
    if (gamelogTailer) gamelogTailer.stop();
    if (watchedActionmaps) fs.unwatchFile(watchedActionmaps);
  }

  /** Runs an action in the game, resolves to its answer. */
  async function runGameAction(action) {
    return telemetryClient ? telemetryClient.triggerAction(action) : { result: "not-run", detail: "telemetry is off" };
  }

  return {
    update,
    updateInputBindings,
    updateTelemetry,
    replay,
    stop,
    runGameAction,
    inputBindings: () => inputBindings,
    telemetry: () => ({ status: telemetryStatus, values: telemetryValues }),
  };
}

module.exports = { createSources };
