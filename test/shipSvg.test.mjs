// Unit tests: node --test test/shipSvg.test.mjs
// Converter GLB -> SVG top view for local ship outlines (ADR 0018).
// Spec: docs/ship-themes.md ("Silhouetten", Konverter).
// Fixtures are own mini models built here (no game models); GLB files go to a
// temp directory, never to src/ships/assets/.
import { test, after } from "node:test";
import assert from "assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseShipSvg } from "../src/themes/silhouettes.js";

// Loaded per test, so every test is red on its own while the module is missing
const loadSvg = () => import("../scripts/shipSvg.mjs");
const loadCli = () => import("../scripts/ship-svg.mjs");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "scripts", "ship-svg.mjs");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "scdeck-shipsvg-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

// ---- geometry helpers (converter space: x right, y to the stern, z up) ------

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Triangle a,b,c with its normal turned towards `out` (outward winding). */
function tri(a, b, c, out) {
  const n = cross(sub(b, a), sub(c, a));
  return dot(n, out) >= 0 ? [...a, ...b, ...c] : [...a, ...c, ...b];
}
const quad = (a, b, c, d, out) => [...tri(a, b, c, out), ...tri(a, c, d, out)];

/** Closed box with outward winding, 12 triangles. */
function box(x0, y0, z0, x1, y1, z1) {
  const p = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
  return [
    ...quad(p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0), [0, 0, -1]),
    ...quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), [0, 0, 1]),
    ...quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), [0, -1, 0]),
    ...quad(p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1), [0, 1, 0]),
    ...quad(p(0, 0, 0), p(0, 1, 0), p(0, 1, 1), p(0, 0, 1), [-1, 0, 0]),
    ...quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1), [1, 0, 0]),
  ];
}

/** Closed wedge, nose at (0,0,0) pointing to small y, 20 long, 10 wide. */
function wedge() {
  const nose = [0, 0, 0];
  const rl = [-5, 20, 0];
  const rr = [5, 20, 0];
  const rt = [0, 20, 2];
  const c = [0, 15, 0.5];
  const out = (...pts) => sub(pts.reduce((s, q) => [s[0] + q[0] / 3, s[1] + q[1] / 3, s[2] + q[2] / 3], [0, 0, 0]), c);
  return [
    ...tri(nose, rl, rr, out(nose, rl, rr)),
    ...tri(nose, rl, rt, out(nose, rl, rt)),
    ...tri(nose, rr, rt, out(nose, rr, rt)),
    ...tri(rl, rr, rt, out(rl, rr, rt)),
  ];
}

/** Open gable roof 20 wide, 40 long, ridge along y at x=0, faces facing up. */
function roof(slopeDeg, segments = 1) {
  const h = 10 * Math.tan((slopeDeg * Math.PI) / 180);
  const out = [];
  for (let s = 0; s < segments; s++) {
    const y0 = (40 * s) / segments;
    const y1 = (40 * (s + 1)) / segments;
    out.push(...quad([-10, y0, 0], [0, y0, h], [0, y1, h], [-10, y1, 0], [-1, 0, 6]));
    out.push(...quad([0, y0, h], [10, y0, 0], [10, y1, 0], [0, y1, h], [1, 0, 6]));
  }
  return out;
}

const plate = () => box(0, 0, 10, 100, 200, 12);
const f32 = (...parts) => new Float32Array(parts.flat());

// ---- svg helpers ---------------------------------------------------------------

function pathsOf(svg, cls) {
  const out = [];
  for (const m of svg.matchAll(/<path\b[^>]*>/gi)) {
    const classes = (m[0].match(/\bclass\s*=\s*"([^"]*)"/)?.[1] ?? "").split(/\s+/);
    const d = m[0].match(/\bd\s*=\s*"([^"]*)"/)?.[1];
    if (classes.includes(cls)) out.push(d);
  }
  return out;
}

function viewBoxOf(svg) {
  const tag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? "";
  const v = tag.match(/\bviewBox\s*=\s*"([^"]*)"/)?.[1];
  assert.ok(v, "svg has a viewBox");
  return v.trim().split(/[\s,]+/).map(Number);
}

/** Points of a polyline path (M/L/H/V/Z, absolute or relative); subpath count. */
function pointsOf(d) {
  const tokens = d.match(/[A-Za-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
  const pts = [];
  let subpaths = 0;
  let cmd = "M";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let i = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case "M": {
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        sx = cx;
        sy = cy;
        subpaths++;
        pts.push([cx, cy]);
        cmd = rel ? "l" : "L";
        break;
      }
      case "L": {
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        pts.push([cx, cy]);
        break;
      }
      case "H": {
        const x = num();
        cx = rel ? cx + x : x;
        pts.push([cx, cy]);
        break;
      }
      case "V": {
        const y = num();
        cy = rel ? cy + y : y;
        pts.push([cx, cy]);
        break;
      }
      case "Z":
        cx = sx;
        cy = sy;
        break;
      default:
        throw new Error(`unexpected path command ${cmd} (test helper expects polylines)`);
    }
  }
  return { pts, subpaths };
}

const totalChars = (svg) => [...pathsOf(svg, "hull"), ...pathsOf(svg, "detail")].reduce((s, d) => s + d.length, 0);

// ---- DEFAULTS ------------------------------------------------------------------

test("DEFAULTS: size 1600, out 1000, crease 35, minLine 18, spacing 4, maxLines 900, maxChars 200000", async () => {
  const { DEFAULTS } = await loadSvg();
  assert.deepStrictEqual(
    { ...DEFAULTS },
    { size: 1600, out: 1000, crease: 35, minLine: 18, spacing: 4, maxLines: 900, maxChars: 200000 },
  );
});

// ---- trianglesToSvg: frame and orientation ----------------------------------

test("trianglesToSvg: returns { svg, hulls, lines } with numbers and a string", async () => {
  const { trianglesToSvg } = await loadSvg();
  const r = trianglesToSvg(f32(wedge()));
  assert.strictEqual(typeof r.svg, "string");
  assert.ok(Number.isInteger(r.hulls) && r.hulls >= 1, `hulls ${r.hulls}`);
  assert.ok(Number.isInteger(r.lines) && r.lines >= 0, `lines ${r.lines}`);
});

test("trianglesToSvg: viewBox 0 0 W H, longer side = out (1000), aspect ratio of the top view", async () => {
  const { trianglesToSvg } = await loadSvg();
  const [x, y, w, h] = viewBoxOf(trianglesToSvg(f32(wedge())).svg); // 10 wide, 20 long
  assert.strictEqual(x, 0);
  assert.strictEqual(y, 0);
  assert.strictEqual(Math.max(w, h), 1000);
  assert.strictEqual(h, 1000, "longer side is the length (y)");
  assert.ok(Math.abs(w / h - 0.5) < 0.05, `ratio ${w / h}`);
});

test("trianglesToSvg: a wide model gets the width as the longer side", async () => {
  const { trianglesToSvg } = await loadSvg();
  const [, , w, h] = viewBoxOf(trianglesToSvg(f32(box(0, 0, 0, 40, 10, 3))).svg);
  assert.strictEqual(w, 1000);
  assert.ok(Math.abs(h / w - 0.25) < 0.05, `ratio ${h / w}`);
});

test("trianglesToSvg: option out sets the longer side", async () => {
  const { trianglesToSvg } = await loadSvg();
  const [, , w, h] = viewBoxOf(trianglesToSvg(f32(wedge()), { out: 400 }).svg);
  assert.strictEqual(Math.max(w, h), 400);
});

test("trianglesToSvg: output passes parseShipSvg", async () => {
  const { trianglesToSvg } = await loadSvg();
  for (const tris of [wedge(), box(0, 0, 0, 10, 30, 4), [...plate(), ...box(40, 80, 12, 60, 120, 20)]]) {
    const { svg } = trianglesToSvg(f32(tris));
    assert.ok(parseShipSvg(svg), svg.slice(0, 200));
  }
});

test("trianglesToSvg: exactly one hull path and at most one detail path", async () => {
  const { trianglesToSvg } = await loadSvg();
  const { svg } = trianglesToSvg(f32(plate(), box(40, 80, 12, 60, 120, 20), box(10, 10, 12, 20, 30, 15)));
  assert.strictEqual(pathsOf(svg, "hull").length, 1);
  assert.ok(pathsOf(svg, "detail").length <= 1);
});

test("trianglesToSvg: nose (smallest y) on top, centred in x", async () => {
  const { trianglesToSvg } = await loadSvg();
  const { svg } = trianglesToSvg(f32(wedge()));
  const [, , w, h] = viewBoxOf(svg);
  const { pts } = pointsOf(pathsOf(svg, "hull")[0]);
  const top = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
  assert.ok(top[1] < h * 0.1, `top point y ${top[1]} of ${h}`);
  assert.ok(Math.abs(top[0] - w / 2) < w * 0.05, `top point x ${top[0]} of ${w}`);
  // the stern (wide end) is at the bottom
  const low = pts.filter((p) => p[1] > h * 0.9);
  assert.ok(low.some((p) => p[0] < w * 0.2) && low.some((p) => p[0] > w * 0.8), "wide stern at the bottom");
});

test("trianglesToSvg: x to the right is not mirrored", async () => {
  const { trianglesToSvg } = await loadSvg();
  // body 10 wide, 40 long; stub on the right (+x) at the front
  const { svg } = trianglesToSvg(f32(box(-5, 0, 0, 5, 40, 3), box(5, 0, 0, 15, 5, 3)));
  const [, , w, h] = viewBoxOf(svg);
  const { pts } = pointsOf(pathsOf(svg, "hull")[0]);
  const right = pts.filter((p) => p[0] > w * 0.8);
  assert.ok(right.length > 0, "points on the right");
  assert.ok(right.every((p) => p[1] < h * 0.3), "the right stub sits at the front");
});

test("trianglesToSvg: scale and position of the input do not matter (any unit)", async () => {
  const { trianglesToSvg } = await loadSvg();
  const base = wedge();
  const moved = base.map((v, i) => (i % 3 === 0 ? v * 100 + 500 : i % 3 === 1 ? v * 100 - 300 : v * 100));
  const a = trianglesToSvg(f32(base));
  const b = trianglesToSvg(f32(moved));
  assert.deepStrictEqual(viewBoxOf(b.svg), viewBoxOf(a.svg));
  assert.strictEqual(b.hulls, a.hulls);
});

// ---- hull ----------------------------------------------------------------------

test("trianglesToSvg: a single part gives one hull loop", async () => {
  const { trianglesToSvg } = await loadSvg();
  const r = trianglesToSvg(f32(box(0, 0, 0, 10, 30, 4)));
  assert.strictEqual(pointsOf(pathsOf(r.svg, "hull")[0]).subpaths, 1);
  assert.strictEqual(r.hulls, 1);
});

test("trianglesToSvg: two separate parts give several loops in the one hull path", async () => {
  const { trianglesToSvg } = await loadSvg();
  const r = trianglesToSvg(f32(box(0, 0, 0, 10, 30, 4), box(30, 0, 0, 40, 30, 4)));
  const hulls = pathsOf(r.svg, "hull");
  assert.strictEqual(hulls.length, 1);
  assert.ok(pointsOf(hulls[0]).subpaths >= 2, hulls[0]);
  assert.ok(r.hulls >= 2, `hulls ${r.hulls}`);
});

// ---- detail lines --------------------------------------------------------------

test("trianglesToSvg: edges of a raised box on a plate become detail lines", async () => {
  const { trianglesToSvg } = await loadSvg();
  const r = trianglesToSvg(f32(plate(), box(40, 80, 12, 60, 120, 20)));
  assert.ok(r.lines >= 1, `lines ${r.lines}`);
  assert.strictEqual(pathsOf(r.svg, "detail").length, 1);
  assert.ok(parseShipSvg(r.svg).details.length === 1);
});

test("trianglesToSvg: raised box gives more lines than the plate alone", async () => {
  const { trianglesToSvg } = await loadSvg();
  const alone = trianglesToSvg(f32(plate())).lines;
  const withBox = trianglesToSvg(f32(plate(), box(40, 80, 12, 60, 120, 20))).lines;
  assert.ok(withBox > alone, `${withBox} > ${alone}`);
});

test("trianglesToSvg: a box hidden under a plate adds no lines", async () => {
  const { trianglesToSvg } = await loadSvg();
  const alone = trianglesToSvg(f32(plate()));
  const hidden = trianglesToSvg(f32(plate(), box(30, 60, 0, 70, 140, 5)));
  assert.strictEqual(hidden.lines, alone.lines);
  assert.deepStrictEqual(pathsOf(hidden.svg, "detail"), pathsOf(alone.svg, "detail"));
});

test("trianglesToSvg: duplicate geometry adds no lines", async () => {
  const { trianglesToSvg } = await loadSvg();
  const once = trianglesToSvg(f32(plate(), box(40, 80, 12, 60, 120, 20))).lines;
  const twice = trianglesToSvg(f32(plate(), box(40, 80, 12, 60, 120, 20), box(40, 80, 12, 60, 120, 20))).lines;
  assert.strictEqual(twice, once);
});

test("trianglesToSvg: edges shorter than minLine are dropped", async () => {
  const { trianglesToSvg } = await loadSvg();
  // plate 200 long -> 5 px per unit; a 1-unit box has 5 px edges < minLine 18
  const alone = trianglesToSvg(f32(plate())).lines;
  const tiny = trianglesToSvg(f32(plate(), box(50, 100, 12, 51, 101, 13))).lines;
  assert.strictEqual(tiny, alone);
});

test("trianglesToSvg: a very large minLine leaves no lines", async () => {
  const { trianglesToSvg } = await loadSvg();
  const tris = f32(plate(), box(40, 80, 12, 60, 120, 20));
  assert.ok(trianglesToSvg(tris).lines > 0);
  const r = trianglesToSvg(tris, { minLine: 1e6 });
  assert.strictEqual(r.lines, 0);
  assert.ok(parseShipSvg(r.svg), "still a valid outline");
});

test("trianglesToSvg: maxLines 0 gives no detail path", async () => {
  const { trianglesToSvg } = await loadSvg();
  const r = trianglesToSvg(f32(plate(), box(40, 80, 12, 60, 120, 20)), { maxLines: 0 });
  assert.strictEqual(r.lines, 0);
  assert.ok(!/class\s*=\s*"[^"]*\bdetail\b/.test(r.svg), "no detail path");
  assert.ok(parseShipSvg(r.svg), "hull only is a valid outline");
});

/** Plate with 10 x 20 raised studs: many lines. */
function studs() {
  const parts = [plate()];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 20; j++) parts.push(box(i * 10 + 2, j * 10 + 2, 12, i * 10 + 8, j * 10 + 8, 14));
  return f32(...parts);
}

test("trianglesToSvg: maxLines caps the number of lines", async () => {
  const { trianglesToSvg } = await loadSvg();
  const tris = studs();
  assert.ok(trianglesToSvg(tris).lines > 5);
  assert.ok(trianglesToSvg(tris, { maxLines: 5 }).lines <= 5);
});

test("trianglesToSvg: path data stays within maxChars, dropping lines, still valid", async () => {
  const { trianglesToSvg } = await loadSvg();
  const tris = studs();
  const full = trianglesToSvg(tris);
  assert.ok(totalChars(full.svg) > 3000, `test needs many lines, has ${totalChars(full.svg)} chars`);
  const r = trianglesToSvg(tris, { maxChars: 3000 });
  assert.ok(totalChars(r.svg) <= 3000, `${totalChars(r.svg)} chars`);
  assert.ok(r.lines < full.lines, `${r.lines} < ${full.lines}`);
  assert.ok(parseShipSvg(r.svg), "still a valid outline");
  assert.strictEqual(pathsOf(r.svg, "hull").length, 1, "hull is kept");
});

test("trianglesToSvg: a fold below crease is no line, above it is", async () => {
  const { trianglesToSvg } = await loadSvg();
  const tris = f32(roof(10)); // ridge fold 20 degrees
  const flat = trianglesToSvg(tris).lines; // crease 35
  const sharp = trianglesToSvg(tris, { crease: 10 }).lines;
  assert.ok(sharp > flat, `${sharp} > ${flat}`);
});

test("trianglesToSvg: a ridge made of several segments is joined into one line", async () => {
  const { trianglesToSvg } = await loadSvg();
  const tris = f32(roof(10, 4));
  const flat = trianglesToSvg(tris).lines;
  const sharp = trianglesToSvg(tris, { crease: 10 }).lines;
  assert.strictEqual(sharp - flat, 1);
});

// ---- invalid input and determinism ---------------------------------------------

test("trianglesToSvg: empty input throws", async () => {
  const { trianglesToSvg } = await loadSvg();
  assert.throws(() => trianglesToSvg(new Float32Array(0)));
});

test("trianglesToSvg: all points equal (no extent) throws", async () => {
  const { trianglesToSvg } = await loadSvg();
  assert.throws(() => trianglesToSvg(new Float32Array(18).fill(3)));
});

test("trianglesToSvg: deterministic, same input gives the same string", async () => {
  const { trianglesToSvg } = await loadSvg();
  const tris = f32(plate(), box(40, 80, 12, 60, 120, 20), box(10, 10, 12, 20, 30, 15));
  const a = trianglesToSvg(tris);
  const b = trianglesToSvg(new Float32Array(tris));
  assert.strictEqual(b.svg, a.svg);
  assert.strictEqual(b.lines, a.lines);
  assert.strictEqual(b.hulls, a.hulls);
});

// ---- readTriangles (GLB built here) ----------------------------------------------

let glbCount = 0;
/**
 * Writes a GLB. spec: [{ name, tris?, translation?, scale?, children? }] in glTF space.
 */
async function writeGlb(nodes) {
  const { Document, NodeIO } = await import("@gltf-transform/core");
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene("scene");
  const build = (n) => {
    const node = doc.createNode(n.name);
    if (n.translation) node.setTranslation(n.translation);
    if (n.scale) node.setScale(n.scale);
    if (n.tris) {
      const pos = doc.createAccessor().setType("VEC3").setArray(new Float32Array(n.tris)).setBuffer(buffer);
      const idx = doc
        .createAccessor()
        .setType("SCALAR")
        .setArray(new Uint16Array(n.tris.length / 3).map((_, i) => i))
        .setBuffer(buffer);
      node.setMesh(doc.createMesh(n.name).addPrimitive(doc.createPrimitive().setAttribute("POSITION", pos).setIndices(idx)));
    }
    for (const c of n.children ?? []) node.addChild(build(c));
    return node;
  };
  for (const n of nodes) scene.addChild(build(n));
  const file = path.join(TMP, `model-${++glbCount}.glb`);
  await new NodeIO().write(file, doc);
  return file;
}

/** Sorted vertex list "x,y,z" rounded, independent of triangle and vertex order. */
const vertices = (tris) => {
  const out = [];
  for (let i = 0; i < tris.length; i += 3) out.push([tris[i], tris[i + 1], tris[i + 2]].map((v) => (Math.round(v * 1e4) / 1e4 + 0).toString()).join(","));
  return out.sort();
};

/** body (1 triangle, moved and scaled) with gear (and its wheel) and a gear door. */
async function gearModel() {
  return writeGlb([
    {
      name: "body",
      translation: [10, 0, 0],
      scale: [2, 2, 2],
      tris: [0, 0, -1, 1, 0, 0, 0, 1, 0],
      children: [
        {
          name: "landing_gear_front",
          translation: [0, -1, 0],
          tris: [0, 0, 0, 1, 0, 0, 0, 0, 1],
          children: [{ name: "gear_wheel", translation: [0, -1, 0], tris: [0, 0, 0, 1, 0, 0, 0, 0, 1] }],
        },
        { name: "landing_gear_door", translation: [3, 0, 0], tris: [0, 0, 0, 1, 0, 0, 0, 0, 1] },
      ],
    },
  ]);
}

test("readTriangles: returns a Float32Array of triangles and the node names", async () => {
  const { readTriangles } = await loadCli();
  const r = await readTriangles(await gearModel(), { hide: "" });
  assert.ok(r.tris instanceof Float32Array);
  assert.strictEqual(r.tris.length % 9, 0);
  for (const n of ["body", "landing_gear_front", "gear_wheel", "landing_gear_door"]) assert.ok(r.names.includes(n), n);
});

test("readTriangles: world matrix applied, nose -z maps (x, y, z) to (x, z, y)", async () => {
  const { readTriangles } = await loadCli();
  const file = await writeGlb([{ name: "body", translation: [10, 0, 0], scale: [2, 2, 2], tris: [0, 0, -1, 1, 0, 0, 0, 1, 0] }]);
  const { tris } = await readTriangles(file);
  // world: (10,0,-2) (12,0,0) (10,2,0) -> converter: (10,-2,0) (12,0,0) (10,0,2)
  assert.deepStrictEqual(vertices(tris), vertices([10, -2, 0, 12, 0, 0, 10, 0, 2]));
});

test("readTriangles: children inherit the parent transform", async () => {
  const { readTriangles } = await loadCli();
  const { tris } = await readTriangles(await gearModel(), { hide: "" });
  // gear_wheel: local (0,0,0) -> body*gear*wheel: translate y by -1 twice, scale 2, +10 x
  // world (10,-4,0) -> converter (10,0,-4)
  assert.ok(vertices(tris).includes(vertices([10, 0, -4])[0]), vertices(tris).join(" "));
});

test("readTriangles: default hide removes the landing gear with its children, keeps the door", async () => {
  const { readTriangles } = await loadCli();
  const file = await gearModel();
  const all = await readTriangles(file, { hide: "" });
  const def = await readTriangles(file);
  assert.strictEqual(all.tris.length / 9, 4);
  assert.strictEqual(def.tris.length / 9, 2, "body and door");
  // the door's world position: (16,0,0) .. -> converter (16,0,0)
  assert.ok(vertices(def.tris).includes(vertices([16, 0, 0])[0]), "door kept");
  assert.ok(!vertices(def.tris).includes(vertices([10, 0, -4])[0]), "wheel removed");
});

test("readTriangles: hide \"\" hides nothing", async () => {
  const { readTriangles } = await loadCli();
  const { tris } = await readTriangles(await gearModel(), { hide: "" });
  assert.strictEqual(tris.length / 9, 4);
});

test("readTriangles: own hide pattern replaces the default", async () => {
  const { readTriangles } = await loadCli();
  const { tris, names } = await readTriangles(await gearModel(), { hide: "door" });
  assert.strictEqual(tris.length / 9, 3, "body, gear, wheel");
  assert.ok(names.includes("landing_gear_door"), "names lists hidden nodes too");
});

/** Extremes: -z at 3, +z at 4, +x at 5, -x at 6; up (y) at 1. */
async function axisModel() {
  return writeGlb([{ name: "axes", tris: [0, 0, -3, 0, 1, 0, 5, 0, 0, 0, 0, 4, -6, 0, 0, 0, 1, 0] }]);
}
const minY = (t) => Math.min(...[...t].filter((_, i) => i % 3 === 1));
const maxZ = (t) => Math.max(...[...t].filter((_, i) => i % 3 === 2));

for (const [nose, expected] of [
  ["-z", -3],
  ["+z", -4],
  ["+x", -5],
  ["-x", -6],
]) {
  test(`readTriangles: nose ${nose} puts the model's ${nose} end at the smallest y, up stays z`, async () => {
    const { readTriangles } = await loadCli();
    const { tris } = await readTriangles(await axisModel(), { nose });
    assert.ok(Math.abs(minY(tris) - expected) < 1e-5, `min y ${minY(tris)}`);
    assert.ok(Math.abs(maxZ(tris) - 1) < 1e-5, `max z ${maxZ(tris)}`);
  });
}

test("readTriangles: default nose is -z", async () => {
  const { readTriangles } = await loadCli();
  const { tris } = await readTriangles(await axisModel());
  assert.ok(Math.abs(minY(tris) + 3) < 1e-5, `min y ${minY(tris)}`);
});

test("readTriangles: invalid nose rejects", async () => {
  const { readTriangles } = await loadCli();
  const file = await axisModel();
  for (const nose of ["y", "+y", "z", "front"]) await assert.rejects(readTriangles(file, { nose }), nose);
});

// ---- parseArgs -------------------------------------------------------------------

test("parseArgs: file and class from positional arguments", async () => {
  const { parseArgs } = await loadCli();
  const a = parseArgs(["models/ship.glb", "AEGS_Gladius"]);
  assert.strictEqual(a.file, "models/ship.glb");
  assert.strictEqual(a.cls, "AEGS_Gladius");
});

test("parseArgs: class defaults to the file name without extension", async () => {
  const { parseArgs } = await loadCli();
  assert.strictEqual(parseArgs(["models/KRIG_L21_Wolf.glb"]).cls, "KRIG_L21_Wolf");
});

test("parseArgs: defaults nose -z, list and help false", async () => {
  const { parseArgs } = await loadCli();
  const a = parseArgs(["ship.glb", "SHIP"]);
  assert.strictEqual(a.nose, "-z");
  assert.strictEqual(a.list, false);
  assert.strictEqual(a.help, false);
});

test("parseArgs: all options", async () => {
  const { parseArgs } = await loadCli();
  const a = parseArgs([
    "ship.glb",
    "SHIP_1",
    "--nose",
    "+x",
    "--hide",
    "door",
    "--lines",
    "200",
    "--min-line",
    "10",
    "--crease",
    "40",
    "--out",
    "out/x.svg",
    "--list",
  ]);
  assert.strictEqual(a.file, "ship.glb");
  assert.strictEqual(a.cls, "SHIP_1");
  assert.strictEqual(a.nose, "+x");
  assert.strictEqual(a.hide instanceof RegExp ? a.hide.source : a.hide, "door");
  assert.strictEqual(a.lines, 200);
  assert.strictEqual(a.minLine, 10);
  assert.strictEqual(a.crease, 40);
  assert.strictEqual(a.out, "out/x.svg");
  assert.strictEqual(a.list, true);
});

test("parseArgs: every valid nose is accepted", async () => {
  const { parseArgs } = await loadCli();
  for (const nose of ["-z", "+z", "-x", "+x"]) assert.strictEqual(parseArgs(["s.glb", "S", "--nose", nose]).nose, nose);
});

test("parseArgs: --help sets help", async () => {
  const { parseArgs } = await loadCli();
  assert.strictEqual(parseArgs(["--help"]).help, true);
});

test("parseArgs: 0 is a valid number", async () => {
  const { parseArgs } = await loadCli();
  const a = parseArgs(["s.glb", "S", "--lines", "0", "--min-line", "0", "--crease", "0"]);
  assert.strictEqual(a.lines, 0);
  assert.strictEqual(a.minLine, 0);
  assert.strictEqual(a.crease, 0);
});

test("parseArgs: class with dash, dot, slash or space throws", async () => {
  const { parseArgs } = await loadCli();
  for (const cls of ["AEGS-Gladius", "AEGS.Gladius", "AEGS/Gladius", "..\\x", "A B"]) assert.throws(() => parseArgs(["s.glb", cls]), cls);
});

test("parseArgs: invalid nose throws", async () => {
  const { parseArgs } = await loadCli();
  for (const nose of ["y", "+y", "z", "front"]) assert.throws(() => parseArgs(["s.glb", "S", "--nose", nose]), nose);
});

test("parseArgs: negative or non-numeric numbers throw", async () => {
  const { parseArgs } = await loadCli();
  for (const [opt, v] of [
    ["--lines", "-1"],
    ["--min-line", "-0.5"],
    ["--crease", "-5"],
    ["--lines", "abc"],
    ["--min-line", "x"],
    ["--crease", ""],
  ])
    assert.throws(() => parseArgs(["s.glb", "S", opt, v]), `${opt} ${v}`);
});

// ---- CLI ---------------------------------------------------------------------------

test("ship-svg.mjs: importing does not start the CLI", () => {
  const code = `await import(${JSON.stringify(pathToFileURL(CLI).href)});`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: TMP, encoding: "utf8", timeout: 30000 });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout, "");
  assert.strictEqual(r.stderr, "");
});

/** glTF space (y up, nose -z) from converter space (x, y stern, z up). */
const toGltf = (t) => {
  const out = [];
  for (let i = 0; i < t.length; i += 9) {
    const v = [0, 1, 2].map((k) => [t[i + 3 * k], t[i + 3 * k + 2], t[i + 3 * k + 1]]);
    out.push(...v[0], ...v[2], ...v[1]); // swapped axes flip the winding
  }
  return out;
};

test("ship-svg.mjs: run directly with --out writes a valid ship SVG there", async () => {
  const file = await writeGlb([{ name: "hull", tris: toGltf([...plate(), ...box(40, 80, 12, 60, 120, 20)]) }]);
  const out = path.join(TMP, "cli-out", "TEST_SHIP.svg");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = spawnSync(process.execPath, [CLI, file, "TEST_SHIP", "--out", out], { cwd: TMP, encoding: "utf8", timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(out), "file written");
  assert.ok(parseShipSvg(fs.readFileSync(out, "utf8")), "valid outline");
});

test("ship-svg.mjs: --list prints the node names", async () => {
  const file = await gearModel();
  const out = path.join(TMP, "list-out", "LIST.svg");
  const r = spawnSync(process.execPath, [CLI, file, "LIST", "--list", "--out", out], { cwd: TMP, encoding: "utf8", timeout: 60000 });
  assert.strictEqual(r.status, 0, r.stderr);
  for (const n of ["body", "landing_gear_front", "gear_wheel", "landing_gear_door"]) assert.ok(r.stdout.includes(n), n);
});
