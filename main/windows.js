// The two windows (deck and settings), monitor choice, page lockdown and the
// IPC guard that ties every handler to one window.
"use strict";

const { app, BrowserWindow, dialog, ipcMain, screen } = require("electron");
const path = require("path");

/**
 * @param {object} o
 * @param {string} o.appDir               folder with preload.js and dist/
 * @param {() => void} o.onDeckLoaded     deck page (re)loaded, it starts empty
 * @param {() => void} o.onDeckGone       deck page reloads or crashed
 */
function createWindows({ appDir, onDeckLoaded, onDeckGone }) {
  let mainWindow;
  let settingsWindow = null;

  function sendToDeck(channel, payload) {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
  }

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
        preload: path.join(appDir, "settingsPreload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    settingsWindow.on("closed", () => { settingsWindow = null; });
    const devServerUrl = app.isPackaged ? null : process.env.ELECTRON_START_URL;
    if (devServerUrl) settingsWindow.loadURL(new URL("settings.html", devServerUrl).href);
    else settingsWindow.loadFile(path.join(appDir, "dist", "settings.html"));
  }

  // ---- Page lockdown ----
  // Both windows only ever show their own bundled page. Dev server: reloads of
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
    browseGameLog,
    sendToDeck,
    handleDeck,
    handleSettings,
  };
}

module.exports = { createWindows };
