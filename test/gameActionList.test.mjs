// Unit tests: node --test test/gameActionList.test.mjs
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import { GAME_ACTIONS } from "../src/editor/gameActionList.js";

const names = Object.values(GAME_ACTIONS).flat();

test("names are valid action names and listed once", () => {
  assert.ok(names.length > 100);
  assert.deepStrictEqual(names.filter((n) => !/^[A-Za-z0-9_]{1,100}$/.test(n)), []);
  assert.strictEqual(new Set(names).size, names.length);
});

test("every action of the status fixture is offered", () => {
  const config = JSON.parse(fs.readFileSync(new URL("./fixtures/status-config.json", import.meta.url)));
  const used = config.pages.flatMap((p) => p.panels).flatMap((p) => p.widgets)
    .flatMap((w) => (typeof w.trigger === "string" ? [w.trigger] : Object.values(w.trigger ?? {})));
  assert.ok(used.length > 0);
  assert.deepStrictEqual(used.filter((n) => !names.includes(n)), []);
});
