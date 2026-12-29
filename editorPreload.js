// Bridge of the editor window (src/editor.html, docs/adr/0025). It sends single
// changes, never a whole config; the main process checks and writes them.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("scEditor", {
  get: () => ipcRenderer.invoke("editor-get"),
  apply: (input) => ipcRenderer.invoke("editor-apply", input),
  undo: (input) => ipcRenderer.invoke("editor-undo", input),
  reset: (input) => ipcRenderer.invoke("editor-reset", input),
  showPage: (id) => ipcRenderer.invoke("editor-show-page", id),
  onConfigChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("editor-config-changed", listener);
    return () => ipcRenderer.removeListener("editor-config-changed", listener);
  },
});
