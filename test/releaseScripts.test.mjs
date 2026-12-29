// Unit tests: node --test test/releaseScripts.test.mjs
// Pure helpers for the release: tag check, changelog entry, release notes,
// list of third-party licenses.
import { test } from "node:test";
import assert from "assert";
import fs from "node:fs";

// Loaded per test, so every test is red on its own while the module is missing
const loadInfo = () => import("../scripts/releaseInfo.mjs");
const loadLicenses = () => import("../scripts/licenseList.mjs");

const table = (...rows) =>
  ["# Changelog", "", "| Version | Datum | Inhalt |", "| --- | --- | --- |", ...rows, ""].join("\n");

const pkg = (name, version, license = "MIT", text = `Text of ${name} ${version}`) => ({ name, version, license, text });

// ---- tagProblem --------------------------------------------------------------

test("tagProblem: null for exactly v + version", async () => {
  const { tagProblem } = await loadInfo();
  assert.strictEqual(tagProblem("v2.25.1", "2.25.1"), null);
});

test("tagProblem: any other tag gives a text with the tag and the expected tag", async () => {
  const { tagProblem } = await loadInfo();
  for (const tag of ["v2.25.0", "2.25.1", "v2.25.10", "v2.25", "V2.25.1", "v2.25.1 ", "xv2.25.1"]) {
    const problem = tagProblem(tag, "2.25.1");
    assert.strictEqual(typeof problem, "string", `tag ${JSON.stringify(tag)}`);
    assert.ok(problem.includes(tag), `names the tag: ${problem}`);
    // As a whole word, so "v2.25.10" does not count as the expected tag
    assert.match(problem, /(?<![\w.])v2\.25\.1(?!\.?\d)/, "names the expected tag");
  }
});

test("tagProblem: a missing or empty tag is a problem, not a throw", async () => {
  const { tagProblem } = await loadInfo();
  for (const tag of [undefined, ""]) {
    const problem = tagProblem(tag, "2.25.1");
    assert.strictEqual(typeof problem, "string");
    assert.ok(problem.includes("v2.25.1"), problem);
  }
});

// ---- changelogEntry ----------------------------------------------------------

test("changelogEntry: trimmed content of the matching row, with LF and CRLF", async () => {
  const { changelogEntry } = await loadInfo();
  const markdown = table("| 2.25.1 | 2026-12-30 |   Lizenzliste; Release per CI   |", "| 2.25.0 | 2026-12-29 | Editor |");
  assert.strictEqual(changelogEntry(markdown, "2.25.1"), "Lizenzliste; Release per CI");
  assert.strictEqual(changelogEntry(markdown.replace(/\n/g, "\r\n"), "2.25.1"), "Lizenzliste; Release per CI");
});

test("changelogEntry: only the exact version matches", async () => {
  const { changelogEntry } = await loadInfo();
  const others = ["| 2.25.10 | 2027-01-02 | zehn |", "| 2.25 | 2026-12-01 | kurz |", "| 2x25y1 | 2026-12-01 | Punkte |"];
  assert.strictEqual(changelogEntry(table(...others, "| 2.25.1 | 2026-12-30 | eins |"), "2.25.1"), "eins");
  assert.strictEqual(changelogEntry(table(...others), "2.25.1"), null);
});

test("changelogEntry: null for a missing version or empty content", async () => {
  const { changelogEntry } = await loadInfo();
  const markdown = table("| 2.25.1 | 2026-12-30 |   |", "| 2.25.0 | 2026-12-29 | Editor, ersetzt 2.24.9 |");
  assert.strictEqual(changelogEntry(markdown, "2.25.1"), null);
  assert.strictEqual(changelogEntry(markdown, "2.24.9"), null);
  assert.strictEqual(changelogEntry("", "2.25.1"), null);
});

test("changelogEntry: reads the real CHANGELOG.md", async () => {
  const { changelogEntry } = await loadInfo();
  const entry = changelogEntry(fs.readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8"), "2.25.0");
  assert.ok(entry?.startsWith("Editor fürs Deck: "), String(entry));
  assert.ok(entry.endsWith("Vite 8"), entry);
});

// ---- releaseNotes ------------------------------------------------------------

test("releaseNotes: changes, SmartScreen note, each file with its hash in one line, order kept", async () => {
  const { releaseNotes } = await loadInfo();
  const files = [
    { name: "SC-Deck-Setup-2.25.1.exe", sha256: "b".repeat(64) },
    { name: "SC-Deck-2.25.1-portable.exe", sha256: "a".repeat(64) },
  ];
  const notes = releaseNotes({ changes: "Lizenzliste; Release per CI", files });
  assert.ok(notes.includes("Lizenzliste; Release per CI"));
  assert.ok(notes.includes("SmartScreen"));
  const lines = notes.split("\n");
  const at = files.map((f) => lines.findIndex((l) => l.includes(f.name) && l.includes(f.sha256)));
  assert.ok(at[0] >= 0 && at[1] >= 0, notes);
  assert.ok(at[0] < at[1], "files keep their order");
});

// ---- licenseList -------------------------------------------------------------

test("licenseList: name, version, license and text of every package", async () => {
  const { licenseList } = await loadLicenses();
  const list = licenseList([pkg("koffi", "2.9.0", "MIT", "Copyright Koffi"), pkg("react", "18.3.1", "BSD-3-Clause", "Copyright React")]);
  for (const part of ["koffi", "2.9.0", "MIT", "Copyright Koffi", "react", "18.3.1", "BSD-3-Clause", "Copyright React"]) {
    assert.ok(list.includes(part), `missing ${part}`);
  }
});

test("licenseList: sorted by name, then version", async () => {
  const { licenseList } = await loadLicenses();
  const list = licenseList([pkg("zustand", "4.0.0"), pkg("koffi", "2.1.0"), pkg("koffi", "1.3.0"), pkg("alpha", "9.0.0")]);
  const at = ["alpha 9.0.0", "koffi 1.3.0", "koffi 2.1.0", "zustand 4.0.0"].map((p) => list.indexOf(`Text of ${p}`));
  assert.ok(at.every((i) => i >= 0), list);
  assert.deepStrictEqual(at, [...at].sort((a, b) => a - b));
});

test("licenseList: the same name and version appears once", async () => {
  const { licenseList } = await loadLicenses();
  const list = licenseList([pkg("koffi", "2.9.0"), pkg("react", "18.3.1"), pkg("koffi", "2.9.0")]);
  assert.strictEqual(list.split("Text of koffi 2.9.0").length - 1, 1);
  assert.ok(list.includes("Text of react 18.3.1"));
});

test("licenseList: only LF line ends in the result", async () => {
  const { licenseList } = await loadLicenses();
  const list = licenseList([pkg("koffi", "2.9.0", "MIT", "first\r\nsecond\r\n")]);
  assert.ok(!list.includes("\r"));
  assert.ok(list.includes("first\nsecond"));
});

test("licenseList: throws and names every package without license and text", async () => {
  const { licenseList } = await loadLicenses();
  const packages = [pkg("bad-one", "1.0.0", undefined, null), pkg("koffi", "2.9.0"), pkg("bad-two", "2.0.0", "", null)];
  packages[0].license = undefined; // the default of pkg() would fill it in
  assert.throws(
    () => licenseList(packages),
    (err) => {
      assert.ok(err instanceof Error);
      assert.ok(err.message.includes("bad-one@1.0.0"), err.message);
      assert.ok(err.message.includes("bad-two@2.0.0"), err.message);
      assert.ok(!err.message.includes("koffi@2.9.0"), err.message);
      return true;
    }
  );
});

test("licenseList: one of license or text is enough, a missing text is replaced by a note", async () => {
  const { licenseList } = await loadLicenses();
  const list = licenseList([pkg("no-text", "1.0.0", "Apache-2.0", null), { name: "no-license", version: "2.0.0", text: "Own terms" }]);
  assert.ok(list.includes("no-text") && list.includes("Own terms"), list);
  // Once in the license field, once in the note
  assert.ok(list.split("Apache-2.0").length - 1 >= 2, list);
  assert.ok(!/\bnull\b|\bundefined\b/.test(list), list);
});

test("licenseList: the input stays unchanged", async () => {
  const { licenseList } = await loadLicenses();
  const packages = [pkg("zustand", "4.0.0", "MIT", "a\r\nb"), pkg("koffi", "2.9.0"), pkg("koffi", "2.9.0")];
  const before = structuredClone(packages);
  licenseList(packages);
  assert.deepStrictEqual(packages, before);
});
