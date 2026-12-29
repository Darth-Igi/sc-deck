// Unit tests: node --test test/mainWiring.test.js
// main.js as a whole with a fake Electron and a fake key sender: IPC guard,
// config, settings, key dispatch, sources and teardown are wired together.
// Runs as a "packaged" app in a temporary userData folder, so neither the
// user's files nor the real keyboard are touched.
const { test, after } = require("node:test");
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Module = require("module");
const { EventEmitter } = require("events");
const { configHash } = require("../settings");

const MAIN = path.resolve(__dirname, "..", process.env.SCDECK_MAIN || "main.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scdeck-main-"));
const userData = path.join(dir, "userData");
// The app only takes paths on a drive (settings.js). On Linux (CI) "C:" is a
// plain folder name, so there it is one in the temporary folder.
const isWindows = process.platform === "win32";
if (!isWindows) {
  process.chdir(dir);
  fs.mkdirSync("C:");
}
const drive = isWindows ? dir : "C:";
const logPath = path.join(drive, "Game.log");
const mapsPath = path.join(drive, "actionmaps.xml");
fs.mkdirSync(userData);
fs.writeFileSync(logPath, "");
fs.copyFileSync(path.join(__dirname, "fixtures", "actionmaps-2026-10.xml"), mapsPath);
const config = {
  gamelog: { enabled: true, pollMs: 250 },
  input: { joystick: true, actionmaps: mapsPath },
  telemetry: { enabled: false },
  pages: [{ id: "p", title: "P", panels: [{ id: "pl", title: "D", widgets: [
    { type: "toggle", id: "pwr", label: "PWR", keys: ["U"], action: "v_power_toggle", initial: false },
    { type: "boost", id: "boost", label: "BOOST", keys: ["LeftShift"] },
    { type: "toggle", id: "vtol", label: "VTOL", trigger: "v_vtol_toggle", actionOnly: true },
  ] }] }],
};
const configPath = path.join(userData, "config.json");
fs.writeFileSync(configPath, JSON.stringify(config));
// an edited config of the current app version is kept as it is
fs.writeFileSync(path.join(userData, "config.base"), configHash(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf-8")));
fs.writeFileSync(path.join(userData, "settings.json"), JSON.stringify({ gamelogPath: logPath, playerName: "TestPilot" }));

// ---- fakes ----
const keys = [];
const handlers = new Map();
const windows = [];
const shortcuts = new Map();
const app = Object.assign(new EventEmitter(), {
  isPackaged: true,
  getPath: () => userData,
  whenReady: () => Promise.resolve(),
  quit: () => { app.quits = (app.quits ?? 0) + 1; },
});
class BrowserWindow extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      sent: [],
      send(channel, payload) { this.sent.push([channel, payload]); },
      setWindowOpenHandler(fn) { this.openHandler = fn; },
    });
    windows.push(this);
    app.emit("web-contents-created", {}, this.webContents);
  }
  static getAllWindows() { return windows; }
  isDestroyed() { return false; }
  loadFile(file) { this.file = file; }
  loadURL(url) { this.url = url; }
  setBounds(b) { this.bounds = b; }
  setFullScreen() {}
  removeMenu() { this.menuRemoved = true; }
  focus() { this.focused = true; }
  close() { this.emit("closed"); }
}
const EDGE = { id: 2, size: { width: 2560, height: 720 }, bounds: { x: 0, y: 1440, width: 2560, height: 720 } };
const PRIMARY = { id: 1, size: { width: 2560, height: 1440 }, bounds: { x: 0, y: 0, width: 2560, height: 1440 },
  workArea: { x: 0, y: 0, width: 2560, height: 1400 } };
const electron = {
  app,
  BrowserWindow,
  ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
  screen: Object.assign(new EventEmitter(), { getAllDisplays: () => [PRIMARY, EDGE], getPrimaryDisplay: () => PRIMARY }),
  globalShortcut: { register: (combo, fn) => shortcuts.set(combo, fn), unregisterAll: () => shortcuts.clear() },
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [logPath] }) },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(`enc:${s}`),
    decryptString: (b) => b.toString().slice(4),
  },
  session: { defaultSession: { setPermissionRequestHandler: (fn) => { electron.permission = fn; } } },
};
const realSender = require("../scancodeSender");
const fakeSender = {
  ...realSender,
  createScancodeSender: () => ({
    sendCombo: async (k, { holdMs }) => { keys.push(["combo", k.join("+"), holdMs]); },
    pressCombo: async (k) => { keys.push(["press", k.join("+")]); },
    releaseCombo: async (k) => { keys.push(["release", k.join("+")]); },
    releaseAll: () => { keys.push(["releaseAll"]); return true; },
  }),
};
const clients = [];
const fakeTelemetry = {
  ...require("../telemetry"),
  createTelemetryClient: (options) => {
    const client = { options, stop: () => { client.stopped = true; }, triggerAction: async (a) => { client.action = a; return { result: "done" }; } };
    clients.push(client);
    return client;
  },
};
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === "electron") return electron;
  if (/scancodeSender$/.test(request)) return fakeSender;
  if (/\/telemetry$/.test(request)) return fakeTelemetry;
  return load.call(this, request, ...rest);
};
const platform = Object.getOwnPropertyDescriptor(process, "platform");
Object.defineProperty(process, "platform", { value: "win32" }); // the CI also runs on Linux
for (const m of ["log", "warn", "error"]) console[m] = () => {};
require(MAIN);

const deck = () => windows[0];
const call = (win, channel, ...args) => {
  const wc = win.webContents;
  return handlers.get(channel)({ sender: wc, senderFrame: wc.mainFrame }, ...args);
};
const sent = (channel) => deck().webContents.sent.filter(([c]) => c === channel).map(([, p]) => p);
const until = async (check, what) => {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail(`timeout: ${what}`);
};

after(() => {
  app.emit("will-quit");
  Object.defineProperty(process, "platform", platform);
  Module._load = load;
  fs.rmSync(dir, { recursive: true, force: true });
});

test("start: deck window on the Edge, locked down, emergency exit", async () => {
  await until(() => shortcuts.size, "ready");
  const o = deck().options;
  assert.deepStrictEqual([o.x, o.y, o.width, o.height], [0, 1440, 2560, 720]);
  assert.strictEqual(o.focusable, false);
  for (const [k, v] of Object.entries({ contextIsolation: true, nodeIntegration: false, sandbox: true })) assert.strictEqual(o.webPreferences[k], v, k);
  assert.ok(fs.existsSync(o.webPreferences.preload), o.webPreferences.preload);
  assert.strictEqual(deck().file, path.join(__dirname, "..", "dist", "index.html"));
  assert.deepStrictEqual(deck().webContents.openHandler(), { action: "deny" });
  let blocked = 0;
  for (const e of ["will-navigate", "will-redirect"]) deck().webContents.emit(e, { preventDefault: () => blocked++ }, "https://example.com/");
  assert.strictEqual(blocked, 2);
  electron.permission(null, "media", (ok) => assert.strictEqual(ok, false));
  shortcuts.get("Control+Alt+Q")();
  assert.strictEqual(app.quits, 1);
});

test("IPC: exactly these channels, each only for its own window and main frame", () => {
  assert.deepStrictEqual([...handlers.keys()].sort(), [
    "editor-apply", "editor-get", "editor-reset", "editor-show-page", "editor-undo",
    "get-config", "get-deck-state", "get-input-bindings", "get-telemetry", "hold-keys", "open-editor", "open-settings", "quit-app",
    "release-keys", "save-deck-state", "send-hotkey", "settings-browse", "settings-close", "settings-get",
    "settings-save", "trigger-action",
  ]);
  const wc = deck().webContents;
  assert.throws(() => handlers.get("get-config")({ sender: wc, senderFrame: {} }), /Blocked IPC call: get-config/);
  assert.throws(() => handlers.get("get-config")({ sender: {}, senderFrame: wc.mainFrame }), /Blocked/);
  assert.throws(() => call(deck(), "settings-get"), /Blocked/);
});

test("get-config: user's config with the personal settings on top", () => {
  const r = call(deck(), "get-config");
  assert.strictEqual(r.ok, true, JSON.stringify(r.errors));
  assert.strictEqual(r.path, configPath);
  assert.strictEqual(r.config.gamelog.path, logPath);
  assert.strictEqual(r.config.gamelog.playerName, "TestPilot");
});

test("page loaded: bindings, telemetry status and Game.log status arrive", async () => {
  deck().webContents.emit("did-finish-load");
  assert.deepStrictEqual(sent("telemetry-event").slice(-2), [
    { type: "telemetry-status", state: "off" }, { type: "telemetry", changes: {}, events: [], full: true },
  ]);
  const b = sent("input-event").at(-1);
  assert.strictEqual(b.state, "loaded");
  assert.deepStrictEqual(b.bindings.v_power_toggle, [{ product: "3201", vendor: "231d", button: 11 }]);
  assert.deepStrictEqual(call(deck(), "get-input-bindings"), b);
  assert.deepStrictEqual(call(deck(), "get-telemetry"), { status: { state: "off" }, values: {} });
  await until(() => sent("game-event").some((e) => e.type === "gamelog-status" && e.state === "watching"), "gamelog-status");
});

test("keys: configured combos only, held key released, reload drops everything", async () => {
  keys.length = 0;
  assert.deepStrictEqual(await call(deck(), "send-hotkey", ["U"]), { ok: true });
  assert.match((await call(deck(), "send-hotkey", ["LeftWin", "R"])).error, /Unknown key|not in config/);
  assert.match((await call(deck(), "send-hotkey", "U")).error, /Invalid key list/);
  assert.deepStrictEqual(await call(deck(), "hold-keys", ["LeftShift"]), { ok: true });
  assert.deepStrictEqual(await call(deck(), "release-keys"), { ok: true });
  assert.deepStrictEqual(keys, [["combo", "U", undefined], ["press", "LeftShift"], ["release", "LeftShift"]]);
  for (const e of ["did-start-loading", "render-process-gone"]) {
    keys.length = 0;
    deck().webContents.emit(e);
    assert.deepStrictEqual(keys, [["releaseAll"]], e);
  }
});

test("trigger-action: configured action without telemetry fails and sends no keys", async () => {
  keys.length = 0;
  const r = await call(deck(), "trigger-action", "v_vtol_toggle", null);
  assert.strictEqual(r.ok, false);
  assert.ok(!/not in config/.test(r.error), r.error);
  assert.match((await call(deck(), "trigger-action", "v_self_destruct", null)).error, /not in config/);
  assert.deepStrictEqual(keys, []);
});

test("deck state: stored in userData, broken input refused", () => {
  assert.strictEqual(call(deck(), "get-deck-state"), null);
  assert.deepStrictEqual(call(deck(), "save-deck-state", { a: 1 }), { ok: true });
  assert.deepStrictEqual(call(deck(), "get-deck-state"), { a: 1 });
  assert.strictEqual(call(deck(), "save-deck-state", [1]).ok, false);
  assert.strictEqual(call(deck(), "save-deck-state", { a: "x".repeat(1024 * 1024) }).ok, false);
});

test("settings window: own bridge, passphrase stored encrypted and never handed out", async () => {
  call(deck(), "open-settings");
  call(deck(), "open-settings");
  assert.strictEqual(windows.length, 2, "one settings window only");
  const win = windows[1];
  assert.strictEqual(win.focused, true);
  assert.ok(win.options.webPreferences.preload.endsWith("settingsPreload.js") && fs.existsSync(win.options.webPreferences.preload));
  assert.strictEqual(win.file, path.join(__dirname, "..", "dist", "settings.html"));
  assert.throws(() => call(win, "send-hotkey", ["U"]), /Blocked/);
  assert.strictEqual(await call(win, "settings-browse"), logPath);
  assert.strictEqual(call(win, "settings-get").hasPassphrase, false);
  const before = sent("config-changed").length;
  const input = { gamelogPath: logPath, playerName: "TestPilot" };
  assert.deepStrictEqual(call(win, "settings-save", { ...input, passphrase: "Abcdefgh12345678" }), { ok: true });
  assert.strictEqual(sent("config-changed").length, before + 1);
  const stored = () => JSON.parse(fs.readFileSync(path.join(userData, "settings.json"), "utf-8")).telemetryPassphrase;
  assert.strictEqual(Buffer.from(stored(), "base64").toString(), "enc:Abcdefgh12345678");
  assert.deepStrictEqual(call(win, "settings-save", input), { ok: true });
  assert.ok(stored(), "undefined keeps the stored passphrase");
  const got = call(win, "settings-get");
  assert.strictEqual(got.hasPassphrase, true);
  assert.ok(!JSON.stringify(got).includes("Abcdefgh"));
  assert.deepStrictEqual(call(win, "settings-save", { ...input, passphrase: "" }), { ok: true });
  assert.strictEqual(stored(), undefined, "\"\" removes it");
  assert.strictEqual(call(win, "settings-save", { ...input, gamelogPath: "\\\\server\\x\\Game.log" }).ok, false);
  call(win, "settings-close");
  assert.throws(() => call(win, "settings-get"), /Blocked/);
});

test("editor window: opened from the settings, saves single changes, no other rights", async () => {
  assert.throws(() => call(deck(), "open-editor"), /Blocked/);
  call(deck(), "open-settings");
  const settings = windows.at(-1);
  call(settings, "open-editor");
  const win = windows.at(-1);
  call(settings, "open-editor");
  assert.strictEqual(windows.at(-1), win, "one editor window only");
  assert.strictEqual(win.focused, true);
  assert.strictEqual(win.menuRemoved, true);
  assert.ok(win.options.webPreferences.preload.endsWith("editorPreload.js") && fs.existsSync(win.options.webPreferences.preload));
  for (const [k, v] of Object.entries({ contextIsolation: true, nodeIntegration: false, sandbox: true })) assert.strictEqual(win.options.webPreferences[k], v, k);
  assert.strictEqual(win.file, path.join(__dirname, "..", "dist", "editor.html"));
  assert.throws(() => call(win, "send-hotkey", ["U"]), /Blocked/);
  assert.throws(() => call(win, "settings-get"), /Blocked/);
  for (const c of ["editor-get", "editor-apply", "editor-undo", "editor-reset", "editor-show-page"]) {
    assert.throws(() => call(deck(), c), /Blocked/, c);
    assert.throws(() => call(settings, c), /Blocked/, c);
  }

  const state = call(win, "editor-get");
  assert.strictEqual(state.ok, true);
  assert.ok(state.keyNames.includes("F5") && !state.keyNames.some((k) => /Win|Super|Meta|Cmd/.test(k)));
  assert.ok(!JSON.stringify(state).includes("TestPilot"), "no personal settings");

  call(win, "editor-show-page", "p");
  call(win, "editor-show-page", { id: "p" });
  assert.deepStrictEqual(sent("show-page"), ["p"], "only an id reaches the deck");

  const before = fs.readFileSync(configPath, "utf-8");
  const n = sent("config-changed").length;
  const saved = call(win, "editor-apply", { revision: state.revision, ops: [{ op: "setLabel", id: "pwr", label: "MAIN" }] });
  assert.strictEqual(saved.ok, true, JSON.stringify(saved));
  await until(() => sent("config-changed").length > n, "config-changed");
  assert.ok(win.webContents.sent.some(([c]) => c === "editor-config-changed"));
  assert.strictEqual(call(deck(), "get-config").config.pages[0].panels[0].widgets[0].label, "MAIN");
  assert.strictEqual(call(win, "editor-undo", { revision: saved.revision }).ok, true);
  assert.strictEqual(fs.readFileSync(configPath, "utf-8"), before);

  call(win, "editor-apply", { revision: state.revision, ops: [{ op: "setLabel", id: "pwr", label: "MAIN" }] });
  win.close();
  assert.throws(() => call(win, "editor-get"), /Blocked/);
  call(settings, "open-editor");
  assert.strictEqual(call(windows.at(-1), "editor-get").canUndo, false, "undo ends with the window");
  windows.at(-1).close();
  call(settings, "settings-close");
  const m = sent("config-changed").length;
  fs.writeFileSync(configPath, before);
  await until(() => sent("config-changed").length > m, "config-changed");
});

test("hot reload: a saved config.json reaches the page, a broken one keeps the old combos", async () => {
  let n = sent("config-changed").length;
  fs.writeFileSync(configPath, "{ broken");
  await until(() => sent("config-changed").length > n, "config-changed");
  assert.match(call(deck(), "get-config").errors[0], /JSON error/);
  assert.deepStrictEqual(await call(deck(), "send-hotkey", ["U"]), { ok: true });
  n = sent("config-changed").length;
  fs.writeFileSync(configPath, JSON.stringify(config).replaceAll('"U"', '"I"'));
  await until(() => sent("config-changed").length > n && call(deck(), "get-config").ok, "config-changed");
  assert.deepStrictEqual(await call(deck(), "send-hotkey", ["I"]), { ok: true });
  assert.match((await call(deck(), "send-hotkey", ["U"])).error, /not in config/);
});

test("telemetry: client follows the config, values are kept for a reloaded page", async () => {
  const cfg = JSON.stringify(config).replace('"telemetry":{"enabled":false}', '"telemetry":{"enabled":true}');
  fs.writeFileSync(configPath, cfg);
  await until(() => clients.length === 1, "telemetry client");
  const { options } = clients[0];
  assert.strictEqual(options.passphrase, null);
  options.onStatus("live");
  options.onChange({ changes: { a: 1, b: 2 }, events: ["E"] });
  options.onChange({ changes: { b: null }, events: [] });
  assert.deepStrictEqual(sent("telemetry-event").slice(-3), [
    { type: "telemetry-status", state: "live" },
    { type: "telemetry", changes: { a: 1, b: 2 }, events: ["E"] },
    { type: "telemetry", changes: { b: null }, events: [] },
  ]);
  assert.deepStrictEqual(call(deck(), "get-telemetry"), { status: { state: "live" }, values: { a: 1 } });
  assert.deepStrictEqual(await call(deck(), "trigger-action", "v_vtol_toggle", null), { ok: true });
  assert.strictEqual(clients[0].action, "v_vtol_toggle");
  const n = sent("config-changed").length;
  fs.writeFileSync(configPath, `${cfg} `);
  await until(() => sent("config-changed").length > n, "config-changed");
  assert.strictEqual(clients.length, 1, "unchanged settings keep the stream");
  fs.writeFileSync(configPath, JSON.stringify(config));
  await until(() => clients[0].stopped, "client stopped");
  assert.deepStrictEqual(sent("telemetry-event").slice(-2), [
    { type: "telemetry", changes: { a: null }, events: [] }, { type: "telemetry-status", state: "off" },
  ]);
});

test("monitor change moves the deck, quitting releases the keys", () => {
  electron.screen.emit("display-added");
  assert.deepStrictEqual(deck().bounds, EDGE.bounds);
  keys.length = 0;
  app.emit("will-quit");
  assert.deepStrictEqual(keys, [["releaseAll"]]);
  assert.strictEqual(shortcuts.size, 0);
});
