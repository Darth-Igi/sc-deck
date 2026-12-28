// Unit tests: node --test test/telemetryNotice.test.mjs
// Warning bar while the telemetry is missing (docs/adr/0022).
import { test } from "node:test";
import assert from "assert";
// Loaded per test, so every test is red on its own while the module is missing
const load = () => import("../src/telemetryNotice.js");

const STATES = ["off", "schema", "connecting", "waiting", "schema-failed", "unauthorized"];
const at = (name) => ({ "actor.state.locomotion": `ACTOR_LOCOMOTION_STATE_${name}` });

test("telemetryProblemOf: a status other than live is the problem, whatever the values say", async () => {
  const { telemetryProblemOf } = await load();
  for (const telemetryState of STATES)
    for (const telemetry of [undefined, {}, at("SEATED")])
      assert.strictEqual(telemetryProblemOf({ telemetryState, telemetry }), telemetryState);
});

test("telemetryProblemOf: missing or unknown status is off", async () => {
  const { telemetryProblemOf } = await load();
  for (const telemetryState of [undefined, null, "", "whatever", "no-player", "toString", "__proto__"])
    assert.strictEqual(telemetryProblemOf({ telemetryState, telemetry: at("SEATED") }), "off", String(telemetryState));
  assert.strictEqual(telemetryProblemOf({}), "off");
});

test("telemetryProblemOf: live without locomotion is no-player", async () => {
  const { telemetryProblemOf } = await load();
  for (const telemetry of [undefined, {}, { "actor.state.locomotion": null }, { "vehicle.state.class_name": "RSI_Aurora_Mk2" }])
    assert.strictEqual(telemetryProblemOf({ telemetryState: "live", telemetry }), "no-player", JSON.stringify(telemetry));
});

test("telemetryProblemOf: live with a player is no problem, on foot too", async () => {
  const { telemetryProblemOf } = await load();
  for (const where of ["SEATED", "ON_FOOT", "EVA"])
    assert.strictEqual(telemetryProblemOf({ telemetryState: "live", telemetry: at(where) }), null, where);
});

test("noticeDelayOf: at once for off, schema-failed and unauthorized, else 3 s", async () => {
  const { noticeDelayOf, NOTICE_DELAY_MS } = await load();
  assert.strictEqual(NOTICE_DELAY_MS, 3000);
  for (const problem of ["off", "schema-failed", "unauthorized"]) assert.strictEqual(noticeDelayOf(problem), 0, problem);
  for (const problem of ["schema", "connecting", "waiting", "no-player"]) assert.strictEqual(noticeDelayOf(problem), 3000, problem);
});

for (const [problem, title, hint] of [
  ["off", "NO TELEMETRY · SWITCHED OFF", 'SET "telemetry.enabled" IN config.json'],
  ["schema", "NO TELEMETRY · READING SCHEMA", "PLEASE WAIT"],
  ["connecting", "NO TELEMETRY · GAME NOT REACHABLE", 'START THE GAME, SET "GAME TELEMETRY" TO YES'],
  ["waiting", "NO TELEMETRY · NO DATA YET", "LOAD INTO THE GAME (MENU OR LOADING SCREEN)"],
  ["no-player", "NO TELEMETRY · NO PLAYER DATA", "WAIT FOR THE SPAWN"],
  ["schema-failed", "NO TELEMETRY · SCHEMA NOT READABLE", "CHECK THE GAME.LOG PATH (HOLD ⚙)"],
]) {
  test(`noticeTextOf: ${problem}, the detail does not matter`, async () => {
    const { noticeTextOf } = await load();
    for (const detail of [undefined, null, "passphrase missing"])
      assert.deepStrictEqual(noticeTextOf(problem, detail), { title, hint }, String(detail));
  });
}

test("noticeTextOf: unauthorized tells a missing passphrase from a rejected one", async () => {
  const { noticeTextOf } = await load();
  assert.deepStrictEqual(noticeTextOf("unauthorized", "passphrase missing"),
    { title: "NO TELEMETRY · PASSPHRASE MISSING", hint: "ENTER IT IN THE SETTINGS (HOLD ⚙)" });
  for (const detail of [undefined, null, "", "passphrase rejected", "UNAUTHENTICATED"])
    assert.deepStrictEqual(noticeTextOf("unauthorized", detail),
      { title: "NO TELEMETRY · PASSPHRASE REJECTED", hint: "CHECK IT IN THE SETTINGS (HOLD ⚙)" }, String(detail));
});

test("noticeTextOf: never contains the status bar text TELEMETRY:", async () => {
  const { noticeTextOf } = await load();
  for (const problem of [...STATES, "no-player"])
    for (const detail of [undefined, "passphrase missing"]) {
      const { title, hint } = noticeTextOf(problem, detail);
      assert.ok(!`${title}\n${hint}`.includes("TELEMETRY:"), problem);
    }
});
