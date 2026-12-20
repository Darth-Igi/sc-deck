#!/usr/bin/env node
// Stop hook: with changed code or config files the agent may only finish
// while the unit tests are green. Exit code 2 = keep working, stderr goes
// back to the agent.

import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const RELEVANT = /\.(m?js|cjs|jsx|json|ya?ml|html|css|py)$|^test\/fixtures\//;
const MAX_OUTPUT = 6000;

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
// Already continuing because of this hook: let the agent stop, or a test it
// cannot fix would loop forever.
if (JSON.parse(raw || "{}").stop_hook_active) process.exit(0);

// "XY path" entries, NUL-separated; a rename adds its old path as an entry.
const changed = execFileSync("git", ["status", "--porcelain", "-z", "--untracked-files=all"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .map((entry) => entry.replace(/^[ MADRCUT?!]{2} /, ""))
  .filter((file) => RELEVANT.test(file));
if (!changed.length) process.exit(0);

const result = spawnSync("npm test", { cwd: root, shell: true, encoding: "utf8" });
if (result.status !== 0) {
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const summary = output.lastIndexOf("failing tests:");
  const failures = summary < 0 ? output.slice(-MAX_OUTPUT) : output.slice(summary, summary + MAX_OUTPUT);
  console.error(`npm test fails with the current changes. Fix the cause, or tell the user why it stays red.\n\n${failures}`);
  process.exit(2);
}
