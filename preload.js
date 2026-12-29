const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("scDeck", {
  getConfig: () => ipcRenderer.invoke("get-config"),
  sendHotkey: (keys, holdMs) => ipcRenderer.invoke("send-hotkey", keys, holdMs),
  // Game action by name. The keys only identify the widget, they are not sent
  triggerAction: (action, keys) => ipcRenderer.invoke("trigger-action", action, keys),
  // Held keys (BOOST): down until releaseKeys (main.js watchdog: 15 s max)
  holdKeys: (keys) => ipcRenderer.invoke("hold-keys", keys),
  releaseKeys: () => ipcRenderer.invoke("release-keys"),
  quitApp: () => ipcRenderer.invoke("quit-app"),
  // Settings live in a window of their own: this one never takes the focus
  openSettings: () => ipcRenderer.invoke("open-settings"),
  // Per-ship toggle memory survives app restarts (userData/deck-state.json)
  getDeckState: () => ipcRenderer.invoke("get-deck-state"),
  saveDeckState: (snapshot) => ipcRenderer.invoke("save-deck-state", snapshot),
  // Config hot reload: main process notifies when config.json has changed
  onConfigChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("config-changed", listener);
    return () => ipcRenderer.removeListener("config-changed", listener);
  },
  // The editor window selected something on this page (page id)
  onShowPage: (callback) => {
    const listener = (_event, id) => callback(id);
    ipcRenderer.on("show-page", listener);
    return () => ipcRenderer.removeListener("show-page", listener);
  },
  // SC bindings (actionmaps.xml) for matching joystick buttons to actions
  onInputEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("input-event", listener);
    return () => ipcRenderer.removeListener("input-event", listener);
  },
  getInputBindings: () => ipcRenderer.invoke("get-input-bindings"),
  // Game.log events (vehicle changed/destroyed, player killed, session
  // reset, watcher status) - only fires when config.gamelog.enabled is true
  onGameEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("game-event", listener);
    return () => ipcRenderer.removeListener("game-event", listener);
  },
  // Telemetry (config.telemetry.enabled): status + changed values as flat
  // paths ({ "vehicle.state.power.weapons": true }, null = unknown)
  onTelemetryEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("telemetry-event", listener);
    return () => ipcRenderer.removeListener("telemetry-event", listener);
  },
  getTelemetry: () => ipcRenderer.invoke("get-telemetry"),
});
