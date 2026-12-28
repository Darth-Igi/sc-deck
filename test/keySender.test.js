// Unit tests: node --test test/keySender.test.js
// createKeySender: press/release order, cleanup after errors, releaseAll.
// Runs without koffi, SendInput is replaced by a recording fake.
const { test } = require("node:test");
const assert = require("assert");
const { SCANCODES, buildTimedSequence, createKeySender } = require("../scancodeSender");

const down = (name) => `${name} down`;
const up = (name) => `${name} up`;
const tick = () => new Promise((r) => setImmediate(r));

// log: every attempted event and every pause > 0, in order.
// failOn: attempts that throw, e.g. { "F5 down": err }
function setup({ failOn = {}, ...timing } = {}) {
  const log = [];
  const raw = [];
  const sender = createKeySender({
    sendEvent: (e) => {
      const entry = e.up ? up(e.name) : down(e.name);
      raw.push(e);
      log.push(entry);
      if (failOn[entry]) throw failOn[entry];
    },
    sleep: async (ms) => { if (ms > 0) log.push(ms); },
    ...timing,
  });
  const events = () => log.filter((x) => typeof x === "string");
  return { sender, log, raw, events };
}

// Sender whose pauses only end when the test says so
function setupPaused() {
  const events = [];
  let waiting = [];
  const sender = createKeySender({
    sendEvent: (e) => { events.push(e.up ? up(e.name) : down(e.name)); },
    sleep: () => new Promise((r) => waiting.push(r)),
  });
  const wake = async () => {
    const list = waiting;
    waiting = [];
    list.forEach((r) => r());
    await tick();
  };
  // Ends all pauses until the promise has settled
  const finish = async (promise) => {
    let settled = false;
    const done = () => { settled = true; };
    promise.then(done, done);
    for (let i = 0; i < 50 && !settled; i++) await wake();
    assert.ok(settled, "call must end");
    return promise;
  };
  return { sender, events, wake, finish };
}

// Expected log of a sendCombo, pauses taken from the existing export
const timedLog = (keys, timing) =>
  buildTimedSequence(keys, timing).flatMap((e) => {
    const entry = e.up ? up(e.name) : down(e.name);
    return e.delayAfter > 0 ? [entry, e.delayAfter] : [entry];
  });

test("sendCombo: presses in order, releases reversed, default pauses 15/30 ms", async () => {
  const { sender, log } = setup();
  await sender.sendCombo(["LeftControl", "LeftAlt", "F5"]);
  assert.deepStrictEqual(log, [
    down("LeftControl"), 15, down("LeftAlt"), 15, down("F5"), 30,
    up("F5"), 15, up("LeftAlt"), 15, up("LeftControl"),
  ]);
});

test("sendCombo: pauses follow buildTimedSequence, holdMs per call wins", async () => {
  const keys = ["LeftAlt", "F5"];
  const { sender, log } = setup({ keyDelayMs: 7, holdMs: 40 });
  await sender.sendCombo(keys);
  assert.deepStrictEqual(log, timedLog(keys, { keyDelayMs: 7, holdMs: 40 }));
  log.length = 0;
  await sender.sendCombo(keys, { holdMs: 800 });
  assert.deepStrictEqual(log, timedLog(keys, { keyDelayMs: 7, holdMs: 800 }));
});

test("events carry name, scan, extended and up", async () => {
  const { sender, raw } = setup();
  await sender.sendCombo(["RightControl", "D"]);
  const expected = [["RightControl", false], ["D", false], ["D", true], ["RightControl", true]];
  assert.deepStrictEqual(
    raw.map(({ name, scan, extended, up: isUp }) => ({ name, scan, extended, up: isUp })),
    expected.map(([name, isUp]) => ({ name, scan: SCANCODES[name][0], extended: SCANCODES[name][1], up: isUp }))
  );
});

test("pressCombo only presses, releaseCombo only releases in reverse", async () => {
  const { sender, events } = setup();
  await sender.pressCombo(["LeftAlt", "F5"]);
  assert.deepStrictEqual(events(), [down("LeftAlt"), down("F5")]);
  await sender.releaseCombo(["LeftAlt", "F5"]);
  assert.deepStrictEqual(events().slice(2), [up("F5"), up("LeftAlt")]);
});

for (const method of ["sendCombo", "pressCombo"]) {
  test(`${method}: a failing press releases the pressed keys in reverse and throws`, async () => {
    const err = new Error("SendInput blocked");
    const { sender, events } = setup({ failOn: { [down("F5")]: err } });
    await assert.rejects(async () => sender[method](["LeftControl", "LeftAlt", "F5"]), (e) => e === err);
    assert.deepStrictEqual(events(), [
      down("LeftControl"), down("LeftAlt"), down("F5"), up("LeftAlt"), up("LeftControl"),
    ]);
  });

  test(`${method}: cleanup continues after a failing release, the press error is thrown`, async () => {
    const err = new Error("press failed");
    const { sender, events } = setup({
      failOn: { [down("F5")]: err, [up("LeftAlt")]: new Error("release failed") },
    });
    await assert.rejects(async () => sender[method](["LeftControl", "LeftAlt", "F5"]), (e) => e === err);
    assert.deepStrictEqual(events().slice(3), [up("LeftAlt"), up("LeftControl")]);
  });

  test(`${method}: a failing first press has nothing to release`, async () => {
    const err = new Error("SendInput blocked");
    const { sender, events } = setup({ failOn: { [down("LeftAlt")]: err } });
    await assert.rejects(async () => sender[method](["LeftAlt", "F5"]), (e) => e === err);
    assert.deepStrictEqual(events(), [down("LeftAlt")]);
  });
}

test("pressCombo: a failing press leaves keys of an earlier call pressed", async () => {
  const err = new Error("SendInput blocked");
  const { sender, events } = setup({ failOn: { [down("F5")]: err } });
  await sender.pressCombo(["LeftShift"]);
  await assert.rejects(async () => sender.pressCombo(["LeftAlt", "F5"]), (e) => e === err);
  assert.deepStrictEqual(events().slice(3), [up("LeftAlt")]);
  sender.releaseAll();
  assert.deepStrictEqual(events().slice(4), [up("LeftShift")]);
});

test("sendCombo: a failing release does not stop the others, then it throws", async () => {
  const err = new Error("release failed");
  const { sender, events } = setup({ failOn: { [up("F5")]: err } });
  await assert.rejects(async () => sender.sendCombo(["LeftControl", "LeftAlt", "F5"]), (e) => e === err);
  assert.deepStrictEqual(events().slice(3), [up("F5"), up("LeftAlt"), up("LeftControl")]);
});

test("releaseAll: releases everything held, last pressed first, synchronously and once", async () => {
  const { sender, events } = setup();
  await sender.pressCombo(["LeftControl", "LeftAlt"]);
  await sender.pressCombo(["F5"]);
  sender.releaseAll();
  assert.deepStrictEqual(events().slice(3), [up("F5"), up("LeftAlt"), up("LeftControl")]);
  sender.releaseAll();
  assert.strictEqual(events().length, 6, "second call sends nothing");
});

test("releaseAll: sends nothing for keys that are already released", async () => {
  const { sender, events } = setup();
  sender.releaseAll();
  assert.deepStrictEqual(events(), []);
  await sender.sendCombo(["LeftAlt", "F5"]);
  await sender.pressCombo(["N"]);
  await sender.releaseCombo(["N"]);
  const before = events().length;
  sender.releaseAll();
  assert.strictEqual(events().length, before);
});

test("releaseAll never throws and still tries every key", async () => {
  const { sender, events } = setup({ failOn: { [up("F5")]: new Error("a"), [up("LeftAlt")]: new Error("b") } });
  await sender.pressCombo(["LeftControl", "LeftAlt", "F5"]);
  assert.doesNotThrow(() => sender.releaseAll());
  assert.deepStrictEqual(events().slice(3), [up("F5"), up("LeftAlt"), up("LeftControl")]);
});

test("releaseAll during the presses of sendCombo: no further events, no error", async () => {
  const { sender, events, finish } = setupPaused();
  const running = sender.sendCombo(["LeftAlt", "F5"]);
  await tick();
  assert.deepStrictEqual(events, [down("LeftAlt")]);
  sender.releaseAll();
  await finish(running);
  assert.deepStrictEqual(events, [down("LeftAlt"), up("LeftAlt")]);
});

test("releaseAll while sendCombo holds the keys: released once, no error", async () => {
  const { sender, events, wake, finish } = setupPaused();
  const running = sender.sendCombo(["LeftAlt", "F5"]);
  await tick();
  await wake(); // pause after LeftAlt
  assert.deepStrictEqual(events, [down("LeftAlt"), down("F5")]);
  sender.releaseAll();
  await finish(running);
  assert.deepStrictEqual(events.slice(2), [up("F5"), up("LeftAlt")]);
});

test("releaseAll during pressCombo: no further presses, no error", async () => {
  const { sender, events, finish } = setupPaused();
  const running = sender.pressCombo(["LeftAlt", "F5"]);
  await tick();
  sender.releaseAll();
  const released = events.length;
  await finish(running);
  assert.strictEqual(events.length, released, "nothing after releaseAll");
  const held = new Set();
  for (const e of events) {
    const [name, dir] = e.split(" ");
    if (dir === "down") held.add(name);
    else held.delete(name);
  }
  assert.deepStrictEqual([...held], [], "no key stays pressed");
});

test("after releaseAll a new call works normally, even while the old one is pending", async () => {
  const { sender, events, finish } = setupPaused();
  const old = sender.sendCombo(["LeftAlt", "F5"]);
  await tick();
  sender.releaseAll();
  const from = events.length;
  const next = sender.sendCombo(["LeftShift", "N"]);
  await finish(Promise.all([old, next]));
  assert.deepStrictEqual(events.slice(from), [down("LeftShift"), down("N"), up("N"), up("LeftShift")]);
});
