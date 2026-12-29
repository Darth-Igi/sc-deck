// Bridge of the settings window (src/settings.html). The stored telemetry
// passphrase never comes back to the page, only whether there is one.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("scSettings", {
  get: () => ipcRenderer.invoke("settings-get"),
  browse: () => ipcRenderer.invoke("settings-browse"),
  save: (settings) => ipcRenderer.invoke("settings-save", settings),
  openEditor: () => ipcRenderer.invoke("open-editor"),
  close: () => ipcRenderer.invoke("settings-close"),
});
