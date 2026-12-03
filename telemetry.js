// Telemetry client (Phase 1): live ship state from Star Citizen's local
// gRPC telemetry API (sc.game.telemetry.v1, 127.0.0.1:2942, ~15-20 Hz).
//
// Design notes (see Handover.md section 6d):
// - Read-only: only TelemetryStream. Nothing here triggers game actions.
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
//   to "weapons.countermeasures.decoy.amount" (v2.23). Force feedback too.
//
// Deliberately free of Electron dependencies so it can be unit-tested with
// plain Node (test/telemetry.test.js), including a real local gRPC server.

const protobuf = require("protobufjs");

const PKG = "sc.game.telemetry.v1";
const STREAM_METHOD = `/${PKG}.GameTelemetryService/TelemetryStream`;
const DEFAULT_ADDRESS = "127.0.0.1:2942";

// A top-level block must be missing for this many frames before its values
// count as unknown (single frames do arrive without e.g. the vehicle block).
const ABSENT_FRAMES = 10;
// No frame for this long while connected = unknown (loading screen, menu,
// game frozen). The stream itself stays open.
const STALE_MS = 2000;
const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 15000;

const SKIPPED_KINDS = new Set(["float", "double", "bytes"]);
// Not needed for the deck, and the aUEC balance is nothing to pass around.
const SKIPPED_PATHS = new Set(["actor.state.uec_balance"]);
const SKIPPED_PREFIXES = ["force_feedback."];

// Floats that ARE forwarded, rounded to the given step so a value only
// changes when the display would (v2.23)
const FLOAT_LEAVES = {
  "vehicle.state.flight.instruments.boost.reserves": 0.01,
};

// Repeated messages with one entry per enum value: each enum value becomes a
// path segment (prefix stripped, lower case), e.g. countermeasures[] with
// { type: COUNTERMEASURE_TYPE_DECOY, amount: 48 } ->
// "weapons.countermeasures.decoy.amount": 48. A missing entry while the
// block is present reads as the proto3 default (0).
const KEYED_LISTS = {
  "weapons.countermeasures": { key: "type", prefix: "COUNTERMEASURE_TYPE_" },
};

const roundTo = (v, step) => Number((Math.round(v / step) * step).toFixed(6));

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
      if (f.repeated && KEYED_LISTS[p] && f.resolvedType instanceof protobuf.Type) {
        keyedLeaves(f.resolvedType, p, KEYED_LISTS[p], out);
        continue;
      }
      if (f.repeated || f.map) continue;
      if (f.resolvedType instanceof protobuf.Type) {
        walk(f.resolvedType, `${p}.`, inner, out);
      } else {
        const kind = f.resolvedType instanceof protobuf.Enum ? "enum" : f.type;
        if (SKIPPED_KINDS.has(kind) && !(p in FLOAT_LEAVES)) continue;
        if (SKIPPED_PATHS.has(p)) continue;
        if (SKIPPED_PREFIXES.some((s) => p.startsWith(s))) continue;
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
        let next = v === undefined || v === null ? defaultOf(kind) : v;
        if (p in FLOAT_LEAVES) next = roundTo(next, FLOAT_LEAVES[p]);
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

/**
 * Reconnecting stream client.
 * @param {object} opts
 * @param {string}   [opts.address]   host:port of the game's telemetry server
 * @param {Function} opts.loadSchema  async () => protobufjs Root (from the exe)
 * @param {Function} opts.onChange    ({ changes, events }) - only when non-empty
 * @param {Function} opts.onStatus    (state, detail) - "schema" | "connecting" |
 *                                    "waiting" | "live" | "schema-failed" | "stopped"
 * @param {object}   [opts.grpc]      injectable @grpc/grpc-js (tests)
 */
function createTelemetryClient({
  address = DEFAULT_ADDRESS,
  loadSchema,
  onChange = () => {},
  onStatus = () => {},
  grpc = require("@grpc/grpc-js"),
  retryMinMs = RETRY_MIN_MS,
  retryMaxMs = RETRY_MAX_MS,
  staleMs = STALE_MS,
  schemaRetryMs = 30000,
} = {}) {
  let stopped = false;
  let differ = null;
  let currentRoot = null;
  let client = null;
  let call = null;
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
    if (!client) {
      client = new grpc.Client(address, grpc.credentials.createInsecure());
      setStatus("connecting");
    }
    call = client.makeServerStreamRequest(
      STREAM_METHOD,
      () => Buffer.alloc(0), // TelemetryStreamRequest is empty
      (b) => b,              // keep raw bytes, the differ decodes
      {},
    );
    const thisCall = call;
    let ended = false;
    const end = (reason) => {
      if (ended || thisCall !== call) return;
      ended = true;
      call = null;
      scheduleReconnect(reason);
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
    thisCall.on("error", (err) => end(grpc.status[err.code] || err.message));
    thisCall.on("end", () => end("stream ended"));
  }

  function stop() {
    if (stopped) return;
    stopped = true;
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
  return { stop, values: () => (differ ? differ.values() : {}) };
}

/**
 * True if every toggle that physical input can change - a toggle with
 * "action", or one an "effects" entry sets - also has a "telemetry"
 * binding, and no cycle widget tracks an action. Then live telemetry makes the keyboard hook redundant and it can
 * pause (Phase 2). Without such toggles there is nothing to track either.
 */
function inputCoveredByTelemetry(config) {
  const toggles = new Map();
  for (const page of config?.pages || []) {
    for (const panel of page.panels || []) {
      for (const w of panel.widgets || []) {
        if (w.type === "toggle") toggles.set(w.id, w);
        // a cycle with "action" (camera view on F4) has no telemetry field:
        // it needs the hook, so it keeps it running (v2.21)
        if (w.type === "cycle" && w.action) return false;
      }
    }
  }
  const tracked = new Set();
  for (const w of toggles.values()) if (w.action) tracked.add(w.id);
  for (const sets of Object.values(config?.effects || {})) {
    for (const id of Object.keys(sets || {})) if (toggles.has(id)) tracked.add(id);
  }
  return [...tracked].every((id) => toggles.get(id).telemetry !== undefined);
}

module.exports = {
  inputCoveredByTelemetry,
  createFrameDiffer,
  createTelemetryClient,
  leafPathsOf,
  DEFAULT_ADDRESS,
  ABSENT_FRAMES,
  STREAM_METHOD,
};
