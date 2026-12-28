#!/usr/bin/env node
// Runs all Playwright suites (test/*.test.py) against a fresh dist/ build.
//
//   node scripts/test-ui.mjs        (npm run test:ui)
//
// Builds once, then runs the suites one after the other: a failing suite
// does not stop the rest, all failures are listed at the end.
// PYTHON overrides the interpreter (default: "python").

import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const python = process.env.PYTHON || "python";
// The suites print "✓", which a Windows console (cp1252) cannot encode.
const env = { ...process.env, PYTHONIOENCODING: "utf-8" };

// Built without the user's local ship outlines (src/ships/assets, docs/adr/0018):
// the suites expect the own base shapes. shipOutline.render.test.py builds itself.
const noShips = fs.mkdtempSync(path.join(os.tmpdir(), "scdeck-no-ships-"));
try {
  execSync("npm run build", { cwd: root, stdio: "inherit", env: { ...process.env, SCDECK_SHIP_ASSETS: noShips } });
} catch {
  console.error("\nUI tests not run: the build failed");
  process.exit(1);
} finally {
  fs.rmdirSync(noShips);
}

const suites = fs.readdirSync(path.join(root, "test")).filter((f) => f.endsWith(".test.py")).sort();
if (!suites.length) {
  console.error("No UI suites found in test/");
  process.exit(1);
}

const failed = [];
for (const suite of suites) {
  console.log(`\n=== ${suite}`);
  const { status, signal, error } = spawnSync(python, [path.join("test", suite)], { cwd: root, env, stdio: "inherit" });
  if (status !== 0) failed.push(`${suite} (${error?.message ?? signal ?? `exit code ${status}`})`);
}

console.log(`\n${suites.length - failed.length}/${suites.length} UI suites passed`);
if (failed.length) {
  console.error(`Failed:\n${failed.map((f) => `  - ${f}`).join("\n")}`);
  process.exitCode = 1;
}
