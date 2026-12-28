// Unit tests: node --test test/telemetryAuth.test.js
// SC 5.0 telemetry: loopback only, passphrase (Bearer), UNAUTHENTICATED,
// proxy variables, ListTriggerableActions and the personal fields that must
// neither be forwarded nor recorded. Client tests run against a real local
// gRPC server. Fixtures: see telemetry.test.js; schema-5.0.205.33738.desc is
// the FileDescriptorSet of 5.0. All personal values below are made up.
const { after, test } = require("node:test");
const assert = require("assert");
const fs = require("fs");
const net = require("net");
const path = require("path");
const grpc = require("@grpc/grpc-js");
const protobuf = require("protobufjs");
const descriptor = require("protobufjs/ext/descriptor");
const {
  createFrameSanitizer,
  createTelemetryClient,
  isLoopbackAddress,
  leafPathsOf,
  passphraseProblem,
  STREAM_METHOD,
} = require("../telemetry");

const PKG = "sc.game.telemetry.v1.";
const LIST_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/ListTriggerableActions";
const SECRET = "Zebra-Quartz 4711!";
const POWERPLANTS = "vehicle.state.power.powerplants";

const FIX = path.join(__dirname, "fixtures", "telemetry");
const loadRoot = (file) =>
  protobuf.Root.fromDescriptor(
    descriptor.FileDescriptorSet.decode(fs.readFileSync(path.join(FIX, file)))
  ).resolveAll();
const root4 = loadRoot("schema-4.10.201.48085.desc");
const root5 = loadRoot("schema-5.0.205.33738.desc");

function readFrames(file) {
  const buf = fs.readFileSync(file);
  const list = [];
  for (let i = 0; i < buf.length; ) {
    const len = buf.readUInt32LE(i + 8);
    list.push(buf.subarray(i + 12, i + 12 + len));
    i += 12 + len;
  }
  return list;
}
const frames = readFrames(path.join(FIX, "aurora-flightready.bin"));

const encode = (root, type, obj) => {
  const T = root.lookupType(PKG + type);
  return Buffer.from(T.encode(T.fromObject(obj)).finish());
};
const decodeFrame = (root, buf) => {
  const R = root.lookupType(PKG + "TelemetryStreamResponse");
  return R.toObject(R.decode(buf), { longs: String, enums: String });
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (cond, ms, what) => {
  const until = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > until) throw new Error(`timeout waiting for ${what}`);
    await sleep(10);
  }
};

// ---- addresses and passphrases -------------------------------------------

test("isLoopbackAddress: 127.0.0.1, localhost and [::1] with port 1-65535", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"])
    for (const port of [1, 2942, 65535])
      assert.strictEqual(isLoopbackAddress(`${host}:${port}`), true, `${host}:${port}`);
});

test("isLoopbackAddress: everything else is false", () => {
  const bad = [
    "127.0.0.1.evil.com:1", "evil.com:2942", "localhost.evil.com:2942", "0.0.0.0:2942", "192.168.0.2:2942",
    "[::]:2942", "::1:2942", "127.0.0.1@evil.com:2942", "http://127.0.0.1:2942", "evil.com/127.0.0.1:2942",
    "127.0.0.1:0", "127.0.0.1:65536", "127.0.0.1:70000", "127.0.0.1:-1", "127.0.0.1:12a", "127.0.0.1:1e3",
    "127.0.0.1", "localhost", "[::1]", "127.0.0.1:", ":2942", "",
    " 127.0.0.1:2942", "127.0.0.1:2942 ", "127.0.0.1:2942\n", "127.0.0.1:2942\nevil.com:1",
    undefined, null, 2942, true, {}, ["127.0.0.1:2942"],
  ];
  for (const v of bad) assert.strictEqual(isLoopbackAddress(v), false, JSON.stringify(v));
});

test("passphraseProblem: null for 1 to 128 printable ASCII characters", () => {
  const printable = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join("");
  for (const v of ["a", "x".repeat(128), printable, "two words", SECRET])
    assert.strictEqual(passphraseProblem(v), null, JSON.stringify(v));
});

test("passphraseProblem: text for wrong type, length, characters and outer spaces", () => {
  const bad = [
    undefined, null, 1234, true, {}, ["abc"],
    "", "x".repeat(129), " ", " abc", "abc ",
    "abc\n", "a\r\nb", "a\tb", "a\0b", "a\x1fb", "a\x7fb", "gr\u00fcn", "a\u20acb", "a\u00a0b",
  ];
  for (const v of bad) {
    const text = passphraseProblem(v);
    assert.strictEqual(typeof text, "string", JSON.stringify(v));
    assert.ok(text.length > 0, JSON.stringify(v));
  }
});

test("passphraseProblem: the text never contains the passphrase", () => {
  for (const v of [` ${SECRET}`, `${SECRET} `, `${SECRET}\n`, `${SECRET}\u00fc`, SECRET.repeat(10)])
    assert.ok(!passphraseProblem(v).includes(SECRET), JSON.stringify(v));
});

// ---- client against a real gRPC server -----------------------------------

// Runs even when a test fails half-way, so nothing keeps the process alive.
const open = [];
after(() => open.forEach((close) => close()));

function startServer({ onStream = () => {}, onList }) {
  return new Promise((resolve, reject) => {
    const server = new grpc.Server();
    open.push(() => server.forceShutdown());
    server.register(STREAM_METHOD, onStream, (b) => b, (b) => b, "serverStream");
    if (onList) server.register(LIST_METHOD, onList, (b) => b, (b) => b, "unary");
    server.bindAsync("127.0.0.1:0", grpc.ServerCredentials.createInsecure(), (err, port) =>
      err ? reject(err) : resolve(port)
    );
  });
}

function startClient(options) {
  const statuses = []; // [status, detail]
  const values = {};
  const client = createTelemetryClient({
    loadSchema: async () => root4,
    onStatus: (status, detail) => statuses.push([status, detail]),
    onChange: ({ changes }) => {
      for (const [p, v] of Object.entries(changes)) {
        if (v === null) delete values[p];
        else values[p] = v;
      }
    },
    retryMinMs: 20,
    retryMaxMs: 40,
    ...options,
  });
  open.push(() => client.stop());
  return { client, statuses, values, has: (s) => statuses.some(([x]) => x === s) };
}

const streamFixture = (call) => {
  let i = 0;
  const timer = setInterval(() => {
    if (i >= 300 || call.cancelled) return clearInterval(timer);
    call.write(frames[i++]);
  }, 1);
  call.on("cancelled", () => clearInterval(timer));
  return () => clearInterval(timer);
};

const unauthenticated = (details = "bad passphrase") => ({ code: grpc.status.UNAUTHENTICATED, details });

// rejection of a promise as Error; fails if it resolves
async function rejectionOf(promise) {
  let err = null;
  try {
    await promise;
  } catch (e) {
    err = e;
  }
  assert.ok(err instanceof Error, "rejected with an Error");
  return err;
}

const T = { timeout: 15000 };

test("client: throws synchronously for an address that is not loopback", T, () => {
  for (const address of ["0.0.0.0:2942", "127.0.0.1.evil.com:1", "192.168.0.2:2942", "127.0.0.1"])
    assert.throws(() => startClient({ address }), Error, String(address));
});

test("client: passphrase goes out as Bearer metadata on stream and listActions", T, async () => {
  const seen = { stream: null, list: null };
  const port = await startServer({
    onStream: (call) => { seen.stream = call.metadata.get("authorization"); },
    onList: (call, cb) => { seen.list = call.metadata.get("authorization"); cb(null, Buffer.alloc(0)); },
  });
  const { client } = startClient({ address: `127.0.0.1:${port}`, passphrase: SECRET, loadSchema: async () => root5 });
  await waitFor(() => seen.stream, 3000, "stream call");
  assert.deepStrictEqual(seen.stream, [`Bearer ${SECRET}`]);
  await client.listActions();
  assert.deepStrictEqual(seen.list, [`Bearer ${SECRET}`]);
});

test("client: no authorization header without a passphrase (undefined, null, empty)", T, async () => {
  for (const passphrase of [undefined, null, ""]) {
    const seen = { stream: null, list: null };
    const port = await startServer({
      onStream: (call) => { seen.stream = call.metadata.get("authorization"); },
      onList: (call, cb) => { seen.list = call.metadata.get("authorization"); cb(null, Buffer.alloc(0)); },
    });
    const { client } = startClient({ address: `127.0.0.1:${port}`, passphrase, loadSchema: async () => root5 });
    await waitFor(() => seen.stream, 3000, "stream call");
    assert.deepStrictEqual(seen.stream, [], `stream, passphrase ${JSON.stringify(passphrase)}`);
    await client.listActions();
    assert.deepStrictEqual(seen.list, [], `list, passphrase ${JSON.stringify(passphrase)}`);
    client.stop();
  }
});

test("client: UNAUTHENTICATED -> unauthorized, values unknown, retry after authRetryMs, then live", T, async () => {
  const calls = [];
  let reject = null;
  const port = await startServer({
    onStream: (call) => {
      calls.push(Date.now());
      const stopFrames = streamFixture(call);
      // the server echoes the passphrase: it must not reach the status detail
      reject = () => { stopFrames(); call.emit("error", unauthenticated(`bad token ${SECRET}`)); };
    },
  });
  const c = startClient({ address: `127.0.0.1:${port}`, passphrase: SECRET, authRetryMs: 700 });
  await waitFor(() => c.values[POWERPLANTS] === true, 3000, "live values");
  const rejectedAt = Date.now();
  reject();
  await waitFor(() => c.has("unauthorized"), 2000, "unauthorized");
  await waitFor(() => Object.keys(c.values).length === 0, 1000, "values unknown");
  assert.ok(!JSON.stringify(c.statuses).includes(SECRET), "passphrase in a status detail");

  const before = c.statuses.length;
  await waitFor(() => calls.length === 2, 4000, "second attempt");
  assert.ok(calls[1] - rejectedAt >= 650, `retried after ${calls[1] - rejectedAt} ms`);
  await waitFor(() => c.values[POWERPLANTS] === true, 3000, "live again");
  assert.ok(c.statuses.slice(before).some(([s]) => s === "live"), "status live again");
});

test("client: rejected without a passphrase -> unauthorized, default pause is far above retryMinMs", T, async () => {
  let calls = 0;
  const port = await startServer({ onStream: (call) => { calls++; call.emit("error", unauthenticated()); } });
  const c = startClient({ address: `127.0.0.1:${port}` });
  await waitFor(() => c.has("unauthorized"), 2000, "unauthorized");
  await sleep(500);
  assert.strictEqual(calls, 1, "no second attempt after 500 ms");
});

test("client: proxy variables do not redirect the connection", T, async () => {
  // a port nobody listens on
  const dead = await new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
  const names = ["grpc_proxy", "http_proxy", "https_proxy", "no_proxy", "no_grpc_proxy"];
  const saved = names.map((n) => [n, process.env[n]]);
  try {
    for (const name of ["grpc_proxy", "http_proxy"]) {
      names.forEach((n) => delete process.env[n]);
      process.env[name] = `http://127.0.0.1:${dead}`;
      const port = await startServer({ onStream: streamFixture });
      const c = startClient({ address: `127.0.0.1:${port}` });
      await waitFor(() => c.has("live"), 3000, `live with ${name}`);
      c.client.stop();
    }
  } finally {
    for (const [n, v] of saved) {
      if (v === undefined) delete process.env[n];
      else process.env[n] = v;
    }
  }
});

test("listActions: name, category and boolean holdable, before any stream frame", T, async () => {
  const reply = encode(root5, "ListTriggerableActionsResponse", {
    actions: [
      { action_name: "v_power_toggle", category: "spaceship_power" }, // holdable false = absent on the wire
      { action_name: "v_afterburner", category: "spaceship_movement", holdable: true },
    ],
  });
  const port = await startServer({ onList: (call, cb) => cb(null, reply) }); // stream stays silent
  const { client, has } = startClient({ address: `127.0.0.1:${port}`, loadSchema: async () => root5 });
  assert.deepStrictEqual(await client.listActions(), [
    { name: "v_power_toggle", category: "spaceship_power", holdable: false },
    { name: "v_afterburner", category: "spaceship_movement", holdable: true },
  ]);
  assert.ok(!has("live"), "no frames yet");
});

test("listActions: schema without the RPC (4.10) -> rejected as not supported", T, async () => {
  const port = await startServer({});
  const { client } = startClient({ address: `127.0.0.1:${port}`, loadSchema: async () => root4 });
  const err = await rejectionOf(client.listActions());
  assert.match(err.message, /not supported/i);
});

test("listActions: gRPC error -> rejected with the status name, never the passphrase", T, async () => {
  for (const name of ["UNAUTHENTICATED", "PERMISSION_DENIED"]) {
    const port = await startServer({
      onList: (call, cb) => cb({ code: grpc.status[name], details: `bad token ${SECRET}` }),
    });
    const { client } = startClient({
      address: `127.0.0.1:${port}`, passphrase: SECRET, loadSchema: async () => root5,
    });
    const err = await rejectionOf(client.listActions());
    assert.ok(err.message.includes(name), `${name} in the message`);
    assert.ok(!`${err.message} ${err.stack} ${err.details}`.includes(SECRET), "passphrase in the error");
    client.stop();
  }
});

// ---- personal data -------------------------------------------------------

const leaves5 = () =>
  Object.keys(Object.assign({}, ...Object.values(leafPathsOf(root5.lookupType(PKG + "TelemetryStreamResponse")))));

test("leaf paths 5.0: power, master mode, quantum state and operator mode are forwarded", () => {
  const all = leaves5();
  for (const p of [
    "vehicle.state.power.weapons",
    "vehicle.state.master_mode.mode",
    "vehicle.state.quantum_travel.state",
    "actor.state.operator_mode",
  ]) assert.ok(all.includes(p), p);
});

test("leaf paths 5.0: no header, debug, location, contract, destination or personal fields", () => {
  const prefixes = [
    "header.", "game.debug.", "actor.state.location.", "actor.state.tracked_contract.",
    "vehicle.state.quantum_travel.destination.",
  ];
  const exact = ["actor.state.player_name", "actor.state.crime_stat", "actor.state.uec_balance"];
  // user decision: the name of the quantum destination may be shown (never stored), its id not
  const allowed = "vehicle.state.quantum_travel.destination.display_name";
  const leaked = leaves5().filter((p) => p !== allowed && (exact.includes(p) || prefixes.some((x) => p.startsWith(x))));
  assert.deepStrictEqual(leaked, []);
});

// the decoded frame without the personal fields, as the spec lists them
function withoutPersonal(frame) {
  const f = structuredClone(frame);
  for (const k of ["player_name", "uec_balance", "crime_stat", "location", "tracked_contract"])
    if (f.actor?.state) delete f.actor.state[k];
  if (f.vehicle?.state?.quantum_travel) delete f.vehicle.state.quantum_travel.destination;
  if (f.game) delete f.game.debug;
  return f;
}

const HEADER = { sequence: 7, game_time_unix_ms: "1797000000000" };
const VEHICLE = {
  state: {
    name: "ship_1", class_name: "RSI_Aurora_Mk2", lights_enabled: true,
    power: { powerplants: true, weapons: true },
    shields: { level: 0.5, faces: [1, 0.25, 0, 0.75] },
    master_mode: { mode: "VEHICLE_MASTER_MODE_SCM", spooled: true },
    quantum_travel: {
      state: "QUANTUM_TRAVEL_STATE_ALIGNING", spool_ratio: 0.5, eta_seconds: 12,
      destination: { id: "secret-destination-id", display_name: "Secret Destination" },
    },
  },
};
const WEAPONS = {
  preset_name: "group 1",
  weapons: [{ name: "gun_a", is_powered: true }, { name: "gun_b", ready_to_fire: true }],
  countermeasures: [
    { type: "COUNTERMEASURE_TYPE_DECOY", amount: 48 },
    { type: "COUNTERMEASURE_TYPE_NOISE", amount: 5 },
  ],
};
const EVENTS = { events: [{ type: "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT" }, { type: "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT" }] };
const ACTOR = {
  vitals: { heart_rate: 80, health: { current: 90, max: 100 } },
  state: {
    locomotion: "ACTOR_LOCOMOTION_STATE_SEATED", crew_role: "ACTOR_CREW_ROLE_PILOT", seat_name: "seat_pilot",
    operator_mode: "ACTOR_OPERATOR_MODE_FLIGHT",
    uec_balance: "123456789", crime_stat: 3, player_name: "SecretPilot",
    location: {
      hierarchy: [{ id: "secret-system", display_name: "Secret System" }, { id: "secret-moon" }],
      jurisdiction: { id: "secret-jurisdiction" }, armistice_zone: true,
    },
    tracked_contract: {
      revision: 2,
      details: { contract_id: "secret-contract", title: "Secret Title", giver_name: "Secret Giver" },
    },
  },
  environment: { external_temperature: 21.5, breathable_atmosphere: true },
};
const GAME = {
  state: "GAME_STATE_IN_GAME", menu_open: true, game_mode: "SC_Default",
  debug: { fps: 60, shard_id: "secret-shard", shard_name: "Secret Shard" },
};

test("sanitizer 5.0: personal fields are gone, everything else decodes the same", () => {
  const raw = encode(root5, "TelemetryStreamResponse", {
    header: HEADER, vehicle: VEHICLE, weapons: WEAPONS, events: EVENTS, actor: ACTOR, game: GAME,
  });
  const before = decodeFrame(root5, raw);
  // the frame under test really carries all of them
  assert.strictEqual(before.actor.state.player_name, "SecretPilot");
  assert.strictEqual(before.actor.state.location.hierarchy.length, 2);
  assert.notDeepStrictEqual(withoutPersonal(before), before);

  const out = createFrameSanitizer(root5)(raw);
  assert.ok(Buffer.isBuffer(out), "returns a Buffer");
  assert.deepStrictEqual(decodeFrame(root5, out), withoutPersonal(before));
  assert.ok(!/secret/i.test(out.toString("latin1")), "no personal text left in the raw bytes");
});

test("sanitizer 5.0: frames without actor, vehicle or anything at all", () => {
  const sanitize = createFrameSanitizer(root5);
  for (const obj of [
    {},
    { header: HEADER, events: EVENTS },
    { header: HEADER, vehicle: VEHICLE, weapons: WEAPONS },
    { header: HEADER, actor: ACTOR },
    { actor: { vitals: { heart_rate: 80 } }, vehicle: {}, game: { menu_open: true } },
  ]) {
    const raw = encode(root5, "TelemetryStreamResponse", obj);
    assert.deepStrictEqual(decodeFrame(root5, sanitize(raw)), withoutPersonal(decodeFrame(root5, raw)));
  }
});

test("sanitizer 4.10: aUEC balance removed, the real recording stays the same", () => {
  const sanitize = createFrameSanitizer(root4);
  const raw = encode(root4, "TelemetryStreamResponse", {
    actor: { state: { seat_name: "seat_pilot", uec_balance: "123456789" } },
  });
  assert.strictEqual(decodeFrame(root4, raw).actor.state.uec_balance, "123456789");
  assert.deepStrictEqual(decodeFrame(root4, sanitize(raw)), { actor: { state: { seat_name: "seat_pilot" } } });
  for (const f of frames)
    assert.deepStrictEqual(decodeFrame(root4, sanitize(f)), withoutPersonal(decodeFrame(root4, f)));
});

test("sanitizer: the input buffer is not modified", () => {
  const raw = encode(root5, "TelemetryStreamResponse", { header: HEADER, vehicle: VEHICLE, actor: ACTOR, game: GAME });
  const copy = Buffer.from(raw);
  const out = createFrameSanitizer(root5)(raw);
  assert.ok(raw.equals(copy), "input unchanged");
  assert.ok(!out.equals(copy), "output differs");
});
