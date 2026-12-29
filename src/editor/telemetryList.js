// Pure: live values of the game the editor offers, checked against the schema
// of SC 5.0 (test/editorOptions.test.mjs). Left out on purpose: ".active" of
// the flight assists (drops with the thrusters, docs/telemetry.md).

const SHIP = "vehicle.state.";
const SETTINGS = `${SHIP}flight.settings.`;
const assist = (name) => `${SETTINGS}ifcs_${name}.enabled`;
const deployed = (part) => ({
  path: `${SHIP}flight.state.${part}`,
  on: ["VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED", "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING"],
});

const GROUPS = {
  Power: [
    ["Power plants on", `${SHIP}power.powerplants`],
    ["Weapons on", `${SHIP}power.weapons`],
    ["Thrusters on", `${SHIP}power.engines`],
    ["Shields on", `${SHIP}power.shield_generators`],
    ["Radar on", `${SHIP}power.sensors`],
    ["Coolers on", `${SHIP}power.coolers`],
    ["Life support on", `${SHIP}power.life_support`],
    ["Gravity generator on", `${SHIP}power.gravity_generators`],
  ],
  Flight: [
    ["NAV mode", { path: `${SHIP}master_mode.mode`, on: ["VEHICLE_MASTER_MODE_NAVIGATION"] }],
    ["Landing gear out", deployed("gear")],
    ["VTOL on", deployed("vtol")],
    ["Ship transformed", deployed("transformation")],
    ["Landed", `${SHIP}flight.state.is_landed`],
    ["Coupled mode", assist("coupled")],
    ["ESP", assist("esp")],
    ["G-safe", assist("g_safe")],
    ["Gravity compensation", assist("gravity_compensation")],
    ["Wind compensation", assist("wind_compensation")],
    ["Speed limiter", assist("speed_limiter")],
    ["Cruise mode", assist("cruise_mode")],
    ["Boosting", `${SHIP}flight.instruments.boost.engaged`],
    ["Quantum travel", { path: `${SHIP}quantum_travel.state`, on: ["QUANTUM_TRAVEL_STATE_TRAVELING"] }],
  ],
  Ship: [
    ["Headlights", `${SHIP}lights_enabled`],
    ["Light amplification", `${SETTINGS}flight_light_amplification`],
    ["Doors open", { path: `${SHIP}doors.open_state`, on: ["DOOR_OPEN_STATE_OPENED"] }],
  ],
  Weapons: [
    ["Gimbals locked", "weapons.settings.gimbals_locked"],
    ["Staggered fire", "weapons.settings.staggered_fire"],
    ["Precision lines", "weapons.settings.precision_lines"],
    ["Lag pips", "weapons.settings.use_lag_pips"],
  ],
};

/** What a toggle can show: { label, group, binding }, binding as in "telemetry". */
export const STATES = Object.entries(GROUPS).flatMap(([group, entries]) =>
  entries.map(([label, binding]) => ({ label, group, binding })));

/** What "readyWhen" can wait for. */
export const READY = [{ label: "Master mode is ready", binding: `${SHIP}master_mode.spooled` }];

/** Numbers a button can show. */
export const COUNTS = [
  ["weapons.countermeasures.decoy.amount", "Decoys"],
  ["weapons.countermeasures.noise.amount", "Noise"],
];

/** The same text for bindings that mean the same, "" for none. */
export function bindingKey(binding) {
  if (binding === null || binding === undefined) return "";
  if (typeof binding === "string") return binding;
  const on = [binding.on].flat().map((v) => JSON.stringify(v) ?? "").sort();
  return `${binding.path} ${on.join(",")}`;
}
