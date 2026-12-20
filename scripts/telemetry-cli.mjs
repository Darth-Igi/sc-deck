// Shared by the telemetry command line scripts: exe path and passphrase.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { exePathFromGameLog } = require("../telemetrySchema.js");
const { passphraseProblem } = require("../telemetry.js");
const { localPathProblem } = require("../settings.js");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** --exe, else StarCitizen.exe next to the Game.log of the app settings or config. */
export function exePath() {
  const i = process.argv.indexOf("--exe");
  const exe = i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : defaultExe();
  const problem = localPathProblem(path.win32.normalize(exe), "StarCitizen.exe");
  if (problem) {
    console.error(`StarCitizen.exe: ${problem}`);
    process.exit(1);
  }
  return exe;
}

function defaultExe() {
  const read = (file) => {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  };
  const settings = process.env.APPDATA && read(path.join(process.env.APPDATA, "sc-deck", "settings.json"));
  const gamelog = settings?.gamelogPath || read(path.join(ROOT, "config.json"))?.gamelog?.path;
  return gamelog
    ? exePathFromGameLog(gamelog)
    : "C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\Bin64\\StarCitizen.exe";
}

/**
 * Passphrase of the game options: SC_TELEMETRY_PASSPHRASE or a hidden prompt.
 * Deliberately no command line option - it would end up in the shell history.
 */
export async function readPassphrase() {
  let value = process.env.SC_TELEMETRY_PASSPHRASE;
  if (value === undefined && process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const prompt = "Telemetrie-Passphrase (Eingabe bleibt unsichtbar, leer = ohne): ";
    value = await new Promise((resolve) => {
      rl.question(prompt, resolve);
      rl._writeToOutput = () => {}; // no echo
    });
    rl.close();
    console.log();
  }
  value = (value ?? "").trim();
  if (!value) return null;
  const problem = passphraseProblem(value);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  return value;
}

export function authMetadata(grpc, passphrase) {
  const metadata = new grpc.Metadata();
  if (passphrase) metadata.set("authorization", `Bearer ${passphrase}`);
  return metadata;
}
