// Unit tests: node --test test/telemetryGauges.test.js
// Frame differ, SC 5.0: fuel, shields, hull and quantum travel values.
// Optional fields that are missing in a frame are unknown, not zero.
const { test } = require("node:test");
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const protobuf = require("protobufjs");
const descriptor = require("protobufjs/ext/descriptor");
const { createFrameDiffer, leafPathsOf } = require("../telemetry");

const loadRoot = (file) =>
  protobuf.Root.fromDescriptor(
    descriptor.FileDescriptorSet.decode(fs.readFileSync(path.join(__dirname, "fixtures", "telemetry", file)))
  ).resolveAll();
const root4 = loadRoot("schema-4.10.201.48085.desc");
const root5 = loadRoot("schema-5.0.205.33738.desc");

const V = "vehicle.state.";
const HYDROGEN = V + "flight.instruments.hydrogen_fuel";
const QFUEL = V + "flight.instruments.quantum_fuel";
const LEVEL = V + "shields.level";
const FACE = V + "shields.faces.";
const HEALTH = V + "health";
const MM = V + "master_mode.";
const QT = V + "quantum_travel.";
const NAME = QT + "destination.display_name";

// a frame with this vehicle state; the ship itself is always there
const frame = (state, root = root5) => {
  const T = root.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse");
  return Buffer.from(T.encode(T.fromObject({ vehicle: { state: { name: "ship_1", ...state } } })).finish());
};
const instruments = (values) => ({ flight: { state: {}, settings: {}, instruments: values } });
const quantum = (values) => ({ quantum_travel: { state: "QUANTUM_TRAVEL_STATE_IDLE", ...values } });

// changes of one frame on a fresh differ
const first = (state) => createFrameDiffer(root5).apply(frame(state)).changes;

function assertValues(changes, expected) {
  for (const [p, v] of Object.entries(expected)) assert.strictEqual(changes[p], v, p);
}

// known in the first frame, null right in the second one, and forgotten
function assertBecomesUnknown(before, after, expected) {
  const d = createFrameDiffer(root5);
  assertValues(d.apply(frame(before)).changes, expected);
  const { changes } = d.apply(frame(after));
  for (const p of Object.keys(expected)) {
    assert.strictEqual(changes[p], null, `${p} unknown in the same frame`);
    assert.ok(!(p in d.values()), `${p} forgotten`);
  }
}

test("fuel, shield level and health are rounded to 0.01", () => {
  assertValues(
    first({ ...instruments({ hydrogen_fuel: 0.6234, quantum_fuel: 0.4567 }), shields: { level: 0.787 }, health: 0.912 }),
    { [HYDROGEN]: 0.62, [QFUEL]: 0.46, [LEVEL]: 0.79, [HEALTH]: 0.91 }
  );
});

test("spool and calibration are rounded down, 1 only from 0.999", () => {
  for (const [raw, shown] of [[0, 0], [0.128, 0.12], [0.996, 0.99], [0.998, 0.99], [0.9995, 1], [1, 1]])
    assertValues(first(quantum({ spool_ratio: raw, calibration_ratio: raw })), {
      [QT + "spool_ratio"]: shown, [QT + "calibration_ratio"]: shown,
    });
});

test("eta in whole seconds, remaining distance in steps of 100 km", () => {
  assertValues(first(quantum({ eta_seconds: 12.4, remaining_distance_m: 1234567890 })), {
    [QT + "eta_seconds"]: 12, [QT + "remaining_distance_m"]: 1234600000,
  });
  assertValues(first(quantum({ eta_seconds: 12.6, remaining_distance_m: 340030000 })), {
    [QT + "eta_seconds"]: 13, [QT + "remaining_distance_m"]: 340000000,
  });
});

test("the destination name is forwarded, its id is not", () => {
  const changes = first(quantum({ destination: { id: "made-up-id", display_name: "Example Station" } }));
  assert.strictEqual(changes[NAME], "Example Station");
  assert.ok(!JSON.stringify(changes).includes("made-up-id"));
});

test("shield faces: one flat path per existing entry, rounded, 0 included", () => {
  const changes = first({ shields: { level: 0.5, faces: [1, 0.256, 0, 0.754] } });
  assertValues(changes, { [FACE + 0]: 1, [FACE + 1]: 0.26, [FACE + 2]: 0, [FACE + 3]: 0.75 });
  const d = createFrameDiffer(root5);
  d.apply(frame({ shields: { level: 0.5, faces: [0.5, 0.25] } }));
  assert.deepStrictEqual(
    Object.keys(d.values()).filter((p) => p.startsWith(V + "shields.")).sort(),
    [FACE + 0, FACE + 1, LEVEL],
    "missing entries are unknown"
  );
});

test("shield faces: from four to one, the others are unknown at once", () => {
  const d = createFrameDiffer(root5);
  d.apply(frame({ shields: { level: 1, faces: [1, 1, 1, 1] } }));
  const { changes } = d.apply(frame({ shields: { level: 1, faces: [0.5] } }));
  assertValues(changes, { [FACE + 0]: 0.5, [FACE + 1]: null, [FACE + 2]: null, [FACE + 3]: null });
});

test("missing quantum fuel is unknown, missing hydrogen in the same block is 0", () => {
  const d = createFrameDiffer(root5);
  d.apply(frame(instruments({ hydrogen_fuel: 0.5, quantum_fuel: 0.5 })));
  assertValues(d.apply(frame(instruments({ speed: 10 }))).changes, { [HYDROGEN]: 0, [QFUEL]: null });
});

test("without the flight block both fuels are unknown at once", () => {
  assertBecomesUnknown(instruments({ hydrogen_fuel: 0.5, quantum_fuel: 0.25 }), {}, { [HYDROGEN]: 0.5, [QFUEL]: 0.25 });
});

test("without the shields block level and faces are unknown at once", () => {
  assertBecomesUnknown({ shields: { level: 0.5, faces: [0.5, 0.25] } }, {}, {
    [LEVEL]: 0.5, [FACE + 0]: 0.5, [FACE + 1]: 0.25,
  });
});

test("missing health is unknown at once", () => {
  assertBecomesUnknown({ health: 0.75 }, {}, { [HEALTH]: 0.75 });
});

test("without the master_mode block mode and spooled are unknown at once", () => {
  assertBecomesUnknown({ master_mode: { mode: "VEHICLE_MASTER_MODE_SCM", spooled: true } }, {}, {
    [MM + "mode"]: "VEHICLE_MASTER_MODE_SCM", [MM + "spooled"]: true,
  });
});

test("without the doors block open and lock state are unknown at once", () => {
  assertBecomesUnknown(
    { doors: { open_state: "DOOR_OPEN_STATE_OPENED", lock_state: "DOOR_LOCK_STATE_LOCKED" } },
    {},
    { [V + "doors.open_state"]: "DOOR_OPEN_STATE_OPENED", [V + "doors.lock_state"]: "DOOR_LOCK_STATE_LOCKED" }
  );
});

test("without the quantum_travel block all its values are unknown at once", () => {
  assertBecomesUnknown(
    quantum({
      spool_ratio: 0.5, calibration_ratio: 0.25, eta_seconds: 12, remaining_distance_m: 500000,
      destination: { display_name: "Example Station" },
    }),
    {},
    {
      [QT + "state"]: "QUANTUM_TRAVEL_STATE_IDLE", [QT + "spool_ratio"]: 0.5, [QT + "calibration_ratio"]: 0.25,
      [QT + "eta_seconds"]: 12, [QT + "remaining_distance_m"]: 500000, [NAME]: "Example Station",
    }
  );
});

test("eta, distance and destination missing inside quantum_travel are unknown at once", () => {
  assertBecomesUnknown(
    quantum({ eta_seconds: 12, remaining_distance_m: 500000, destination: { display_name: "Example Station" } }),
    quantum({}),
    { [QT + "eta_seconds"]: 12, [QT + "remaining_distance_m"]: 500000, [NAME]: "Example Station" }
  );
});

test("optional values missing from the first frame on are not known", () => {
  const d = createFrameDiffer(root5);
  d.apply(frame(instruments({ hydrogen_fuel: 0.5 })));
  const known = Object.keys(d.values());
  assert.ok(known.includes(HYDROGEN), "hydrogen known");
  const blocks = ["shields.", "master_mode.", "quantum_travel."].map((x) => V + x);
  assert.deepStrictEqual(
    known.filter((p) => [QFUEL, HEALTH].includes(p) || blocks.some((x) => p.startsWith(x))),
    []
  );
});

test("a value of 0 that is present stays a known 0", () => {
  assertValues(
    first({
      ...instruments({ hydrogen_fuel: 0, quantum_fuel: 0 }), shields: { level: 0, faces: [0] }, health: 0,
      ...quantum({ eta_seconds: 0, remaining_distance_m: 0 }),
    }),
    {
      [HYDROGEN]: 0, [QFUEL]: 0, [LEVEL]: 0, [FACE + 0]: 0, [HEALTH]: 0,
      [QT + "eta_seconds"]: 0, [QT + "remaining_distance_m"]: 0,
    }
  );
});

test("inside an existing block missing plain fields have their default", () => {
  assertValues(
    first({ quantum_travel: {}, master_mode: { mode: "VEHICLE_MASTER_MODE_SCM" }, shields: { faces: [0.5] } }),
    { [QT + "spool_ratio"]: 0, [QT + "calibration_ratio"]: 0, [MM + "spooled"]: false, [LEVEL]: 0 }
  );
});

test("other floats stay out", () => {
  const changes = first(instruments({ hydrogen_fuel: 0.5, speed: 123.4, altitude: 1000.5, heading: 90.5 }));
  assert.strictEqual(changes[HYDROGEN], 0.5);
  assert.deepStrictEqual(Object.keys(changes).filter((p) => /\.(speed|altitude|heading)$/.test(p)), []);
});

test("the same rounded value is no change", () => {
  const d = createFrameDiffer(root5);
  const state = (x) => ({
    ...instruments({ hydrogen_fuel: 0.5 + x, quantum_fuel: 0.5 + x }),
    shields: { level: 0.5 + x, faces: [0.5 + x] },
    health: 0.5 + x,
    ...quantum({ spool_ratio: 0.505 + x, eta_seconds: 12 + x, remaining_distance_m: 500000 + x }),
  });
  const { changes } = d.apply(frame(state(0)));
  for (const p of [
    HYDROGEN, QFUEL, LEVEL, FACE + 0, HEALTH, QT + "spool_ratio", QT + "eta_seconds", QT + "remaining_distance_m",
  ]) assert.strictEqual(typeof changes[p], "number", `${p} known`);
  assert.deepStrictEqual(d.apply(frame(state(0.002))).changes, {});
});

test("schema 4.10 works without the 5.0 blocks", () => {
  const d = createFrameDiffer(root4);
  const { changes } = d.apply(frame({ lights_enabled: true, power: { weapons: true } }, root4));
  assertValues(changes, { [V + "lights_enabled"]: true, [V + "power.weapons"]: true });
  assert.deepStrictEqual(Object.keys(d.values()).filter((p) => /shields|health|master_mode|quantum_travel/.test(p)), []);
});

test("leaf paths 5.0: everything the ship view reads is forwarded", () => {
  const all = Object.assign({}, ...Object.values(leafPathsOf(root5.lookupType("sc.game.telemetry.v1.TelemetryStreamResponse"))));
  for (const p of [
    V + "type", V + "lights_enabled", V + "flight.state.gear", V + "power.shield_generators", HEALTH,
    FACE + 0, FACE + 1, FACE + 2, FACE + 3,
  ]) assert.ok(p in all, p);
});
