// Validation for config.json - deliberately free of Electron dependencies
// so it can be tested in isolation. The key enum is injected.

const { MAX_HOLD_MS, SCANCODES } = require("./scancodeSender");
const { DEFAULT_PATTERNS } = require("./gamelog");
const { localPathProblem } = require("./settings");
const { isLoopbackAddress } = require("./telemetry");

const VALID_TYPES = ["button", "toggle", "cycle", "boost", "gauge", "shield", "quantum"];
// types that never have keys (docs/adr/0017) and the fields they must not have
const KEYLESS_FORBIDDEN = {
  gauge: ["keys", "trigger", "hold", "action"],
  shield: ["keys", "trigger", "hold", "action"],
  quantum: ["keys", "hold", "action"],
};
const SPAN_TYPES = ["button", "toggle", "gauge", "shield", "quantum"];
// actor.state.operator_mode without its prefix
const OPERATOR_MODES = [
  "FLIGHT", "COMBAT", "TURRET", "MISSILE", "SCANNING", "MINING", "QUANTUM_NAVIGATION", "REFUEL", "SALVAGE",
];
// warning lamps of the game telemetry (vehicle.state.annunciators.*), same
// list as src/annunciators.js (ESM, not requirable from here)
const ANNUNCIATOR_KEYS = ["pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl"];
const MAX_CYCLE_STATES = 6;

const isPositiveInt = (v) => Number.isInteger(v) && v > 0;

// SC action names as in actionmaps.xml ("v_power_toggle_weapons")
const isActionName = (v) => typeof v === "string" && /^[A-Za-z0-9_]+$/.test(v);
const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// Telemetry field paths like "vehicle.state.power.weapons"
const isTelemetryPath = (v) => typeof v === "string" && /^[a-z_]+(\.[a-z0-9_]+)+$/.test(v);

/** Error text for a widget "telemetry" binding, or null if valid. */
function telemetryBindingProblem(b) {
  if (typeof b === "string") {
    return isTelemetryPath(b) ? null : `must be a field path like "vehicle.state.power.weapons".`;
  }
  if (!isPlainObject(b)) return 'must be a field path or { "path": ..., "on": ... }.';
  if (!isTelemetryPath(b.path)) return '"path" must be a field path like "vehicle.state.flight.state.gear".';
  if (b.on !== undefined) {
    const list = Array.isArray(b.on) ? b.on : [b.on];
    const scalar = (v) => ["string", "number", "boolean"].includes(typeof v);
    if (!list.length || !list.every(scalar)) return '"on" must be a value or a list of values.';
  }
  return null;
}

const isRatio = (v) => typeof v === "number" && v >= 0 && v <= 1;

/** Errors of the widget fields added in v2.24 (without the widget reference). */
function statusWidgetProblems(w) {
  const out = [];
  if (w.actionOnly !== undefined) {
    if (typeof w.actionOnly !== "boolean") out.push('"actionOnly" must be true or false.');
    else if (w.type !== "button" && w.type !== "toggle") out.push('"actionOnly" is only supported on buttons and toggles.');
    else if (w.actionOnly) {
      if (w.trigger === undefined) out.push('"actionOnly" needs a "trigger".');
      for (const k of ["keys", "hold"]) if (w[k] !== undefined) out.push(`"${k}" does not go with "actionOnly".`);
    }
  }
  if (w.segments !== undefined) {
    const s = w.segments;
    if (w.type !== "toggle") out.push('"segments" is only supported on toggles.');
    else if (!Array.isArray(s) || s.length !== 2 || !s.every((x) => typeof x === "string" && x.trim()) || s[0] === s[1]) {
      out.push('"segments" must be two different labels [off, on], e.g. ["SCM", "NAV"].');
    }
  }
  if (w.readyWhen !== undefined) {
    if (w.type !== "toggle") out.push('"readyWhen" is only supported on toggles.');
    else if (!isTelemetryPath(w.readyWhen)) out.push('"readyWhen" must be a field path like "vehicle.state.master_mode.spooled".');
  }
  if (w.type === "gauge") {
    if (!isTelemetryPath(w.value)) out.push('"value" must be a field path like "vehicle.state.health".');
    const bad = ["warn", "critical"].filter((k) => w[k] !== undefined && !isRatio(w[k]));
    for (const k of bad) out.push(`"${k}" must be a number 0-1.`);
    if (!bad.length && (w.critical ?? 0.1) > (w.warn ?? 0.2)) {
      out.push('"critical" must not be above "warn" (defaults: critical 0.1, warn 0.2).');
    }
  } else {
    for (const k of ["value", "warn", "critical"]) if (w[k] !== undefined) out.push(`"${k}" is only supported on gauges.`);
  }
  if (Object.hasOwn(KEYLESS_FORBIDDEN, w.type) && !(typeof w.label === "string" && w.label.trim())) {
    out.push('"label" is missing.');
  }
  if (w.type === "quantum" && !isActionName(w.trigger)) {
    out.push('"trigger" must be an SC action name (e.g. "v_toggle_qdrive_engagement").');
  }
  for (const k of (Object.hasOwn(KEYLESS_FORBIDDEN, w.type) && KEYLESS_FORBIDDEN[w.type]) || []) {
    if (w[k] !== undefined) out.push(`"${k}" is not supported on ${w.type} widgets.`);
  }
  return out;
}

const MAX_PATTERN_LENGTH = 500;
/** Capture groups of a regex source. Counts the brackets instead of running
 * the regex: a hostile one can block even on an empty string. */
function groupCount(src) {
  let count = 0;
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") i += 1; // escaped character
    else if (inClass) inClass = ch !== "]";
    else if (ch === "[") inClass = true;
    else if (ch === "(" && (src[i + 1] !== "?" || /^\?<[^=!]/.test(src.slice(i + 1, i + 4)))) count += 1;
  }
  return count;
}

/** Error text for a "gamelog.patterns" entry, or null if valid. */
function patternProblem(name, src) {
  if (!Object.hasOwn(DEFAULT_PATTERNS, name)) {
    return `is unknown (allowed: ${Object.keys(DEFAULT_PATTERNS).join(", ")}).`;
  }
  if (typeof src !== "string") return "must be a regex string.";
  if (src.length > MAX_PATTERN_LENGTH) return `must not be longer than ${MAX_PATTERN_LENGTH} characters.`;
  try {
    new RegExp(src); // syntax only, never executed here
    const need = groupCount(DEFAULT_PATTERNS[name]);
    if (groupCount(src) < need) return `needs ${need} capture group(s) like the built-in pattern.`;
  } catch (e) {
    return `is not a valid regex: ${e.message}`;
  }
  return null;
}

// Windows keys open system functions (Win+R) and are never needed in the game
const isWindowsKey = (k) =>
  Object.hasOwn(SCANCODES, k) && SCANCODES[k][1] && [0x5b, 0x5c].includes(SCANCODES[k][0]);

/** Unknown key names in a combo (hasOwnProperty, not `in`: `in` would also
 * accept prototype members like "toString" as valid key names). */
function unknownKeys(keys, keyEnum) {
  return keys.filter(
    (k) => typeof k !== "string" || !Object.prototype.hasOwnProperty.call(keyEnum, k)
  );
}

/**
 * Checks config structure, key names, and duplicate IDs.
 * @param {object} config - parsed config.json
 * @param {object} keyEnum - map of valid key names (SCANCODE_KEY_NAMES)
 * @returns {{ errors: string[], warnings: string[] }}
 */
function validateConfig(config, keyEnum) {
  const errors = [];
  const warnings = [];

  if (!config || !Array.isArray(config.pages)) {
    errors.push('Config requires a top-level "pages" array.');
    return { errors, warnings };
  }
  if (config.pages.length === 0) {
    errors.push('"pages" is empty - at least one page is required.');
    return { errors, warnings };
  }

  // Optional Game.log section
  if (config.gamelog !== undefined) {
    const g = config.gamelog;
    if (typeof g !== "object" || g === null || Array.isArray(g)) {
      errors.push('"gamelog" must be an object.');
    } else {
      if (g.enabled !== undefined && typeof g.enabled !== "boolean") {
        errors.push('"gamelog.enabled" must be true or false.');
      }
      if (g.path !== undefined && g.path !== null) {
        const problem = localPathProblem(g.path, "Game.log");
        if (problem) errors.push(`"gamelog.path" ${problem}`);
      }
      if (g.pollMs !== undefined && (typeof g.pollMs !== "number" || g.pollMs < 100)) {
        errors.push('"gamelog.pollMs" must be a number >= 100.');
      }
      if (g.playerName !== undefined && typeof g.playerName !== "string") {
        errors.push('"gamelog.playerName" must be a string.');
      }
      if (g.patterns !== undefined) {
        if (typeof g.patterns !== "object" || g.patterns === null) {
          errors.push('"gamelog.patterns" must be an object of regex strings.');
        } else {
          for (const [name, src] of Object.entries(g.patterns)) {
            const problem = patternProblem(name, src);
            if (problem) errors.push(`"gamelog.patterns.${name}" ${problem}`);
          }
        }
      }
    }
  }

  // Optional physical input listening (joysticks)
  if (config.input !== undefined) {
    const inp = config.input;
    if (typeof inp !== "object" || inp === null || Array.isArray(inp)) {
      errors.push('"input" must be an object.');
    } else {
      if (inp.joystick !== undefined && typeof inp.joystick !== "boolean") {
        errors.push('"input.joystick" must be true or false.');
      }
      // removed in v2.24 (docs/adr/0013)
      for (const k of ["keyboard", "debug"]) {
        if (inp[k] !== undefined) warnings.push(`"input.${k}" is no longer supported and can be removed.`);
      }
      // null/missing -> derived from the Game.log path
      if (inp.actionmaps !== undefined && inp.actionmaps !== null) {
        const problem = localPathProblem(inp.actionmaps) ??
          (/\.xml$/i.test(inp.actionmaps) ? null : "must point to an .xml file.");
        if (problem) errors.push(`"input.actionmaps" ${problem}`);
      }
    }
  }

  // Optional telemetry (game's local gRPC API, see telemetry.js)
  if (config.telemetry !== undefined) {
    const t = config.telemetry;
    if (!isPlainObject(t)) {
      errors.push('"telemetry" must be an object.');
    } else {
      if (t.enabled !== undefined && typeof t.enabled !== "boolean") {
        errors.push('"telemetry.enabled" must be true or false.');
      }
      // Not encrypted - never talk to it across the network
      if (t.address !== undefined && !isLoopbackAddress(t.address)) {
        errors.push('"telemetry.address" must be a local address like "127.0.0.1:2942".');
      }
      if (t.exe !== undefined && t.exe !== null) {
        const problem = localPathProblem(t.exe, "StarCitizen.exe");
        if (problem) errors.push(`"telemetry.exe" ${problem}`);
      }
    }
  }

  // Optional warning lamp row (v2.22): { enabled, lamps: [key | { key, label }] }
  if (config.annunciators !== undefined) {
    const a = config.annunciators;
    if (!isPlainObject(a)) {
      errors.push('"annunciators" must be an object.');
    } else {
      if (a.enabled !== undefined && typeof a.enabled !== "boolean") {
        errors.push('"annunciators.enabled" must be true or false.');
      }
      if (a.lamps !== undefined) {
        if (!Array.isArray(a.lamps) || a.lamps.length === 0) {
          errors.push('"annunciators.lamps" must be a non-empty list.');
        } else {
          const seen = new Set();
          for (const l of a.lamps) {
            const key = typeof l === "string" ? l : isPlainObject(l) ? l.key : undefined;
            if (!ANNUNCIATOR_KEYS.includes(key)) {
              errors.push(`"annunciators.lamps": unknown lamp ${JSON.stringify(key ?? l)} (allowed: ${ANNUNCIATOR_KEYS.join(", ")}).`);
            } else if (seen.has(key)) {
              errors.push(`"annunciators.lamps": "${key}" listed twice.`);
            } else if (isPlainObject(l) && l.label !== undefined && (typeof l.label !== "string" || !l.label.trim())) {
              errors.push(`"annunciators.lamps": label of "${key}" must be a non-empty string.`);
            }
            seen.add(key);
          }
        }
      }
    }
  }

  const seenIds = new Map(); // id -> location where it was first used
  const toggleIds = new Set();
  const requiring = []; // [wRef, widget] - "requires" is checked after all ids are known

  config.pages.forEach((page, pi) => {
    const pageRef = `page ${pi + 1} ("${page?.title ?? page?.id ?? "?"}")`;

    if (!page?.id) errors.push(`${pageRef}: "id" is missing.`);
    if (!page?.title) warnings.push(`${pageRef}: "title" is missing.`);
    if (!Array.isArray(page?.panels) || page.panels.length === 0) {
      errors.push(`${pageRef}: "panels" is missing or empty.`);
      return;
    }

    page.panels.forEach((panel, pli) => {
      const panelRef = `${pageRef} -> panel ${pli + 1} ("${panel?.title ?? panel?.id ?? "?"}")`;

      if (!panel?.id) errors.push(`${panelRef}: "id" is missing.`);
      if (panel?.columns !== undefined && !isPositiveInt(panel.columns)) {
        errors.push(`${panelRef}: "columns" must be a whole number >= 1.`);
      }
      // "rows": widgets flow top-to-bottom, a new column every `rows`
      // widgets (cockpit power columns: +1 / -1 / on-off per system)
      if (panel?.rows !== undefined && !isPositiveInt(panel.rows)) {
        errors.push(`${panelRef}: "rows" must be a whole number >= 1.`);
      }
      // Layout (v2.23): "stack" puts the panel below the previous one,
      // "weight" overrides its column width factor, "columnWidth" the max
      // width of a "rows" column in px
      if (panel?.stack !== undefined) {
        if (typeof panel.stack !== "boolean") errors.push(`${panelRef}: "stack" must be true or false.`);
        else if (panel.stack && pli === 0) errors.push(`${panelRef}: "stack" needs a panel before it on the page.`);
      }
      if (panel?.weight !== undefined && !(typeof panel.weight === "number" && panel.weight > 0 && panel.weight <= 20)) {
        errors.push(`${panelRef}: "weight" must be a number > 0 (column width factor).`);
      }
      if (panel?.spread !== undefined) {
        if (typeof panel.spread !== "boolean") errors.push(`${panelRef}: "spread" must be true or false.`);
        else if (panel.spread && panel.rows !== undefined) {
          errors.push(`${panelRef}: "spread" only applies to panels with "columns".`);
        }
      }
      if (panel?.gap !== undefined) {
        if (!(Number.isInteger(panel.gap) && panel.gap >= 0 && panel.gap <= 12)) {
          errors.push(`${panelRef}: "gap" must be a whole number 0-12 (units of 8 px).`);
        } else if (panel.rows !== undefined) {
          errors.push(`${panelRef}: "gap" only applies to panels with "columns".`);
        }
      }
      if (panel?.columnWidth !== undefined) {
        if (!(Number.isInteger(panel.columnWidth) && panel.columnWidth >= 40 && panel.columnWidth <= 1000)) {
          errors.push(`${panelRef}: "columnWidth" must be a whole number of pixels (40-1000).`);
        } else if (panel.rows === undefined) {
          errors.push(`${panelRef}: "columnWidth" only applies to panels with "rows".`);
        }
      }
      if (!Array.isArray(panel?.widgets) || panel.widgets.length === 0) {
        errors.push(`${panelRef}: "widgets" is missing or empty.`);
        return;
      }

      panel.widgets.forEach((w, wi) => {
        const wRef = `${panelRef} -> widget ${wi + 1} ("${w?.label ?? w?.id ?? "?"}")`;

        if (!w?.id) {
          errors.push(`${wRef}: "id" is missing.`);
        } else if (seenIds.has(w.id)) {
          errors.push(
            `${wRef}: duplicate ID "${w.id}" (already used in ${seenIds.get(w.id)}).`
          );
        } else {
          seenIds.set(w.id, wRef);
          if (w.type === "toggle") toggleIds.add(w.id);
        }

        // "action": the SC action this widget triggers - physical presses
        // of its bindings flip the toggle, "effects" of it apply
        if (w?.action !== undefined && !isActionName(w.action)) {
          errors.push(`${wRef}: "action" must be an SC action name (e.g. "v_power_toggle_weapons").`);
        }

        // "trigger": game action that runs instead of the keys (telemetry 5.0+),
        // toggles may name one per state. The keys are never sent on a tap then
        // (docs/adr/0022), but stay required: old configs and "hold" use them.
        for (const problem of isPlainObject(w) ? statusWidgetProblems(w) : []) errors.push(`${wRef}: ${problem}`);
        if (w?.trigger !== undefined && !Object.hasOwn(KEYLESS_FORBIDDEN, w.type)) {
          const t = w.trigger;
          const perState = typeof t === "object" && t !== null && !Array.isArray(t);
          if (w.type === "boost") errors.push(`${wRef}: "trigger" is not supported on boost widgets.`);
          else if (perState && w.type !== "toggle") errors.push(`${wRef}: "trigger" with "on"/"off" is only supported on toggles.`);
          else if (perState ? !(isActionName(t.on) && isActionName(t.off)) : !isActionName(t)) {
            errors.push(`${wRef}: "trigger" must be an SC action name or, on toggles, { "on": name, "off": name }.`);
          } else if (w.type === "toggle" && w.keys === undefined && w.actionOnly !== true) {
            errors.push(`${wRef}: "trigger" needs "keys" or "actionOnly": true.`);
          }
        }

        // "global": state belongs to the player, not the ship - not reset or
        // swapped on ship changes (camera view, v2.21)
        if (w?.global !== undefined) {
          if (typeof w.global !== "boolean") errors.push(`${wRef}: "global" must be true or false.`);
          else if (w.type !== "toggle" && w.type !== "cycle") errors.push(`${wRef}: "global" is only supported on toggles and cycles.`);
        }

        // "onFoot": widget stays usable while the telemetry says the player
        // is not seated (all others are locked then, v2.20)
        if (w?.onFoot !== undefined && typeof w.onFoot !== "boolean") {
          errors.push(`${wRef}: "onFoot" must be true or false.`);
        }

        // "count" (v2.23, buttons): telemetry number(s) shown on the button
        // (countermeasures left)
        if (w?.count !== undefined) {
          const list = Array.isArray(w.count) ? w.count : [w.count];
          if (w.type !== "button") errors.push(`${wRef}: "count" is only supported on buttons.`);
          else if (!list.length || list.length > 4 || !list.every(isTelemetryPath)) {
            errors.push(`${wRef}: "count" must be a field path (or a list of up to 4) like "weapons.countermeasures.decoy.amount".`);
          }
        }

        // "span" (v2.23): widget spans that many columns of a grid panel
        if (w?.span !== undefined) {
          if (!(Number.isInteger(w.span) && w.span >= 1 && w.span <= 6)) errors.push(`${wRef}: "span" must be a whole number 1-6.`);
          else if (!SPAN_TYPES.includes(w.type)) errors.push(`${wRef}: "span" is only supported on ${SPAN_TYPES.join(", ")}.`);
          else if (panel.rows !== undefined) errors.push(`${wRef}: "span" only applies to panels with "columns".`);
        }

        // "spaceBefore" (v2.23): extra gap above the widget
        if (w?.spaceBefore !== undefined && typeof w.spaceBefore !== "boolean") {
          errors.push(`${wRef}: "spaceBefore" must be true or false.`);
        }

        // "telemetry": live value that overrides the assumed toggle state
        if (w?.telemetry !== undefined) {
          const problem = telemetryBindingProblem(w.telemetry);
          if (w.type !== "toggle") errors.push(`${wRef}: "telemetry" is only supported on toggles.`);
          else if (problem) errors.push(`${wRef}: "telemetry" ${problem}`);
        }

        // "requires": master toggle id (WPN -> POWER). The toggle keeps its
        // state but only shows/acts as ON while the master is on.
        if (w?.requires !== undefined) {
          if (w.type !== "toggle") errors.push(`${wRef}: "requires" is only supported on toggles.`);
          else if (typeof w.requires !== "string") errors.push(`${wRef}: "requires" must be a toggle id.`);
          else requiring.push([wRef, w]);
        }

        if (!VALID_TYPES.includes(w?.type)) {
          errors.push(
            `${wRef}: unknown type "${w?.type}" (allowed: ${VALID_TYPES.join(", ")}).`
          );
        }

        // "cycle" (v2.21): several states the key steps through in order
        // (camera view 1ST -> 3RD -> ...); "initial" = index into "states"
        if (w?.type === "cycle") {
          const st = w.states;
          if (
            !Array.isArray(st) || st.length < 2 || st.length > MAX_CYCLE_STATES ||
            !st.every((x) => typeof x === "string" && x.trim())
          ) {
            errors.push(`${wRef}: "states" must be a list of 2-${MAX_CYCLE_STATES} labels (e.g. ["1ST", "3RD"]).`);
          } else if (new Set(st).size !== st.length) {
            errors.push(`${wRef}: "states" must not contain duplicates.`);
          } else if (
            w.initial !== undefined &&
            !(Number.isInteger(w.initial) && w.initial >= 0 && w.initial < st.length)
          ) {
            errors.push(`${wRef}: "initial" must be a state index 0-${st.length - 1}.`);
          }
        } else if (w?.states !== undefined) {
          errors.push(`${wRef}: "states" is only supported on cycles.`);
        }

        // "initial" is coerced with Boolean() at runtime, so a well-meant
        // string like "false" would silently become true - warn about it.
        if (
          w?.type === "toggle" &&
          w?.initial !== undefined &&
          typeof w.initial !== "boolean"
        ) {
          warnings.push(
            `${wRef}: "initial" should be true or false (got ${JSON.stringify(
              w.initial
            )} - non-empty values count as true).`
          );
        }

        // "accent": color role of the ship theme ("danger", "warn", "active",
        // "line" ...) or a fixed CSS color ("#ff4d4d"). Roles are resolved
        // in the renderer (src/themes), so only the type is checked here.
        if (w?.accent !== undefined && (typeof w.accent !== "string" || !w.accent.trim())) {
          errors.push(
            `${wRef}: "accent" must be a color role (e.g. "danger") or a CSS color (e.g. "#ff4d4d").`
          );
        }

        // Indicator (v2.22): a toggle with "telemetry" and no "keys" only
        // shows the game state (coolers, life support: no keybinds in SC)
        const keyless = w?.actionOnly === true || Object.hasOwn(KEYLESS_FORBIDDEN, w?.type);
        const indicator = !keyless && w?.type === "toggle" && w?.keys === undefined && w?.telemetry !== undefined;
        if (keyless) {
          // checked by statusWidgetProblems
        } else if (indicator) {
          if (w.action !== undefined) errors.push(`${wRef}: "action" needs "keys" (an indicator sends nothing).`);
        } else if (!Array.isArray(w?.keys) || w.keys.length === 0) {
          errors.push(`${wRef}: "keys" is missing or empty.${w?.trigger !== undefined ? ' Without keys "trigger" needs "actionOnly": true.' : ""}`);
        } else {
          for (const k of unknownKeys(w.keys, keyEnum)) {
            errors.push(
              `${wRef}: unknown key "${k}" - see SCANCODES in scancodeSender.js for valid names (e.g. "LeftControl", "F5", "N").`
            );
          }
          if (w.keys.some(isWindowsKey)) errors.push(`${wRef}: Windows keys are not allowed.`);
          if (w.keys.length > 4) {
            warnings.push(`${wRef}: ${w.keys.length} keys at once - unusual, intended?`);
          }
        }

        // "hold" (buttons only): long press on the deck sends hold.keys
        // (default: the widget's keys) held for hold.holdMs - for game
        // actions that trigger on HOLD, e.g. power MAX/MIN
        if (w?.hold !== undefined) {
          const h = w.hold;
          if (w.type !== "button") {
            errors.push(`${wRef}: "hold" is only supported on buttons.`);
          } else if (typeof h !== "object" || h === null || Array.isArray(h)) {
            errors.push(`${wRef}: "hold" must be an object ({ "keys", "holdMs", "label" }).`);
          } else {
            if (h.keys !== undefined) {
              if (!Array.isArray(h.keys) || h.keys.length === 0) {
                errors.push(`${wRef}: "hold.keys" must be a non-empty key list.`);
              } else {
                for (const k of unknownKeys(h.keys, keyEnum)) {
                  errors.push(`${wRef}: unknown key "${k}" in "hold.keys".`);
                }
                if (h.keys.some(isWindowsKey)) errors.push(`${wRef}: Windows keys are not allowed in "hold.keys".`);
              }
            }
            if (
              h.holdMs !== undefined &&
              !(Number.isInteger(h.holdMs) && h.holdMs >= 0 && h.holdMs <= MAX_HOLD_MS)
            ) {
              errors.push(`${wRef}: "hold.holdMs" must be a whole number 0-${MAX_HOLD_MS}.`);
            }
            if (h.label !== undefined && typeof h.label !== "string") {
              errors.push(`${wRef}: "hold.label" must be a string.`);
            }
          }
        }
      });
    });
  });

  // Only a warning: older versions accepted these configs, the editor renames
  // them with the next change (configLayout.js: makeIdsUnique)
  const pageList = config.pages.filter(Boolean);
  const panelList = pageList.flatMap((p) => (Array.isArray(p.panels) ? p.panels : [])).filter(Boolean);
  for (const [kind, items] of [["page", pageList], ["panel", panelList]]) {
    const seen = new Set();
    const twice = new Set();
    for (const { id } of items) {
      if (id && seen.has(id)) twice.add(id);
      seen.add(id);
    }
    for (const id of twice) warnings.push(`duplicate ${kind} id "${id}".`);
  }

  // One level only: a master must not require another toggle itself
  const masters = new Map(requiring.map(([, w]) => [w.id, w.requires]));
  for (const [wRef, w] of requiring) {
    if (w.requires === w.id) errors.push(`${wRef}: "requires" must not point to itself.`);
    else if (!toggleIds.has(w.requires)) errors.push(`${wRef}: "requires": "${w.requires}" is not a toggle id.`);
    else if (masters.has(w.requires)) {
      errors.push(`${wRef}: "requires": "${w.requires}" has a "requires" itself (only one level supported).`);
    }
  }

  // Optional "autoPage" (v2.24): operator mode -> page id
  if (config.autoPage !== undefined) {
    if (!isPlainObject(config.autoPage)) {
      errors.push('"autoPage" must be an object ({ "MINING": "<page id>" }).');
    } else {
      const pageIds = new Set(config.pages.map((p) => p?.id).filter(Boolean));
      for (const [mode, id] of Object.entries(config.autoPage)) {
        if (!OPERATOR_MODES.includes(mode)) {
          errors.push(`"autoPage": unknown mode "${mode}" (allowed: ${OPERATOR_MODES.join(", ")}).`);
        } else if (!pageIds.has(id)) {
          errors.push(`"autoPage.${mode}": ${JSON.stringify(id)} is not a page id.`);
        }
      }
    }
  }

  // Optional "effects": SC action -> toggles it sets to a fixed state
  // ({ "v_flightready": { "once": true, "pwr-all": true } }; "once": only
  // the first trigger per ship counts). Checked after the pages, because
  // the toggle ids must exist.
  if (config.effects !== undefined) {
    if (!isPlainObject(config.effects)) {
      errors.push('"effects" must be an object ({ "<action>": { "<toggle id>": true } }).');
    } else {
      for (const [action, sets] of Object.entries(config.effects)) {
        const ref = `"effects.${action}"`;
        if (!isActionName(action)) {
          errors.push(`${ref}: not a valid SC action name.`);
        } else if (!isPlainObject(sets)) {
          errors.push(`${ref} must be an object of toggle id -> true/false.`);
        } else {
          for (const [id, value] of Object.entries(sets)) {
            if (id === "once") {
              if (typeof value !== "boolean") errors.push(`${ref}: "once" must be true or false.`);
            } else if (typeof value !== "boolean") errors.push(`${ref}: "${id}" must be true or false.`);
            else if (!toggleIds.has(id)) errors.push(`${ref}: "${id}" is not a toggle id.`);
          }
        }
      }
    }
  }

  return { errors, warnings };
}

module.exports = { MAX_CYCLE_STATES, isActionName, isTelemetryPath, isWindowsKey, validateConfig };
