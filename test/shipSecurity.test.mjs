// Unit tests: node --test test/shipSecurity.test.mjs
// Findings of the security review 2026-12-22 (ship view, converter):
// the converter reads only self-contained GLB files, parseShipSvg refuses
// oversized files before parsing.
import { test, after } from "node:test";
import assert from "assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "scdeck-shipsec-"));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

// minimal GLB: header + JSON chunk (+ optional BIN chunk)
function glb(json, bin = null) {
  const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
  const j = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const chunks = [Buffer.alloc(8), j];
  chunks[0].writeUInt32LE(j.length, 0);
  chunks[0].write("JSON", 4, "latin1");
  if (bin) {
    const b = pad(bin, 0);
    const h = Buffer.alloc(8);
    h.writeUInt32LE(b.length, 0);
    h.write("BIN\0", 4, "latin1");
    chunks.push(h, b);
  }
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

// one triangle whose buffer lives in another file (or on a share)
const external = (uri) =>
  glb({
    asset: { version: "2.0" },
    buffers: [{ uri, byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  });

test("glbProblem: self-contained GLB is fine", async () => {
  const { glbProblem } = await import("../scripts/ship-svg.mjs");
  assert.strictEqual(glbProblem(glb({ asset: { version: "2.0" }, buffers: [{ byteLength: 4 }] }, Buffer.alloc(4))), null);
  assert.strictEqual(glbProblem(glb({ asset: { version: "2.0" }, images: [{ uri: "data:image/png;base64,AA==" }] })), null);
});

test("glbProblem: external buffer or image uri is refused", async () => {
  const { glbProblem } = await import("../scripts/ship-svg.mjs");
  for (const uri of ["model.bin", "../secret.bin", "C:/Windows/win.ini", "//host/share/x.bin", "\\\\host\\share\\x.bin"]) {
    assert.match(glbProblem(external(uri)), /external/, uri);
  }
  assert.match(glbProblem(glb({ asset: { version: "2.0" }, images: [{ uri: "tex.png" }] })), /external/);
});

test("glbProblem: no GLB (text glTF, garbage, truncated) is refused", async () => {
  const { glbProblem } = await import("../scripts/ship-svg.mjs");
  assert.match(glbProblem(Buffer.from(JSON.stringify({ asset: { version: "2.0" } }))), /not a GLB/);
  assert.match(glbProblem(Buffer.from("hello world, this is no model")), /not a GLB/);
  assert.ok(glbProblem(external("x.bin").subarray(0, 30)));
});

test("readTriangles refuses a GLB with an external buffer and opens nothing", async () => {
  const { readTriangles } = await import("../scripts/ship-svg.mjs");
  const file = path.join(TMP, "ext.glb");
  fs.writeFileSync(file, external("bait.bin"));
  // the bait file exists: reading it would succeed, so a pass proves nothing was opened
  fs.writeFileSync(path.join(TMP, "bait.bin"), Buffer.alloc(36));
  await assert.rejects(readTriangles(file), /external/);
});

test("readTriangles refuses a text glTF", async () => {
  const { readTriangles } = await import("../scripts/ship-svg.mjs");
  const file = path.join(TMP, "model.gltf");
  fs.writeFileSync(file, JSON.stringify({ asset: { version: "2.0" } }));
  await assert.rejects(readTriangles(file), /not a GLB/);
});

test("parseShipSvg refuses oversized text before parsing", async () => {
  const { parseShipSvg, MAX_SVG_CHARS } = await import("../src/themes/silhouettes.js");
  const ok = '<svg viewBox="0 0 10 10"><path class="hull" d="M0 0L10 0L5 10Z"/></svg>';
  assert.ok(parseShipSvg(ok));
  assert.strictEqual(parseShipSvg(ok + " ".repeat(MAX_SVG_CHARS)), null);
  // pathological tag: long run of words without "=" stays fast
  const t = Date.now();
  parseShipSvg(`<svg viewBox="0 0 10 10"><path ${"a ".repeat(400000)}></svg>`);
  assert.ok(Date.now() - t < 2000, `took ${Date.now() - t} ms`);
});
