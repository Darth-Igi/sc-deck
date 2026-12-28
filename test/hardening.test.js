// Unit tests: node --test test/hardening.test.js
// Hostile or broken input: config paths and patterns, prototype names,
// slow regexes, oversized log lines, failing callbacks.
const { test } = require("node:test");
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { validateConfig } = require("../configValidation");
const { SCANCODES, SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");
const { parseActionMaps, resolveBindings } = require("../actionmaps");
const { createGameLogPipeline, createGameLogTailer, parseShipChannel, DEFAULT_PATTERNS } = require("../gamelog");

// ---- Config ----
const widget = (over = {}) => ({ type: "button", id: "w1", label: "W", keys: ["N"], ...over });
const base = (over = {}) => ({
  pages: [{ id: "p", title: "P", panels: [{ id: "pl", title: "PL", widgets: [widget()] }] }],
  ...over,
});
const check = (over) => validateConfig(base(over), Key);

const PATHS = [
  { field: "gamelog.path", file: "Game.log", wrong: "other.log", cfg: (p) => ({ gamelog: { enabled: true, path: p } }) },
  { field: "input.actionmaps", file: "actionmaps.xml", wrong: "actionmaps.txt", cfg: (p) => ({ input: { actionmaps: p } }) },
  { field: "telemetry.exe", file: "StarCitizen.exe", wrong: "calc.exe", cfg: (p) => ({ telemetry: { enabled: true, exe: p } }) },
];

for (const { field, file, wrong, cfg } of PATHS) {
  const rejected = (p) =>
    assert.ok(check(cfg(p)).errors.some((e) => e.includes(field)), `${field} must reject ${JSON.stringify(p)}`);

  test(`${field}: only absolute local drive paths`, () => {
    for (const p of [`G:\\Games\\LIVE\\${file}`, `G:/Games/LIVE/${file}`, null, undefined]) {
      assert.deepStrictEqual(check(cfg(p)).errors, [], String(p));
    }
    for (const p of [
      file, `LIVE\\${file}`, `/games/${file}`, `G:${file}`,
      `\\\\host\\share\\${file}`, `//host/share/${file}`, `\\\\?\\C:\\x\\${file}`, `\\\\.\\C:\\x\\${file}`,
      `C:\\a\\..\\${file}`, `C:\\a\nb\\${file}`, `C:\\${"a".repeat(400)}\\${file}`,
    ]) rejected(p);
  });

  test(`${field}: the file name is checked`, () => {
    rejected(`C:\\x\\${wrong}`);
    rejected(`C:\\${file}\\${wrong}`);
  });
}

const patternErrors = (patterns) => check({ gamelog: { enabled: true, patterns } }).errors;

test("gamelog.patterns: unknown names are errors, prototype names included", () => {
  for (const name of ["nope", "constructor", "toString", "hasOwnProperty"]) {
    const errors = patternErrors({ [name]: "x" });
    assert.ok(errors.some((e) => e.includes(name)), `${name}: ${errors}`);
  }
});

const groupsOf = (p) => new RegExp(`${p instanceof RegExp ? p.source : p}|`).exec("").length - 1;

test("gamelog.patterns: at least as many capture groups as the default", () => {
  const names = Object.keys(DEFAULT_PATTERNS);
  const withGroups = names.filter((n) => groupsOf(DEFAULT_PATTERNS[n]) > 0);
  assert.ok(withGroups.includes("zoneEnter"));
  for (const name of names) {
    const n = groupsOf(DEFAULT_PATTERNS[name]);
    assert.deepStrictEqual(patternErrors({ [name]: "x" + "(a)".repeat(n) }), [], `${name} with ${n} groups`);
    assert.deepStrictEqual(patternErrors({ [name]: "x" + "(a)".repeat(n + 1) }), [], `${name} with ${n + 1} groups`);
  }
  for (const name of withGroups) {
    const n = groupsOf(DEFAULT_PATTERNS[name]);
    // neither non-capturing groups nor escaped parentheses count
    for (const p of ["x" + "(a)".repeat(n - 1), "(?:a)".repeat(n), "\\(a\\)".repeat(n)]) {
      assert.ok(patternErrors({ [name]: p }).some((e) => e.includes(name)), `${name}: ${p}`);
    }
  }
});

test("gamelog.patterns: 500 characters are the limit", () => {
  const groups = "(a)".repeat(groupsOf(DEFAULT_PATTERNS.zoneEnter));
  assert.deepStrictEqual(patternErrors({ zoneEnter: groups.padEnd(500, "x") }), []);
  assert.ok(patternErrors({ zoneEnter: groups.padEnd(501, "x") }).some((e) => e.includes("zoneEnter")));
});

test("Windows keys are errors in keys and hold.keys", () => {
  const names = ["LeftWin", "LeftSuper", "LeftMeta", "RightWin", "RightSuper", "RightMeta"]
    .filter((k) => Object.hasOwn(SCANCODES, k));
  const errs = (w) =>
    validateConfig({ pages: [{ id: "p", title: "P", panels: [{ id: "pl", title: "PL", widgets: [w] }] }] }, Key).errors;
  for (const key of names) {
    assert.ok(errs(widget({ keys: [key] })).length > 0, `${key} alone`);
    assert.ok(errs(widget({ keys: [key, "R"] })).length > 0, `${key}+R`);
    assert.ok(errs(widget({ hold: { keys: ["LeftShift", key] } })).length > 0, `${key} in hold.keys`);
  }
});

test("input.keyboard and input.debug: no error, one warning each", () => {
  const mentions = (warnings, field) => warnings.filter((w) => w.includes(field)).length;
  for (const value of [true, false]) {
    const { errors, warnings } = check({ input: { keyboard: value, joystick: true, debug: value } });
    assert.deepStrictEqual(errors, []);
    assert.strictEqual(mentions(warnings, "input.keyboard"), 1, `warnings: ${warnings.join("; ")}`);
    assert.strictEqual(mentions(warnings, "input.debug"), 1, `warnings: ${warnings.join("; ")}`);
  }
  const { errors, warnings } = check({ input: { joystick: true } });
  assert.deepStrictEqual(errors, []);
  assert.ok(!warnings.some((w) => w.includes("input.")), "joystick stays supported");
});

// ---- actionmaps ----
test("resolveBindings: prototype names are just unbound actions", () => {
  const parsed = parseActionMaps(
    fs.readFileSync(path.join(__dirname, "fixtures", "actionmaps-2026-10.xml"), "utf-8")
  );
  for (const source of [null, parsed]) {
    for (const action of ["constructor", "toString"]) {
      const { bindings } = resolveBindings(source, [action]);
      assert.ok(Object.hasOwn(bindings, action), action);
      assert.deepStrictEqual(bindings[action], []);
    }
  }
});

// ---- gamelog: parser and pipeline ----
test("parseShipChannel: a prototype name as manufacturer yields plain strings", () => {
  for (const channel of ["constructor X : Y", "toString X : Y"]) {
    const ship = parseShipChannel(channel);
    for (const [k, v] of Object.entries(ship ?? {})) {
      assert.ok(v === null || typeof v === "string", `${channel}: ${k} is a ${typeof v}`);
    }
    assert.deepStrictEqual(structuredClone(ship), ship);
  }
});

const FIRST = '<2026-09-28T18:29:21.844Z> BackupNameAttachment=" Build(12660092) 28 Sep 26"';
const joined = (channel) =>
  `<2026-09-27T19:03:22.353Z> [Notice] <SHUDEvent_OnNotification> Added notification "You have joined channel '${channel}'.`;
const STARLANCER = joined("MISC Starlancer TAC : TestPilot");

test("a catastrophic pattern is cut off and disabled, other events still arrive", () => {
  // Own process: a regex that never returns would block the test runner too
  const script = `
    const { createGameLogPipeline } = require(process.argv[1]);
    const [first, joined] = JSON.parse(process.argv[2]);
    const events = [];
    const p = createGameLogPipeline({ patterns: { vehicleDestruction: "(a+)+$" }, onEvent: (e) => events.push(e) });
    const evil = "a".repeat(40) + "!";
    const timed = (line, n) => { const t = performance.now(); p.feedLine(line, n); return performance.now() - t; };
    p.feedLine(first, 1);
    const firstMs = timed(evil, 2);
    const secondMs = timed(evil, 3);
    p.feedLine(joined, 4);
    require("fs").writeSync(1, JSON.stringify({ firstMs, secondMs, events: events.map((e) => [e.type, e.line]) }));
    process.exit(0);
  `;
  const res = spawnSync(
    process.execPath,
    ["-e", script, path.join(__dirname, "..", "gamelog.js"), JSON.stringify([FIRST, STARLANCER])],
    { encoding: "utf-8", timeout: 5000 }
  );
  assert.ok(!res.error, `feedLine blocked: ${res.error}`);
  assert.strictEqual(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout.slice(res.stdout.lastIndexOf('{"firstMs"')));
  assert.ok(out.firstMs <= 1000, `first line took ${out.firstMs} ms`);
  assert.ok(out.secondMs < 50, `second line took ${out.secondMs} ms, pattern must be disabled`);
  assert.deepStrictEqual(out.events, [["vehicle-changed", 4]]);
});

test("lines over 4096 characters are skipped, the line count goes on", () => {
  const feed = (length) => {
    const events = [];
    const pipeline = createGameLogPipeline({ onEvent: (e) => events.push(e), playerName: "TestPilot" });
    [FIRST, STARLANCER.padEnd(length), joined("RSI Apollo Medivac : TestPilot")]
      .forEach((l, i) => pipeline.feedLine(l, i + 1));
    return events.map((e) => [e.vehicleClass, e.line]);
  };
  const both = [["MISC_Starlancer_TAC", 2], ["RSI_Apollo_Medivac", 3]];
  assert.deepStrictEqual(feed(4096), both, "4096 characters are still read");
  assert.deepStrictEqual(feed(4097), both.slice(1));
  assert.deepStrictEqual(feed(5000), both.slice(1));
});

// ---- gamelog: tailer on a real file ----
async function until(cond, ms = 10000) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
}

// start(onLine) creates a tailer that is always stopped
async function withTailer(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scdeck-"));
  const file = path.join(dir, "Game.log");
  let tailer;
  try {
    await fn(file, (onLine) => { tailer = createGameLogTailer({ filePath: file, pollMs: 20, onLine }); });
  } finally {
    tailer?.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("tailer: an error in onLine loses neither the following nor new lines", () =>
  withTailer(async (file, start) => {
    const seen = [];
    fs.writeFileSync(file, "one\nbad\nthree\n");
    start((l, n) => {
      seen.push([l, n]);
      if (l === "bad") throw new Error("handler failed");
    });
    await until(() => seen.length >= 3, 2000);
    assert.deepStrictEqual(seen, [["one", 1], ["bad", 2], ["three", 3]]);
    fs.appendFileSync(file, "four\n");
    await until(() => seen.length >= 4, 2000);
    assert.deepStrictEqual(seen.slice(3), [["four", 4]]);
  }));

test("tailer: a 3 MB log with umlauts is read completely, with line numbers", () =>
  withTailer(async (file, start) => {
    // Varying lengths, so block borders hit multi-byte characters
    const expected = [];
    for (let size = 0, i = 1; size < 3 * 1024 * 1024; i++) {
      const line = `${i} ${"äöüß€".repeat(5 + (i % 17))}`;
      expected.push(line);
      size += Buffer.byteLength(line) + 1;
    }
    fs.writeFileSync(file, expected.join("\n") + "\n");
    const lines = [];
    const numbers = [];
    start((l, n) => { lines.push(l); numbers.push(n); });
    await until(() => lines.length >= expected.length);
    assert.strictEqual(lines.length, expected.length);
    const broken = lines.findIndex((l, i) => l !== expected[i]);
    assert.strictEqual(broken, -1, `line ${broken + 1} differs: ${lines[broken]}`);
    assert.ok(numbers.every((n, i) => n === i + 1), "line numbers count from 1");
  }));

test("tailer: a character written in two halves stays intact", () =>
  withTailer(async (file, start) => {
    const bytes = Buffer.from("Größe\n");
    const cut = bytes.indexOf(0xc3) + 1; // between the two bytes of "ö"
    fs.writeFileSync(file, Buffer.concat([Buffer.from("first\n"), bytes.subarray(0, cut)]));
    const lines = [];
    start((l) => lines.push(l));
    await until(() => lines.length >= 1, 2000);
    fs.appendFileSync(file, bytes.subarray(cut));
    await until(() => lines.length >= 2, 2000);
    assert.deepStrictEqual(lines, ["first", "Größe"]);
  }));
