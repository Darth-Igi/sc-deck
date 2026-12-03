// Mini test suite without a framework: node test/displayValues.test.mjs
import assert from "assert";
import { boostOf, countsOf, formatCounts, isEmpty, BOOST_PATH } from "../src/displayValues.js";

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};

test("boost: unknown without reserves, else clamped values", () => {
  assert.strictEqual(boostOf({}), null);
  assert.strictEqual(boostOf(null), null);
  assert.deepStrictEqual(boostOf({ [`${BOOST_PATH}.reserves`]: 0.78 }), { reserves: 0.78, engaged: false, critical: false });
  assert.deepStrictEqual(
    boostOf({ [`${BOOST_PATH}.reserves`]: 1.2, [`${BOOST_PATH}.engaged`]: true, [`${BOOST_PATH}.critical`]: true }),
    { reserves: 1, engaged: true, critical: true },
  );
});

test("counts: one per path, null = unknown, none without count", () => {
  const D = "weapons.countermeasures.decoy.amount";
  const N = "weapons.countermeasures.noise.amount";
  assert.strictEqual(countsOf({ label: "X" }, { [D]: 4 }), null);
  assert.deepStrictEqual(countsOf({ count: D }, { [D]: 48 }), [48]);
  assert.deepStrictEqual(countsOf({ count: [D, N] }, { [D]: 48 }), [48, null]);
  assert.strictEqual(formatCounts([48, null]), "48 · --");
});

test("empty: all known counts 0; unknown is not empty", () => {
  assert.ok(isEmpty([0]));
  assert.ok(isEmpty([0, 0]));
  assert.ok(!isEmpty([0, 5]));
  assert.ok(!isEmpty([null]));
  assert.ok(!isEmpty([0, null]));
  assert.ok(!isEmpty(null));
});

console.log(`\n${passed} tests passed`);
