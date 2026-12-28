// Unit tests: node --test test/settings.test.js
// Personal settings (Game.log path, player name) kept next to the config.
// Pure string checks: Windows paths must be judged the same on Linux (CI).
const { test } = require("node:test");
const assert = require("assert");
// Loaded per test, so every test is red on its own while the module is missing
const load = () => require("../settings");

const LOG = "G:\\Games\\StarCitizen\\LIVE\\Game.log";

function deepFreeze(o) {
  if (o && typeof o === "object") {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
}

const isProblem = (p, fileName) => {
  const res = load().localPathProblem(p, fileName);
  assert.ok(typeof res === "string" && res.length > 0, `${JSON.stringify(p)} must be rejected, got ${res}`);
};
const isFine = (p, fileName) =>
  assert.strictEqual(load().localPathProblem(p, fileName), null, JSON.stringify(p));

test("localPathProblem: absolute drive paths are valid, with \\ and /", () => {
  isFine(LOG);
  isFine("G:/Games/StarCitizen/LIVE/Game.log");
  isFine("c:\\Program Files\\Roberts Space Industries/StarCitizen/Game.log");
  isFine("D:\\Games\\Größe\\Game.log");
});

test("localPathProblem: non-strings and empty strings are rejected", () => {
  for (const p of [undefined, null, 5, {}, [LOG], ""]) isProblem(p);
});

test("localPathProblem: relative paths are rejected", () => {
  for (const p of ["Game.log", "LIVE\\Game.log", ".\\Game.log", "\\Games\\Game.log", "/games/Game.log", "G:Game.log"]) {
    isProblem(p);
  }
});

test("localPathProblem: UNC paths are rejected", () => {
  for (const p of ["\\\\host\\share\\x", "//host/share/x", "\\/host/share/x", "/\\host\\share\\x"]) isProblem(p);
});

test("localPathProblem: device namespaces are rejected", () => {
  for (const p of ["\\\\?\\C:\\x\\Game.log", "\\\\.\\C:\\x\\Game.log", "\\\\?\\UNC\\host\\share\\x", "//?/C:/x", "//./pipe/x"]) {
    isProblem(p);
  }
});

test("localPathProblem: control characters are rejected", () => {
  for (const c of ["\0", "\n", "\r", "\t", "\x1f"]) isProblem(`C:\\x${c}y\\Game.log`);
});

test("localPathProblem: '..' segments are rejected, dots inside a name are not", () => {
  for (const p of ["C:\\a\\..\\Game.log", "C:/a/../Game.log", "C:\\a/..\\Game.log", "C:\\a\\.."]) isProblem(p);
  isFine("C:\\a..b\\Game.log");
});

test("localPathProblem: 400 characters are the limit", () => {
  const ofLength = (n) => "C:\\" + "a".repeat(n - 3);
  isFine(ofLength(400));
  isProblem(ofLength(401));
});

test("localPathProblem: fileName must equal the last segment, ignoring case", () => {
  isFine(LOG, "Game.log");
  isFine("C:/x/GAME.LOG", "Game.log");
  isFine("C:\\x\\game.log", "Game.log");
  for (const p of ["C:\\x\\other.log", "C:\\x\\MyGame.log", "C:\\x\\Game.log.txt", "C:\\Game.log\\x", "C:\\x\\GameXlog"]) {
    isProblem(p, "Game.log");
  }
});

test("validateSettings: valid settings are returned, trimmed", () => {
  assert.deepStrictEqual(load().validateSettings({ gamelogPath: `  ${LOG} `, playerName: " Test_Pilot-1 " }), {
    ok: true,
    settings: { gamelogPath: LOG, playerName: "Test_Pilot-1" },
  });
});

test("validateSettings: missing or blank fields are allowed and left out", () => {
  const { validateSettings } = load();
  for (const input of [{}, { gamelogPath: "", playerName: "" }, { gamelogPath: "  ", playerName: " \t" }]) {
    assert.deepStrictEqual(validateSettings(input), { ok: true, settings: {} });
  }
  assert.deepStrictEqual(validateSettings({ gamelogPath: "", playerName: "Pilot" }), {
    ok: true,
    settings: { playerName: "Pilot" },
  });
});

const isInvalid = (input) => {
  const res = load().validateSettings(input);
  assert.strictEqual(res.ok, false, JSON.stringify(input));
  assert.ok(Array.isArray(res.errors) && res.errors.length > 0);
  assert.ok(res.errors.every((e) => typeof e === "string" && e.length > 0));
};

test("validateSettings: input must be a plain object", () => {
  for (const input of [undefined, null, "x", 5, true, [], [{ playerName: "Pilot" }]]) isInvalid(input);
});

test("validateSettings: gamelogPath must be a local path to Game.log", () => {
  for (const gamelogPath of ["Game.log", "\\\\host\\share\\Game.log", "C:\\x\\other.txt", "C:\\x\\..\\Game.log", 5, {}]) {
    isInvalid({ gamelogPath });
  }
});

test("validateSettings: playerName allows 1-60 letters, digits, _ and -", () => {
  assert.strictEqual(load().validateSettings({ playerName: "a".repeat(60) }).ok, true);
  for (const playerName of ["a".repeat(61), "two words", "Jörg", "a.b", "<b>", "a\nb", 5, ["Pilot"]]) {
    isInvalid({ playerName });
  }
});

test("validateSettings: one invalid field makes the whole input invalid", () => {
  isInvalid({ gamelogPath: LOG, playerName: "two words" });
  isInvalid({ gamelogPath: "Game.log", playerName: "Pilot" });
});

test("validateSettings: unknown fields are not taken over", () => {
  const res = load().validateSettings({ playerName: "Pilot", telemetry: { exe: "x" }, path: LOG });
  assert.deepStrictEqual(res, { ok: true, settings: { playerName: "Pilot" } });
});

const config = () => ({
  gamelog: { enabled: true, path: "C:\\old\\Game.log", playerName: "Old", pollMs: 750 },
  pages: [{ id: "p" }],
});

test("applySettings: settings replace path and playerName, the rest stays", () => {
  const { applySettings } = load();
  assert.deepStrictEqual(applySettings(config(), { gamelogPath: LOG, playerName: "Pilot" }), {
    gamelog: { enabled: true, path: LOG, playerName: "Pilot", pollMs: 750 },
    pages: [{ id: "p" }],
  });
  const onlyName = applySettings(config(), { playerName: "Pilot" });
  assert.strictEqual(onlyName.gamelog.path, "C:\\old\\Game.log");
  assert.strictEqual(onlyName.gamelog.playerName, "Pilot");
});

test("applySettings: null or empty settings leave the content unchanged", () => {
  const { applySettings } = load();
  for (const settings of [null, undefined, {}]) {
    assert.deepStrictEqual(applySettings(config(), settings), config());
    assert.deepStrictEqual(applySettings({ pages: [] }, settings), { pages: [] }, "no gamelog section added");
  }
});

test("applySettings: a missing gamelog section is created for a setting", () => {
  assert.deepStrictEqual(load().applySettings({ pages: [] }, { playerName: "Pilot" }), {
    pages: [],
    gamelog: { playerName: "Pilot" },
  });
});

test("applySettings: neither config nor settings are modified", () => {
  const cfg = deepFreeze(config());
  const settings = deepFreeze({ gamelogPath: LOG, playerName: "Pilot" });
  const res = load().applySettings(cfg, settings);
  assert.notStrictEqual(res, cfg);
  assert.strictEqual(res.gamelog.path, LOG);
  assert.deepStrictEqual(cfg, config());
  assert.deepStrictEqual(settings, { gamelogPath: LOG, playerName: "Pilot" });
});

test("applySettings: invalid settings are ignored", () => {
  const { applySettings } = load();
  assert.deepStrictEqual(applySettings(config(), { gamelogPath: "\\\\host\\x\\Game.log", playerName: "a b" }), config());
  assert.deepStrictEqual(applySettings({ pages: [] }, { gamelogPath: "Game.log" }), { pages: [] });
  for (const settings of ["x", 5, []]) assert.deepStrictEqual(applySettings(config(), settings), config());
});

test("applySettings: a valid setting still counts next to an invalid one", () => {
  const { gamelog } = load().applySettings(config(), { gamelogPath: "Game.log", playerName: "Pilot" });
  assert.strictEqual(gamelog.path, "C:\\old\\Game.log");
  assert.strictEqual(gamelog.playerName, "Pilot");
});
