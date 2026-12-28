// Unit tests: node --test test/triggerAction.test.js
// Widgets trigger game actions over the SC 5.0 telemetry (TriggerGameAction),
// without a key fallback (docs/adr/0022): combo policy, config validation, gRPC client.
// Client tests run against a real local gRPC server, see telemetryAuth.test.js.
const { after, test } = require("node:test");
const assert = require("assert");
const fs = require("fs");
const net = require("net");
const path = require("path");
const grpc = require("@grpc/grpc-js");
const protobuf = require("protobufjs");
const descriptor = require("protobufjs/ext/descriptor");
const { allowedCombos } = require("../comboPolicy");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES: Key } = require("../scancodeSender");
const { createTelemetryClient, STREAM_METHOD } = require("../telemetry");

// ---- combo policy: isTriggerAllowed(action, keys) -------------------------

const inPanel = (widgets) => ({ pages: [{ panels: [{ widgets }] }] });
const POLICY_CONFIG = {
  pages: [
    {
      panels: [
        {
          widgets: [
            { id: "a", type: "button", keys: ["LeftAlt", "F5"], trigger: "v_alpha", action: "v_listen" },
            { id: "b", type: "button", keys: ["N"], trigger: "v_bravo", hold: { keys: ["LeftShift", "N"] } },
          ],
        },
        { widgets: [{ id: "t", type: "toggle", keys: ["U"], trigger: { on: "v_up", off: "v_down" } }] },
      ],
    },
    {
      panels: [
        {
          widgets: [
            { id: "n2", type: "button", keys: ["N"], trigger: "v_november" }, // same keys as b
            { id: "k", type: "button", keys: ["K"], action: "v_kilo" }, // no trigger
            { id: "lamp", type: "toggle", telemetry: "vehicle.state.power.sensors" },
          ],
        },
      ],
    },
  ],
};
const policy = () => allowedCombos(POLICY_CONFIG);

test("isTriggerAllowed: action and keys of the same widget, on every page", () => {
  const p = policy();
  assert.strictEqual(p.isTriggerAllowed("v_alpha", ["LeftAlt", "F5"]), true);
  assert.strictEqual(p.isTriggerAllowed("v_bravo", ["N"]), true);
  assert.strictEqual(p.isTriggerAllowed("v_november", ["N"]), true, "second widget with the same keys");
});

test("isTriggerAllowed: on and off of a toggle", () => {
  const p = policy();
  assert.strictEqual(p.isTriggerAllowed("v_up", ["U"]), true);
  assert.strictEqual(p.isTriggerAllowed("v_down", ["U"]), true);
  for (const name of ["on", "off"]) assert.strictEqual(p.isTriggerAllowed(name, ["U"]), false, name);
});

test("isTriggerAllowed: action of one widget with the keys of another is rejected", () => {
  const p = policy();
  for (const [action, keys] of [
    ["v_alpha", ["N"]], ["v_bravo", ["LeftAlt", "F5"]], ["v_up", ["N"]], ["v_bravo", ["U"]], ["v_alpha", ["K"]],
  ]) assert.strictEqual(p.isTriggerAllowed(action, keys), false, `${action} ${keys}`);
});

test("isTriggerAllowed: other order, subset, superset or joined keys are rejected", () => {
  const p = policy();
  for (const keys of [["F5", "LeftAlt"], ["F5"], ["LeftAlt"], ["LeftAlt", "F5", "N"], ["LeftAlt,F5"], ["LeftAlt+F5"]])
    assert.strictEqual(p.isTriggerAllowed("v_alpha", keys), false, JSON.stringify(keys));
});

test("isTriggerAllowed: hold.keys do not count, isAllowed still accepts them", () => {
  const p = policy();
  assert.strictEqual(p.isTriggerAllowed("v_bravo", ["LeftShift", "N"]), false);
  assert.strictEqual(p.isAllowed(["LeftShift", "N"]), true);
});

test("isTriggerAllowed: the field action does not count, isAllowed ignores triggers", () => {
  const p = policy();
  assert.strictEqual(p.isTriggerAllowed("v_kilo", ["K"]), false);
  assert.strictEqual(p.isTriggerAllowed("v_listen", ["LeftAlt", "F5"]), false);
  assert.strictEqual(p.isAllowed(["K"]), true);
  assert.strictEqual(p.isAllowed(["v_alpha"]), false);
});

test("isTriggerAllowed: junk arguments are false, never an exception", () => {
  const p = policy();
  const junk = [undefined, null, 5, true, {}, [], "", "constructor", "__proto__", "toString", ["v_bravo"]];
  for (const action of junk) assert.strictEqual(p.isTriggerAllowed(action, ["N"]), false, `action ${JSON.stringify(action)}`);
  for (const keys of [...junk, "N", { 0: "N", length: 1 }, [5], [null], [["N"]], ["N", undefined], ["constructor"], ["__proto__"]])
    assert.strictEqual(p.isTriggerAllowed("v_bravo", keys), false, `keys ${JSON.stringify(keys)}`);
  assert.strictEqual(p.isTriggerAllowed(), false);
});

test("isTriggerAllowed: malformed widgets allow nothing", () => {
  const p = allowedCombos(inPanel([
    { keys: [], trigger: "v_x" }, { keys: "N", trigger: "v_x" }, { keys: [5], trigger: "v_x" }, { trigger: "v_x" },
    { keys: ["N"], trigger: null }, { keys: ["N"], trigger: 5 }, { keys: ["N"], trigger: "" },
    { keys: ["N"], trigger: {} }, { keys: ["N"], trigger: { on: 5, off: null } },
  ]));
  for (const action of ["v_x", "", 5, null, undefined, "undefined", "null", "5"])
    for (const keys of [["N"], [], "N", [5], undefined])
      assert.strictEqual(p.isTriggerAllowed(action, keys), false, JSON.stringify([action, keys]));
});

test("isTriggerAllowed: without a config or pages nothing is allowed", () => {
  for (const config of [null, undefined, {}, { pages: null }, { pages: [] }])
    assert.strictEqual(allowedCombos(config).isTriggerAllowed("v_bravo", ["N"]), false, JSON.stringify(config));
});

// ---- config validation ----------------------------------------------------

const widget = (over = {}) => ({ type: "button", id: "w1", label: "W", keys: ["N"], ...over });
const toggle = (over = {}) => widget({ type: "toggle", ...over });
const cycle = (over = {}) => widget({ type: "cycle", states: ["A", "B"], ...over });
const errorsOf = (w) =>
  validateConfig({ pages: [{ id: "p", title: "P", panels: [{ id: "pl", title: "PL", widgets: [w] }] }] }, Key).errors;
const ONOFF = { on: "v_gear_down", off: "v_gear_up" };

// exactly one error, and it names "trigger"
function assertOneTriggerError(w, what) {
  const errors = errorsOf(w);
  assert.strictEqual(errors.length, 1, `${what}: ${JSON.stringify(errors)}`);
  assert.ok(errors[0].includes('"trigger"'), `${what}: ${errors[0]}`);
}

test("trigger: an action name is valid on button, toggle and cycle, a bad one is not", () => {
  for (const make of [widget, toggle, cycle]) {
    const { type } = make();
    assert.deepStrictEqual(errorsOf(make({ trigger: "v_power_toggle" })), [], type);
    assertOneTriggerError(make({ trigger: "v power" }), type);
  }
});

test("trigger: { on, off } is valid on a toggle, an error on button and cycle", () => {
  assert.deepStrictEqual(errorsOf(toggle({ trigger: ONOFF })), []);
  assertOneTriggerError(widget({ trigger: ONOFF }), "button");
  assertOneTriggerError(cycle({ trigger: ONOFF }), "cycle");
});

test("trigger: on or off missing is an error", () => {
  assertOneTriggerError(toggle({ trigger: { on: "v_gear_down" } }), "off missing");
  assertOneTriggerError(toggle({ trigger: { off: "v_gear_up" } }), "on missing");
  assert.ok(errorsOf(toggle({ trigger: {} })).some((e) => e.includes('"trigger"')), "both missing");
});

test("trigger: on or off that is no action name is an error", () => {
  for (const bad of ["", " ", "v power", 3, null, true, ["v_x"], {}]) {
    assertOneTriggerError(toggle({ trigger: { ...ONOFF, on: bad } }), `on ${JSON.stringify(bad)}`);
    assertOneTriggerError(toggle({ trigger: { ...ONOFF, off: bad } }), `off ${JSON.stringify(bad)}`);
  }
});

test("trigger: empty, spaces, number, boolean, array and null are errors", () => {
  for (const make of [widget, toggle, cycle])
    for (const bad of ["", " ", "v power", " v_power", "v_power ", 3, true, [], ["v_power"], null])
      assertOneTriggerError(make({ trigger: bad }), `${make().type} ${JSON.stringify(bad)}`);
});

test("trigger: the same names are valid as for the field action", () => {
  for (const name of ["v_power_toggle", "V_Power2", "2nd", "v-power", "v.power", "v:power", "v/power", "v_p\u00f6wer", "v_power\n"]) {
    const actionOk = errorsOf(widget({ action: name })).length === 0;
    const triggerErrors = errorsOf(widget({ trigger: name }));
    assert.strictEqual(triggerErrors.length === 0, actionOk, `${JSON.stringify(name)}: ${JSON.stringify(triggerErrors)}`);
  }
});

test("trigger: a widget without keys (indicator) is an error", () => {
  const indicator = { type: "toggle", id: "radar", label: "RADAR", telemetry: "vehicle.state.power.sensors" };
  assert.deepStrictEqual(errorsOf(indicator), [], "valid without trigger");
  assertOneTriggerError({ ...indicator, trigger: "v_power_toggle" }, "string");
  assertOneTriggerError({ ...indicator, trigger: ONOFF }, "on/off");
});

test("trigger: not supported on boost", () => {
  const boost = widget({ type: "boost" });
  assert.deepStrictEqual(errorsOf(boost), [], "valid without trigger");
  assertOneTriggerError({ ...boost, trigger: "v_afterburner" }, "string");
  assert.ok(errorsOf({ ...boost, trigger: ONOFF }).some((e) => e.includes('"trigger"')), "on/off");
});

// ---- telemetry client: triggerAction(name) --------------------------------

const PKG = "sc.game.telemetry.v1.";
const TRIGGER_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/TriggerGameAction";
const SECRET = "Zebra-Quartz 4711!";
const SERVER_TEXT = `server text, token ${SECRET}`;
const FIX = path.join(__dirname, "fixtures", "telemetry");
const loadRoot = (file) =>
  protobuf.Root.fromDescriptor(
    descriptor.FileDescriptorSet.decode(fs.readFileSync(path.join(FIX, file)))
  ).resolveAll();
const root4 = loadRoot("schema-4.10.201.48085.desc");
const root5 = loadRoot("schema-5.0.205.33738.desc");

const encode = (type, obj) => {
  const M = root5.lookupType(PKG + type);
  return Buffer.from(M.encode(M.fromObject(obj)).finish());
};
const FRAME = encode("TelemetryStreamResponse", { vehicle: { state: { class_name: "RSI_Aurora_Mk2" } } });
const STATUS = root5.lookupEnum(PKG + "TriggerGameActionStatus").values;
const replyOf = (name) => {
  const status = STATUS[`TRIGGER_GAME_ACTION_STATUS_${name}`];
  assert.strictEqual(typeof status, "number", `${name} is in the 5.0 schema`);
  return encode("TriggerGameActionResponse", { status, message: SERVER_TEXT });
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond, ms, what) => {
  const until = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > until) throw new Error(`timeout waiting for ${what}`);
    await sleep(10);
  }
};

// Runs even when a test fails half-way, so nothing keeps the process alive.
const open = [];
after(() => open.forEach((close) => close()));

// `calls` collects every TriggerGameAction request, `streams` every stream
async function startServer({ onTrigger = (call, cb) => cb(null, replyOf("OK")), onStream } = {}) {
  const calls = [];
  const streams = [];
  const server = new grpc.Server();
  open.push(() => server.forceShutdown());
  server.register(STREAM_METHOD, (call) => {
    streams.push(call);
    if (onStream) onStream(call);
    else call.write(FRAME); // one frame = live, then the stream stays open
  }, (b) => b, (b) => b, "serverStream");
  server.register(TRIGGER_METHOD, (call, cb) => {
    calls.push(call);
    onTrigger(call, cb);
  }, (b) => b, (b) => b, "unary");
  const port = await new Promise((resolve, reject) =>
    server.bindAsync("127.0.0.1:0", grpc.ServerCredentials.createInsecure(), (err, p) => (err ? reject(err) : resolve(p)))
  );
  return { calls, streams, port };
}

function startClient(port, options = {}) {
  const statuses = [];
  const client = createTelemetryClient({
    address: `127.0.0.1:${port}`,
    passphrase: SECRET,
    loadSchema: async () => root5,
    onStatus: (status) => statuses.push(status),
    onChange: () => {},
    staleMs: 60000,
    retryMinMs: 60000, // no reconnect during a test
    retryMaxMs: 60000,
    ...options,
  });
  open.push(() => client.stop());
  return { client, reached: (s) => waitFor(() => statuses[statuses.length - 1] === s, 3000, `status ${s}`) };
}

async function liveClient(serverOptions, clientOptions) {
  const server = await startServer(serverOptions);
  const c = startClient(server.port, clientOptions);
  await c.reached("live");
  return { ...server, ...c };
}

// result as expected, detail short and without server text or passphrase
function assertOutcome(outcome, result, statusName) {
  assert.deepStrictEqual(Object.keys(outcome).sort(), ["detail", "result"]);
  const { detail } = outcome;
  assert.strictEqual(outcome.result, result, `detail: ${detail}`);
  assert.strictEqual(typeof detail, "string");
  assert.ok(detail.length > 0 && detail.length <= 80, `short detail: ${detail}`);
  for (const text of [SECRET, "server text"]) assert.ok(!detail.includes(text), "server text or passphrase in the detail");
  if (statusName) assert.ok(detail.includes(statusName), `${statusName} in the detail: ${detail}`);
}

async function timed(promise) {
  const start = Date.now();
  const outcome = await promise;
  return { outcome, ms: Date.now() - start };
}

const T = { timeout: 15000 };

test("triggerAction: sends action_name without hold_ms, same Bearer line as the stream", T, async () => {
  const { client, calls, streams } = await liveClient();
  assertOutcome(await client.triggerAction("v_power_toggle"), "done", "OK");
  assert.strictEqual(calls.length, 1);
  const R = root5.lookupType(PKG + "TriggerGameActionRequest");
  assert.deepStrictEqual(R.toObject(R.decode(calls[0].request)), { action_name: "v_power_toggle" });
  assert.deepStrictEqual(calls[0].metadata.get("authorization"), [`Bearer ${SECRET}`]);
  assert.deepStrictEqual(streams[0].metadata.get("authorization"), [`Bearer ${SECRET}`]);
});

test("triggerAction: no authorization header without a passphrase", T, async () => {
  const { client, calls } = await liveClient({}, { passphrase: undefined });
  assertOutcome(await client.triggerAction("v_power_toggle"), "done", "OK");
  assert.deepStrictEqual(calls[0].metadata.get("authorization"), []);
});

test("triggerAction: status waiting counts as connected", T, async () => {
  const { client, calls, reached } = await liveClient({}, { staleMs: 100 });
  await reached("waiting");
  assertOutcome(await client.triggerAction("v_power_toggle"), "done", "OK");
  assert.strictEqual(calls.length, 1);
});

test("triggerAction: two calls are two requests with their own answers", T, async () => {
  const R = root5.lookupType(PKG + "TriggerGameActionRequest");
  const { client, calls } = await liveClient({
    onTrigger: (call, cb) => cb(null, replyOf(R.decode(call.request).action_name === "v_a" ? "OK" : "MAP_INACTIVE")),
  });
  const [a, b] = await Promise.all([client.triggerAction("v_a"), client.triggerAction("v_b")]);
  assertOutcome(a, "done", "OK");
  assertOutcome(b, "refused", "MAP_INACTIVE");
  assert.strictEqual(calls.length, 2);
});

// answers of the game
for (const [name, result] of [
  ["UNKNOWN_ACTION", "not-run"],
  ["FILTERED", "not-run"],
  ["MAP_INACTIVE", "refused"],
  ["RATE_LIMITED", "refused"],
  ["FAILED", "refused"],
  ["HOLD_NOT_ALLOWED", "refused"],
  ["UNSPECIFIED", "refused"],
]) {
  test(`triggerAction: answer ${name} -> ${result}, one request`, T, async () => {
    const { client, calls } = await liveClient({ onTrigger: (call, cb) => cb(null, replyOf(name)) });
    assertOutcome(await client.triggerAction("v_power_toggle"), result, name);
    await sleep(100); // a repeated request would arrive now
    assert.strictEqual(calls.length, 1);
  });
}

// gRPC errors
for (const [name, result] of [
  ["UNAUTHENTICATED", "not-run"],
  ["PERMISSION_DENIED", "not-run"],
  ["UNIMPLEMENTED", "not-run"],
  ["UNAVAILABLE", "not-run"],
  ["FAILED_PRECONDITION", "not-run"],
  ["RESOURCE_EXHAUSTED", "not-run"],
  ["DEADLINE_EXCEEDED", "refused"],
  ["CANCELLED", "refused"],
  ["INTERNAL", "refused"],
  ["UNKNOWN", "refused"],
]) {
  test(`triggerAction: gRPC error ${name} -> ${result}, one request`, T, async () => {
    const { client, calls } = await liveClient({
      onTrigger: (call, cb) => cb({ code: grpc.status[name], details: SERVER_TEXT }),
    });
    assertOutcome(await client.triggerAction("v_power_toggle"), result, name);
    await sleep(100); // a repeated request would arrive now
    assert.strictEqual(calls.length, 1);
  });
}

test("triggerAction: a status number the schema does not know -> refused", T, async () => {
  const { client } = await liveClient({ onTrigger: (call, cb) => cb(null, Buffer.from([0x08, 99])) });
  assertOutcome(await client.triggerAction("v_power_toggle"), "refused");
});

test("triggerAction: unreadable answer -> refused", T, async () => {
  // field 2 claims 127 bytes, only the secret follows
  const broken = Buffer.concat([Buffer.from([0x08, 1, 0x12, 127]), Buffer.from(SECRET)]);
  const { client, calls } = await liveClient({ onTrigger: (call, cb) => cb(null, broken) });
  assertOutcome(await client.triggerAction("v_power_toggle"), "refused");
  assert.strictEqual(calls.length, 1);
});

test("triggerAction: no answer -> refused after actionTimeoutMs, one request", T, async () => {
  const { client, calls } = await liveClient({ onTrigger: () => {} }, { actionTimeoutMs: 300 });
  const { outcome, ms } = await timed(client.triggerAction("v_power_toggle"));
  assertOutcome(outcome, "refused", "DEADLINE_EXCEEDED");
  assert.ok(ms >= 250 && ms < 1300, `after ${ms} ms`);
  await sleep(100);
  assert.strictEqual(calls.length, 1);
});

test("triggerAction: actionTimeoutMs defaults to 1500", T, async () => {
  const { client } = await liveClient({ onTrigger: () => {} });
  const { outcome, ms } = await timed(client.triggerAction("v_power_toggle"));
  assertOutcome(outcome, "refused", "DEADLINE_EXCEEDED");
  assert.ok(ms >= 1400 && ms < 3000, `after ${ms} ms`);
});

test("triggerAction: schema without the RPC (4.10) -> not-run, nothing sent", T, async () => {
  const { client, calls } = await liveClient({}, { loadSchema: async () => root4 });
  assertOutcome(await client.triggerAction("v_power_toggle"), "not-run");
  assert.strictEqual(calls.length, 0);
});

// not connected: answered at once, although the timeout is far away
async function assertNotRunAtOnce(client, calls) {
  const { outcome, ms } = await timed(client.triggerAction("v_power_toggle"));
  assertOutcome(outcome, "not-run");
  assert.ok(ms < 500, `after ${ms} ms`);
  await sleep(100); // a late request would arrive now
  assert.strictEqual(calls.length, 0, "nothing sent");
}
const SLOW = { actionTimeoutMs: 5000 };

test("triggerAction: schema still loading -> not-run at once, nothing sent", T, async () => {
  const { port, calls } = await startServer();
  const { client } = startClient(port, { ...SLOW, loadSchema: () => new Promise(() => {}) });
  await assertNotRunAtOnce(client, calls);
});

test("triggerAction: schema-failed -> not-run at once, nothing sent", T, async () => {
  const { port, calls } = await startServer();
  const { client, reached } = startClient(port, {
    ...SLOW, schemaRetryMs: 60000, loadSchema: async () => { throw new Error("no exe"); },
  });
  await reached("schema-failed");
  await assertNotRunAtOnce(client, calls);
});

test("triggerAction: game not running (connecting) -> not-run at once", T, async () => {
  // a port nobody listens on
  const dead = await new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
  const { client, reached } = startClient(dead, SLOW);
  await reached("connecting");
  await assertNotRunAtOnce(client, []);
});

test("triggerAction: stream broken, server still there -> not-run at once, nothing sent", T, async () => {
  const { client, calls, streams, reached } = await liveClient({}, SLOW);
  streams[0].end();
  await reached("connecting");
  await assertNotRunAtOnce(client, calls);
});

test("triggerAction: status unauthorized -> not-run at once, nothing sent", T, async () => {
  const { port, calls } = await startServer({
    onStream: (call) => call.emit("error", { code: grpc.status.UNAUTHENTICATED, details: SERVER_TEXT }),
  });
  const { client, reached } = startClient(port, SLOW);
  await reached("unauthorized");
  await assertNotRunAtOnce(client, calls);
});

test("triggerAction: stopped client -> not-run at once, nothing sent", T, async () => {
  const { client, calls } = await liveClient({}, SLOW);
  client.stop();
  await assertNotRunAtOnce(client, calls);
});

test("triggerAction: stop() while the answer is pending -> refused, the request is already out", T, async () => {
  const { client, calls } = await liveClient({ onTrigger: () => {} }, { actionTimeoutMs: 1000 });
  const pending = client.triggerAction("v_power_toggle");
  await waitFor(() => calls.length === 1, 3000, "request");
  client.stop();
  assertOutcome(await pending, "refused");
});

test("triggerAction: never rejects for names that are no string", T, async () => {
  const { client } = await liveClient({ onTrigger: (call, cb) => cb(null, replyOf("UNKNOWN_ACTION")) });
  for (const name of [undefined, null, 5, {}, [], ""]) {
    const { result } = await client.triggerAction(name);
    assert.ok(["not-run", "refused"].includes(result), `${JSON.stringify(name)}: ${result}`);
  }
});

// ---- actionProblem({ result, detail }): text for the widget ---------------

const problemOf = (outcome) => require("../telemetry").actionProblem(outcome);

test("actionProblem: done is no problem", () => {
  assert.strictEqual(problemOf({ result: "done", detail: "OK" }), null);
});

test("actionProblem: not-run names the detail", () => {
  assert.strictEqual(problemOf({ result: "not-run", detail: "UNKNOWN_ACTION" }), "Action not run (UNKNOWN_ACTION)");
});

test("actionProblem: refused names the detail", () => {
  assert.strictEqual(problemOf({ result: "refused", detail: "MAP_INACTIVE" }), "Game refused the action (MAP_INACTIVE)");
});

test("actionProblem: unknown results count as refused, also the old keys", () => {
  for (const result of ["keys", "", "DONE", "toString", undefined, null, 5])
    assert.strictEqual(problemOf({ result, detail: "x" }), "Game refused the action (x)", String(result));
});
