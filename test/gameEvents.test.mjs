// Unit tests: node --test test/gameEvents.test.mjs
import { test } from "node:test";
import assert from "assert";
import {
  applyGameEvent,
  initialToggleStates,
  describeGameEvent,
  isAlreadyApplied,
  cursorAfter,
  snapshotOf,
  restoreSnapshot,
  mergeRemembered,
} from "../src/gameEvents.js";
// namespace import: new exports (docs/adr/0021) fail per test, not the whole file
import * as ge from "../src/gameEvents.js";

const pages = [
  {
    id: "p", title: "P",
    panels: [
      {
        id: "pl", title: "PL",
        widgets: [
          { type: "toggle", id: "lights", label: "L", keys: ["T"], initial: false },
          { type: "toggle", id: "wpn", label: "W", keys: ["F5"], initial: true },
          { type: "button", id: "btn", label: "B", keys: ["N"] },
        ],
      },
    ],
  },
];

const base = () => ({
  toggleStates: { lights: true, wpn: false }, // user flipped both
  currentVehicleId: "AEGS_Gladius_1",
  vehicleMemory: {},
  seatVehicleKey: null,
});
// state after an event, no matter which untouched fields the update repeats
const after = (prev, event, p = pages) => ({ ...prev, ...applyGameEvent(prev, event, p) });

test("initialToggleStates reads initial values, ignores buttons", () => {
  assert.deepStrictEqual(initialToggleStates(pages), { lights: false, wpn: true });
});

test("vehicle-changed sets only the Game.log ship, toggles and memory stay", () => {
  const prev = base();
  assert.deepStrictEqual(after(prev, {
    type: "vehicle-changed", vehicleId: "ANVL_Carrack_2",
    vehicleClass: "ANVL_Carrack", shipName: "Anvil Carrack", previousVehicleId: "AEGS_Gladius_1",
  }), {
    ...prev, currentVehicleId: "ANVL_Carrack_2", currentVehicleClass: "ANVL_Carrack", currentVehicleName: "Anvil Carrack",
  });
});

test("vehicle-changed to a remembered ship does not restore its state", () => {
  const prev = { ...base(), vehicleMemory: { ANVL_Carrack_2: { lights: false, wpn: true } } };
  const next = after(prev, { type: "vehicle-changed", vehicleId: "ANVL_Carrack_2", vehicleClass: "ANVL_Carrack" });
  assert.deepStrictEqual(next.toggleStates, { lights: true, wpn: false }, "the seat decides the toggles");
  assert.deepStrictEqual(next.vehicleMemory, { ANVL_Carrack_2: { lights: false, wpn: true } });
});

test("destruction of the current ship resets and forgets it", () => {
  const state = base();
  state.vehicleMemory = { AEGS_Gladius_1: { lights: true, wpn: false } };
  const up = applyGameEvent(state, {
    type: "vehicle-destroyed", vehicleId: "AEGS_Gladius_1",
    vehicleClass: "AEGS_Gladius", isCurrent: true,
  }, pages);
  assert.deepStrictEqual(up.toggleStates, { lights: false, wpn: true });
  assert.strictEqual(up.currentVehicleId, null);
  assert.ok(!("AEGS_Gladius_1" in up.vehicleMemory));
});

test("destruction of a foreign ship only prunes its memory", () => {
  const state = base();
  state.vehicleMemory = { MISC_Prospector_9: { lights: true } };
  const up = applyGameEvent(state, {
    type: "vehicle-destroyed", vehicleId: "MISC_Prospector_9",
    vehicleClass: "MISC_Prospector", isCurrent: false,
  }, pages);
  assert.strictEqual(up.toggleStates, undefined, "toggles must stay untouched");
  assert.deepStrictEqual(up.vehicleMemory, {});
});

test("player-killed resets toggles but keeps ship memory", () => {
  const state = base();
  state.vehicleMemory = { ANVL_Carrack_2: { wpn: false } };
  const up = applyGameEvent(state, { type: "player-killed" }, pages);
  assert.deepStrictEqual(up.toggleStates, { lights: false, wpn: true });
  assert.strictEqual(up.currentVehicleId, null);
  assert.strictEqual(up.vehicleMemory, undefined, "memory untouched");
});

test("session-reset wipes everything including memory", () => {
  const state = base();
  state.vehicleMemory = { ANVL_Carrack_2: { wpn: false } };
  const up = applyGameEvent(state, { type: "session-reset" }, pages);
  assert.deepStrictEqual(up.vehicleMemory, {});
  assert.deepStrictEqual(up.toggleStates, { lights: false, wpn: true });
});

test("vehicle-changed with fresh drops the stale memory of that ship", () => {
  const state = base();
  state.currentVehicleId = null;
  state.vehicleMemory = { "RSI_Apollo_Medivac:P": { lights: true, wpn: false } };
  const up = after(state, {
    type: "vehicle-changed", vehicleId: "RSI_Apollo_Medivac:P",
    vehicleClass: "RSI_Apollo_Medivac", shipName: "RSI Apollo Medivac", fresh: true,
  });
  assert.deepStrictEqual(up.toggleStates, { lights: true, wpn: false }, "not the seat ship: toggles stay");
  assert.ok(!("RSI_Apollo_Medivac:P" in up.vehicleMemory));
  assert.strictEqual(up.currentVehicleName, "RSI Apollo Medivac");
});

test("vehicle-left of the current ship clears the Game.log ship, toggles and memory stay", () => {
  for (const seatVehicleKey of [null, "AEGS_Gladius_1", "seat:OTHER"]) {
    const prev = {
      ...base(), currentVehicleClass: "AEGS_Gladius", currentVehicleName: "Aegis Gladius",
      vehicleMemory: { ANVL_Carrack_2: { lights: false, wpn: false } }, seatVehicleKey,
    };
    assert.deepStrictEqual(after(prev, { type: "vehicle-left", vehicleId: "AEGS_Gladius_1", vehicleClass: "AEGS_Gladius" }),
      { ...prev, currentVehicleId: null, currentVehicleClass: null, currentVehicleName: null }, String(seatVehicleKey));
  }
});

test("leave + re-board (not fresh) keeps toggles and memory", () => {
  const left = after(base(), { type: "vehicle-left", vehicleId: "AEGS_Gladius_1" });
  assert.deepStrictEqual(left.toggleStates, { lights: true, wpn: false });
  const back = after(left, { type: "vehicle-changed", vehicleId: "AEGS_Gladius_1", vehicleClass: "AEGS_Gladius", fresh: false });
  assert.deepStrictEqual(back.toggleStates, { lights: true, wpn: false });
  assert.deepStrictEqual(back.vehicleMemory, {});
});

test("vehicle-left for a ship we are not in changes nothing", () => {
  assert.strictEqual(
    applyGameEvent(base(), { type: "vehicle-left", vehicleId: "OTHER" }, pages),
    null
  );
});

test("destruction without a known key keeps memory and toggles", () => {
  const state = base();
  state.vehicleMemory = { X: { lights: true } };
  const up = applyGameEvent(state, {
    type: "vehicle-destroyed", vehicleId: null, vehicleClass: "DRAK_Cutlass_Black", isCurrent: false,
  }, pages);
  assert.deepStrictEqual(up.vehicleMemory, { X: { lights: true } });
  assert.strictEqual(up.toggleStates, undefined);
});

test("unknown events change nothing", () => {
  assert.strictEqual(applyGameEvent(base(), { type: "whatever" }, pages), null);
});

test("describeGameEvent produces status bar messages", () => {
  assert.strictEqual(describeGameEvent({ type: "vehicle-changed", vehicleClass: "AEGS_Gladius" }), null, "the seat names the ship");
  assert.strictEqual(describeGameEvent({ type: "vehicle-changed", vehicleClass: "RSI_Apollo_Medivac", shipName: "RSI Apollo Medivac" }), null);
  assert.strictEqual(describeGameEvent({ type: "vehicle-left" }), null);
  assert.strictEqual(describeGameEvent({ type: "vehicle-destroyed", isCurrent: false }), null);
  assert.ok(describeGameEvent({ type: "player-killed" }));
});

// ---- Log position + persistence ----
const S = "2026-09-28T18:29:21.844Z";
const ev = (line, session = S) => ({ type: "vehicle-left", vehicleId: "x", session, line });

test("isAlreadyApplied: same session up to the cursor is skipped, everything else applies", () => {
  const cursor = { session: S, line: 10 };
  assert.strictEqual(isAlreadyApplied(cursor, ev(9)), true);
  assert.strictEqual(isAlreadyApplied(cursor, ev(10)), true);
  assert.strictEqual(isAlreadyApplied(cursor, ev(11)), false);
  assert.strictEqual(isAlreadyApplied(cursor, ev(3, "other session")), false);
  assert.strictEqual(isAlreadyApplied(null, ev(3)), false);
  // session-reset after truncation has no session -> always applies
  assert.strictEqual(isAlreadyApplied(cursor, { type: "session-reset", session: null, line: 0 }), false);
});

test("cursorAfter: position of the event, null after a truncation reset", () => {
  assert.deepStrictEqual(cursorAfter(ev(7)), { session: S, line: 7 });
  assert.strictEqual(cursorAfter({ type: "session-reset", session: null, line: 0 }), null);
});

const live = () => ({
  gamelogCursor: { session: S, line: 42 },
  currentVehicleId: "ORIG_M80:P",
  currentVehicleClass: "ORIG_M80",
  currentVehicleName: "Origin M80",
  toggleStates: { lights: true, wpn: false },
  vehicleMemory: { "AEGS_Sabre:P": { lights: true, wpn: true } },
  pages, // not part of the snapshot
});

test("snapshot round trip within the same session restores ship, toggles and memory", () => {
  const snap = JSON.parse(JSON.stringify(snapshotOf(live())));
  assert.strictEqual(snap.pages, undefined);
  assert.deepStrictEqual(restoreSnapshot(snap, ev(1), pages), {
    gamelogCursor: { session: S, line: 42 },
    currentVehicleId: "ORIG_M80:P",
    currentVehicleClass: "ORIG_M80",
    currentVehicleName: "Origin M80",
    toggleStates: { lights: true, wpn: false },
    vehicleMemory: { "AEGS_Sabre:P": { lights: true, wpn: true } },
    seatVehicleKey: null, // docs/adr/0021: always part of the restored state
  });
});

test("snapshot of another game session is not restored", () => {
  const snap = snapshotOf(live());
  assert.strictEqual(restoreSnapshot(snap, ev(1, "2026-09-29T09:00:00.000Z"), pages), null);
  assert.strictEqual(restoreSnapshot(snap, { type: "session-reset", session: null, line: 0 }, pages), null);
});

test("restore: toggles follow the current config, garbage is dropped", () => {
  const snap = snapshotOf(live());
  snap.toggleStates = { lights: true, removedWidget: true, wpn: "yes", "once:v_flightready": true };
  snap.vehicleMemory = { "A:P": { lights: false, junk: "x", neg: -1 }, "B:P": "nope" };
  const up = restoreSnapshot(snap, ev(1), pages);
  // wpn: invalid value -> initial (true); removed widget dropped; once-flag kept
  assert.deepStrictEqual(up.toggleStates, { lights: true, wpn: true, "once:v_flightready": true });
  assert.deepStrictEqual(up.vehicleMemory, { "A:P": { lights: false }, "B:P": {} });
});

test("restore rejects unknown versions and broken files", () => {
  assert.strictEqual(restoreSnapshot(null, ev(1), pages), null);
  assert.strictEqual(restoreSnapshot({ ...snapshotOf(live()), version: 99 }, ev(1), pages), null);
  assert.strictEqual(restoreSnapshot({ ...snapshotOf(live()), cursor: null }, ev(1), pages), null);
  assert.strictEqual(
    restoreSnapshot({ ...snapshotOf(live()), cursor: { session: S, line: "x" } }, ev(1), pages),
    null
  );
});

test("restored state + replayed log: only events after the cursor change anything", () => {
  // Saved while seated in the M80 with lights ON (line 42). The app restarts; the
  // replay starts with the first boarding of the M80 (fresh, line 5) - that
  // must not wipe the state - and continues past the cursor.
  let state = restoreSnapshot(snapshotOf({ ...live(), seatVehicleKey: "ORIG_M80:P" }), ev(1), pages);
  const replay = [
    { type: "vehicle-changed", vehicleId: "ORIG_M80:P", vehicleClass: "ORIG_M80", fresh: true, session: S, line: 5 },
    { type: "vehicle-left", vehicleId: "ORIG_M80:P", session: S, line: 50 },
  ];
  for (const e of replay) {
    if (isAlreadyApplied(state.gamelogCursor, e)) continue;
    state = { ...state, ...applyGameEvent(state, e, pages), gamelogCursor: cursorAfter(e) };
  }
  assert.deepStrictEqual(state.toggleStates, { lights: true, wpn: false });
  assert.deepStrictEqual(state.vehicleMemory, { "AEGS_Sabre:P": { lights: true, wpn: true } }, "leaving remembers nothing");
  assert.strictEqual(state.currentVehicleId, null);
  assert.deepStrictEqual(state.gamelogCursor, { session: S, line: 50 });
});

// cycles (v2.21): state index lives in toggleStates next to the toggles
const cyclePages = [{ id: "p", title: "P", panels: [{ id: "pl", title: "PL", widgets: [
  { type: "toggle", id: "lights", label: "L", keys: ["T"], initial: false },
  { type: "cycle", id: "hud", label: "VIEW", keys: ["F4"], states: ["1ST", "3RD"], initial: 0 },
  { type: "cycle", id: "cam", label: "CAM", keys: ["F5"], states: ["A", "B", "C"], initial: 2 },
] }] }];

test("cycles: initial index, remembered per ship, invalid indexes dropped", () => {
  assert.deepStrictEqual(initialToggleStates(cyclePages), { lights: false, hud: 0, cam: 2 });
  assert.deepStrictEqual(
    mergeRemembered(cyclePages, { lights: true, hud: 1, cam: 7, "once:x": true, gone: 1 }),
    { lights: true, hud: 1, cam: 2, "once:x": true }
  );
  // a cycle id with a boolean (was a toggle before) / a toggle with an index
  assert.deepStrictEqual(mergeRemembered(cyclePages, { hud: true, lights: 1 }), { lights: false, hud: 0, cam: 2 });
  // sitting down restores the remembered view
  const up = ge.applySeatChange(
    { toggleStates: { lights: false, hud: 0, cam: 2 }, seatVehicleKey: null, vehicleMemory: { "A:P": { lights: true, hud: 1 } } },
    "A:P",
    cyclePages
  );
  assert.deepStrictEqual(up.toggleStates, { lights: true, hud: 1, cam: 2 });
});

test("global widgets: a fresh or destroyed ship keeps them, death/restart reset them", () => {
  const gPages = JSON.parse(JSON.stringify(cyclePages));
  gPages[0].panels[0].widgets[1].global = true; // hud = camera view
  const prev = { toggleStates: { lights: true, hud: 1, cam: 0 }, currentVehicleId: "A:P", vehicleMemory: {}, seatVehicleKey: "A:P" };
  // the seat ship fresh from the hangar: initial, the view stays 3RD
  const freshA = { type: "vehicle-changed", vehicleId: "A:P", vehicleClass: "A", fresh: true };
  assert.deepStrictEqual(applyGameEvent(prev, freshA, gPages).toggleStates, { lights: false, hud: 1, cam: 2 });
  // destroyed: same
  assert.strictEqual(applyGameEvent(prev, { type: "vehicle-destroyed", vehicleId: "A:P", isCurrent: true }, gPages).toggleStates.hud, 1);
  // death and game restart: the game resets the view too
  assert.strictEqual(applyGameEvent(prev, { type: "player-killed" }, gPages).toggleStates.hud, 0);
  assert.strictEqual(applyGameEvent(prev, { type: "session-reset" }, gPages).toggleStates.hud, 0);
  // without "global" the view follows the ship as before
  assert.strictEqual(applyGameEvent(prev, freshA, cyclePages).toggleStates.hud, 0);
});

test("cycles: snapshot round trip keeps the index", () => {
  const snap = { version: 1, cursor: { session: "s", line: 3 }, toggleStates: { hud: 1, lights: true }, vehicleMemory: { "A:P": { hud: 1 } } };
  const up = restoreSnapshot(snap, { session: "s", line: 9 }, cyclePages);
  assert.deepStrictEqual(up.toggleStates, { lights: true, hud: 1, cam: 2 });
  assert.deepStrictEqual(up.vehicleMemory, { "A:P": { hud: 1 } });
});

// ---- docs/adr/0021: with telemetry the seat decides the ship ----
const seatPrev = (over = {}) => ({
  toggleStates: { lights: true, wpn: false }, // user flipped both
  seatVehicleKey: null,
  vehicleMemory: {},
  ...over,
});
const INITIAL = { lights: false, wpn: true };

test("applySeatChange: same key changes nothing", () => {
  assert.strictEqual(ge.applySeatChange(seatPrev(), null, pages), null);
  assert.strictEqual(ge.applySeatChange(seatPrev({ seatVehicleKey: "seat:A" }), "seat:A", pages), null);
});

test("applySeatChange: first seat without memory keeps the current toggles", () => {
  const up = ge.applySeatChange(seatPrev(), "seat:RSI_Constellation_Andromeda_GS", pages);
  assert.strictEqual(up.seatVehicleKey, "seat:RSI_Constellation_Andromeda_GS");
  assert.deepStrictEqual(up.toggleStates, { lights: true, wpn: false });
  assert.deepStrictEqual(up.vehicleMemory, {}, "no previous ship, nothing to remember");
});

test("applySeatChange: standing up remembers the ship and shows initial", () => {
  const up = ge.applySeatChange(seatPrev({ seatVehicleKey: "seat:A" }), null, pages);
  assert.strictEqual(up.seatVehicleKey, null);
  assert.deepStrictEqual(up.toggleStates, INITIAL);
  assert.deepStrictEqual(up.vehicleMemory, { "seat:A": { lights: true, wpn: false } });
});

test("applySeatChange: sitting down in a remembered ship restores it", () => {
  const prev = seatPrev({ toggleStates: INITIAL, vehicleMemory: { "seat:A": { lights: true, wpn: false, gone: true } } });
  const up = ge.applySeatChange(prev, "seat:A", pages);
  assert.strictEqual(up.seatVehicleKey, "seat:A");
  assert.deepStrictEqual(up.toggleStates, mergeRemembered(pages, { lights: true, wpn: false, gone: true }));
  assert.deepStrictEqual(up.toggleStates, { lights: true, wpn: false });
});

test("applySeatChange: ship to unknown ship remembers the old one and shows initial", () => {
  const up = ge.applySeatChange(seatPrev({ seatVehicleKey: "seat:A" }), "seat:B", pages);
  assert.strictEqual(up.seatVehicleKey, "seat:B");
  assert.deepStrictEqual(up.toggleStates, INITIAL);
  assert.deepStrictEqual(up.vehicleMemory["seat:A"], { lights: true, wpn: false });
});

test("applySeatChange: ship to remembered ship swaps the states", () => {
  const prev = seatPrev({ seatVehicleKey: "seat:A", vehicleMemory: { "B:P": { lights: false, wpn: false } } });
  const up = ge.applySeatChange(prev, "B:P", pages);
  assert.deepStrictEqual(up.toggleStates, { lights: false, wpn: false });
  assert.deepStrictEqual(up.vehicleMemory, { "B:P": { lights: false, wpn: false }, "seat:A": { lights: true, wpn: false } });
});

test("applySeatChange: remembered state is a copy and prev stays untouched", () => {
  const prev = seatPrev({ seatVehicleKey: "seat:A", vehicleMemory: { "seat:B": { lights: false } } });
  const before = JSON.parse(JSON.stringify(prev));
  const up = ge.applySeatChange(prev, null, pages);
  assert.deepStrictEqual(prev, before, "prev not mutated");
  assert.notStrictEqual(up.vehicleMemory, prev.vehicleMemory);
  assert.notStrictEqual(up.vehicleMemory["seat:A"], prev.toggleStates);
  assert.deepStrictEqual(up.vehicleMemory["seat:B"], { lights: false }, "other ships stay remembered");
});

test("applySeatChange: global widgets keep their value in every case", () => {
  const gPages = JSON.parse(JSON.stringify(cyclePages));
  gPages[0].panels[0].widgets[1].global = true; // hud = camera view
  const cur = { lights: true, hud: 1, cam: 0 };
  const mem = { "seat:B": { lights: false, hud: 0, cam: 1 } };
  // stand up -> initial, view stays
  assert.deepStrictEqual(
    ge.applySeatChange({ toggleStates: cur, seatVehicleKey: "seat:A", vehicleMemory: {} }, null, gPages).toggleStates,
    { lights: false, hud: 1, cam: 2 });
  // remembered ship -> its state, view stays
  assert.deepStrictEqual(
    ge.applySeatChange({ toggleStates: cur, seatVehicleKey: null, vehicleMemory: mem }, "seat:B", gPages).toggleStates,
    { lights: false, hud: 1, cam: 1 });
  // unknown ship after another ship -> initial, view stays
  assert.deepStrictEqual(
    ge.applySeatChange({ toggleStates: cur, seatVehicleKey: "seat:A", vehicleMemory: {} }, "seat:C", gPages).toggleStates,
    { lights: false, hud: 1, cam: 2 });
  // first seat, nothing remembered -> unchanged
  assert.deepStrictEqual(
    ge.applySeatChange({ toggleStates: cur, seatVehicleKey: null, vehicleMemory: {} }, "seat:C", gPages).toggleStates, cur);
});

const ANDROMEDA = {
  type: "vehicle-changed", vehicleId: "RSI_Constellation_Mk_IV_Andromeda:TestPilot",
  vehicleClass: "RSI_Constellation_Mk_IV_Andromeda", shipName: "RSI Constellation Mk IV Andromeda",
};

test("vehicle-changed: no memory entry for the previous ship, remembered ships stay", () => {
  const prev = { ...base(), vehicleMemory: { [ANDROMEDA.vehicleId]: { lights: false, wpn: false } }, seatVehicleKey: "AEGS_Gladius_1" };
  assert.deepStrictEqual(after(prev, ANDROMEDA), {
    ...prev,
    currentVehicleId: ANDROMEDA.vehicleId,
    currentVehicleClass: "RSI_Constellation_Mk_IV_Andromeda",
    currentVehicleName: "RSI Constellation Mk IV Andromeda",
  });
});

test("fresh vehicle-changed drops the memory of that ship only", () => {
  const prev = {
    ...base(), seatVehicleKey: "ORIG_M80:TestPilot",
    vehicleMemory: { [ANDROMEDA.vehicleId]: { lights: true }, "ORIG_M80:TestPilot": { lights: false } },
  };
  const next = after(prev, { ...ANDROMEDA, fresh: true });
  assert.deepStrictEqual(next.toggleStates, { lights: true, wpn: false }, "seated in another ship: toggles stay");
  assert.deepStrictEqual(next.vehicleMemory, { "ORIG_M80:TestPilot": { lights: false } });
  assert.strictEqual(next.currentVehicleId, ANDROMEDA.vehicleId);
});

test("fresh vehicle-changed of the seat ship resets the toggles and its memory", () => {
  const prev = { ...base(), seatVehicleKey: ANDROMEDA.vehicleId, vehicleMemory: { [ANDROMEDA.vehicleId]: { lights: true } } };
  const next = after(prev, { ...ANDROMEDA, fresh: true });
  assert.deepStrictEqual(next.toggleStates, INITIAL);
  assert.deepStrictEqual(next.vehicleMemory, {});
  assert.strictEqual(next.currentVehicleId, ANDROMEDA.vehicleId);
  assert.deepStrictEqual(after(prev, ANDROMEDA).toggleStates, { lights: true, wpn: false }, "not fresh: toggles stay");
});

test("death, destruction, restart and foreign leave do not depend on the seat ship", () => {
  const seatedIn = (key) => ({ ...base(), seatVehicleKey: key });
  const destroyed = { type: "vehicle-destroyed", vehicleId: "AEGS_Gladius_1", vehicleClass: "AEGS_Gladius", isCurrent: true };
  for (const event of [{ type: "player-killed" }, destroyed, { type: "session-reset" }]) {
    const next = after(seatedIn("seat:X"), event);
    assert.deepStrictEqual(next.toggleStates, INITIAL, event.type);
    assert.strictEqual(next.currentVehicleId, null, event.type);
  }
  assert.strictEqual(applyGameEvent(seatedIn("seat:X"), { type: "vehicle-left", vehicleId: "OTHER" }, pages), null);
});

test("snapshot: seatVehicleKey round trip", () => {
  const snap = JSON.parse(JSON.stringify(snapshotOf({ ...live(), seatVehicleKey: "seat:RSI_Constellation_Andromeda_GS" })));
  assert.strictEqual(snap.seatVehicleKey, "seat:RSI_Constellation_Andromeda_GS");
  assert.strictEqual(snap.version, 1, "SNAPSHOT_VERSION stays 1");
  assert.strictEqual(restoreSnapshot(snap, ev(1), pages).seatVehicleKey, "seat:RSI_Constellation_Andromeda_GS");
});

test("snapshot: old snapshots and garbage give seatVehicleKey null", () => {
  const old = snapshotOf(live());
  delete old.seatVehicleKey;
  const up = restoreSnapshot(old, ev(1), pages);
  assert.ok(up, "old snapshot still restores");
  assert.strictEqual(up.seatVehicleKey, null);
  assert.strictEqual(restoreSnapshot({ ...snapshotOf(live()), seatVehicleKey: 42 }, ev(1), pages).seatVehicleKey, null);
  assert.strictEqual(restoreSnapshot({ ...snapshotOf(live()), seatVehicleKey: { x: 1 } }, ev(1), pages).seatVehicleKey, null);
});

// ---- docs/adr/0022: which events end the seat ship ----
const SEAT_KEY = ANDROMEDA.vehicleId;

test("endsSeatShip: death and restart always", () => {
  for (const type of ["player-killed", "session-reset"])
    for (const key of [SEAT_KEY, null]) assert.strictEqual(ge.endsSeatShip({ type }, key), true, `${type} ${key}`);
});

test("endsSeatShip: destruction only of the current ship", () => {
  const destroyed = { type: "vehicle-destroyed", vehicleId: SEAT_KEY, vehicleClass: "X" };
  assert.strictEqual(ge.endsSeatShip({ ...destroyed, isCurrent: true }, SEAT_KEY), true);
  assert.strictEqual(ge.endsSeatShip({ ...destroyed, vehicleId: "OTHER", isCurrent: false }, SEAT_KEY), false);
});

test("endsSeatShip: vehicle-changed only when fresh and the seat ship itself", () => {
  assert.strictEqual(ge.endsSeatShip({ ...ANDROMEDA, fresh: true }, SEAT_KEY), true);
  assert.strictEqual(ge.endsSeatShip({ ...ANDROMEDA, fresh: false }, SEAT_KEY), false);
  assert.strictEqual(ge.endsSeatShip(ANDROMEDA, SEAT_KEY), false, "fresh missing");
  assert.strictEqual(ge.endsSeatShip({ ...ANDROMEDA, fresh: true }, "ORIG_M80:TestPilot"), false, "another ship");
  assert.strictEqual(ge.endsSeatShip({ ...ANDROMEDA, fresh: true }, null), false, "no seat ship");
  assert.strictEqual(ge.endsSeatShip({ ...ANDROMEDA, vehicleId: null, fresh: true }, null), false, "null is no match");
});

test("endsSeatShip: vehicle-left and unknown events never", () => {
  for (const type of ["vehicle-left", "whatever"])
    assert.strictEqual(ge.endsSeatShip({ type, vehicleId: SEAT_KEY }, SEAT_KEY), false, type);
});
