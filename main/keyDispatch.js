// Key presses and game actions of the deck page: checks, queues, held keys
// (BOOST) and the emergency release. Free of Electron, the sender comes in as
// a parameter (test/keyDispatch.test.js).
"use strict";

const { canSendViaScancodes, MAX_HOLD_MS } = require("../scancodeSender");
const { actionProblem } = require("../telemetry");

const MAX_QUEUED_JOBS = 32;
const MAX_ACTION_WAIT_MS = 2000; // a tap older than that is dropped
const MAX_HELD_MS = 15000;
const RELEASE_RETRY_MS = 500;

/**
 * @param {object} o
 * @param {object|null} o.sender       createScancodeSender(), null if not available
 * @param {string|null} o.senderError  why there is no sender
 * @param {() => { isAllowed, isTriggerAllowed }} o.getPolicy  what the loaded config allows
 * @param {(action: string) => Promise<{ result, detail }>} o.runGameAction
 */
function createKeyDispatch({ sender, senderError, getPolicy, runGameAction }) {
  // Hotkey queue: strictly serialize key dispatch so press/release of two
  // simultaneous taps cannot interleave (otherwise Ctrl+T plus Alt+C could
  // briefly register as Ctrl+Alt+T).
  let hotkeyQueue = Promise.resolve();
  let queuedJobs = 0;

  // Only combinations of the loaded config: a compromised page must not be able
  // to type freely (Win+R ...)
  function assertConfigured(keys) {
    if (!getPolicy().isAllowed(keys)) throw new Error("Combination is not in config.json");
  }

  async function doSendKeys(keys, holdMs) {
    if (!sender) {
      throw new Error(senderError || "Key dispatch not available");
    }
    if (!canSendViaScancodes(keys)) {
      // Validation catches this for config-defined keys; this guards the
      // raw IPC input (a compromised renderer could send arbitrary strings).
      throw new Error(`Unknown key(s): ${keys.join(", ")}`);
    }
    assertConfigured(keys);
    await sender.sendCombo(keys, { holdMs });
  }

  // holdMs (optional): chord held that long instead of the default ~30 ms -
  // for game actions that trigger on HOLD (power MAX/MIN)
  function sendHotkey(keys, holdMs) {
    // Validate IPC input before it reaches the queue
    if (
      !Array.isArray(keys) ||
      keys.length === 0 ||
      keys.length > 8 ||
      !keys.every((k) => typeof k === "string" && k.length <= 32)
    ) {
      return { ok: false, error: "Invalid key list" };
    }
    if (
      holdMs !== undefined &&
      !(Number.isInteger(holdMs) && holdMs >= 0 && holdMs <= MAX_HOLD_MS)
    ) {
      return { ok: false, error: "Invalid hold duration" };
    }

    return enqueueKeys(() => doSendKeys(keys, holdMs));
  }

  // Widgets with "trigger": the game runs the action itself (telemetry 5.0+).
  // It never sends keys instead (docs/adr/0022): "keys" only names the widget's
  // pair of action and combo for the policy.
  // Own queue: releasing BOOST must never wait for an answer of the game.
  let actionQueue = Promise.resolve();
  let queuedActions = 0;

  async function runAction(action, keys, epoch, queuedAt) {
    if (epoch !== keyEpoch) throw new Error("Page was reloaded");
    if (Date.now() - queuedAt > MAX_ACTION_WAIT_MS) throw new Error("Game does not answer");
    // checked when it runs: the config may have changed while it waited
    if (!getPolicy().isTriggerAllowed(action, keys)) throw new Error("Action is not in config.json");
    const answer = await runGameAction(action);
    const problem = actionProblem(answer);
    if (problem) throw new Error(problem);
  }

  async function triggerAction(action, keys) {
    if (queuedActions >= MAX_QUEUED_JOBS) return { ok: false, error: "Too many actions waiting" };
    const epoch = keyEpoch;
    const queuedAt = Date.now();
    queuedActions += 1;
    const job = actionQueue.then(() => runAction(action, keys, epoch, queuedAt));
    actionQueue = job.then(() => {}, () => {}).then(() => { queuedActions -= 1; });
    try {
      await job;
      return { ok: true };
    } catch (err) {
      console.error("Game action not run:", err.message);
      return { ok: false, error: String(err) };
    }
  }

  // Runs a key job after all earlier ones; resolves to { ok, error? }
  // A job queued before a reload or quit is dropped (keyEpoch).
  let keyEpoch = 0;
  function enqueueKeys(fn, { always = false } = {}) {
    const epoch = keyEpoch;
    if (!always && queuedJobs >= MAX_QUEUED_JOBS) {
      return Promise.resolve({ ok: false, error: "Too many key presses waiting" });
    }
    queuedJobs += 1;
    const job = hotkeyQueue.then(async () => {
      try {
        if (epoch !== keyEpoch) throw new Error("Page was reloaded");
        await fn();
        return { ok: true };
      } catch (err) {
        console.error("Failed to send hotkey:", err);
        return { ok: false, error: String(err) };
      }
    });
    // Keep the queue going regardless of job outcome (errors are in the result)
    hotkeyQueue = job.then(() => { queuedJobs -= 1; });
    return job;
  }

  // ---- Held keys (v2.23, BOOST): down while the finger is on the widget ----
  // One combo at a time. A watchdog releases it after MAX_HELD_MS, and it is
  // released on reload/quit - a renderer must never park a key forever. Both
  // release directly instead of waiting in the queue.
  let held = null; // { keys, timer }
  let retryTimer = null;

  async function releaseHeld() {
    if (!held) return;
    const { keys, timer } = held;
    held = null;
    clearTimeout(timer);
    try {
      await sender.releaseCombo(keys);
    } catch (err) {
      releaseHeldNow(); // keeps trying
      throw err;
    }
  }

  function holdKeys(keys) {
    if (
      !Array.isArray(keys) ||
      keys.length === 0 ||
      keys.length > 4 ||
      !keys.every((k) => typeof k === "string" && k.length <= 32)
    ) {
      return { ok: false, error: "Invalid key list" };
    }
    if (queuedJobs < MAX_QUEUED_JOBS) pendingRelease = null; // a refused press needs no release
    return enqueueKeys(async () => {
      if (!sender) throw new Error(senderError || "Key dispatch not available");
      if (!canSendViaScancodes(keys)) throw new Error(`Unknown key(s): ${keys.join(", ")}`);
      assertConfigured(keys);
      await releaseHeld();
      const epoch = keyEpoch;
      await sender.pressCombo(keys);
      if (epoch !== keyEpoch) return; // reload meanwhile: already released
      held = {
        keys,
        timer: setTimeout(releaseHeldNow, MAX_HELD_MS),
      };
    });
  }

  // Never refused, however full the queue is. One waiting release is enough -
  // unless a new press was queued behind it (holdKeys), that one needs its own.
  let pendingRelease = null;
  function releaseKeys() {
    if (pendingRelease) return pendingRelease;
    const done = () => { if (pendingRelease === job) pendingRelease = null; };
    const job = enqueueKeys(() => {
      done();
      return releaseHeld();
    }, { always: true }).finally(done);
    pendingRelease = job;
    return job;
  }

  // Watchdog, reload and teardown: synchronous, also ends a combo in progress.
  // Windows may refuse a release (elevated window in front): retry until it works.
  function releaseHeldNow() {
    if (held) clearTimeout(held.timer);
    held = null;
    clearTimeout(retryTimer);
    if (sender && !sender.releaseAll()) {
      retryTimer = setTimeout(releaseHeldNow, RELEASE_RETRY_MS);
    }
  }

  // Page gone or app quitting: jobs still waiting must not press anything
  function dropKeys() {
    keyEpoch += 1;
    releaseHeldNow();
  }

  return { sendHotkey, triggerAction, holdKeys, releaseKeys, dropKeys };
}

module.exports = { createKeyDispatch, MAX_QUEUED_JOBS, MAX_ACTION_WAIT_MS, MAX_HELD_MS, RELEASE_RETRY_MS };
