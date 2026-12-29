// Unit tests: node --test test/keyDispatchRelease.test.js
// Quick up/down/up of BOOST while the key queue is busy: every press gets a
// release after it, none waits for the watchdog.
const { test } = require("node:test");
const assert = require("assert");
const { createKeyDispatch } = require("../main/keyDispatch");

function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] }); // no real watchdog
  const log = [];
  let unblock;
  const d = createKeyDispatch({
    sender: {
      sendCombo: () => new Promise((r) => { unblock = r; }),
      pressCombo: async (k) => { log.push(`press ${k}`); },
      releaseCombo: async (k) => { log.push(`release ${k}`); },
      releaseAll: () => true,
    },
    senderError: null,
    getPolicy: () => ({ isAllowed: () => true, isTriggerAllowed: () => true }),
    runGameAction: async () => ({ result: "done" }),
  });
  return { d, log, unblock: () => unblock() };
}

test("release, hold, release while the queue is busy: the second press is released too", async (t) => {
  const { d, log, unblock } = setup(t);
  await d.holdKeys(["F1"]);
  const busy = d.sendHotkey(["F2"]);
  const jobs = [d.releaseKeys(), d.holdKeys(["F3"]), d.releaseKeys()];
  await new Promise((r) => setImmediate(r));
  unblock();
  await Promise.all([busy, ...jobs]);
  assert.deepStrictEqual(log, ["press F1", "release F1", "press F3", "release F3"]);
});

test("a finished release does not make a newer waiting one forget its callers", async (t) => {
  const { d, unblock } = setup(t);
  await d.holdKeys(["F1"]);
  const first = d.releaseKeys();
  d.holdKeys(["F3"]);
  const busy = d.sendHotkey(["F2"]);
  const second = d.releaseKeys();
  await first;
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(d.releaseKeys(), second, "still one waiting release");
  unblock();
  await Promise.all([busy, second]);
});
