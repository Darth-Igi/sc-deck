#!/usr/bin/env node
// Production build for SC Deck.
//
//   node scripts/build.mjs [options]
//
// Pipeline: clean -> unit tests -> vite build (renderer) -> electron-builder
// (main process + Electron runtime + koffi prebuild). The result is a
// standalone Windows app in release/ that no longer needs node/npm.
//
// Options:
//   --portable    only the standalone .exe (no installer)
//   --installer   only the NSIS setup
//   --dir         only release/win-unpacked (fast, for smoke tests)
//   --public      for others: stops if local logos or ship outlines would be packed
//   --skip-tests  skip the unit tests
//   --skip-clean  keep dist/ and release/ from the previous run
//   --help
//
// Without a target option both targets from electron-builder.yml are built.

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { licenseList } from "./licenseList.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf-8"));

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);

if (has("--help") || has("-h")) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf-8")
    .split("\n")
    .filter((l) => l.startsWith("//"))
    .map((l) => l.replace(/^\/\/ ?/, ""))
    .join("\n"));
  process.exit(0);
}

let step = 0;
const started = Date.now();

function heading(title) {
  step += 1;
  console.log(`\n\x1b[36m[${step}] ${title}\x1b[0m`);
}

function fail(message, err) {
  console.error(`\n\x1b[31mBuild failed: ${message}\x1b[0m`);
  if (err?.message) console.error(err.message);
  process.exit(1);
}

function humanSize(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// ---- 1. Clean -------------------------------------------------------------
// Stale renderer assets would otherwise be packaged alongside the fresh ones,
// and electron-builder happily reuses an old release/ directory.
if (!has("--skip-clean")) {
  heading("Cleaning dist/ and release/");
  for (const dir of ["dist", "release"]) {
    const target = path.join(root, dir);
    try {
      fs.rmSync(target, { recursive: true, force: true });
      console.log(`    removed ${dir}/`);
    } catch (err) {
      // A running app or an open Explorer window locks files on Windows.
      fail(`could not delete ${dir}/ - is the app still running?`, err);
    }
  }
}

// ---- 2. Tests -------------------------------------------------------------
if (!has("--skip-tests")) {
  heading("Running unit tests");
  // Unit tests only - the Python UI tests are run by npm run test:ui.
  try {
    execSync("npm test", { cwd: root, stdio: "inherit" });
  } catch (err) {
    fail("unit tests failed", err);
  }
}

// ---- 3. Renderer ----------------------------------------------------------
heading("Building the renderer (Vite)");
// Local logos and ship outlines (gitignored) are bundled into the renderer:
// a package built here is for this user only, never to be passed on
// (docs/known-limitations.md, docs/adr/0018).
const localAssets = ["src/themes/assets", "src/ships/assets"].flatMap((dir) => {
  const abs = path.join(root, dir);
  return fs.existsSync(abs) ? fs.readdirSync(abs).filter((f) => f.endsWith(".svg")).map((f) => `${dir}/${f}`) : [];
});
if (has("--public") && process.env.SCDECK_SHIP_ASSETS) {
  fail("SCDECK_SHIP_ASSETS names another folder with ship outlines, unset it for a public package");
}
if (localAssets.length && has("--public")) {
  fail(`${localAssets.length} local logo/outline file(s) must not be in a public package (${localAssets[0]}, ...)`);
}
if (localAssets.length) {
  console.warn(
    `    WARNING: ${localAssets.length} local logo/outline file(s) go into this package ` +
      `(${localAssets.slice(0, 3).join(", ")}${localAssets.length > 3 ? ", ..." : ""}). Do not pass it on.`,
  );
}
try {
  const { build: viteBuild } = await import("vite");
  await viteBuild({ configFile: path.join(root, "vite.config.mjs"), logLevel: "info" });
} catch (err) {
  fail("vite build failed", err);
}

const indexHtml = path.join(root, "dist", "index.html");
if (!fs.existsSync(indexHtml)) fail("dist/index.html was not produced");

// Next to the .exe (electron-builder.yml: extraFiles). All runtime packages,
// whether bundled by Vite or packed as node_modules.
try {
  const dirs = execSync("npm ls --omit=dev --all --parseable", { cwd: root, encoding: "utf-8" }).trim().split(/\r?\n/).slice(1);
  const packages = dirs.map((dir) => {
    const { name, version, license } = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf-8"));
    const file = fs.readdirSync(dir).find((f) => /^(licen[sc]e|copying)/i.test(f));
    return { name, version, license, text: file ? fs.readFileSync(path.join(dir, file), "utf-8") : null };
  });
  fs.writeFileSync(path.join(root, "dist", "THIRD-PARTY-LICENSES.txt"), licenseList(packages));
  console.log(`    license texts of ${packages.length} packages`);
} catch (err) {
  fail("could not collect the license texts", err);
}

// ---- 4. Package -----------------------------------------------------------
// Target selection maps onto the win.target list in electron-builder.yml.
const targets = [];
if (has("--portable")) targets.push("portable");
if (has("--installer")) targets.push("nsis");
if (has("--dir")) targets.push("dir");

heading(`Packaging with electron-builder (${targets.join(" + ") || "all targets"})`);
let artifacts = [];
try {
  const { build: ebBuild, Platform, Arch } = await import("electron-builder");
  artifacts = await ebBuild({
    // Windows-only app (SendInput/user32.dll), so the target is fixed.
    publish: "never", // on a tag in CI it would upload by itself
    targets: Platform.WINDOWS.createTarget(targets.length ? targets : null, Arch.x64),
  });
} catch (err) {
  fail("electron-builder failed", err);
}

// ---- 5. Verify ------------------------------------------------------------
// The one packaging mistake that survives every smoke test on the build
// machine: koffi ending up inside app.asar, where its .node cannot be loaded.
// The app then starts fine and only fails on the first key press.
heading("Verifying the package");
const unpackedRoot = path.join(root, "release", "win-unpacked");
if (fs.existsSync(unpackedRoot)) {
  const koffiNode = path.join(
    unpackedRoot,
    "resources/app.asar.unpacked/node_modules/koffi/build/koffi/win32_x64/koffi.node"
  );
  if (fs.existsSync(koffiNode)) {
    console.log("    koffi.node is unpacked - key dispatch will work");
  } else {
    fail(
      "koffi.node is missing from app.asar.unpacked - check asarUnpack in " +
        "electron-builder.yml (the app would start but send no keys)"
    );
  }
  // Main process modules + their runtime dependencies inside app.asar: a
  // missing one only shows on the user's machine (v2.17.2: actionmaps.js).
  // The list follows the require() calls of the telemetry client.
  const { createRequire } = await import("node:module");
  const asar = createRequire(import.meta.url)("@electron/asar");
  const inAsar = new Set(
    asar
      .listPackage(path.join(unpackedRoot, "resources/app.asar"))
      .map((p) => p.replace(/\\/g, "/").replace(/^\//, ""))
  );
  const required = [
    "main.js", "main/configEditor.js", "main/configStore.js", "main/files.js", "main/keyDispatch.js", "main/sources.js", "main/windows.js",
    "preload.js", "configEdit.js", "configLayout.js", "configOptions.js", "configValidation.js", "gamelog.js", "scancodeSender.js",
    "comboPolicy.js", "settings.js", "settingsPreload.js", "editorPreload.js", "actionmaps.js", "telemetry.js", "telemetrySchema.js",
    "node_modules/@grpc/grpc-js/package.json",
    "node_modules/@js-sdsl/ordered-map/package.json",
    "node_modules/protobufjs/package.json",
    "node_modules/protobufjs/ext/descriptor/index.js",
    "node_modules/@protobufjs/utf8/package.json",
  ];
  const missing = required.filter((f) => !inAsar.has(f));
  if (missing.length) {
    fail(`missing from app.asar (check "files" in electron-builder.yml): ${missing.join(", ")}`);
  }
  console.log("    main process modules + telemetry dependencies are packaged");
} else {
  console.log("    skipped (no win-unpacked directory for this target)");
}

// ---- Summary --------------------------------------------------------------
const files = artifacts
  .filter((f) => /\.(exe|msi|zip|blockmap)$/i.test(f) && !f.endsWith(".blockmap"))
  .map((f) => ({ file: f, size: fs.statSync(f).size }));

console.log(`\n\x1b[32mBuild finished in ${((Date.now() - started) / 1000).toFixed(1)}s\x1b[0m`);
console.log(`    version ${pkg.version}`);
for (const { file, size } of files) {
  console.log(`    ${path.relative(root, file)}  (${humanSize(size)})`);
}
if (fs.existsSync(unpackedRoot)) {
  console.log(`    ${path.relative(root, path.join(unpackedRoot, "SC Deck.exe"))}  (unpacked)`);
}
console.log(
  "\nThe portable .exe runs without installation; the config is created on " +
    "first launch at %APPDATA%\\sc-deck\\config.json."
);
