// Unit tests: node --test test/configStoreEditor.test.js
// The config store on behalf of the deck editor: read, write, undo, reset (docs/adr/0025, 0014).
// Works in temp folders only, never with the config.json of the project.
const { test } = require("node:test");
const assert = require("assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createConfigStore } = require("../main/configStore");
const { configHash, planConfigUpdate } = require("../settings");
const { applyEdits, editorView } = require("../configEdit");

const OLD_LOG = "C:\\old-secret\\Game.log";
const NEW_LOG = "D:\\personal-secret\\Game.log";
const PERSONAL = { gamelogPath: NEW_LOG, playerName: "Personal_Pilot" };
const BACKUP = /^config\.json\.backup-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}(-\d+)?$/;
const LONG_AGO = new Date("2020-01-01T00:00:00Z");

const makeConfig = () => ({
  comment: "unknown field, Größe",
  gamelog: { enabled: true, path: OLD_LOG, playerName: "Old_Pilot" },
  telemetry: { enabled: false, address: "127.0.0.1:2942" },
  pages: [
    { id: "one", title: "ONE", panels: [
      { id: "a", title: "A", columns: 2, widgets: [
        { type: "button", id: "btn", label: "BTN", keys: ["N"] },
        { type: "button", id: "other", label: "OTHER", keys: ["U"] },
      ] },
    ] },
  ],
});
const DEFAULT = `${JSON.stringify(makeConfig(), null, 2)}\n`;
const withLabel = (label, text = DEFAULT) => {
  const config = JSON.parse(text);
  config.pages[0].panels[0].widgets[0].label = label;
  return `${JSON.stringify(config, null, 2)}\n`;
};
const EDITED = withLabel("BY HAND");
const DUPLICATE_ID = DEFAULT.replace('"other"', '"btn"'); // valid JSON, invalid config
const NOT_JSON = '{ "pages": [ \n';

const setLabel = (label, id = "btn") => ({ op: "setLabel", id, label });

/** Temp folders with a store. `text`: content of the active file (null: missing), as if edited by hand. */
function setup(t, { isPackaged = true, bundled = DEFAULT, text, settings } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sc-deck-editor-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const userDataDir = path.join(root, "user");
  const appDir = path.join(root, "app");
  fs.mkdirSync(userDataDir);
  fs.mkdirSync(appDir);
  const bundledConfigPath = path.join(appDir, "config.json");
  fs.writeFileSync(bundledConfigPath, bundled);
  const file = isPackaged ? path.join(userDataDir, "config.json") : bundledConfigPath;
  const dir = path.dirname(file);
  const settingsFile = path.join(userDataDir, "settings.json");
  const baseFile = path.join(userDataDir, "config.base");

  const newStore = () => {
    const store = createConfigStore({
      userDataDir,
      bundledConfigPath,
      isPackaged,
      safeStorage: { isEncryptionAvailable: () => false },
      senderError: null,
    });
    store.prepareUserConfig();
    return store;
  };
  const store = newStore();
  if (settings) store.saveSettings(settings);
  if (text === null) fs.rmSync(file);
  else if (text !== undefined) fs.writeFileSync(file, text);

  const read = () => fs.readFileSync(file, "utf8");
  const rev = () => configHash(read());
  const backups = () => fs.readdirSync(dir).filter((n) => n.startsWith("config.json.backup"));
  /** All files with content and time of writing. */
  const snapshot = () => {
    const files = {};
    for (const d of [userDataDir, appDir]) {
      for (const name of fs.readdirSync(d)) {
        const p = path.join(d, name);
        files[p] = `${fs.statSync(p).mtimeMs} ${fs.readFileSync(p, "hex")}`;
      }
    }
    return files;
  };
  /** Runs fn and checks that it writes, creates and deletes nothing. */
  const writesNothing = (fn, what) => {
    for (const d of [userDataDir, appDir]) {
      for (const name of fs.readdirSync(d)) fs.utimesSync(path.join(d, name), LONG_AGO, LONG_AGO);
    }
    const before = snapshot();
    const result = fn();
    assert.deepStrictEqual(snapshot(), before, `nothing written: ${what ?? ""}`);
    return result;
  };
  /** One edit with the current revision that must succeed. */
  const edit = (label, s = store) => {
    const result = s.applyConfigEdits({ revision: rev(), ops: [setLabel(label)] });
    assert.deepStrictEqual(result, { ok: true, revision: rev() });
    return result;
  };
  const undo = (s = store) => s.undoConfigEdit({ revision: rev() });
  const noTmp = () => {
    for (const d of [userDataDir, appDir]) {
      assert.deepStrictEqual(fs.readdirSync(d).filter((n) => n.includes(".tmp")), []);
    }
  };
  return {
    store, newStore, file, dir, userDataDir, bundledConfigPath, settingsFile, baseFile,
    read, rev, backups, writesNothing, edit, undo, noTmp,
  };
}

function assertFailed(result, { conflict = false } = {}, what = "") {
  assert.strictEqual(result.ok, false, what);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0, `errors: ${what}`);
  assert.ok(result.errors.every((e) => typeof e === "string" && e !== ""), `error texts: ${what}`);
  if (conflict) assert.strictEqual(result.conflict, true, `conflict: ${what}`);
  else assert.ok(!result.conflict, `no conflict: ${what}`);
}

// ---- editorState ----

test("editorState: packaged app with a valid file", (t) => {
  const { store, file, rev } = setup(t);
  assert.deepStrictEqual(store.editorState(), {
    ok: true,
    path: file,
    revision: rev(),
    pages: editorView(makeConfig()),
    errors: [],
    canReset: true,
    canUndo: false,
    isDev: false,
  });
});

test("editorState: in development the bundled file itself is active and cannot be reset", (t) => {
  const { store, bundledConfigPath } = setup(t, { isPackaged: false });
  const state = store.editorState();
  assert.strictEqual(state.ok, true);
  assert.strictEqual(state.path, bundledConfigPath);
  assert.strictEqual(state.revision, configHash(DEFAULT));
  assert.strictEqual(state.isDev, true);
  assert.strictEqual(state.canReset, false);
});

test("editorState: reads the file again on every call", (t) => {
  const { store, file } = setup(t);
  store.editorState();
  fs.writeFileSync(file, EDITED);
  const state = store.editorState();
  assert.strictEqual(state.revision, configHash(EDITED));
  assert.deepStrictEqual(state.pages, editorView(JSON.parse(EDITED)));
});

test("editorState: personal settings appear nowhere", (t) => {
  const { store } = setup(t, { settings: PERSONAL });
  assert.strictEqual(store.loadConfigSafe().config.gamelog.playerName, PERSONAL.playerName, "settings are in use");
  const text = JSON.stringify(store.editorState());
  assert.ok(!text.includes("personal-secret"));
  assert.ok(!text.includes(PERSONAL.playerName));
});

test("editorState: broken or invalid files give errors, but a revision", (t) => {
  for (const text of [NOT_JSON, "", "null", "[]", DUPLICATE_ID]) {
    const { store, file } = setup(t, { text });
    const state = store.editorState();
    assertFailed(state, {}, JSON.stringify(text));
    assert.deepStrictEqual(state.pages, []);
    assert.strictEqual(state.revision, configHash(text));
    assert.strictEqual(state.path, file);
    assert.strictEqual(state.canReset, true);
    assert.strictEqual(state.canUndo, false);
  }
});

test("editorState: a missing file gives errors and the revision null", (t) => {
  const { store } = setup(t, { text: null });
  const state = store.editorState();
  assertFailed(state);
  assert.deepStrictEqual(state.pages, []);
  assert.strictEqual(state.revision, null);
  assert.strictEqual(state.canReset, true);
});

test("editorState: writes nothing", (t) => {
  for (const text of [DEFAULT, NOT_JSON]) {
    const { store, writesNothing } = setup(t, { text });
    writesNothing(() => store.editorState(), text);
  }
});

// ---- applyConfigEdits ----

test("applyConfigEdits: writes the result of applyEdits and returns the new revision", (t) => {
  const { store, read, rev, noTmp } = setup(t);
  const ops = [setLabel("NEW"), { op: "deleteWidget", id: "other" }];
  const result = store.applyConfigEdits({ revision: rev(), ops });
  const expected = applyEdits(makeConfig(), ops);
  assert.strictEqual(expected.ok, true);
  assert.strictEqual(read(), `${JSON.stringify(expected.config, null, 2)}\n`);
  assert.deepStrictEqual(result, { ok: true, revision: configHash(read()) });
  assert.strictEqual(store.editorState().revision, result.revision);
  noTmp();
});

test("applyConfigEdits: the returned revision is good for the next edit", (t) => {
  const { store, rev, read } = setup(t);
  const first = store.applyConfigEdits({ revision: rev(), ops: [setLabel("ONE")] });
  const second = store.applyConfigEdits({ revision: first.revision, ops: [setLabel("TWO")] });
  assert.strictEqual(second.ok, true);
  assert.strictEqual(read(), withLabel("TWO"));
});

test("applyConfigEdits: in development the bundled file is edited, the backup lies next to it", (t) => {
  const { edit, read, dir, backups, userDataDir } = setup(t, { isPackaged: false });
  const userFiles = fs.readdirSync(userDataDir);
  edit("NEW");
  assert.strictEqual(read(), withLabel("NEW"));
  assert.strictEqual(backups().length, 1);
  assert.strictEqual(fs.readFileSync(path.join(dir, backups()[0]), "utf8"), DEFAULT);
  assert.deepStrictEqual(fs.readdirSync(userDataDir), userFiles);
});

test("applyConfigEdits: keeps indentation, CRLF and the end of the file", (t) => {
  const styles = [
    (config) => JSON.stringify(config, null, 4),
    (config) => `${JSON.stringify(config, null, "\t")}\n`,
    (config) => `${JSON.stringify(config, null, 4)}\n`.replaceAll("\n", "\r\n"),
  ];
  for (const style of styles) {
    const { edit, read } = setup(t, { text: style(makeConfig()) });
    edit("NEW");
    assert.strictEqual(read(), style(JSON.parse(withLabel("NEW"))));
  }
});

test("applyConfigEdits: personal settings never get into the file, other fields stay", (t) => {
  const { store, edit, read } = setup(t, { settings: PERSONAL });
  store.loadConfigSafe();
  edit("NEW");
  assert.ok(!read().includes("personal-secret"));
  assert.ok(!read().includes(PERSONAL.playerName));
  const { pages, ...rest } = JSON.parse(read());
  const { pages: oldPages, ...oldRest } = makeConfig();
  assert.deepStrictEqual(rest, oldRest);
  assert.notDeepStrictEqual(pages, oldPages);
});

test("applyConfigEdits: settings.json, config.base and the bundled default stay unchanged", (t) => {
  const { edit, settingsFile, baseFile, bundledConfigPath } = setup(t, { settings: PERSONAL });
  const read = () => [settingsFile, baseFile, bundledConfigPath].map((f) => fs.readFileSync(f, "hex"));
  const before = read();
  edit("NEW");
  assert.deepStrictEqual(read(), before);
});

test("applyConfigEdits: does not create a settings.json", (t) => {
  const { edit, settingsFile } = setup(t);
  assert.ok(!fs.existsSync(settingsFile), "precondition");
  edit("NEW");
  assert.ok(!fs.existsSync(settingsFile));
});

test("applyConfigEdits: an outdated revision is a conflict and writes nothing", (t) => {
  const { store, file, rev, writesNothing } = setup(t);
  const revision = rev();
  fs.writeFileSync(file, EDITED); // somebody else was faster
  for (const r of [revision, null, "nonsense"]) {
    const result = writesNothing(() => store.applyConfigEdits({ revision: r, ops: [setLabel("NEW")] }), String(r));
    assertFailed(result, { conflict: true }, String(r));
  }
  assert.strictEqual(store.editorState().canUndo, false);
});

test("applyConfigEdits: a file that has disappeared is a conflict", (t) => {
  const { store, file, rev, writesNothing } = setup(t);
  const revision = rev();
  fs.rmSync(file);
  const result = writesNothing(() => store.applyConfigEdits({ revision, ops: [setLabel("NEW")] }));
  assertFailed(result, { conflict: true });
});

test("applyConfigEdits: invalid ops write nothing, also after a valid one", (t) => {
  const { store, rev, writesNothing } = setup(t);
  for (const ops of [
    undefined, null, [], "setLabel", [null], [{ op: "nope", id: "btn" }], [setLabel("X", "unknown")],
    [setLabel("NEW"), setLabel("X", "unknown")],
  ]) {
    const result = writesNothing(() => store.applyConfigEdits({ revision: rev(), ops }), JSON.stringify(ops));
    assertFailed(result, {}, JSON.stringify(ops));
  }
  assert.strictEqual(store.editorState().canUndo, false);
});

test("applyConfigEdits: a broken file or an invalid result writes nothing", (t) => {
  for (const text of [NOT_JSON, "", "null", DUPLICATE_ID]) {
    const { store, rev, writesNothing } = setup(t, { text });
    const ops = [setLabel("NEW", text === DUPLICATE_ID ? "btn" : "other")];
    assertFailed(writesNothing(() => store.applyConfigEdits({ revision: rev(), ops })), {}, JSON.stringify(text));
  }
});

test("applyConfigEdits: a result that validateConfig rejects elsewhere writes nothing", (t) => {
  const config = makeConfig();
  config.pages[0].panels[0].widgets[1].keys = ["NoSuchKey"];
  const { store, rev, writesNothing } = setup(t, { text: JSON.stringify(config, null, 2) });
  assertFailed(writesNothing(() => store.applyConfigEdits({ revision: rev(), ops: [setLabel("NEW")] })));
});

test("applyConfigEdits: a missing file with the revision null fails and creates nothing", (t) => {
  const { store, writesNothing } = setup(t, { text: null });
  assertFailed(writesNothing(() => store.applyConfigEdits({ revision: null, ops: [setLabel("NEW")] })));
});

test("applyConfigEdits: no change in the text is a success without writing, backup and undo step", (t) => {
  const { store, rev, writesNothing } = setup(t);
  const revision = rev();
  const result = writesNothing(() => store.applyConfigEdits({ revision, ops: [setLabel("BTN")] }));
  assert.deepStrictEqual(result, { ok: true, revision });
  assert.strictEqual(store.editorState().canUndo, false);
});

test("applyConfigEdits: an edit without change does not use up the backup of the session", (t) => {
  const { store, rev, edit, backups } = setup(t);
  store.applyConfigEdits({ revision: rev(), ops: [setLabel("BTN")] });
  edit("NEW");
  assert.strictEqual(backups().length, 1);
});

test("missing or nonsensical arguments fail without throwing or writing", (t) => {
  const { store, edit, writesNothing } = setup(t);
  edit("NEW"); // so that there would be something to undo
  for (const name of ["applyConfigEdits", "undoConfigEdit", "resetConfig"]) {
    for (const arg of [undefined, null, 5]) {
      const what = `${name}(${arg})`;
      const result = writesNothing(() => store[name](arg), what);
      assert.strictEqual(result.ok, false, what);
      assert.ok(Array.isArray(result.errors) && result.errors.length > 0, what);
    }
  }
});

// ---- backup ----

test("backup: the first write of a session saves the text before, later ones do not", (t) => {
  const { edit, undo, backups, dir } = setup(t, { text: EDITED });
  edit("ONE");
  const names = backups();
  assert.strictEqual(names.length, 1);
  assert.match(names[0], BACKUP);
  edit("TWO");
  assert.strictEqual(undo().ok, true);
  edit("THREE");
  assert.deepStrictEqual(backups(), names);
  assert.strictEqual(fs.readFileSync(path.join(dir, names[0]), "utf8"), EDITED);
});

test("backup: existing backups are never overwritten, the name gets -2, -3", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-29T10:11:12Z") });
  const { store, edit, backups, dir } = setup(t);
  edit("ONE");
  const [name] = backups();
  assert.match(name, /^config\.json\.backup-2026-12-(29|30|28)-\d{2}-\d{2}-12$/);
  store.endEditSession();
  edit("TWO");
  store.endEditSession();
  edit("THREE");
  assert.deepStrictEqual(backups().sort(), [name, `${name}-2`, `${name}-3`]);
  const texts = [name, `${name}-2`, `${name}-3`].map((n) => fs.readFileSync(path.join(dir, n), "utf8"));
  assert.deepStrictEqual(texts, [DEFAULT, withLabel("ONE"), withLabel("TWO")]);
});

// ---- undoConfigEdit ----

test("undo: restores the text before byte by byte, several times", (t) => {
  // written by hand: the editor would format this differently
  const byHand = DEFAULT.replace(/"keys": \[\s*"N"\s*\]/, '"keys": ["N"]');
  assert.notStrictEqual(byHand, DEFAULT);
  const { store, edit, undo, read, rev, noTmp } = setup(t, { text: byHand });
  edit("ONE");
  const one = read();
  edit("TWO");
  assert.strictEqual(store.editorState().canUndo, true);
  assert.deepStrictEqual(undo(), { ok: true, revision: rev() });
  assert.strictEqual(read(), one);
  assert.strictEqual(store.editorState().canUndo, true);
  assert.deepStrictEqual(undo(), { ok: true, revision: configHash(byHand) });
  assert.strictEqual(read(), byHand);
  assert.strictEqual(store.editorState().canUndo, false);
  noTmp();
});

test("undo: without a step it fails and writes nothing", (t) => {
  const { store, edit, undo, writesNothing } = setup(t);
  assertFailed(writesNothing(() => undo()));
  edit("ONE");
  assert.strictEqual(undo().ok, true);
  assertFailed(writesNothing(() => undo()));
  assert.strictEqual(store.editorState().canUndo, false);
});

test("undo: an edit after an undo can be undone", (t) => {
  const { edit, undo, read } = setup(t);
  edit("ONE");
  edit("TWO");
  undo();
  edit("THREE");
  assert.strictEqual(undo().ok, true);
  assert.strictEqual(read(), withLabel("ONE"));
  assert.strictEqual(undo().ok, true);
  assert.strictEqual(read(), DEFAULT);
});

test("undo: only the last 50 steps are kept", (t) => {
  const { store, edit, undo, read, writesNothing } = setup(t);
  for (let i = 1; i <= 52; i++) edit(`L${i}`);
  for (let i = 51; i >= 2; i--) {
    assert.strictEqual(undo().ok, true, `back to L${i}`);
    assert.strictEqual(read(), withLabel(`L${i}`));
  }
  assert.strictEqual(store.editorState().canUndo, false);
  assertFailed(writesNothing(() => undo()));
});

test("undo: an outdated revision is a conflict, the step stays", (t) => {
  const { store, rev, edit, undo, read, writesNothing } = setup(t);
  const outdated = rev();
  edit("ONE");
  assertFailed(writesNothing(() => store.undoConfigEdit({ revision: outdated })), { conflict: true });
  assert.strictEqual(store.editorState().canUndo, true);
  assert.strictEqual(undo().ok, true);
  assert.strictEqual(read(), DEFAULT);
});

test("undo: impossible after a change from outside, even with the current revision", (t) => {
  const { store, file, edit, undo, writesNothing } = setup(t);
  edit("ONE");
  fs.writeFileSync(file, EDITED);
  assert.strictEqual(store.editorState().canUndo, false);
  const result = writesNothing(() => undo());
  assert.strictEqual(result.ok, false);
  assert.ok(result.errors.length > 0);
});

test("undo: possible again once the file has the text of the editor again", (t) => {
  const { store, file, edit, undo, read } = setup(t);
  edit("ONE");
  const one = read();
  fs.writeFileSync(file, EDITED);
  store.editorState();
  fs.writeFileSync(file, one);
  assert.strictEqual(store.editorState().canUndo, true);
  assert.strictEqual(undo().ok, true);
  assert.strictEqual(read(), DEFAULT);
});

test("undo: a file deleted from outside is not brought back", (t) => {
  const { store, file, edit, writesNothing } = setup(t);
  edit("ONE");
  fs.rmSync(file);
  assert.strictEqual(store.editorState().canUndo, false);
  assert.strictEqual(writesNothing(() => store.undoConfigEdit({ revision: null })).ok, false);
});

// ---- resetConfig ----

test("reset: file and config.base equal the default, the backup holds the old text", (t) => {
  const { store, file, read, rev, dir, baseFile, bundledConfigPath, backups, noTmp } = setup(t, { text: EDITED });
  fs.writeFileSync(baseFile, configHash("some older default"));
  const result = store.resetConfig({ revision: rev() });
  assert.deepStrictEqual(result, { ok: true, revision: configHash(DEFAULT), backup: backups()[0] });
  assert.match(result.backup, BACKUP);
  assert.strictEqual(fs.readFileSync(path.join(dir, result.backup), "utf8"), EDITED);
  assert.deepStrictEqual(fs.readFileSync(file), fs.readFileSync(bundledConfigPath));
  const baseHash = fs.readFileSync(baseFile, "utf8");
  assert.strictEqual(baseHash.trim(), configHash(DEFAULT));
  assert.strictEqual(planConfigUpdate({ userText: read(), bundledText: DEFAULT, baseHash }), "keep");
  noTmp();
});

test("reset: takes over the default byte by byte, whatever its format", (t) => {
  const bundled = `${JSON.stringify(makeConfig(), null, 3)}\n\n`.replaceAll("\n", "\r\n");
  const { store, file, rev } = setup(t, { bundled, text: EDITED });
  assert.strictEqual(store.resetConfig({ revision: rev() }).ok, true);
  assert.deepStrictEqual(fs.readFileSync(file), Buffer.from(bundled));
});

test("reset: makes a backup even if the session already has one", (t) => {
  const { store, edit, rev, dir, backups } = setup(t);
  edit("ONE");
  const [first] = backups();
  const { ok, backup } = store.resetConfig({ revision: rev() });
  assert.strictEqual(ok, true);
  assert.notStrictEqual(backup, first);
  assert.deepStrictEqual(backups().sort(), [first, backup].sort());
  assert.strictEqual(fs.readFileSync(path.join(dir, first), "utf8"), DEFAULT);
  assert.strictEqual(fs.readFileSync(path.join(dir, backup), "utf8"), withLabel("ONE"));
});

test("reset: not in development, and no conflict there", (t) => {
  const { store, rev, writesNothing } = setup(t, { isPackaged: false });
  for (const revision of [rev(), "outdated"]) {
    assertFailed(writesNothing(() => store.resetConfig({ revision })), {}, revision);
  }
});

test("reset: an outdated revision is a conflict and writes nothing", (t) => {
  const { store, writesNothing } = setup(t, { text: EDITED });
  for (const revision of [configHash(DEFAULT), null]) {
    assertFailed(writesNothing(() => store.resetConfig({ revision })), { conflict: true }, String(revision));
  }
});

test("reset: repairs a broken or invalid file, without an undo step", (t) => {
  for (const text of [NOT_JSON, "", DUPLICATE_ID]) {
    const { store, read, rev, dir } = setup(t, { text });
    const result = store.resetConfig({ revision: rev() });
    assert.strictEqual(result.ok, true, JSON.stringify(text));
    assert.strictEqual(read(), DEFAULT);
    assert.strictEqual(fs.readFileSync(path.join(dir, result.backup), "utf8"), text);
    const state = store.editorState();
    assert.strictEqual(state.ok, true);
    assert.strictEqual(state.canUndo, false);
  }
});

test("reset: restores a missing file, without backup and undo step", (t) => {
  const { store, read, backups } = setup(t, { text: null });
  assert.deepStrictEqual(store.resetConfig({ revision: null }), {
    ok: true,
    revision: configHash(DEFAULT),
    backup: null,
  });
  assert.strictEqual(read(), DEFAULT);
  assert.deepStrictEqual(backups(), []);
  assert.strictEqual(store.editorState().canUndo, false);
});

test("reset: a missing file with another revision is a conflict", (t) => {
  const { store, writesNothing } = setup(t, { text: null });
  assertFailed(writesNothing(() => store.resetConfig({ revision: configHash(DEFAULT) })), { conflict: true });
});

test("reset: fails without writing if the default cannot be read", (t) => {
  const { store, rev, bundledConfigPath, writesNothing } = setup(t, { text: EDITED });
  fs.rmSync(bundledConfigPath);
  assertFailed(writesNothing(() => store.resetConfig({ revision: rev() })));
});

test("reset: can be undone if the config was valid, and the edited one then survives a restart", (t) => {
  const { store, newStore, rev, undo, read } = setup(t, { text: EDITED });
  assert.strictEqual(store.resetConfig({ revision: rev() }).ok, true);
  assert.strictEqual(store.editorState().canUndo, true);
  assert.deepStrictEqual(undo(), { ok: true, revision: configHash(EDITED) });
  assert.strictEqual(read(), EDITED);
  newStore();
  assert.strictEqual(read(), EDITED);
});

test("reset: takes path and player name of the old file into a new settings.json", (t) => {
  const { store, rev, settingsFile } = setup(t, { text: EDITED });
  assert.ok(!fs.existsSync(settingsFile), "precondition");
  store.resetConfig({ revision: rev() });
  const saved = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
  assert.strictEqual(saved.gamelogPath, OLD_LOG);
  assert.strictEqual(saved.playerName, "Old_Pilot");
});

test("reset: invalid personal values of the old file are not taken over", (t) => {
  const config = makeConfig();
  config.gamelog.path = "\\\\host\\share\\Game.log";
  const { store, rev, settingsFile } = setup(t, { text: JSON.stringify(config, null, 2) });
  assert.strictEqual(store.resetConfig({ revision: rev() }).ok, true);
  const saved = fs.existsSync(settingsFile) ? fs.readFileSync(settingsFile, "utf8") : "";
  assert.ok(!saved.includes("share"));
});

test("reset: an existing settings.json stays unchanged", (t) => {
  // only one of the two values is set: the other one must not be filled up
  const { store, rev, settingsFile } = setup(t, { text: EDITED, settings: { gamelogPath: "", playerName: "Personal_Pilot" } });
  const before = fs.readFileSync(settingsFile, "hex");
  assert.strictEqual(store.resetConfig({ revision: rev() }).ok, true);
  assert.strictEqual(fs.readFileSync(settingsFile, "hex"), before);
});

test("reset: the warning about a kept config is gone afterwards", (t) => {
  const { newStore, bundledConfigPath, read, rev } = setup(t, { text: EDITED });
  const newDefault = withLabel("NEW DEFAULT");
  fs.writeFileSync(bundledConfigPath, newDefault);
  const store = newStore();
  const kept = () => store.loadConfigSafe().warnings.filter((w) => w.includes("was kept"));
  assert.strictEqual(kept().length, 1, "precondition");
  assert.strictEqual(store.resetConfig({ revision: rev() }).ok, true);
  assert.deepStrictEqual(kept(), []);
  assert.strictEqual(read(), newDefault);
});

// ---- session, app update, policy ----

test("endEditSession: drops the undo steps, the next write makes a backup again", (t) => {
  const { store, edit, undo, backups, dir, writesNothing } = setup(t);
  edit("ONE");
  const [first] = backups();
  writesNothing(() => store.endEditSession());
  assert.strictEqual(store.editorState().canUndo, false);
  assertFailed(writesNothing(() => undo()));
  edit("TWO");
  const second = backups().filter((n) => n !== first);
  assert.strictEqual(second.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(dir, second[0]), "utf8"), withLabel("ONE"));
});

test("app update: a config edited in the editor stays", (t) => {
  const { edit, newStore, bundledConfigPath, read } = setup(t);
  edit("MINE");
  fs.writeFileSync(bundledConfigPath, withLabel("NEW DEFAULT"));
  const store = newStore();
  assert.strictEqual(read(), withLabel("MINE"));
  assert.deepStrictEqual(store.editorState().pages, editorView(JSON.parse(withLabel("MINE"))));
});

test("policy: new keys are allowed only after the next loadConfigSafe", (t) => {
  const { store, rev } = setup(t);
  store.loadConfigSafe();
  const allowed = () => [["N"], ["K"]].map((keys) => store.policy().isAllowed(keys));
  assert.deepStrictEqual(allowed(), [true, false]);
  const ops = [{ op: "setSend", id: "btn", send: { keys: ["K"] } }];
  assert.strictEqual(store.applyConfigEdits({ revision: rev(), ops }).ok, true);
  assert.deepStrictEqual(allowed(), [true, false]);
  assert.strictEqual(store.loadConfigSafe().ok, true);
  assert.deepStrictEqual(allowed(), [false, true]);
});
