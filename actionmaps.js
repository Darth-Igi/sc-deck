// Star Citizen joystick bindings -> joystick buttons per SC action
// (Phase C of power tracking).
//
// SC stores only the bindings the player CHANGED in
// <LIVE>\user\client\0\Profiles\default\actionmaps.xml:
//   <options type="joystick" instance="2" Product="VKBsim ... {3201231D-...}">
//   <action name="v_power_toggle"><rebind input="js2_button11" /></action>
// Keyboard (kb), mouse and gamepad bindings are ignored: the deck does not
// listen to the keyboard (docs/adr/0013).
//
// Joystick instances (js1, js2 ...) are matched to devices via the product
// GUID ({PPPPVVVV-...} = product, vendor), which the Gamepad API reports too
// - so the deck does not depend on SC's instance numbering.
//
// Electron-free and unit-tested (test/actionmaps.test.js).

"use strict";

const path = require("path");

const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};

/**
 * Raw parse: joystick devices per instance + rebind inputs per action.
 * The file is machine-written with a fixed shape, so a tag scan is enough.
 * @returns {{ joysticks: Object<number, {name, product, vendor}>, rebinds: Object<string, string[]> }}
 */
function parseActionMaps(xml) {
  const joysticks = {};
  for (const [tag] of xml.matchAll(/<options\b[^<>]*>/g)) {
    if (attr(tag, "type") !== "joystick") continue;
    const product = attr(tag, "Product");
    const guid = product && /\{([0-9a-f]{4})([0-9a-f]{4})-/i.exec(product);
    if (!guid) continue; // empty instance slot
    joysticks[Number(attr(tag, "instance"))] = {
      name: product.replace(/\{.*\}/, "").trim(),
      product: guid[1].toLowerCase(),
      vendor: guid[2].toLowerCase(),
    };
  }

  const rebinds = Object.create(null); // names from a file: no prototype members
  // an action may appear in several actionmaps -> inputs are collected
  // (split instead of one regex over the file: linear even without end tags)
  for (const part of xml.split(/<action\s+/).slice(1)) {
    const head = /^name="([^"]+)"\s*>/.exec(part);
    const end = part.indexOf("</action>");
    if (!head || end === -1) continue;
    const inputs = [...part.slice(head[0].length, end).matchAll(/<rebind\b[^<>]*>/g)].map(([tag]) => attr(tag, "input"));
    (rebinds[head[1]] ??= []).push(...inputs.filter((i) => i !== null));
  }
  return { joysticks, rebinds };
}

/**
 * Joystick buttons for the given actions:
 *   { [action]: [{ product, vendor, button }] }
 * @param {ReturnType<parseActionMaps> | null} parsed  null = no actionmaps.xml
 * @param {string[]} actions
 * @returns {{ bindings: object, warnings: string[] }}
 */
function resolveBindings(parsed, actions) {
  const bindings = Object.create(null);
  const warnings = [];
  for (const action of actions) {
    const list = [];
    for (const input of parsed?.rebinds[action] ?? []) {
      // axes, hats and unbound entries ("js1_ ") are not trackable as presses
      const m = /^js(\d+)_button(\d+)\s*$/.exec(input);
      if (!m) continue;
      const device = parsed.joysticks[Number(m[1])];
      if (!device) {
        warnings.push(`${action}: js${m[1]} has no device in actionmaps.xml`);
        continue;
      }
      list.push({ product: device.product, vendor: device.vendor, button: Number(m[2]) });
    }
    bindings[action] = list;
  }
  return { bindings: { ...bindings }, warnings };
}

/** actionmaps.xml next to the game's Game.log (LIVE folder). */
function actionmapsPathFor(gamelogPath) {
  return path.join(path.dirname(gamelogPath), "user", "client", "0", "Profiles", "default", "actionmaps.xml");
}

/** SC actions referenced by the config: widget "action" + "effects" keys. */
function actionsOfConfig(config) {
  const actions = new Set(Object.keys(config.effects ?? {}));
  for (const page of config.pages ?? []) {
    for (const panel of page.panels ?? []) {
      for (const w of panel.widgets ?? []) if (w.action) actions.add(w.action);
    }
  }
  return [...actions];
}

module.exports = {
  parseActionMaps,
  resolveBindings,
  actionmapsPathFor,
  actionsOfConfig,
};
