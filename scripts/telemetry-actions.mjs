// Lists the game actions that Star Citizen 5.0+ accepts over the telemetry API.
//
//   npm run telemetry:actions [-- --exe <StarCitizen.exe>]
//
// Only asks for the list (ListTriggerableActions), triggers nothing. In the
// game options "Game Telemetry" and "Game Telemetry Actions" must be on. The
// list may depend on the situation: run it while sitting in the pilot seat.
// Output: console and recordings/actions-<build>-<time>.json
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { exePath, readPassphrase } from "./telemetry-cli.mjs";

const require = createRequire(import.meta.url);
const { loadSchemaFromExe } = require("../telemetrySchema.js");
const { createTelemetryClient } = require("../telemetry.js");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const exe = exePath();
console.log(`Schema aus ${exe} …`);
const { version, root } = loadSchemaFromExe(exe);
const passphrase = await readPassphrase();

const client = createTelemetryClient({ loadSchema: async () => root, passphrase });
try {
  const actions = await client.listActions();
  const byCategory = {};
  for (const a of actions) (byCategory[a.category || "?"] ??= []).push(a);
  for (const [category, list] of Object.entries(byCategory).sort()) {
    console.log(`\n${category} (${list.length})`);
    for (const a of list) console.log(`  ${a.name}${a.holdable ? "  [halten]" : ""}`);
  }
  const dir = path.join(ROOT, "recordings");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const file = path.join(dir, `actions-${version}-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ build: version, actions }, null, 2));
  console.log(`\n${actions.length} Aktionen, gespeichert in ${path.relative(ROOT, file)}`);
} catch (err) {
  console.error(`\nKeine Liste: ${err.message}`);
  console.error("Läuft das Spiel, sind Game Telemetry und Game Telemetry Actions an, stimmt die Passphrase?");
  process.exitCode = 1;
} finally {
  client.stop();
}
