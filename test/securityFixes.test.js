// Regression tests for the review of 2026-12-20: node --test test/securityFixes.test.js
const { test } = require("node:test");
const assert = require("assert");
const { validateConfig } = require("../configValidation");
const { parseActionMaps, resolveBindings } = require("../actionmaps");
const { createGameLogPipeline } = require("../gamelog");
const { createKeySender, SCANCODE_KEY_NAMES } = require("../scancodeSender");

const timed = (fn) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};
const config = (patterns) => ({
  pages: [{ id: "p", title: "P", panels: [{ id: "x", widgets: [{ type: "button", id: "b", label: "B", keys: ["N"] }] }] }],
  gamelog: { patterns },
});
const errorsOf = (patterns) => validateConfig(config(patterns), SCANCODE_KEY_NAMES).errors;

test("validating a pattern never runs it", () => {
  const evil = "(|)".repeat(100) + "x"; // blocks for ages on an empty string
  assert.ok(timed(() => errorsOf({ vehicleDestruction: evil })) < 500);
});

test("capture groups: named ones count, lookarounds, classes and escapes do not", () => {
  for (const ok of ["(a)", "(?<n>a)", "[(](a)", "\\((a)"]) assert.deepStrictEqual(errorsOf({ vehicleDestruction: ok }), [], ok);
  for (const bad of ["(?=a)", "(?!a)", "(?<=a)b", "(?<!a)b", "(?:a)", "[(]a[)]", "\\(a\\)", "[\\](]"]) {
    assert.strictEqual(errorsOf({ vehicleDestruction: bad }).length, 1, bad);
  }
});

test("actionmaps.xml with unfinished tags is parsed in linear time", () => {
  for (const tag of ["<options ", "<action name=\"x\"><rebind ", "<action "]) {
    const xml = tag.repeat(Math.ceil(1e6 / tag.length));
    assert.ok(timed(() => parseActionMaps(xml)) < 1000, tag);
  }
  const one = `<action name="x">${"<rebind ".repeat(1e5)}</action>`;
  assert.ok(timed(() => parseActionMaps(one)) < 1000, "many rebinds in one action");
});

test("an action named like a prototype member has only its own bindings", () => {
  const parsed = parseActionMaps('<action name="v_power_toggle"><rebind input="js1_constructor"/></action>');
  const { bindings, warnings } = resolveBindings(parsed, ["v_power_toggle", "constructor", "toString"]);
  structuredClone(bindings);
  assert.deepStrictEqual(bindings, { v_power_toggle: [], constructor: [], toString: [] });
  assert.deepStrictEqual(warnings, []);
});

test("a pattern that is slow on every line is switched off as a whole", () => {
  const pipeline = createGameLogPipeline({ patterns: { vehicleDestruction: "(a+)+$" }, onEvent: () => {} });
  let n = 14; // find a length that stays below the limit per line
  const slow = () => "a".repeat(n) + "!";
  while (n < 26 && timed(() => /(a+)+$/i.test(slow())) < 10) n += 1;
  const total = timed(() => {
    for (let i = 1; i <= 300; i++) pipeline.feedLine(slow(), i);
  });
  assert.ok(total < 2000, `${Math.round(total)} ms`);
});

test("releaseAll: a refused release is reported and retried", async () => {
  let refuse = true;
  const ups = [];
  const sender = createKeySender({
    sleep: async () => {},
    sendEvent: (ev) => {
      if (!ev.up) return;
      if (refuse && ev.name === "LeftShift") throw new Error("refused");
      ups.push(ev.name);
    },
  });
  await sender.pressCombo(["LeftShift", "F5"]);
  assert.strictEqual(sender.releaseAll(), false);
  assert.deepStrictEqual(ups, ["F5"]);
  refuse = false;
  assert.strictEqual(sender.releaseAll(), true);
  assert.deepStrictEqual(ups, ["F5", "LeftShift"]);
});
