// Mini test suite without a framework: node test/telemetry.test.js
// Frame differ against a real (sanitized) recording, and the reconnecting
// client against a real local gRPC server streaming that recording.
//
// Fixture: test/fixtures/telemetry/ - Aurora Mk2, 4.10.201.48085, cut from
// recordings/2026-11-29-13-45-14 (sit down, Flight Ready, POWER off/on,
// stand up), aUEC balance removed. Format as the recorder's frames.bin:
// float64 LE epoch ms, uint32 LE length, frame bytes.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const grpc = require("@grpc/grpc-js");
const protobuf = require("protobufjs");
const descriptor = require("protobufjs/ext/descriptor");
const {
  createFrameDiffer,
  createTelemetryClient,
  leafPathsOf,
  ABSENT_FRAMES,
  STREAM_METHOD,
} = require("../telemetry");

const FIX = path.join(__dirname, "fixtures", "telemetry");
const root = protobuf.Root.fromDescriptor(
  descriptor.FileDescriptorSet.decode(fs.readFileSync(path.join(FIX, "schema-4.10.201.48085.desc")))
).resolveAll();

function readFrames(file) {
  const buf = fs.readFileSync(file);
  const frames = [];
  for (let i = 0; i < buf.length; ) {
    const len = buf.readUInt32LE(i + 8);
    frames.push({ ts: buf.readDoubleLE(i), bytes: buf.subarray(i + 12, i + 12 + len) });
    i += 12 + len;
  }
  return frames;
}
const frames = readFrames(path.join(FIX, "aurora-flightready.bin"));

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const P = "vehicle.state.power.";

// history of one path: the values in the order they changed
function historyOf(differ, list, p) {
  const out = [];
  for (const f of list) {
    const { changes } = differ.apply(f.bytes);
    if (p in changes) out.push(changes[p]);
  }
  return out;
}

test("leaf paths: discrete fields only, no floats/repeated/force feedback/aUEC", () => {
  const blocks = leafPathsOf(root.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse"));
  const all = Object.assign({}, ...Object.values(blocks));
  assert.strictEqual(all[P + "weapons"], "bool");
  assert.strictEqual(all["vehicle.state.flight.state.gear"], "enum");
  assert.strictEqual(all["actor.state.seat_name"], "string");
  assert.ok(!("actor.state.uec_balance" in all));
  assert.ok(!Object.keys(all).some((p) => p.startsWith("force_feedback.")));
  assert.ok(!Object.keys(all).some((p) => p.includes("[")));
  assert.ok(!("vehicle.state.flight.instruments.hydrogen_fuel" in all), "float skipped");
  assert.ok(!("events" in blocks));
});

test("v2.23: boost reserve (rounded float) and countermeasures (keyed list) are forwarded", () => {
  const blocks = leafPathsOf(root.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse"));
  const all = Object.assign({}, ...Object.values(blocks));
  assert.strictEqual(all["vehicle.state.flight.instruments.boost.reserves"], "float");
  assert.strictEqual(all["weapons.countermeasures.decoy.amount"], "uint32");
  assert.strictEqual(all["weapons.countermeasures.noise.amount"], "uint32");
  assert.ok(!("weapons.countermeasures.unspecified.amount" in all));
  assert.ok(!("vehicle.state.flight.instruments.boost.output" in all), "other floats stay skipped");
  const differ = createFrameDiffer(root);
  assert.deepStrictEqual(historyOf(differ, frames, "weapons.countermeasures.decoy.amount").filter((v) => v), [48]);
  const differ2 = createFrameDiffer(root);
  const res = historyOf(differ2, frames, "vehicle.state.flight.instruments.boost.reserves");
  assert.strictEqual(res[0], 1);
  for (const v of res.filter((x) => x !== null)) assert.strictEqual(v, Math.round(v * 100) / 100);
});

test("fixture is sanitized (no aUEC balance)", () => {
  const R = root.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse");
  for (const f of frames) {
    const o = R.toObject(R.decode(f.bytes), { longs: String });
    assert.ok(!o.actor?.state?.uec_balance || o.actor.state.uec_balance === "0");
  }
});

test("differ: sitting down sends the whole vehicle block, defaults included", () => {
  const d = createFrameDiffer(root);
  let first = null;
  for (const f of frames) {
    const { changes } = d.apply(f.bytes);
    if ("vehicle.state.class_name" in changes) { first = changes; break; }
  }
  assert.ok(first, "vehicle block appears");
  assert.strictEqual(first["vehicle.state.class_name"], "RSI_Aurora_Mk2");
  assert.strictEqual(first[P + "powerplants"], true);
  assert.strictEqual(first[P + "weapons"], false, "absent in the frame = proto3 default");
  assert.strictEqual(first["vehicle.state.flight.state.gear"], "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED");
});

test("differ: Flight Ready, POWER off/on, stand up (real recording)", () => {
  assert.deepStrictEqual(historyOf(createFrameDiffer(root), frames, P + "weapons"), [false, true, false, true, null]);
  assert.deepStrictEqual(historyOf(createFrameDiffer(root), frames, P + "powerplants"), [true, false, true, null]);
  assert.deepStrictEqual(historyOf(createFrameDiffer(root), frames, P + "engines"), [false, true, false, true, null]);
});

test("differ: only changes are reported, events passed through", () => {
  const d = createFrameDiffer(root);
  let changeFrames = 0;
  const events = [];
  for (const f of frames) {
    const r = d.apply(f.bytes);
    if (Object.keys(r.changes).length) changeFrames++;
    events.push(...r.events);
  }
  assert.ok(changeFrames < frames.length / 2, `${changeFrames} of ${frames.length} frames with changes`);
  assert.deepStrictEqual(events, ["GAME_EVENT_TYPE_ACTOR_ENTER_SEAT", "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT"]);
});

test("differ: a block counts as gone only after ABSENT_FRAMES frames", () => {
  const R = root.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse");
  const seated = Buffer.from(R.encode(R.fromObject({ vehicle: { state: { power: { weapons: true } } } })).finish());
  const empty = Buffer.alloc(0);
  const d = createFrameDiffer(root);
  assert.strictEqual(d.apply(seated).changes[P + "weapons"], true);
  for (let i = 1; i < ABSENT_FRAMES; i++) assert.ok(!(P + "weapons" in d.apply(empty).changes));
  assert.strictEqual(d.apply(empty).changes[P + "weapons"], null);
  assert.ok(!(P + "weapons" in d.values()));
});

test("differ: unknownAll forgets everything and reports it", () => {
  const d = createFrameDiffer(root);
  for (const f of frames.slice(0, 200)) d.apply(f.bytes);
  const changes = d.unknownAll();
  assert.strictEqual(changes[P + "powerplants"], null);
  assert.deepStrictEqual(d.values(), {});
  // the next frame brings everything back
  assert.ok(P + "powerplants" in d.apply(frames[200].bytes).changes);
});

test("inputCoveredByTelemetry: hook may pause only if all input toggles are bound", () => {
  const { inputCoveredByTelemetry } = require("../telemetry");
  const cfg = (widgets, effects) => ({ pages: [{ panels: [{ widgets }] }], effects });
  const wpn = { type: "toggle", id: "wpn", action: "v_power_toggle_weapons", telemetry: P + "weapons" };
  const all = { type: "toggle", id: "all", action: "v_power_toggle", telemetry: P + "powerplants" };
  const doors = { type: "toggle", id: "doors" }; // no action: input never touches it
  assert.strictEqual(inputCoveredByTelemetry(cfg([wpn, all, doors])), true);
  assert.strictEqual(inputCoveredByTelemetry(cfg([wpn, { ...all, telemetry: undefined }])), false);
  assert.strictEqual(inputCoveredByTelemetry(cfg([wpn, doors], { v_flightready: { doors: true } })), false, "effects target");
  assert.strictEqual(inputCoveredByTelemetry(cfg([wpn], { v_flightready: { once: true, wpn: true } })), true);
  assert.strictEqual(inputCoveredByTelemetry(cfg([doors])), true, "nothing to track");
  const real = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf8"));
  // the HUD cycle tracks F4 (v_view_cycle_fwd) - no telemetry field, so
  // the hook has to keep running for it
  assert.strictEqual(inputCoveredByTelemetry(real), true, "bundled config (v2.23, HUD removed): hook pauses again");
  const view = { type: "cycle", id: "hud", keys: ["F4"], action: "v_view_cycle_fwd", states: ["1ST", "3RD"] };
  assert.strictEqual(inputCoveredByTelemetry(cfg([wpn, view])), false);
  assert.strictEqual(inputCoveredByTelemetry(cfg([wpn, { ...view, action: undefined }])), true, "cycle without action");
});

// ---- client against a real gRPC server -----------------------------------

function startServer(port, onCall) {
  return new Promise((resolve, reject) => {
    const server = new grpc.Server();
    server.register(STREAM_METHOD, onCall, (b) => b, (b) => b, "serverStream");
    server.bindAsync(`127.0.0.1:${port}`, grpc.ServerCredentials.createInsecure(), (err, bound) =>
      err ? reject(err) : resolve({ server, port: bound })
    );
  });
}

const waitFor = async (cond, ms = 3000, what = "condition") => {
  const until = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > until) throw new Error(`timeout waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
};

function recorder() {
  const statuses = [];
  const values = {};
  return {
    statuses,
    values,
    onStatus: (s) => statuses.push(s),
    onChange: ({ changes }) => {
      for (const [p, v] of Object.entries(changes)) {
        if (v === null) delete values[p];
        else values[p] = v;
      }
    },
  };
}

// streams the fixture up to `upto` frames, then keeps the stream open
const streamFixture = (upto) => (call) => {
  let i = 0;
  const timer = setInterval(() => {
    if (i >= upto || call.cancelled) return clearInterval(timer);
    call.write(frames[i++].bytes);
  }, 1);
  call.on("cancelled", () => clearInterval(timer));
};

test("client: live values, then unknown when the game goes away, reconnect", async () => {
  let { server, port } = await startServer(0, streamFixture(300));
  const rec = recorder();
  const client = createTelemetryClient({
    address: `127.0.0.1:${port}`,
    loadSchema: async () => root,
    onStatus: rec.onStatus,
    onChange: rec.onChange,
    retryMinMs: 50,
    retryMaxMs: 100,
    staleMs: 5000,
  });
  try {
    await waitFor(() => rec.values[P + "powerplants"] === true, 3000, "live powerplants");
    assert.ok(rec.statuses.includes("live"));
    assert.strictEqual(rec.values["vehicle.state.class_name"], "RSI_Aurora_Mk2");

    // game closed: stream breaks -> everything unknown, reconnecting
    server.forceShutdown();
    await waitFor(() => !(P + "powerplants" in rec.values), 3000, "values dropped");
    await waitFor(() => rec.statuses[rec.statuses.length - 1] === "connecting", 3000, "connecting");

    // game back (same port): live again
    ({ server } = await startServer(port, streamFixture(300)));
    await waitFor(() => rec.values[P + "powerplants"] === true, 5000, "live again");
  } finally {
    client.stop();
    server.forceShutdown();
  }
  assert.strictEqual(rec.statuses[rec.statuses.length - 1], "stopped");
});

test("client: no frames for staleMs = unknown + waiting, stream stays open", async () => {
  const { server, port } = await startServer(0, streamFixture(250));
  const rec = recorder();
  const client = createTelemetryClient({
    address: `127.0.0.1:${port}`,
    loadSchema: async () => root,
    onStatus: rec.onStatus,
    onChange: rec.onChange,
    staleMs: 150,
  });
  try {
    await waitFor(() => rec.values[P + "powerplants"] === true, 3000, "live");
    await waitFor(() => rec.statuses[rec.statuses.length - 1] === "waiting", 3000, "waiting");
    assert.ok(!(P + "powerplants" in rec.values));
  } finally {
    client.stop();
    server.forceShutdown();
  }
});

test("client: schema not readable -> schema-failed, nothing else", async () => {
  const rec = recorder();
  const client = createTelemetryClient({
    address: "127.0.0.1:1",
    loadSchema: async () => { throw new Error("no exe"); },
    onStatus: rec.onStatus,
    onChange: rec.onChange,
    schemaRetryMs: 60000,
  });
  await waitFor(() => rec.statuses.includes("schema-failed"), 1000, "schema-failed");
  client.stop();
  assert.deepStrictEqual(rec.statuses, ["schema", "schema-failed", "stopped"]);
});

(async () => {
  for (const [name, fn] of tests) {
    try {
      await fn();
      passed++;
      console.log("  ✓", name);
    } catch (e) {
      console.error("  ✗", name, "\n   ", e.message);
      process.exitCode = 1;
    }
  }
  console.log(`\n${passed}/${tests.length} passed`);
})();
