// Unit tests: node --test test/configUpdate.test.js
// What happens to the user's copy of config.json when the app starts.
const { test } = require("node:test");
const assert = require("assert");
const { createHash } = require("node:crypto");
// Loaded per test, so every test fails on its own if the module is missing
const load = () => require("../settings");

// Computed here and not with configHash, so a wrong configHash cannot hide itself
const sha = (text) => createHash("sha256").update(text, "utf8").digest("hex");

const OLD = '{ "pages": ["old default"] }\n';
const NEW = '{ "pages": ["new default"] }\n';
const EDITED = '{ "pages": ["edited by the user, Größe"] }\n';

const plan = (userText, bundledText, baseHash) =>
  load().planConfigUpdate({ userText, bundledText, baseHash });

test("configHash: SHA-256 as hex, known values", () => {
  const { configHash } = load();
  assert.strictEqual(configHash("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.strictEqual(configHash(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

test("configHash: text is hashed as UTF-8", () => {
  const bytes = Buffer.from([0x47, 0x72, 0xc3, 0xb6, 0xc3, 0x9f, 0x65]); // "Größe"
  assert.strictEqual(load().configHash("Größe"), createHash("sha256").update(bytes).digest("hex"));
});

test("configHash: whitespace in the text counts", () => {
  const { configHash } = load();
  assert.notStrictEqual(configHash("{}"), configHash("{}\n"));
});

test("no user copy: copy, whatever baseHash is", () => {
  for (const base of [null, "", sha(NEW), sha(OLD), "garbage"]) {
    assert.strictEqual(plan(null, NEW, base), "copy", `baseHash ${JSON.stringify(base)}`);
  }
});

test("copy equals bundled config and baseHash matches: keep", () => {
  assert.strictEqual(plan(NEW, NEW, sha(NEW)), "keep");
});

test("copy equals bundled config but baseHash is missing: copy", () => {
  assert.strictEqual(plan(NEW, NEW, null), "copy");
});

test("copy equals bundled config but baseHash does not match: copy", () => {
  assert.strictEqual(plan(NEW, NEW, sha(OLD)), "copy");
});

test("never edited and bundled config changed: copy", () => {
  assert.strictEqual(plan(OLD, NEW, sha(OLD)), "copy");
});

test("edited and bundled config unchanged: keep", () => {
  assert.strictEqual(plan(EDITED, NEW, sha(NEW)), "keep");
});

test("edited and bundled config changed: keep-edited", () => {
  assert.strictEqual(plan(EDITED, NEW, sha(OLD)), "keep-edited");
});

test("baseHash missing and copy differs: replace-with-backup", () => {
  assert.strictEqual(plan(EDITED, NEW, null), "replace-with-backup");
  assert.strictEqual(plan(OLD, NEW, null), "replace-with-backup");
});

test("an empty user copy is a copy, not a missing one", () => {
  assert.strictEqual(plan("", NEW, null), "replace-with-backup");
  assert.strictEqual(plan("", NEW, sha(NEW)), "keep");
  assert.strictEqual(plan("", NEW, sha(OLD)), "keep-edited");
});

test("a difference in whitespace alone is an edit", () => {
  assert.strictEqual(plan(`${OLD}\n`, NEW, sha(OLD)), "keep-edited");
  assert.strictEqual(plan(`${NEW}\n`, NEW, null), "replace-with-backup");
});

test("whitespace around baseHash does not count", () => {
  for (const wrap of [(h) => `${h}\n`, (h) => `${h}\r\n`, (h) => `  ${h} \n`]) {
    const label = JSON.stringify(wrap("<hash>"));
    assert.strictEqual(plan(NEW, NEW, wrap(sha(NEW))), "keep", label);
    assert.strictEqual(plan(OLD, NEW, wrap(sha(OLD))), "copy", label);
    assert.strictEqual(plan(EDITED, NEW, wrap(sha(NEW))), "keep", label);
    assert.strictEqual(plan(EDITED, NEW, wrap(sha(OLD))), "keep-edited", label);
  }
});

test("an empty or blank baseHash counts as missing", () => {
  for (const base of ["", " ", "\r\n"]) {
    const label = JSON.stringify(base);
    assert.strictEqual(plan(EDITED, NEW, base), "replace-with-backup", label);
    assert.strictEqual(plan(NEW, NEW, base), "copy", label);
  }
});

test("an edited copy with a baseHash is never overwritten", () => {
  for (const user of [EDITED, "", "not json"]) {
    for (const bundled of [OLD, NEW]) {
      for (const base of [sha(OLD), sha(NEW), sha("some older default"), "garbage"]) {
        const res = plan(user, bundled, base);
        const expected = base === sha(bundled) ? "keep" : "keep-edited";
        assert.strictEqual(res, expected, JSON.stringify({ user, bundled, base }));
      }
    }
  }
});
