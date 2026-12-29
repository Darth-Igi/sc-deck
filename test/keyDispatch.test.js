// Unit tests: node --test test/keyDispatch.test.js
// main/keyDispatch.js: key queue, held combo with watchdog, drop on reload, game actions
// (docs/key-sending.md, docs/adr/0015, 0016, 0022). Fake sender, mocked clock, no real waiting.
const { test } = require("node:test");
const assert = require("assert");
const { MAX_HOLD_MS } = require("../scancodeSender");

const T = { timeout: 5000 };
const HELD = 15000;
const RETRY = 500;
const JOBS = 32;
const ACTION_WAIT = 2000;
const DONE = { result: "done", detail: "OK" };

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

function deferred() {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
}

// `calls` logs the sender as [method, "A+B"], `actions` the game actions, `asked` the trigger checks.
// `on[method]` replaces the behaviour of a sender method or of runGameAction.
function setup(t, options = {}) {
  const { createKeyDispatch } = require("../main/keyDispatch"); // per test, so each one is red on its own
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  t.mock.method(console, "error", () => {});
  const calls = [];
  const holds = [];
  const actions = [];
  const asked = [];
  const on = {};
  const log = (name) => async (keys, opts) => {
    calls.push([name, keys.join("+")]);
    if (name === "sendCombo") holds.push(opts?.holdMs);
    return on[name]?.(keys);
  };
  const sender = {
    sendCombo: log("sendCombo"),
    pressCombo: log("pressCombo"),
    releaseCombo: log("releaseCombo"),
    releaseAll: () => {
      calls.push(["releaseAll"]);
      return on.releaseAll ? on.releaseAll() : true;
    },
  };
  const policy = { keys: () => true, trigger: () => true };
  const d = createKeyDispatch({
    sender,
    senderError: null,
    // a new object per call, with the rules of that moment
    getPolicy: () => {
      const { keys: allowKeys, trigger } = policy;
      return {
        isAllowed: (keys) => allowKeys(keys),
        isTriggerAllowed: (action, keys) => {
          asked.push([action, keys]);
          return trigger(action, keys);
        },
      };
    },
    runGameAction: async (action) => {
      actions.push(action);
      return on.runGameAction ? on.runGameAction(action) : DONE;
    },
    ...options,
  });
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await flush();
  };
  const count = (name) => calls.filter(([n]) => n === name).length;
  return { d, calls, holds, actions, asked, on, policy, tick, count };
}

async function assertOk(answer, what) {
  const a = await answer;
  assert.strictEqual(a.ok, true, `${what ?? "ok"}: ${a.error}`);
}

async function assertFails(answer, text, what = "") {
  const a = await answer;
  assert.strictEqual(a.ok, false, what);
  assert.strictEqual(typeof a.error, "string", what);
  if (text) assert.ok(a.error.includes(text), `${what} "${text}" in: ${a.error}`);
}

// The first call of `method` hangs until the returned gate opens
function blockFirst(on, method) {
  const gate = deferred();
  let first = true;
  on[method] = () => {
    if (!first) return method === "runGameAction" ? DONE : undefined;
    first = false;
    return gate.promise;
  };
  return gate;
}

const INVALID_LISTS = [
  undefined, null, "N", 5, {}, { 0: "N", length: 1 }, [], [5], [null], ["N", undefined], [["N"]], ["x".repeat(33)],
];

test("constants", T, () => {
  const m = require("../main/keyDispatch");
  assert.deepStrictEqual(
    [m.MAX_HELD_MS, m.RELEASE_RETRY_MS, m.MAX_QUEUED_JOBS, m.MAX_ACTION_WAIT_MS],
    [HELD, RETRY, JOBS, ACTION_WAIT]
  );
});

// ---- sendHotkey -----------------------------------------------------------

test("sendHotkey: one sendCombo with keys and holdMs", T, async (t) => {
  const { d, calls, holds } = setup(t);
  assert.deepStrictEqual(await d.sendHotkey(["LeftAlt", "N"], 800), { ok: true });
  assert.deepStrictEqual(calls, [["sendCombo", "LeftAlt+N"]]);
  assert.deepStrictEqual(holds, [800]);
});

test("sendHotkey: holdMs may be missing, 0 and MAX_HOLD_MS", T, async (t) => {
  const { d, holds } = setup(t);
  for (const ms of [undefined, 0, MAX_HOLD_MS]) await assertOk(d.sendHotkey(["N"], ms), String(ms));
  assert.deepStrictEqual(holds, [undefined, 0, MAX_HOLD_MS]);
});

test("sendHotkey: any other holdMs is an invalid hold duration", T, async (t) => {
  const { d, calls } = setup(t);
  for (const ms of [-1, 1.5, MAX_HOLD_MS + 1, NaN, Infinity, "100", null, true, {}, [5]])
    await assertFails(d.sendHotkey(["N"], ms), "Invalid hold duration", String(ms));
  assert.deepStrictEqual(calls, []);
});

test("sendHotkey: an invalid key list never reaches the sender", T, async (t) => {
  const { d, calls } = setup(t);
  for (const keys of [...INVALID_LISTS, ["A", "B", "C", "D", "E", "F", "G", "H", "I"]])
    await assertFails(d.sendHotkey(keys), "Invalid key list", JSON.stringify(keys));
  assert.deepStrictEqual(calls, []);
});

test("sendHotkey: 8 keys are allowed", T, async (t) => {
  const { d, calls } = setup(t);
  const keys = ["A", "B", "C", "D", "E", "F", "G", "H"];
  await assertOk(d.sendHotkey(keys));
  assert.deepStrictEqual(calls, [["sendCombo", keys.join("+")]]);
});

test("sendHotkey: unknown key names are rejected, 32 characters are still a valid list", T, async (t) => {
  const { d, calls } = setup(t);
  for (const name of ["Foo", "x".repeat(32), "constructor", "__proto__"])
    await assertFails(d.sendHotkey(["N", name]), "Unknown key", name);
  assert.deepStrictEqual(calls, []);
});

test("sendHotkey: a combo outside the policy is rejected", T, async (t) => {
  const { d, calls, policy } = setup(t);
  policy.keys = (keys) => keys.join("+") === "N";
  await assertFails(d.sendHotkey(["M"]), "not in config.json");
  await assertOk(d.sendHotkey(["N"]));
  assert.deepStrictEqual(calls, [["sendCombo", "N"]]);
});

test("sendHotkey: a changed policy counts at once", T, async (t) => {
  const { d, policy } = setup(t);
  await assertOk(d.sendHotkey(["N"]));
  policy.keys = () => false;
  await assertFails(d.sendHotkey(["N"]), "not in config.json");
  policy.keys = () => true;
  await assertOk(d.sendHotkey(["N"]));
});

test("sendHotkey: jobs run strictly one after the other", T, async (t) => {
  const { d, calls, on } = setup(t);
  const gate = blockFirst(on, "sendCombo");
  const jobs = [["A"], ["B"], ["C"]].map((keys) => d.sendHotkey(keys));
  await flush();
  assert.deepStrictEqual(calls, [["sendCombo", "A"]], "B waits for A");
  gate.resolve();
  for (const job of jobs) await assertOk(job);
  assert.deepStrictEqual(calls, [["sendCombo", "A"], ["sendCombo", "B"], ["sendCombo", "C"]]);
});

test("sendHotkey: a failing job reports its error, the next one still runs", T, async (t) => {
  const { d, on, count } = setup(t);
  const gate = blockFirst(on, "sendCombo");
  const a = d.sendHotkey(["A"]);
  const b = d.sendHotkey(["B"]);
  gate.reject(new Error("SendInput blocked"));
  await assertFails(a, "SendInput blocked");
  await assertOk(b);
  assert.strictEqual(count("sendCombo"), 2);
});

test("sendHotkey: 32 jobs including the running one, the next is rejected", T, async (t) => {
  const { d, on, count } = setup(t);
  const gate = blockFirst(on, "sendCombo");
  const jobs = Array.from({ length: JOBS }, () => d.sendHotkey(["N"]));
  const tooMany = d.sendHotkey(["M"]);
  await flush();
  gate.resolve();
  await assertFails(tooMany, "Too many key presses waiting");
  for (const job of jobs) await assertOk(job);
  assert.strictEqual(count("sendCombo"), JOBS);
  await assertOk(d.sendHotkey(["N"]), "room again once the queue is empty");
});

// ---- without a sender -----------------------------------------------------

test("no sender: sendHotkey and holdKeys report senderError", T, async (t) => {
  const { d } = setup(t, { sender: null, senderError: "koffi is missing" });
  await assertFails(d.sendHotkey(["N"]), "koffi is missing");
  await assertFails(d.holdKeys(["N"]), "koffi is missing");
});

test("no sender: dropKeys is harmless, also later", T, async (t) => {
  const { d, tick } = setup(t, { sender: null, senderError: "koffi is missing" });
  assert.doesNotThrow(() => d.dropKeys());
  await tick(RETRY);
  await tick(HELD);
});

test("no sender: triggerAction still works, it needs no keys", T, async (t) => {
  const { d, actions } = setup(t, { sender: null, senderError: "koffi is missing" });
  await assertOk(d.triggerAction("v_a", ["N"]));
  assert.deepStrictEqual(actions, ["v_a"]);
});

// ---- holdKeys and releaseKeys ---------------------------------------------

test("holdKeys, releaseKeys: press, then release the same combo", T, async (t) => {
  const { d, calls } = setup(t);
  await assertOk(d.holdKeys(["LeftAlt", "N"]));
  assert.deepStrictEqual(calls, [["pressCombo", "LeftAlt+N"]]);
  await assertOk(d.releaseKeys());
  assert.deepStrictEqual(calls, [["pressCombo", "LeftAlt+N"], ["releaseCombo", "LeftAlt+N"]]);
});

test("holdKeys: 4 keys are allowed, 5 and other invalid lists are not", T, async (t) => {
  const { d, calls } = setup(t);
  for (const keys of [...INVALID_LISTS, ["A", "B", "C", "D", "E"]])
    await assertFails(d.holdKeys(keys), "Invalid key list", JSON.stringify(keys));
  assert.deepStrictEqual(calls, []);
  await assertOk(d.holdKeys(["A", "B", "C", "D"]));
  assert.deepStrictEqual(calls, [["pressCombo", "A+B+C+D"]]);
});

test("holdKeys: unknown keys and combos outside the policy are rejected", T, async (t) => {
  const { d, calls, policy } = setup(t);
  await assertFails(d.holdKeys(["Foo"]), "Unknown key");
  policy.keys = () => false;
  await assertFails(d.holdKeys(["N"]), "not in config.json");
  assert.deepStrictEqual(calls, []);
});

test("holdKeys: releases the combo held before first", T, async (t) => {
  const { d, calls } = setup(t);
  await assertOk(d.holdKeys(["A"]));
  await assertOk(d.holdKeys(["B"]));
  await assertOk(d.releaseKeys());
  assert.deepStrictEqual(calls, [
    ["pressCombo", "A"], ["releaseCombo", "A"], ["pressCombo", "B"], ["releaseCombo", "B"],
  ]);
});

test("holdKeys, releaseKeys: share the queue with sendHotkey, in order", T, async (t) => {
  const { d, calls, on } = setup(t);
  const gate = blockFirst(on, "sendCombo");
  const jobs = [d.sendHotkey(["A"]), d.holdKeys(["B"]), d.sendHotkey(["C"]), d.releaseKeys()];
  await flush();
  assert.deepStrictEqual(calls, [["sendCombo", "A"]]);
  gate.resolve();
  for (const job of jobs) await assertOk(job);
  assert.deepStrictEqual(calls, [["sendCombo", "A"], ["pressCombo", "B"], ["sendCombo", "C"], ["releaseCombo", "B"]]);
});

test("holdKeys: a full queue rejects it", T, async (t) => {
  const { d, on, count } = setup(t);
  const gate = blockFirst(on, "sendCombo");
  const jobs = Array.from({ length: JOBS }, () => d.sendHotkey(["N"]));
  const hold = d.holdKeys(["M"]);
  await flush();
  gate.resolve();
  await assertFails(hold, "Too many key presses waiting");
  await Promise.all(jobs);
  assert.strictEqual(count("pressCombo"), 0);
});

test("holdKeys: a failing pressCombo is reported, the queue goes on", T, async (t) => {
  const { d, on } = setup(t);
  on.pressCombo = () => { throw new Error("press blocked"); };
  await assertFails(d.holdKeys(["N"]), "press blocked");
  await assertOk(d.sendHotkey(["M"]));
});

test("releaseKeys: without a held combo nothing is sent, still ok", T, async (t) => {
  const { d, calls } = setup(t);
  await assertOk(d.releaseKeys());
  await assertOk(d.holdKeys(["N"]));
  await assertOk(d.releaseKeys());
  await assertOk(d.releaseKeys(), "second release");
  assert.deepStrictEqual(calls, [["pressCombo", "N"], ["releaseCombo", "N"]]);
});

test("releaseKeys: a full queue does not reject it", T, async (t) => {
  const { d, calls, on } = setup(t);
  await assertOk(d.holdKeys(["B"]));
  const gate = blockFirst(on, "sendCombo");
  const jobs = Array.from({ length: JOBS }, () => d.sendHotkey(["N"]));
  const release = d.releaseKeys();
  await flush();
  gate.resolve();
  await assertOk(release);
  for (const job of jobs) await assertOk(job);
  assert.deepStrictEqual(calls.at(-1), ["releaseCombo", "B"]);
});

test("releaseKeys: calls while one is waiting share its job and its result", T, async (t) => {
  const { d, on, count } = setup(t);
  await assertOk(d.holdKeys(["B"]));
  const gate = blockFirst(on, "sendCombo");
  on.releaseCombo = () => { throw new Error("release blocked"); };
  d.sendHotkey(["A"]);
  const releases = [d.releaseKeys(), d.releaseKeys(), d.releaseKeys()];
  await flush();
  gate.resolve();
  // jobs of their own would find nothing held and answer ok
  for (const release of releases) await assertFails(release);
  assert.strictEqual(count("releaseCombo"), 1);
});

test("releaseKeys: a failing releaseCombo tries releaseAll at once and is not ok", T, async (t) => {
  const { d, calls, on } = setup(t);
  await assertOk(d.holdKeys(["N"]));
  on.releaseCombo = () => { throw new Error("release blocked"); };
  await assertFails(d.releaseKeys());
  assert.deepStrictEqual(calls, [["pressCombo", "N"], ["releaseCombo", "N"], ["releaseAll"]]);
});

test("releaseKeys: releaseAll refused after a failing releaseCombo is retried", T, async (t) => {
  const { d, on, count, tick } = setup(t);
  await assertOk(d.holdKeys(["N"]));
  on.releaseCombo = () => { throw new Error("release blocked"); };
  on.releaseAll = () => count("releaseAll") >= 2;
  await assertFails(d.releaseKeys());
  assert.strictEqual(count("releaseAll"), 1);
  await tick(RETRY);
  assert.strictEqual(count("releaseAll"), 2);
});

// ---- watchdog of the held combo -------------------------------------------

test("watchdog: releaseAll after MAX_HELD_MS, not earlier, then nothing is held", T, async (t) => {
  const { d, calls, count, tick } = setup(t);
  await assertOk(d.holdKeys(["N"]));
  await tick(HELD - 1);
  assert.strictEqual(count("releaseAll"), 0);
  await tick(1);
  assert.strictEqual(count("releaseAll"), 1);
  await assertOk(d.releaseKeys());
  assert.deepStrictEqual(calls, [["pressCombo", "N"], ["releaseAll"]]);
});

test("watchdog: a running key press does not delay it", T, async (t) => {
  const { d, on, count, tick } = setup(t);
  await assertOk(d.holdKeys(["N"]));
  await tick(HELD - 1);
  const gate = blockFirst(on, "sendCombo");
  const job = d.sendHotkey(["M"]);
  await flush();
  await tick(1);
  assert.strictEqual(count("releaseAll"), 1);
  gate.resolve();
  await job;
});

test("watchdog: off after releaseKeys", T, async (t) => {
  const { d, count, tick } = setup(t);
  await assertOk(d.holdKeys(["N"]));
  await assertOk(d.releaseKeys());
  await tick(HELD);
  assert.strictEqual(count("releaseAll"), 0);
});

test("watchdog: a new combo gets its own full time", T, async (t) => {
  const { d, count, tick } = setup(t);
  await assertOk(d.holdKeys(["A"]));
  await tick(10000);
  await assertOk(d.holdKeys(["B"]));
  await tick(HELD - 1);
  assert.strictEqual(count("releaseAll"), 0, "timer of A is off");
  await tick(1);
  assert.strictEqual(count("releaseAll"), 1);
});

test("watchdog: a refused releaseAll is retried", T, async (t) => {
  const { d, on, count, tick } = setup(t);
  on.releaseAll = () => count("releaseAll") >= 2;
  await assertOk(d.holdKeys(["N"]));
  await tick(HELD);
  assert.strictEqual(count("releaseAll"), 1);
  await tick(RETRY);
  assert.strictEqual(count("releaseAll"), 2);
});

// ---- dropKeys -------------------------------------------------------------

test("dropKeys: calls releaseAll synchronously, also during a key press", T, async (t) => {
  const { d, on, count } = setup(t);
  d.dropKeys();
  assert.strictEqual(count("releaseAll"), 1, "idle");
  const gate = blockFirst(on, "sendCombo");
  const job = d.sendHotkey(["N"]);
  await flush();
  d.dropKeys();
  assert.strictEqual(count("releaseAll"), 2, "busy");
  gate.resolve();
  await job;
});

test("dropKeys: waiting key jobs are dropped and press nothing", T, async (t) => {
  const { d, calls, on } = setup(t);
  const gate = blockFirst(on, "sendCombo");
  d.sendHotkey(["A"]);
  const waiting = [d.sendHotkey(["B"]), d.holdKeys(["C"])];
  await flush();
  d.dropKeys();
  gate.resolve();
  for (const job of waiting) await assertFails(job, "Page was reloaded");
  await flush();
  assert.deepStrictEqual(calls.filter(([n]) => n !== "releaseAll"), [["sendCombo", "A"]]);
});

test("dropKeys: waiting game actions are dropped and do not run", T, async (t) => {
  const { d, actions, on } = setup(t);
  const gate = blockFirst(on, "runGameAction");
  d.triggerAction("v_a", ["A"]);
  const waiting = d.triggerAction("v_b", ["B"]);
  await flush();
  d.dropKeys();
  gate.resolve(DONE);
  await assertFails(waiting, "Page was reloaded");
  await flush();
  assert.deepStrictEqual(actions, ["v_a"]);
});

test("dropKeys: the held combo is forgotten, its watchdog is off", T, async (t) => {
  const { d, calls, tick } = setup(t);
  await assertOk(d.holdKeys(["N"]));
  d.dropKeys();
  await tick(HELD);
  await assertOk(d.releaseKeys());
  assert.deepStrictEqual(calls, [["pressCombo", "N"], ["releaseAll"]]);
});

test("dropKeys: during pressCombo, the combo does not count as held afterwards", T, async (t) => {
  const { d, on, count, tick } = setup(t);
  const gate = blockFirst(on, "pressCombo");
  const hold = d.holdKeys(["N"]);
  await flush();
  d.dropKeys();
  gate.resolve();
  await hold;
  await flush();
  const before = count("releaseAll");
  await tick(HELD);
  assert.strictEqual(count("releaseAll"), before, "no watchdog");
  await assertOk(d.releaseKeys());
  assert.strictEqual(count("releaseCombo"), 0);
});

test("dropKeys: new jobs work normally afterwards", T, async (t) => {
  const { d, calls, actions, count, tick } = setup(t);
  d.dropKeys();
  await assertOk(d.sendHotkey(["A"]));
  await assertOk(d.triggerAction("v_a", ["A"]));
  await assertOk(d.holdKeys(["B"]));
  await tick(HELD);
  assert.strictEqual(count("releaseAll"), 2, "watchdog of the new combo");
  await assertOk(d.holdKeys(["C"]));
  await assertOk(d.releaseKeys());
  assert.deepStrictEqual(calls, [
    ["releaseAll"], ["sendCombo", "A"], ["pressCombo", "B"], ["releaseAll"], ["pressCombo", "C"], ["releaseCombo", "C"],
  ]);
  assert.deepStrictEqual(actions, ["v_a"]);
});

test("dropKeys: a refused releaseAll is retried every 500 ms until it works", T, async (t) => {
  const { d, on, count, tick } = setup(t);
  on.releaseAll = () => count("releaseAll") >= 4;
  d.dropKeys();
  assert.strictEqual(count("releaseAll"), 1);
  await tick(RETRY - 1);
  assert.strictEqual(count("releaseAll"), 1, "not earlier");
  await tick(1);
  assert.strictEqual(count("releaseAll"), 2);
  await tick(RETRY);
  assert.strictEqual(count("releaseAll"), 3);
  await tick(RETRY);
  assert.strictEqual(count("releaseAll"), 4);
  for (let i = 0; i < 5; i++) await tick(RETRY);
  assert.strictEqual(count("releaseAll"), 4, "no retry after success");
});

test("dropKeys: calling it twice does not double the retries", T, async (t) => {
  const { d, on, count, tick } = setup(t);
  on.releaseAll = () => false;
  d.dropKeys();
  d.dropKeys();
  assert.strictEqual(count("releaseAll"), 2);
  await tick(RETRY);
  assert.strictEqual(count("releaseAll"), 3);
  await tick(RETRY);
  assert.strictEqual(count("releaseAll"), 4);
});

// ---- triggerAction --------------------------------------------------------

test("triggerAction: runs the action once and never sends keys", T, async (t) => {
  const { d, calls, actions, asked } = setup(t);
  await assertOk(d.triggerAction("v_a", ["LeftAlt", "N"]));
  assert.deepStrictEqual(actions, ["v_a"]);
  assert.deepStrictEqual(asked, [["v_a", ["LeftAlt", "N"]]]);
  assert.deepStrictEqual(calls, []);
});

test("triggerAction: not-run and refused are not ok and send no keys", T, async (t) => {
  const { d, calls, on } = setup(t);
  for (const result of ["not-run", "refused"]) {
    on.runGameAction = () => ({ result, detail: "X" });
    await assertFails(d.triggerAction("v_a", ["N"]), "", result);
  }
  assert.deepStrictEqual(calls, []);
});

test("triggerAction: a rejected runGameAction is not ok, the next action runs", T, async (t) => {
  const { d, calls, on } = setup(t);
  const gate = blockFirst(on, "runGameAction");
  const a = d.triggerAction("v_a", ["N"]);
  const b = d.triggerAction("v_b", ["N"]);
  gate.reject(new Error("no connection"));
  await assertFails(a);
  await assertOk(b);
  assert.deepStrictEqual(calls, []);
});

test("triggerAction: outside the policy nothing runs", T, async (t) => {
  const { d, calls, actions, policy } = setup(t);
  policy.trigger = (action) => action === "v_b";
  await assertFails(d.triggerAction("v_a", ["N"]), "not in config.json");
  assert.deepStrictEqual(actions, []);
  assert.deepStrictEqual(calls, []);
});

test("triggerAction: the policy is asked when the job runs, not when it is queued", T, async (t) => {
  const { d, actions, on, policy } = setup(t);
  const gate = blockFirst(on, "runGameAction");
  const a = d.triggerAction("v_a", ["N"]);
  const b = d.triggerAction("v_b", ["N"]);
  await flush();
  policy.trigger = () => false;
  gate.resolve(DONE);
  await assertOk(a);
  await assertFails(b, "not in config.json");
  assert.deepStrictEqual(actions, ["v_a"]);
});

test("triggerAction: actions run one after the other", T, async (t) => {
  const { d, actions, on } = setup(t);
  const gate = blockFirst(on, "runGameAction");
  const jobs = [d.triggerAction("v_a", ["N"]), d.triggerAction("v_b", ["N"])];
  await flush();
  assert.deepStrictEqual(actions, ["v_a"]);
  gate.resolve(DONE);
  for (const job of jobs) await assertOk(job);
  assert.deepStrictEqual(actions, ["v_a", "v_b"]);
});

test("triggerAction: a hanging action does not block the keys, nor the other way round", T, async (t) => {
  const { d, calls, actions, on } = setup(t);
  const action = blockFirst(on, "runGameAction");
  await assertOk(d.holdKeys(["B"]));
  const a = d.triggerAction("v_a", ["N"]);
  await flush();
  await assertOk(d.sendHotkey(["C"]));
  await assertOk(d.releaseKeys());
  assert.deepStrictEqual(calls, [["pressCombo", "B"], ["sendCombo", "C"], ["releaseCombo", "B"]]);
  action.resolve(DONE);
  await assertOk(a);
  const key = blockFirst(on, "sendCombo");
  const job = d.sendHotkey(["D"]);
  await flush();
  await assertOk(d.triggerAction("v_b", ["N"]));
  assert.deepStrictEqual(actions, ["v_a", "v_b"]);
  key.resolve();
  await assertOk(job);
});

test("triggerAction: a job older than MAX_ACTION_WAIT_MS does not run any more", T, async (t) => {
  const { d, actions, on, tick } = setup(t);
  const gate = blockFirst(on, "runGameAction");
  d.triggerAction("v_a", ["N"]);
  const late = d.triggerAction("v_b", ["N"]);
  await flush(); // v_a is running before the clock moves
  await tick(ACTION_WAIT + 1);
  gate.resolve(DONE);
  await assertFails(late, "Game does not answer");
  assert.deepStrictEqual(actions, ["v_a"]);
  await assertOk(d.triggerAction("v_c", ["N"]), "a fresh job runs again");
});

test("triggerAction: a job of exactly MAX_ACTION_WAIT_MS still runs", T, async (t) => {
  const { d, actions, on, tick } = setup(t);
  const gate = blockFirst(on, "runGameAction");
  d.triggerAction("v_a", ["N"]);
  const job = d.triggerAction("v_b", ["N"]);
  await flush(); // v_a is running before the clock moves
  await tick(ACTION_WAIT);
  gate.resolve(DONE);
  await assertOk(job);
  assert.deepStrictEqual(actions, ["v_a", "v_b"]);
});

test("triggerAction: too many waiting actions are rejected", T, async (t) => {
  const { d, on } = setup(t);
  const gate = blockFirst(on, "runGameAction");
  const jobs = Array.from({ length: JOBS + 2 }, () => d.triggerAction("v_a", ["N"]));
  await flush();
  gate.resolve(DONE);
  // number 33 stays open: the spec does not say whether the running action counts
  await assertFails(jobs[JOBS + 1], "Too many actions waiting");
  for (const job of jobs.slice(0, JOBS)) await assertOk(job);
});
