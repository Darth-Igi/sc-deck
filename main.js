const {
  app,
  BrowserWindow,
  screen,
  globalShortcut,
  safeStorage,
  session,
} = require("electron");
const path = require("path");
const { createConfigStore } = require("./main/configStore");
const { createSources } = require("./main/sources");
const { createKeyDispatch } = require("./main/keyDispatch");
const { createWindows } = require("./main/windows");
const { DEFAULT_LOG_PATH } = require("./gamelog");
const { isWindowsKey } = require("./configValidation");

// Key dispatch: SendInput with KEYEVENTF_SCANCODE (see scancodeSender.js).
// Replaces the former nut.js path entirely - nut.js sent virtual keys
// without the extended-key flag, so games reading raw scancodes (Star
// Citizen) saw RightControl/RightAlt as the LEFT variant. Initialized
// eagerly: if the native part (koffi) fails to load, remember the error
// and surface it in the UI instead of dying on the first key press.
// On non-Windows dev machines the sender stays null - the UI runs, key
// dispatch errors into the status bar.
const { SCANCODE_KEY_NAMES, createScancodeSender } = require("./scancodeSender");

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

// Game.log, joystick bindings, telemetry (main/sources.js)
const sources = createSources({
  loadConfig: () => configStore.loadConfigSafe(),
  getPassphrase: () => configStore.telemetryPassphrase(),
  send: (channel, payload) => windows.sendToDeck(channel, payload),
});

// Key presses and game actions (main/keyDispatch.js)
const keyDispatch = createKeyDispatch({
  sender: scancodeSender,
  senderError: scancodeLoadError,
  getPolicy: () => configStore.policy(),
  runGameAction: (action) => sources.runGameAction(action),
});

// All windows and the IPC guard (main/windows.js)
const windows = createWindows({
  appDir: __dirname,
  onDeckLoaded: () => sources.replay(),
  onDeckGone: () => keyDispatch.dropKeys(),
  onEditorClosed: () => configStore.endEditSession(),
});
const { handleDeck, handleSettings, handleEditor } = windows;

// ---- Settings window ----

handleDeck("open-settings", () => windows.openSettings());

handleSettings("settings-get", () => {
  const { gamelogPath = "", playerName = "" } = configStore.personalSettings();
  return {
    gamelogPath,
    playerName,
    defaultGamelogPath: DEFAULT_LOG_PATH,
    hasPassphrase: configStore.hasPassphrase(),
  };
});

handleSettings("settings-browse", () => windows.browseGameLog());

handleSettings("settings-save", (input) => {
  const result = configStore.saveSettings(input);
  if (result.ok) applyConfigChange();
  return result;
});

handleSettings("settings-close", () => windows.closeSettings());

// ---- Editor window (docs/adr/0025) ----
// Saving only writes the file, the config watcher below tells both windows.

handleSettings("open-editor", () => windows.openEditor());

const KEY_NAMES = Object.keys(SCANCODE_KEY_NAMES).filter((name) => !isWindowsKey(name));
handleEditor("editor-get", () => ({ ...configStore.editorState(), keyNames: KEY_NAMES }));
handleEditor("editor-apply", (input) => configStore.applyConfigEdits(input));
handleEditor("editor-undo", (input) => configStore.undoConfigEdit(input));
handleEditor("editor-reset", (input) => configStore.resetConfig(input));
// The deck is the preview: it pages to what is selected in the editor
handleEditor("editor-show-page", (id) => {
  if (typeof id === "string") windows.sendToDeck("show-page", id);
});

app.whenReady().then(() => {
  // camera, microphone, notifications ...: the deck needs none of them
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  configStore.prepareUserConfig();
  windows.createDeckWindow();

  // Without focus/frame the app would otherwise be unquittable.
  // Ctrl+Alt+Q quits from anywhere - even while the game has focus.
  globalShortcut.register("Control+Alt+Q", () => app.quit());

  // React to monitor changes (Edge plugged in/out, standby)
  screen.on("display-added", windows.moveToTargetDisplay);
  screen.on("display-removed", windows.moveToTargetDisplay);

  // Config hot reload: pick up changes to the active config.json
  // immediately (fs.watch may fire multiple times per save -> debounce).
  configStore.watchConfig(applyConfigChange);
  sources.updateInputBindings();
  sources.updateTelemetry();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) windows.createDeckWindow();
  });
});

// config.json or the personal settings changed: page and all sources follow
function applyConfigChange() {
  windows.sendToDeck("config-changed");
  windows.sendToEditor("editor-config-changed");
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
