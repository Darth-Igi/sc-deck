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
const { createConfigStore } = require("./main/configStore");
const { createSources } = require("./main/sources");
const { createKeyDispatch } = require("./main/keyDispatch");
const { DEFAULT_LOG_PATH } = require("./gamelog");

// Key dispatch: SendInput with KEYEVENTF_SCANCODE (see scancodeSender.js).
// Replaces the former nut.js path entirely - nut.js sent virtual keys
// without the extended-key flag, so games reading raw scancodes (Star
// Citizen) saw RightControl/RightAlt as the LEFT variant. Initialized
// eagerly: if the native part (koffi) fails to load, remember the error
// and surface it in the UI instead of dying on the first key press.
// On non-Windows dev machines the sender stays null - the UI runs, key
// dispatch errors into the status bar.
const { createScancodeSender } = require("./scancodeSender");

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

// config.json, personal settings, deck state (main/configStore.js)
const configStore = createConfigStore({
  userDataDir: app.getPath("userData"),
  bundledConfigPath: path.join(__dirname, "config.json"),
  isPackaged: app.isPackaged,
  safeStorage,
  senderError: scancodeLoadError,
});

let mainWindow;
let settingsWindow = null;

function sendToDeck(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

// Game.log, joystick bindings, telemetry (main/sources.js)
const sources = createSources({
  loadConfig: () => configStore.loadConfigSafe(),
  getPassphrase: () => configStore.telemetryPassphrase(),
  send: sendToDeck,
});

// Key presses and game actions (main/keyDispatch.js)
const keyDispatch = createKeyDispatch({
  sender: scancodeSender,
  senderError: scancodeLoadError,
  getPolicy: () => configStore.policy(),
  runGameAction: (action) => sources.runGameAction(action),
});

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
  mainWindow.webContents.on("did-start-loading", keyDispatch.dropKeys);
  mainWindow.webContents.on("render-process-gone", keyDispatch.dropKeys);
  mainWindow.webContents.on("did-finish-load", () => sources.replay());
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
  const { gamelogPath = "", playerName = "" } = configStore.personalSettings();
  return {
    gamelogPath,
    playerName,
    defaultGamelogPath: DEFAULT_LOG_PATH,
    hasPassphrase: configStore.hasPassphrase(),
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

handleSettings("settings-save", (input) => {
  const result = configStore.saveSettings(input);
  if (result.ok) applyConfigChange();
  return result;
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
  configStore.prepareUserConfig();
  createWindow();

  // Without focus/frame the app would otherwise be unquittable.
  // Ctrl+Alt+Q quits from anywhere - even while the game has focus.
  globalShortcut.register("Control+Alt+Q", () => app.quit());

  // React to monitor changes (Edge plugged in/out, standby)
  screen.on("display-added", moveToTargetDisplay);
  screen.on("display-removed", moveToTargetDisplay);

  // Config hot reload: pick up changes to the active config.json
  // immediately (fs.watch may fire multiple times per save -> debounce).
  configStore.watchConfig(applyConfigChange);
  sources.updateInputBindings();
  sources.updateTelemetry();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// config.json or the personal settings changed: page and all sources follow
function applyConfigChange() {
  sendToDeck("config-changed");
  sources.update();
}

app.on("will-quit", () => {
  keyDispatch.dropKeys();
  sources.stop();
  globalShortcut.unregisterAll();
  configStore.stopWatching();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// ---- IPC ----

handleDeck("get-input-bindings", () => sources.inputBindings());
handleDeck("get-telemetry", () => sources.telemetry());
handleDeck("get-deck-state", () => configStore.loadDeckState());
handleDeck("save-deck-state", (snapshot) => configStore.saveDeckState(snapshot));

handleDeck("get-config", () => configStore.loadConfigSafe());

handleDeck("quit-app", () => app.quit());

handleDeck("send-hotkey", (keys, holdMs) => keyDispatch.sendHotkey(keys, holdMs));
handleDeck("trigger-action", (action, keys) => keyDispatch.triggerAction(action, keys));
handleDeck("hold-keys", (keys) => keyDispatch.holdKeys(keys));
handleDeck("release-keys", () => keyDispatch.releaseKeys());
