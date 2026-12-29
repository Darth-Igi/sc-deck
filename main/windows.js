// The windows (deck, settings, editor), monitor choice, page lockdown and the
// IPC guard that ties every handler to one window.
"use strict";

const { app, BrowserWindow, dialog, ipcMain, screen } = require("electron");
const path = require("path");

/**
 * @param {object} o
 * @param {string} o.appDir               folder with preload.js and dist/
 * @param {() => void} o.onDeckLoaded     deck page (re)loaded, it starts empty
 * @param {() => void} o.onDeckGone       deck page reloads or crashed
 * @param {() => void} o.onEditorClosed
 */
function createWindows({ appDir, onDeckLoaded, onDeckGone, onEditorClosed }) {
  let mainWindow;
  let settingsWindow = null;
  let editorWindow = null;

  function sendToDeck(channel, payload) {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
  }

  function sendToEditor(channel) {
    if (editorWindow && !editorWindow.isDestroyed()) editorWindow.webContents.send(channel);
  }

  // ---- IPC guard ----
  // Every handler belongs to exactly one window: the deck page cannot reach the
  // settings or editor handlers and vice versa, and an embedded frame gets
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
  const handleEditor = (channel, fn) => handleFrom(() => editorWindow, channel, fn);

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

  function createDeckWindow() {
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
        preload: path.join(appDir, "preload.js"),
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
      mainWindow.loadFile(path.join(appDir, "dist", "index.html"));
    }

    // Game.log watcher (optional, config.gamelog.enabled). (Re)started on
    // EVERY finish-load - not just the first one - so a re-created or
    // reloaded window gets the replayed startup events too (which prime
    // "which ship are we in"; the freshly loaded UI is at its initial state,
    // so replaying is harmless).
    // a reload drops the page that held a key (BOOST)
    mainWindow.webContents.on("did-start-loading", onDeckGone);
    mainWindow.webContents.on("render-process-gone", onDeckGone);
    mainWindow.webContents.on("did-finish-load", onDeckLoaded);
  }

  // ---- Settings and editor window ----
  // Windows of their own: the deck window never takes the focus (ADR 0001), so
  // nobody could type into it. They open on the primary display.
  function createDialogWindow({ width: wantedWidth, height: wantedHeight, title, preload, page }) {
    const { workArea } = screen.getPrimaryDisplay();
    const width = Math.min(wantedWidth, workArea.width);
    const height = Math.min(wantedHeight, workArea.height);
    const win = new BrowserWindow({
      x: Math.round(workArea.x + (workArea.width - width) / 2),
      y: Math.round(workArea.y + (workArea.height - height) / 2),
      width,
      height,
      title,
      backgroundColor: "#0b1218",
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(appDir, preload),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    const devServerUrl = app.isPackaged ? null : process.env.ELECTRON_START_URL;
    if (devServerUrl) win.loadURL(new URL(page, devServerUrl).href);
    else win.loadFile(path.join(appDir, "dist", page));
    return win;
  }

  function openSettings() {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.focus();
      return;
    }
    settingsWindow = createDialogWindow({
      width: 640, height: 600, title: "SC Deck Settings", preload: "settingsPreload.js", page: "settings.html",
    });
    settingsWindow.on("closed", () => { settingsWindow = null; });
  }

  function openEditor() {
    if (editorWindow && !editorWindow.isDestroyed()) {
      editorWindow.focus();
      return;
    }
    editorWindow = createDialogWindow({
      width: 1100, height: 800, title: "SC Deck Editor", preload: "editorPreload.js", page: "editor.html",
    });
    // its shortcuts (Ctrl+R, Ctrl+W) would get in the way of capturing keys
    editorWindow.removeMenu();
    editorWindow.on("closed", () => {
      editorWindow = null;
      onEditorClosed();
    });
  }

  // ---- Page lockdown ----
  // All windows only ever show their own bundled page. Dev server: reloads of
  // the same origin must keep working (Vite).
  function lockDown(_event, contents) {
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
  }

  /** File dialog for the Game.log, null if canceled. */
  async function browseGameLog() {
    const result = await dialog.showOpenDialog(settingsWindow, {
      title: "Select Game.log",
      properties: ["openFile"],
      filters: [{ name: "Game.log", extensions: ["log"] }],
    });
    return result.canceled ? null : result.filePaths[0];
  }

  app.on("web-contents-created", lockDown);

  return {
    createDeckWindow,
    moveToTargetDisplay,
    openSettings,
    closeSettings: () => settingsWindow?.close(),
    openEditor,
    sendToEditor,
    browseGameLog,
    sendToDeck,
    handleDeck,
    handleSettings,
    handleEditor,
  };
}

module.exports = { createWindows };
