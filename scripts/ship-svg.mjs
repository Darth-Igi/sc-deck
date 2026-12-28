#!/usr/bin/env node
// Ship outline from a 3D model: GLB -> src/ships/assets/<CLASS>.svg
// (docs/adr/0018, format and use: docs/ship-themes.md "Silhouetten").
//
//   npm run ship:svg -- <model.glb> [CLASS] [options]
//
// CLASS = vehicle class as in the status bar, with underscores
// (AEGS_Gladius); default: the file name. A prefix is enough for all variants.
// The target folder is gitignored: outlines of game models stay local.
//
// Options:
//   --nose -z|+z|-x|+x   where the nose points in the file (default -z)
//   --hide <regex>       leave out nodes by name, children included
//                        (default: extended landing gear, not its doors)
//   --lines <n>          max. number of panel lines (default 900, 0 = none)
//   --min-line <px>      drop shorter lines (default 18, more = calmer)
//   --crease <deg>       edge angle that makes a line (default 35)
//   --out <file>         other target file
//   --list               only print the node names (for --hide)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO, Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { DEFAULTS, trianglesToSvg } from "./shipSvg.mjs";

const HIDE = "landing_?gear(?!.*door)";
const USAGE =
  "npm run ship:svg -- <model.glb> [CLASS] [--nose -z|+z|-x|+x] [--hide regex] [--lines n] " +
  "[--min-line px] [--crease deg] [--out file] [--list]";

// image axes (x right, y to the tail, z up) from glTF (y up), per nose direction
const VIEWS = {
  "-z": ([x, y, z]) => [x, z, y],
  "+z": ([x, y, z]) => [-x, -z, y],
  "+x": ([x, y, z]) => [z, -x, y],
  "-x": ([x, y, z]) => [-z, x, y],
};

/**
 * Why a file cannot be read safely, null if it can: only binary glTF (GLB)
 * whose buffers and images are embedded. An external uri would make the
 * reader open other files - on Windows also \\host\share paths (SMB).
 */
export function glbProblem(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (b.length < 20 || b.toString("latin1", 0, 4) !== "glTF") return "not a GLB file (binary glTF)";
  const jsonLength = b.readUInt32LE(12);
  if (b.toString("latin1", 16, 20) !== "JSON" || 20 + jsonLength > b.length) return "GLB without JSON chunk";
  let json;
  try {
    json = JSON.parse(b.toString("utf8", 20, 20 + jsonLength));
  } catch {
    return "GLB with broken JSON chunk";
  }
  const external = [...(json.buffers ?? []), ...(json.images ?? [])].some(
    (r) => typeof r?.uri === "string" && !r.uri.startsWith("data:"),
  );
  return external ? "model refers to external files (uri) - only self-contained GLB files are read" : null;
}

/** Triangles of the visible scene in image axes: { tris: Float32Array, names }. */
export async function readTriangles(file, { nose = "-z", hide = HIDE } = {}) {
  const view = VIEWS[nose];
  if (!view) throw new Error(`--nose must be one of ${Object.keys(VIEWS).join(", ")}`);
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const bytes = fs.readFileSync(file);
  const problem = glbProblem(bytes);
  if (problem) throw new Error(`${file}: ${problem}`);
  // readBinary, not read(file): it never opens other files
  const doc = await io.readBinary(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  const hidden = hide ? new RegExp(hide, "i") : null;
  const out = [];
  const names = [];
  const el = [0, 0, 0];

  // names of hidden nodes and their children still count (--list helps to pick --hide)
  const listNames = (node) => {
    if (node.getName()) names.push(node.getName());
    node.listChildren().forEach(listNames);
  };
  const visit = (node) => {
    const name = node.getName();
    if (hidden && hidden.test(name)) return listNames(node);
    if (name) names.push(name);
    const m = node.getWorldMatrix();
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      if (prim.getMode() !== Primitive.Mode.TRIANGLES) continue;
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      const idx = prim.getIndices();
      const n = idx ? idx.getCount() : pos.getCount();
      for (let i = 0; i < n - (n % 3); i++) {
        const [x, y, z] = pos.getElement(idx ? idx.getScalar(i) : i, el);
        out.push(
          ...view([
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14],
          ]),
        );
      }
    }
    node.listChildren().forEach(visit);
  };
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  scene?.listChildren().forEach(visit);
  return { tris: Float32Array.from(out), names };
}

/** Command line -> options; throws on invalid input. */
export function parseArgs(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--list" || a === "--help") opt[a.slice(2)] = true;
    else if (a.startsWith("--")) {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      opt[a.slice(2)] = argv[++i];
    } else pos.push(a);
  }
  const file = pos[0] ?? null;
  const cls = pos[1] ?? (file ? path.basename(file, path.extname(file)) : null);
  if (cls !== null && !/^[A-Za-z0-9_]+$/.test(cls)) {
    throw new Error(`"${cls}" is not a vehicle class (letters, digits, underscores)`);
  }
  const nose = opt.nose ?? "-z";
  if (!(nose in VIEWS)) throw new Error(`--nose must be one of ${Object.keys(VIEWS).join(", ")}`);
  const num = (key, fallback) => {
    if (opt[key] === undefined) return fallback;
    const v = Number(opt[key]);
    if (opt[key] === "" || !Number.isFinite(v) || v < 0) throw new Error(`--${key} must be a number >= 0`);
    return v;
  };
  return {
    file,
    cls,
    nose,
    hide: opt.hide ?? HIDE,
    lines: num("lines", DEFAULTS.maxLines),
    minLine: num("min-line", DEFAULTS.minLine),
    crease: num("crease", DEFAULTS.crease),
    out: opt.out ?? null,
    list: Boolean(opt.list),
    help: Boolean(opt.help),
  };
}

async function main(argv) {
  const a = parseArgs(argv);
  if (!a.file || a.help) {
    console.log(USAGE);
    process.exit(a.help ? 0 : 1);
  }
  const { tris, names } = await readTriangles(a.file, { nose: a.nose, hide: a.hide });
  if (a.list) return console.log(names.join("\n"));
  const res = trianglesToSvg(tris, { maxLines: a.lines, minLine: a.minLine, crease: a.crease });
  const target = a.out || fileURLToPath(new URL(`../src/ships/assets/${a.cls}.svg`, import.meta.url));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, res.svg);
  console.log(`${tris.length / 9} triangles -> ${res.lines} lines, ${(res.svg.length / 1024).toFixed(0)} KB: ${target}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
