const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  globalShortcut,
  dialog,
  safeStorage,
  session,
} = require("electron");
const path = require("path");
const fs = require("fs");
const { validateConfig } = require("./configValidation");
const {
  createGameLogPipeline,
  createGameLogTailer,
  DEFAULT_LOG_PATH,
} = require("./gamelog");
const { allowedCombos } = require("./comboPolicy");
const {
  applySettings,
  configHash,
  planConfigUpdate,
  validateSettings,
} = require("./settings");
const {
  createTelemetryClient,
  passphraseProblem,
  DEFAULT_ADDRESS: DEFAULT_TELEMETRY_ADDRESS,
} = require("./telemetry");
const { loadSchemaFromExeAsync, exePathFromGameLog } = require("./telemetrySchema");
const {
  parseActionMaps,
  resolveBindings,
  actionmapsPathFor,
  actionsOfConfig,
} = require("./actionmaps");

// Key dispatch: SendInput with KEYEVENTF_SCANCODE (see scancodeSender.js).
// Replaces the former nut.js path entirely - nut.js sent virtual keys
// without the extended-key flag, so games reading raw scancodes (Star
// Citizen) saw RightControl/RightAlt as the LEFT variant. Initialized
// eagerly: if the native part (koffi) fails to load, remember the error
// and surface it in the UI instead of dying on the first key press.
// On non-Windows dev machines the sender stays null - the UI runs, key
// dispatch errors into the status bar.
const {
  createScancodeSender,
  SCANCODE_KEY_NAMES,
  canSendViaScancodes,
  MAX_HOLD_MS,
} = require("./scancodeSender");

let scancodeSender = null;
let scancodeLoadError = null;
if (process.platform === "win32") {
  try {
    scancodeSender = createScancodeSender();
  } catch (err) {
    scancodeLoadError = `Failed to init scancode sender: ${err.message}`;
    console.error(scancodeLoadError);
  }
} else {
  scancodeLoadError = "Key dispatch is Windows-only (dev mode?)";
}

let mainWindow;
let settingsWindow = null;

// ---- IPC guard ----
// Every handler belongs to exactly one window: the deck page cannot reach the
// settings handlers and vice versa, and a frame embedded in either gets
// nothing at all.
function handleFrom(getWindow, channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    const win = getWindow();
    const ok =
      win && !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === event.sender.mainFrame;
    if (!ok) throw new Error(`Blocked IPC call: ${channel}`);
    return fn(...args);
  });
}
const handleDeck = (channel, fn) => handleFrom(() => mainWindow, channel, fn);
const handleSettings = (channel, fn) => handleFrom(() => settingsWindow, channel, fn);

// Reads a small text file. The limit keeps a wrong or broken file from
// stalling the main process, which also sends the keys.
const MAX_TEXT_BYTES = 5 * 1024 * 1024;
function readTextFile(file) {
  const { size } = fs.statSync(file);
  if (size > MAX_TEXT_BYTES) throw new Error(`File too large (${size} bytes)`);
  return fs.readFileSync(file, "utf-8");
}

// write + rename: a crash mid-write must not leave a truncated file
function writeFileAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

// ---- Config path ----
// Development (npm run dev / npm start without packaging): config.json in
// the project folder is read DIRECTLY - no copy to userData, so edits take
// effect immediately.
// Packaged app (.exe): config lives in userData (the install directory is
// read-only). The bundled default is copied there on first launch and again
// after an app update, as long as the user has not edited the copy
// (settings.js: planConfigUpdate). config.base holds the hash of the last copy.
const defaultConfigPath = path.join(__dirname, "config.json");
let configNotice = null;

function getActiveConfigPath() {
  return app.isPackaged
    ? path.join(app.getPath("userData"), "config.json")
    : defaultConfigPath;
}

function prepareUserConfig() {
  if (!app.isPackaged) return;
  const userPath = getActiveConfigPath();
  const basePath = path.join(path.dirname(userPath), "config.base");
  const readOrNull = (file) => {
    try { return readTextFile(file); } catch { return null; }
  };
  const bundled = readTextFile(defaultConfigPath);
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
const settingsPath = () => path.join(app.getPath("userData"), "settings.json");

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
  if (scancodeLoadError) warnings.unshift(scancodeLoadError);
  if (configNotice) warnings.unshift(configNotice);

  if (errors.length > 0) {
    return { ok: false, path: activePath, errors, warnings };
  }
  combos = allowedCombos(config);
  return { ok: true, path: activePath, config: applySettings(config, personalSettings()), warnings };
}

// ---- Detect the Xeneon Edge (2560x720, fallback: any secondary display) ----
function findTargetDisplay() {
  const displays = screen.getAllDisplays();
  const edge = displays.find(
    (d) => d.size.width === 2560 && d.size.height === 720
  );
  if (edge) return edge;
  const primary = screen.getPrimaryDisplay();
  return displays.find((d) => d.id !== primary.id) || primary;
}

function moveToTargetDisplay() {
  if (!mainWindow) return;
  const target = findTargetDisplay();
  mainWindow.setBounds(target.bounds);
  mainWindow.setFullScreen(true);
}

function createWindow() {
  const target = findTargetDisplay();

  mainWindow = new BrowserWindow({
    x: target.bounds.x,
    y: target.bounds.y,
    width: target.bounds.width,
    height: target.bounds.height,
    frame: false,
    // no resizable: false here: Electron then only fills the work area and the
    // taskbar stays visible
    fullscreen: true,
    focusable: false, // a tap must not steal focus from the game
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true, // preload only needs ipcRenderer, which works sandboxed
    },
  });

  const devServerUrl = app.isPackaged ? null : process.env.ELECTRON_START_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    mainWindow.loadFile(path.join(__dirname, "dist", "index.html"));
  }

  // Game.log watcher (optional, config.gamelog.enabled). (Re)started on
  // EVERY finish-load - not just the first one - so a re-created or
  // reloaded window gets the replayed startup events too (which prime
  // "which ship are we in"; the freshly loaded UI is at its initial state,
  // so replaying is harmless).
  // a reload drops the page that held a key (BOOST)
  mainWindow.webContents.on("did-start-loading", dropKeys);
  mainWindow.webContents.on("render-process-gone", dropKeys);
  mainWindow.webContents.on("did-finish-load", () => {
    restartGameLog();
    updateInputBindings();
    // a (re)loaded page starts empty: hand it everything known so far
    sendTelemetryEvent({ type: "telemetry-status", ...telemetryStatus });
    sendTelemetryEvent({ type: "telemetry", changes: { ...telemetryValues }, events: [], full: true });
  });
}

// ---- Settings window ----
// A window of its own: the deck window never takes the focus (ADR 0001), so
// nobody could type into it. Opens on the primary display.
function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  const { workArea } = screen.getPrimaryDisplay();
  const width = 640;
  const height = 600;
  settingsWindow = new BrowserWindow({
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
    width,
    height,
    title: "SC Deck Settings",
    backgroundColor: "#0b1218",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "settingsPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  settingsWindow.on("closed", () => { settingsWindow = null; });
  const devServerUrl = app.isPackaged ? null : process.env.ELECTRON_START_URL;
  if (devServerUrl) settingsWindow.loadURL(new URL("settings.html", devServerUrl).href);
  else settingsWindow.loadFile(path.join(__dirname, "dist", "settings.html"));
}

handleDeck("open-settings", () => openSettings());

handleSettings("settings-get", () => {
  const { gamelogPath = "", playerName = "" } = personalSettings();
  return {
    gamelogPath,
    playerName,
    defaultGamelogPath: DEFAULT_LOG_PATH,
    hasPassphrase: Boolean(readSettingsFile().telemetryPassphrase),
  };
});

handleSettings("settings-browse", async () => {
  const result = await dialog.showOpenDialog(settingsWindow, {
    title: "Select Game.log",
    properties: ["openFile"],
    filters: [{ name: "Game.log", extensions: ["log"] }],
  });
  return result.canceled ? null : result.filePaths[0];
});

// passphrase: undefined = keep the stored one, "" = remove it
handleSettings("settings-save", (input) => {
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
  applyConfigChange();
  return { ok: true };
});

handleSettings("settings-close", () => settingsWindow?.close());

// ---- Page lockdown ----
// Both windows only ever show their own bundled page. Dev server: reloads of
// the same origin must keep working (Vite).
app.on("web-contents-created", (_event, contents) => {
  const guard = (event, url) => {
    const dev = app.isPackaged ? null : process.env.ELECTRON_START_URL;
    if (dev && URL.canParse(url) && new URL(url).origin === new URL(dev).origin) return;
    event.preventDefault();
    console.warn("Blocked navigation");
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
});

app.whenReady().then(() => {
  // camera, microphone, notifications ...: the deck needs none of them
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  try {
    prepareUserConfig();
  } catch (err) {
    configNotice = `Default config could not be copied: ${err.message}`;
    console.error(configNotice);
  }
  createWindow();

  // Without focus/frame the app would otherwise be unquittable.
  // Ctrl+Alt+Q quits from anywhere - even while the game has focus.
  globalShortcut.register("Control+Alt+Q", () => app.quit());

  // React to monitor changes (Edge plugged in/out, standby)
  screen.on("display-added", moveToTargetDisplay);
  screen.on("display-removed", moveToTargetDisplay);

  // Config hot reload: pick up changes to the active config.json
  // immediately (fs.watch may fire multiple times per save -> debounce).
  watchConfig();
  updateInputBindings();
  updateTelemetry();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// config.json or the personal settings changed: page and all sources follow
function applyConfigChange() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("config-changed");
  }
  restartGameLog();
  updateInputBindings();
  updateTelemetry();
}

let configWatcher = null;
let watchDebounce = null;

function watchConfig() {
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
      watchDebounce = setTimeout(() => {
        applyConfigChange();
      }, 150);
    });
  } catch (err) {
    console.error("Failed to start config watcher:", err);
  }
}

// ---- Game.log watcher ----
// Feeds Game.log lines through the parser and forwards the resulting
// semantic events to the renderer, which resets/restores toggle states.
// On startup the existing log is replayed from the beginning so the parser
// knows which ship the player is already sitting in - at that point the UI
// is still at its initial state, so the replayed events are harmless.
let gamelogTailer = null;

function sendGameEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("game-event", payload);
  }
}

function restartGameLog() {
  if (gamelogTailer) {
    gamelogTailer.stop();
    gamelogTailer = null;
  }

  const result = loadConfigSafe();
  const gamelog = result.ok ? result.config.gamelog : null;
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
function sendInputEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("input-event", payload);
  }
}

// ---- SC bindings (actionmaps.xml) for the actions the config tracks ----
// The game rewrites actionmaps.xml when keybindings change (menu, exit), so
// the file is polled: fs.watchFile also copes with a file that does not
// exist yet. Missing file = SC keyboard defaults only (actionmaps.js).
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
  const result = loadConfigSafe();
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

handleDeck("get-input-bindings", () => inputBindings);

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

function sendTelemetryEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("telemetry-event", payload);
  }
}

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
  const result = loadConfigSafe();
  const cfg = result.ok ? result.config.telemetry : null;
  const wanted = Boolean(cfg && cfg.enabled);
  const gamelogPath = (result.ok && result.config.gamelog?.path) || DEFAULT_LOG_PATH;
  const settings = wanted
    ? {
        address: cfg.address || DEFAULT_TELEMETRY_ADDRESS,
        exe: cfg.exe || exePathFromGameLog(gamelogPath),
        passphrase: telemetryPassphrase(),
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

handleDeck("get-telemetry", () => ({ status: telemetryStatus, values: telemetryValues }));

app.on("will-quit", () => {
  dropKeys();
  if (telemetryClient) telemetryClient.stop();
  globalShortcut.unregisterAll();
  clearTimeout(watchDebounce); // pending debounce must not fire into teardown
  if (configWatcher) configWatcher.close();
  if (gamelogTailer) gamelogTailer.stop();
  if (watchedActionmaps) fs.unwatchFile(watchedActionmaps);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// ---- Persisted deck state (per-ship toggle memory) ----
// The renderer owns the state and its validation (src/gameEvents.js); the
// main process only stores the snapshot as JSON in userData - dev and
// packaged builds alike. The snapshot is bound to a Game.log session, so a
// stale file is simply ignored by the renderer.
const DECK_STATE_MAX_BYTES = 1024 * 1024;

function deckStatePath() {
  return path.join(app.getPath("userData"), "deck-state.json");
}

handleDeck("get-deck-state", () => {
  try {
    return JSON.parse(readTextFile(deckStatePath()));
  } catch {
    return null; // missing or corrupt -> start without memory
  }
});

handleDeck("save-deck-state", (snapshot) => {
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
});

// ---- IPC ----

handleDeck("get-config", () => loadConfigSafe());

handleDeck("quit-app", () => app.quit());

// Hotkey queue: strictly serialize key dispatch so press/release of two
// simultaneous taps cannot interleave (otherwise Ctrl+T plus Alt+C could
// briefly register as Ctrl+Alt+T).
let hotkeyQueue = Promise.resolve();
let queuedJobs = 0;
const MAX_QUEUED_JOBS = 32;

// Only combinations of the loaded config: a compromised page must not be able
// to type freely (Win+R ...)
function assertConfigured(keys) {
  if (!combos.isAllowed(keys)) throw new Error("Combination is not in config.json");
}

async function doSendKeys(keys, holdMs) {
  if (!scancodeSender) {
    throw new Error(scancodeLoadError || "Key dispatch not available");
  }
  if (!canSendViaScancodes(keys)) {
    // Validation catches this for config-defined keys; this guards the
    // raw IPC input (a compromised renderer could send arbitrary strings).
    throw new Error(`Unknown key(s): ${keys.join(", ")}`);
  }
  assertConfigured(keys);
  await scancodeSender.sendCombo(keys, { holdMs });
}

// holdMs (optional): chord held that long instead of the default ~30 ms -
// for game actions that trigger on HOLD (power MAX/MIN)
handleDeck("send-hotkey", (keys, holdMs) => {
  // Validate IPC input before it reaches the queue
  if (
    !Array.isArray(keys) ||
    keys.length === 0 ||
    keys.length > 8 ||
    !keys.every((k) => typeof k === "string" && k.length <= 32)
  ) {
    return { ok: false, error: "Invalid key list" };
  }
  if (
    holdMs !== undefined &&
    !(Number.isInteger(holdMs) && holdMs >= 0 && holdMs <= MAX_HOLD_MS)
  ) {
    return { ok: false, error: "Invalid hold duration" };
  }

  return enqueueKeys(() => doSendKeys(keys, holdMs));
});

// Widgets with "trigger": the game runs the action itself (telemetry 5.0+).
// The keys are the fallback, but only when the game certainly did not act -
// otherwise a toggle would switch twice (docs/adr/0016).
// Own queue: releasing BOOST must never wait for an answer of the game.
const MAX_ACTION_WAIT_MS = 2000; // a tap older than that is dropped
let actionQueue = Promise.resolve();
let queuedActions = 0;

async function runAction(action, keys, epoch, queuedAt) {
  if (epoch !== keyEpoch) throw new Error("Page was reloaded");
  if (Date.now() - queuedAt > MAX_ACTION_WAIT_MS) throw new Error("Game does not answer");
  // checked when it runs: the config may have changed while it waited
  if (!combos.isTriggerAllowed(action, keys)) throw new Error("Action is not in config.json");
  const { result, detail } = telemetryClient
    ? await telemetryClient.triggerAction(action)
    : { result: "keys", detail: "telemetry is off" };
  if (result !== "done" && result !== "keys") throw new Error(`Game refused the action (${detail})`);
  // "actionOnly" widget: there are no keys to fall back to
  if (result === "keys" && keys === null) throw new Error(`Needs the game telemetry (${detail})`);
  return result;
}

handleDeck("trigger-action", async (action, keys) => {
  if (queuedActions >= MAX_QUEUED_JOBS) return { ok: false, error: "Too many actions waiting" };
  const epoch = keyEpoch;
  const queuedAt = Date.now();
  queuedActions += 1;
  const job = actionQueue.then(() => runAction(action, keys, epoch, queuedAt));
  actionQueue = job.then(() => {}, () => {}).then(() => { queuedActions -= 1; });
  try {
    if ((await job) === "done") return { ok: true };
    if (epoch !== keyEpoch) throw new Error("Page was reloaded");
  } catch (err) {
    console.error("Game action not run:", err.message);
    return { ok: false, error: String(err) };
  }
  return enqueueKeys(() => doSendKeys(keys));
});

// Runs a key job after all earlier ones; resolves to { ok, error? }
// A job queued before a reload or quit is dropped (keyEpoch).
let keyEpoch = 0;
function enqueueKeys(fn, { always = false } = {}) {
  const epoch = keyEpoch;
  if (!always && queuedJobs >= MAX_QUEUED_JOBS) {
    return Promise.resolve({ ok: false, error: "Too many key presses waiting" });
  }
  queuedJobs += 1;
  const job = hotkeyQueue.then(async () => {
    try {
      if (epoch !== keyEpoch) throw new Error("Page was reloaded");
      await fn();
      return { ok: true };
    } catch (err) {
      console.error("Failed to send hotkey:", err);
      return { ok: false, error: String(err) };
    }
  });
  // Keep the queue going regardless of job outcome (errors are in the result)
  hotkeyQueue = job.then(() => { queuedJobs -= 1; });
  return job;
}

// ---- Held keys (v2.23, BOOST): down while the finger is on the widget ----
// One combo at a time. A watchdog releases it after MAX_HELD_MS, and it is
// released on reload/quit - a renderer must never park a key forever. Both
// release directly instead of waiting in the queue.
const MAX_HELD_MS = 15000;
const RELEASE_RETRY_MS = 500;
let held = null; // { keys, timer }
let retryTimer = null;

async function releaseHeld() {
  if (!held) return;
  const { keys, timer } = held;
  held = null;
  clearTimeout(timer);
  try {
    await scancodeSender.releaseCombo(keys);
  } catch (err) {
    releaseHeldNow(); // keeps trying
    throw err;
  }
}

handleDeck("hold-keys", (keys) => {
  if (
    !Array.isArray(keys) ||
    keys.length === 0 ||
    keys.length > 4 ||
    !keys.every((k) => typeof k === "string" && k.length <= 32)
  ) {
    return { ok: false, error: "Invalid key list" };
  }
  return enqueueKeys(async () => {
    if (!scancodeSender) throw new Error(scancodeLoadError || "Key dispatch not available");
    if (!canSendViaScancodes(keys)) throw new Error(`Unknown key(s): ${keys.join(", ")}`);
    assertConfigured(keys);
    await releaseHeld();
    const epoch = keyEpoch;
    await scancodeSender.pressCombo(keys);
    if (epoch !== keyEpoch) return; // reload meanwhile: already released
    held = {
      keys,
      timer: setTimeout(releaseHeldNow, MAX_HELD_MS),
    };
  });
});

// Never refused, however full the queue is. One waiting release is enough.
let pendingRelease = null;
handleDeck("release-keys", () => {
  pendingRelease ??= enqueueKeys(() => {
    pendingRelease = null;
    return releaseHeld();
  }, { always: true }).finally(() => { pendingRelease = null; });
  return pendingRelease;
});

// Watchdog, reload and teardown: synchronous, also ends a combo in progress.
// Windows may refuse a release (elevated window in front): retry until it works.
function releaseHeldNow() {
  if (held) clearTimeout(held.timer);
  held = null;
  clearTimeout(retryTimer);
  if (scancodeSender && !scancodeSender.releaseAll()) {
    retryTimer = setTimeout(releaseHeldNow, RELEASE_RETRY_MS);
  }
}

// Page gone or app quitting: jobs still waiting must not press anything
function dropKeys() {
  keyEpoch += 1;
  releaseHeldNow();
}
