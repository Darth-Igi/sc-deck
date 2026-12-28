// Telemetry client (Phase 1): live ship state from Star Citizen's local
// gRPC telemetry API (sc.game.telemetry.v1, 127.0.0.1:2942, ~15-20 Hz).
//
// Design notes (see docs/telemetry.md):
// - The stream only reads. triggerAction runs one game action per call; which
//   ones are allowed decides comboPolicy.js. Keys never stand in (docs/adr/0022).
// - Since 5.0 the game wants a passphrase ("authorization: Bearer ..."). It
//   never appears in a status, an error or a log line.
// - The schema comes from the installed StarCitizen.exe (telemetrySchema.js),
//   so it always matches the running build; no .proto is shipped.
// - The main process decodes and DIFFS the frames; the renderer only gets
//   changed values as flat paths ("vehicle.state.power.weapons": true).
// - proto3 omits default values, so inside a block that is present a missing
//   field means false / 0 / "" / UNSPECIFIED. A block that is missing for a
//   while (vehicle: not seated) or a lost stream means UNKNOWN - those paths
//   are sent as null, so the deck falls back to its assumed state.
// - Only discrete, non-repeated leaves are forwarded (bool/enum/string/int).
//   Floats change every frame: only the ones in FLOAT_LEAVES are forwarded,
//   rounded to their step (boost reserve in 1 % steps, v2.23). Repeated
//   lists are skipped, except KEYED_LISTS: one entry per enum value, flattened
//   to "weapons.countermeasures.decoy.amount" (v2.23), and INDEXED_LISTS.
//   Force feedback is skipped too.
// - OPTIONAL_PATHS: missing = unknown at once, not the default.
//
// Deliberately free of Electron dependencies so it can be unit-tested with
// plain Node (test/telemetry.test.js), including a real local gRPC server.

const protobuf = require("protobufjs");

const PKG = "sc.game.telemetry.v1";
const STREAM_METHOD = `/${PKG}.GameTelemetryService/TelemetryStream`;
const TRIGGER_METHOD = `/${PKG}.GameTelemetryService/TriggerGameAction`;
const LIST_ACTIONS_METHOD = `/${PKG}.GameTelemetryService/ListTriggerableActions`;
const DEFAULT_ADDRESS = "127.0.0.1:2942";

// A top-level block must be missing for this many frames before its values
// count as unknown (single frames do arrive without e.g. the vehicle block).
const ABSENT_FRAMES = 10;
// No frame for this long while connected = unknown (loading screen, menu,
// game frozen). The stream itself stays open.
const STALE_MS = 2000;
const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 15000;
// Wrong or missing passphrase: wait long - after a burst of wrong ones the
// game rejects every call for a while, also those of other apps.
const AUTH_RETRY_MS = 30000;
const CALL_TIMEOUT_MS = 5000;
const ACTION_TIMEOUT_MS = 1500;
// The game certainly did not act ("not-run")
const NOT_RUN_STATUS = new Set(["UNKNOWN_ACTION", "FILTERED"]);
const NOT_RUN_ERRORS = new Set([
  "UNAUTHENTICATED", "PERMISSION_DENIED", "UNIMPLEMENTED",
  "UNAVAILABLE", "FAILED_PRECONDITION", "RESOURCE_EXHAUSTED",
]);
// grpc-js honours proxy variables even for loopback targets
const NO_PROXY = { "grpc.enable_http_proxy": 0 };

const SKIPPED_KINDS = new Set(["float", "double", "bytes"]);
// Personal data: never forwarded (leafPathsOf) and removed from recordings
// (createFrameSanitizer). game.debug carries shard id and name.
const PERSONAL_PATHS = [
  "actor.state.player_name",
  "actor.state.uec_balance",
  "actor.state.crime_stat",
  "actor.state.location",
  "actor.state.tracked_contract",
  "vehicle.state.quantum_travel.destination",
  "game.debug",
];
// Not needed for the deck: header changes with every frame
const SKIPPED_PATHS = [...PERSONAL_PATHS, "force_feedback", "header"];
// Personal, but shown on the deck by the user's decision: only the name, never saved
const SHOWN_PERSONAL = "vehicle.state.quantum_travel.destination.display_name";
const isSkipped = (p) =>
  p !== SHOWN_PERSONAL &&
  !SHOWN_PERSONAL.startsWith(`${p}.`) &&
  SKIPPED_PATHS.some((s) => p === s || p.startsWith(`${s}.`));

// Floats that ARE forwarded, rounded to the given step so a value only
// changes when the display would (v2.23)
const FLOAT_LEAVES = {
  "vehicle.state.flight.instruments.boost.reserves": 0.01,
  "vehicle.state.flight.instruments.hydrogen_fuel": 0.01,
  "vehicle.state.flight.instruments.quantum_fuel": 0.01,
  "vehicle.state.shields.level": 0.01,
  "vehicle.state.shields.faces": 0.01,
  "vehicle.state.health": 0.01,
  "vehicle.state.quantum_travel.spool_ratio": 0.01,
  "vehicle.state.quantum_travel.calibration_ratio": 0.01,
  "vehicle.state.quantum_travel.eta_seconds": 1,
  "vehicle.state.quantum_travel.remaining_distance_m": 1e5,
};
// Rounded down: 100 % means done (ready to jump), never almost done
const ROUND_DOWN = new Set([
  "vehicle.state.quantum_travel.spool_ratio",
  "vehicle.state.quantum_travel.calibration_ratio",
]);
// Before 5.0 the schema cannot tell "no quantum tank" from "empty"
const FUEL_LEAVES = new Set([
  "vehicle.state.flight.instruments.hydrogen_fuel",
  "vehicle.state.flight.instruments.quantum_fuel",
]);

// Lists of plain numbers: <list>.0, <list>.1 ... up to the given length
const INDEXED_LISTS = { "vehicle.state.shields.faces": 4 };

// Not set by the game when it does not apply (ship without shields, no jump
// running): everything below such a path is unknown while it is missing
const OPTIONAL_PATHS = [
  "vehicle.state.flight.instruments",
  "vehicle.state.flight.instruments.quantum_fuel",
  "vehicle.state.shields",
  "vehicle.state.health",
  "vehicle.state.master_mode",
  "vehicle.state.doors",
  "vehicle.state.quantum_travel",
  "vehicle.state.quantum_travel.eta_seconds",
  "vehicle.state.quantum_travel.remaining_distance_m",
  "vehicle.state.quantum_travel.destination",
];
/** Optional paths a leaf depends on. Boost keeps its default as before. */
const optionalPathsOf = (p) =>
  p.includes(".boost.") ? [] : OPTIONAL_PATHS.filter((o) => p === o || p.startsWith(`${o}.`));

// Repeated messages with one entry per enum value: each enum value becomes a
// path segment (prefix stripped, lower case), e.g. countermeasures[] with
// { type: COUNTERMEASURE_TYPE_DECOY, amount: 48 } ->
// "weapons.countermeasures.decoy.amount": 48. A missing entry while the
// block is present reads as the proto3 default (0).
const KEYED_LISTS = {
  "weapons.countermeasures": { key: "type", prefix: "COUNTERMEASURE_TYPE_" },
};

const roundTo = (v, step) => Number((Math.round(v / step) * step).toFixed(6));
// 0.1 step tolerance: float32 noise (0.29 arrives as 0.28999...) and 0.999 = done
const floorTo = (v, step) => Number((Math.floor(v / step + 0.1) * step).toFixed(6));

/** Forwarded value of a float leaf; list entries use the step of their list. */
function quantize(p, v) {
  const step = FLOAT_LEAVES[p] ?? FLOAT_LEAVES[p.replace(/\.\d+$/, "")];
  if (step === undefined || typeof v !== "number") return v;
  return ROUND_DOWN.has(p) ? floorTo(v, step) : roundTo(v, step);
}

// Leaves of a KEYED_LISTS entry: <list>.<enum value>.<scalar field>
function keyedLeaves(elem, list, spec, out) {
  const keyField = elem.fields[spec.key];
  keyField?.resolve();
  if (!(keyField?.resolvedType instanceof protobuf.Enum)) return;
  for (const name of Object.keys(keyField.resolvedType.values)) {
    if (!name.startsWith(spec.prefix)) continue;
    const seg = name.slice(spec.prefix.length).toLowerCase();
    if (seg === "unspecified") continue;
    for (const f of elem.fieldsArray) {
      f.resolve();
      if (f.name === spec.key || f.repeated || f.map || f.resolvedType instanceof protobuf.Type) continue;
      const kind = f.resolvedType instanceof protobuf.Enum ? "enum" : f.type;
      if (SKIPPED_KINDS.has(kind)) continue;
      out[`${list}.${seg}.${f.name}`] = kind;
    }
  }
}

/** Value of a leaf path in a decoded frame (KEYED_LISTS aware). */
function readLeaf(obj, path) {
  for (const [list, spec] of Object.entries(KEYED_LISTS)) {
    if (!path.startsWith(`${list}.`)) continue;
    const [seg, field] = path.slice(list.length + 1).split(".");
    const want = `${spec.prefix}${seg.toUpperCase()}`;
    const entry = (valueAt(obj, list) || []).find((e) => e?.[spec.key] === want);
    return entry ? entry[field] : undefined;
  }
  return valueAt(obj, path);
}

/**
 * All forwarded leaf paths of the stream response, grouped by top-level
 * block: { vehicle: { "vehicle.state.power.weapons": "bool", ... }, ... }.
 * Enums are reported as "enum", repeated fields are left out entirely.
 */
function leafPathsOf(Response) {
  const blocks = {};
  const walk = (type, prefix, seen, out) => {
    if (seen.has(type.fullName)) return; // recursive message types
    const inner = new Set(seen).add(type.fullName);
    for (const f of type.fieldsArray) {
      f.resolve();
      const p = `${prefix}${f.name}`;
      if (isSkipped(p)) continue;
      if (f.repeated && KEYED_LISTS[p] && f.resolvedType instanceof protobuf.Type) {
        keyedLeaves(f.resolvedType, p, KEYED_LISTS[p], out);
        continue;
      }
      if (f.repeated && INDEXED_LISTS[p]) {
        for (let i = 0; i < INDEXED_LISTS[p]; i++) out[`${p}.${i}`] = f.type;
        continue;
      }
      if (FUEL_LEAVES.has(p) && !type.fields.quantum_fuel?.options?.proto3_optional) continue;
      if (f.repeated || f.map) continue;
      if (f.resolvedType instanceof protobuf.Type) {
        walk(f.resolvedType, `${p}.`, inner, out);
      } else {
        // a patch could turn the message into a plain field
        if (SHOWN_PERSONAL.startsWith(`${p}.`)) continue;
        const kind = f.resolvedType instanceof protobuf.Enum ? "enum" : f.type;
        if (SKIPPED_KINDS.has(kind) && !(p in FLOAT_LEAVES)) continue;
        out[p] = kind;
      }
    }
  };
  for (const f of Response.fieldsArray) {
    f.resolve();
    if (f.name === "events" || f.repeated || !(f.resolvedType instanceof protobuf.Type)) continue;
    const out = {};
    walk(f.resolvedType, `${f.name}.`, new Set([Response.fullName]), out);
    if (Object.keys(out).length) blocks[f.name] = out;
  }
  return blocks;
}

// proto3 default of a leaf, in the representation toObject() uses below
function defaultOf(kind) {
  if (kind === "bool") return false;
  if (kind === "string") return "";
  if (kind === "enum") return "UNSPECIFIED";
  if (/64$/.test(kind)) return "0"; // longs: String
  return 0;
}

function valueAt(obj, path) {
  let cur = obj;
  for (const key of path.split(".")) {
    if (cur === null || typeof cur !== "object" || !(key in cur)) return undefined;
    cur = cur[key];
  }
  return cur;
}

/**
 * Stateful frame differ. apply(buf) decodes one raw TelemetryStreamResponse
 * and returns { changes, events }: changes = { path: value | null } since the
 * previous call (null = unknown), events = game event type names of the
 * frame (ENTER_SEAT, ...). unknownAll() forgets everything (stream lost) and
 * returns the null changes for every value that was known.
 */
function createFrameDiffer(root) {
  const Response = root.lookupType(`${PKG}.TelemetryStreamResponse`);
  const blocks = leafPathsOf(Response);
  const values = {};      // path -> last known value
  const optional = {};    // path -> optional paths it depends on
  for (const leaves of Object.values(blocks)) {
    for (const p of Object.keys(leaves)) optional[p] = optionalPathsOf(p);
  }
  const absentFor = {};   // block -> consecutive frames without it

  function forget(block, changes) {
    for (const p of Object.keys(blocks[block])) {
      if (p in values) {
        delete values[p];
        changes[p] = null;
      }
    }
  }

  function apply(buf) {
    const msg = Response.toObject(Response.decode(buf), {
      enums: String,
      longs: String,
      defaults: false,
    });
    const changes = {};
    for (const [block, leaves] of Object.entries(blocks)) {
      if (!(block in msg)) {
        absentFor[block] = (absentFor[block] || 0) + 1;
        if (absentFor[block] === ABSENT_FRAMES) forget(block, changes);
        continue;
      }
      absentFor[block] = 0;
      for (const [p, kind] of Object.entries(leaves)) {
        const v = readLeaf(msg, p);
        const missing = v === undefined || v === null;
        const isListEntry = p.replace(/\.\d+$/, "") in INDEXED_LISTS;
        if (missing && (isListEntry || optional[p].some((o) => valueAt(msg, o) === undefined))) {
          if (p in values) {
            delete values[p];
            changes[p] = null;
          }
          continue;
        }
        const next = quantize(p, missing ? defaultOf(kind) : v);
        if (values[p] !== next) {
          values[p] = next;
          changes[p] = next;
        }
      }
    }
    const events = (msg.events?.events || []).map((e) => e.type).filter(Boolean);
    return { changes, events };
  }

  function unknownAll() {
    const changes = {};
    for (const block of Object.keys(blocks)) {
      forget(block, changes);
      absentFor[block] = 0;
    }
    return changes;
  }

  return { apply, unknownAll, values: () => ({ ...values }), blocks };
}

/** Loopback only: the connection is not encrypted. */
function isLoopbackAddress(v) {
  const m = typeof v === "string" && /^(?:127\.0\.0\.1|localhost|\[::1\]):(\d{1,5})$/.exec(v);
  return Boolean(m) && !v.endsWith("\n") && Number(m[1]) >= 1 && Number(m[1]) <= 65535;
}

/** Why a telemetry passphrase is invalid (without repeating it), or null. */
function passphraseProblem(v) {
  if (typeof v !== "string" || v.length < 1 || v.length > 128) {
    return "The telemetry passphrase must have 1 to 128 characters.";
  }
  if (!/^[\x20-\x7e]+$/.test(v) || v !== v.trim()) {
    return "The telemetry passphrase may only contain printable ASCII characters, without spaces at either end.";
  }
  return null;
}

/**
 * Raw TelemetryStreamResponse -> the same frame without PERSONAL_PATHS. Fields
 * the schema does not know are dropped too, they could hold anything.
 */
function createFrameSanitizer(root) {
  const Response = root.lookupType(`${PKG}.TelemetryStreamResponse`);
  return function sanitize(buf) {
    const frame = Response.toObject(Response.decode(buf), { defaults: false });
    for (const p of PERSONAL_PATHS) {
      const keys = p.split(".");
      const last = keys.pop();
      const parent = valueAt(frame, keys.join("."));
      if (parent && typeof parent === "object") delete parent[last];
    }
    return Buffer.from(Response.encode(Response.fromObject(frame)).finish());
  };
}

/**
 * Reconnecting stream client.
 * @param {object} opts
 * @param {string}   [opts.address]   host:port of the game's telemetry server
 * @param {Function} opts.loadSchema  async () => protobufjs Root (from the exe)
 * @param {Function} opts.onChange    ({ changes, events }) - only when non-empty
 * @param {Function} opts.onStatus    (state, detail) - "schema" | "connecting" |
 *                                    "waiting" | "live" | "unauthorized" |
 *                                    "schema-failed" | "stopped"
 * @param {string}   [opts.passphrase] from the game options (5.0+)
 * @param {object}   [opts.grpc]      injectable @grpc/grpc-js (tests)
 */
function createTelemetryClient({
  address = DEFAULT_ADDRESS,
  passphrase = null,
  loadSchema,
  onChange = () => {},
  onStatus = () => {},
  grpc = require("@grpc/grpc-js"),
  retryMinMs = RETRY_MIN_MS,
  retryMaxMs = RETRY_MAX_MS,
  staleMs = STALE_MS,
  schemaRetryMs = 30000,
  authRetryMs = AUTH_RETRY_MS,
  actionTimeoutMs = ACTION_TIMEOUT_MS,
} = {}) {
  if (!isLoopbackAddress(address)) throw new Error("Telemetry address must be local (127.0.0.1:<port>)");
  const problem = passphrase ? passphraseProblem(passphrase) : null;
  if (problem) throw new Error(problem);
  const metadata = new grpc.Metadata();
  if (passphrase) metadata.set("authorization", `Bearer ${passphrase}`);

  let stopped = false;
  let differ = null;
  let currentRoot = null;
  let client = null;
  let call = null;
  const openActions = new Set(); // running triggerAction calls
  let retryTimer = null;
  let staleTimer = null;
  let retryMs = retryMinMs;
  let status = null;

  const setStatus = (state, detail) => {
    if (stopped && state !== "stopped") return;
    if (status === state) return;
    status = state;
    onStatus(state, detail);
  };

  const emit = (changes, events = []) => {
    if (stopped) return;
    if (Object.keys(changes).length || events.length) onChange({ changes, events });
  };

  // everything unknown, e.g. stream lost or stalled
  const dropValues = () => {
    if (differ) emit(differ.unknownAll());
  };

  function armStale() {
    clearTimeout(staleTimer);
    staleTimer = setTimeout(() => {
      dropValues();
      setStatus("waiting");
    }, staleMs);
  }

  function scheduleReconnect(reason) {
    if (stopped) return;
    clearTimeout(staleTimer);
    dropValues();
    setStatus("connecting", reason);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, retryMs);
    retryMs = Math.min(retryMs * 2, retryMaxMs);
  }

  function scheduleAuthRetry() {
    if (stopped) return;
    clearTimeout(staleTimer);
    dropValues();
    setStatus("unauthorized", passphrase ? "passphrase rejected" : "passphrase missing");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, authRetryMs);
  }

  function ensureClient() {
    client ??= new grpc.Client(address, grpc.credentials.createInsecure(), NO_PROXY);
    return client;
  }

  // Schema before every connect: loadSchema is expected to cache (the main
  // process keys it by exe size + mtime), so after a game patch - which
  // always restarts the game and thereby the stream - the new schema is used.
  async function connect() {
    if (stopped) return;
    let root;
    try {
      root = await loadSchema();
    } catch (err) {
      if (stopped) return;
      differ = null;
      currentRoot = null;
      setStatus("schema-failed", err.message);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, schemaRetryMs);
      return;
    }
    if (stopped) return;
    if (root !== currentRoot) {
      currentRoot = root;
      differ = createFrameDiffer(root);
    }
    // "unauthorized" stays visible until the game accepts the passphrase
    if (status === "schema" || status === "schema-failed") setStatus("connecting");
    call = ensureClient().makeServerStreamRequest(
      STREAM_METHOD,
      () => Buffer.alloc(0), // TelemetryStreamRequest is empty
      (b) => b,              // keep raw bytes, the differ decodes
      {},
      metadata,
    );
    const thisCall = call;
    let ended = false;
    const end = (reason, code) => {
      if (ended || thisCall !== call) return;
      ended = true;
      call = null;
      if (code === grpc.status.UNAUTHENTICATED) scheduleAuthRetry();
      else scheduleReconnect(reason);
    };
    thisCall.on("metadata", () => {
      if (thisCall === call) setStatus("waiting"); // connected, frames come after the spawn
    });
    thisCall.on("data", (buf) => {
      if (thisCall !== call || stopped) return;
      retryMs = retryMinMs;
      let result;
      try {
        result = differ.apply(buf);
      } catch (err) {
        // one undecodable frame (schema drift?) must not kill the stream
        setStatus("live", `decode error: ${err.message}`);
        return;
      }
      setStatus("live");
      armStale();
      emit(result.changes, result.events);
    });
    thisCall.on("error", (err) => end(grpc.status[err.code] || "error", err.code));
    thisCall.on("end", () => end("stream ended"));
  }

  /** Actions the game accepts (5.0+): [{ name, category, holdable }]. */
  async function listActions() {
    const root = await loadSchema();
    if (stopped) throw new Error("Telemetry client is stopped");
    const Request = root.lookup(`${PKG}.ListTriggerableActionsRequest`);
    const Reply = root.lookup(`${PKG}.ListTriggerableActionsResponse`);
    if (!Request || !Reply) throw new Error("Game actions are not supported by this game version");
    const buf = await new Promise((resolve, reject) => {
      ensureClient().makeUnaryRequest(
        LIST_ACTIONS_METHOD,
        () => Buffer.alloc(0), // ListTriggerableActionsRequest is empty
        (b) => b,
        {},
        metadata,
        { deadline: Date.now() + CALL_TIMEOUT_MS },
        // the status name only: the server's text could repeat the passphrase
        (err, reply) => (err ? reject(new Error(`Listing game actions failed: ${grpc.status[err.code] || "error"}`)) : resolve(reply)),
      );
    });
    return Reply.decode(buf).actions.map((a) => ({
      name: a.action_name ?? "",
      category: a.category ?? "",
      holdable: Boolean(a.holdable),
    }));
  }

  /**
   * Run a game action (5.0+). Never rejects.
   * result: "done" | "not-run" (certainly not run) | "refused" (refused by the
   *       game or unclear). No keys are sent in any case (docs/adr/0022).
   * @returns {Promise<{ result: string, detail: string }>}
   */
  function triggerAction(name) {
    const answer = (result, detail) => ({ result, detail });
    if (stopped || (status !== "live" && status !== "waiting")) {
      return Promise.resolve(answer("not-run", "not connected"));
    }
    const Request = currentRoot.lookup(`${PKG}.TriggerGameActionRequest`);
    const Reply = currentRoot.lookup(`${PKG}.TriggerGameActionResponse`);
    if (!Request || !Reply) return Promise.resolve(answer("not-run", "not supported by this game version"));
    return new Promise((resolve) => {
      let pending = null;
      try {
        const body = Buffer.from(Request.encode(Request.create({ action_name: String(name) })).finish());
        pending = ensureClient().makeUnaryRequest(
          TRIGGER_METHOD,
          () => body,
          (b) => b, // decoded below, where an error can be caught
          {},
          metadata,
          { deadline: Date.now() + actionTimeoutMs },
          (err, buf) => {
            openActions.delete(pending);
            if (err) {
              // the status name only: the server's text could repeat the passphrase
              const code = grpc.status[err.code] || "error";
              resolve(answer(NOT_RUN_ERRORS.has(code) ? "not-run" : "refused", code));
              return;
            }
            let state;
            try {
              const reply = Reply.decode(buf);
              const names = Reply.fields.status.resolvedType.valuesById;
              state = (names[reply.status] ?? "unknown status").replace("TRIGGER_GAME_ACTION_STATUS_", "");
            } catch {
              state = "unreadable reply";
            }
            resolve(answer(state === "OK" ? "done" : NOT_RUN_STATUS.has(state) ? "not-run" : "refused", state));
          },
        );
        openActions.add(pending);
      } catch {
        resolve(answer("refused", "call failed"));
      }
    });
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    for (const c of openActions) c.cancel();
    clearTimeout(retryTimer);
    clearTimeout(staleTimer);
    if (call) {
      const c = call;
      call = null;
      c.cancel();
    }
    if (client) client.close();
    status = "stopped";
    onStatus("stopped");
  }

  setStatus("schema");
  connect();
  return { stop, listActions, triggerAction, values: () => (differ ? differ.values() : {}) };
}

/** Error text for an answer of triggerAction, null if the action ran. */
function actionProblem({ result, detail }) {
  if (result === "done") return null;
  return result === "not-run" ? `Action not run (${detail})` : `Game refused the action (${detail})`;
}

module.exports = {
  actionProblem,
  createFrameDiffer,
  createFrameSanitizer,
  isLoopbackAddress,
  passphraseProblem,
  NO_PROXY,
  createTelemetryClient,
  leafPathsOf,
  DEFAULT_ADDRESS,
  ABSENT_FRAMES,
  STREAM_METHOD,
};
