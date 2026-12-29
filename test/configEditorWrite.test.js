// Unit tests: node --test test/configEditorWrite.test.js
// The editor never writes a config.json the app could not read again.
const { test } = require("node:test");
const assert = require("assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createConfigEditor } = require("../main/configEditor");
const { validateConfig } = require("../configValidation");

const HEALTH = "vehicle.state.health";
const button = { type: "button", id: "btn", label: "BTN", keys: ["N"] };
const toggle = { type: "toggle", id: "tgl", label: "TGL", keys: ["U"] };
const configWith = (more = {}) => ({ ...more, pages: [{ id: "p", title: "P", panels: [{ id: "a", title: "A", widgets: [button, toggle] }] }] });

function setup(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sc-deck-write-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "config.json");
  fs.writeFileSync(file, text);
  const editor = createConfigEditor({ file, bundledConfigPath: file, isPackaged: false, onBeforeReset() {}, onReset() {} });
  const apply = (...ops) => editor.applyConfigEdits({ revision: editor.editorState().revision, ops });
  const unchanged = () => {
    assert.strictEqual(fs.readFileSync(file, "utf-8"), text);
    assert.deepStrictEqual(fs.readdirSync(dir), ["config.json"], "no backup of a refused change");
  };
  return { apply, unchanged };
}

test("a compact file that would grow over the read limit is refused", (t) => {
  // one line per number once it is written with line breaks
  const text = JSON.stringify(configWith({ note: Array(900_000).fill(1) }), null, 0);
  const { apply, unchanged } = setup(t, text);
  const result = apply({ op: "setLabel", id: "btn", label: "NEW" });
  assert.strictEqual(result.ok, false);
  assert.match(result.errors.join(), /too large/);
  unchanged();
});

test("lists with gaps are refused, they would be null in the file", (t) => {
  const { apply, unchanged } = setup(t, JSON.stringify(configWith(), null, 2));
  const count = [, HEALTH]; // eslint-disable-line no-sparse-arrays
  const on = [, true]; // eslint-disable-line no-sparse-arrays
  assert.strictEqual(apply({ op: "setOptions", id: "btn", options: { count } }).ok, false);
  assert.strictEqual(apply({ op: "setOptions", id: "tgl", options: { telemetry: { path: HEALTH, on } } }).ok, false);
  unchanged();
});

test("duplicate page and panel ids: one warning each, fast for many pages", () => {
  const page = (id, panel) => ({ id, title: "T", panels: [{ id: panel, title: "A", widgets: [] }] });
  const some = validateConfig({ pages: [page("x", "1"), page("x", "2"), page("x", "2"), page("y", "3")] }, []);
  assert.deepStrictEqual(some.warnings.filter((w) => w.startsWith("duplicate")),
    ['duplicate page id "x".', 'duplicate panel id "2".']);
  const many = { pages: Array.from({ length: 40_000 }, (_, i) => page(`p${i}`, `a${i}`)) };
  const start = performance.now();
  validateConfig(many, []);
  assert.ok(performance.now() - start < 1500, "no quadratic search");
});
