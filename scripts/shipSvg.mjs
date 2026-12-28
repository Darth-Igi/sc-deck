// Pure part of the ship outline converter: triangles -> SVG (top view, nose
// up). Used by scripts/ship-svg.mjs, tested by test/shipSvg.test.mjs.
// Output format: docs/ship-themes.md ("Silhouetten"), checked by
// parseShipSvg in src/themes/silhouettes.js. Own code, reads any model.
//
// 1. Project from above into a depth buffer (what is visible?).
// 2. Silhouette: contour of the covered area.
// 3. Panel lines: edges with a crease, a border or a visible turn, minus the
//    parts hidden below other geometry.
// 4. Join them to long lines, drop short and doubled ones. That is what turns
//    100,000+ triangles into a small, calm line drawing.

export const DEFAULTS = {
  size: 1600,   // px of the longer side while calculating
  out: 1000,    // units of the longer side in the SVG
  crease: 35,   // degrees between two faces that make a line
  minLine: 18,  // px (of `size`) - shorter lines are dropped
  spacing: 4,   // px - lines closer to an existing one are dropped
  maxLines: 900,
  maxChars: 200000, // path data of hull and lines together (limit of isOutline)
};

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const dx = pts[b][0] - ax;
    const dy = pts[b][1] - ay;
    const len = Math.hypot(dx, dy);
    let max = eps;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax;
      const py = pts[i][1] - ay;
      const d = len ? Math.abs(px * dy - py * dx) / len : Math.hypot(px, py);
      if (d > max) { max = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

function simplifyLoop(loop, eps) {
  // split at the point farthest from the start, so a closed loop has two ends
  let far = 0;
  let max = -1;
  loop.forEach(([x, y], i) => {
    const d = Math.hypot(x - loop[0][0], y - loop[0][1]);
    if (d > max) { max = d; far = i; }
  });
  return [...rdp(loop.slice(0, far + 1), eps).slice(0, -1), ...rdp([...loop.slice(far), loop[0]], eps).slice(0, -1)];
}

function rasterize(p, W, H) {
  const z = new Float32Array(W * H).fill(-Infinity);
  for (let i = 0; i < p.length; i += 9) {
    const x0 = p[i], y0 = p[i + 1], z0 = p[i + 2];
    const x1 = p[i + 3], y1 = p[i + 4], z1 = p[i + 5];
    const x2 = p[i + 6], y2 = p[i + 7], z2 = p[i + 8];
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5));
    const maxX = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
    const minY = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5));
    const maxY = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const b = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / area;
        const c = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / area;
        if (b < 0 || c < 0 || b + c > 1) continue;
        const d = z0 + b * (z1 - z0) + c * (z2 - z0);
        if (d > z[y * W + x]) z[y * W + x] = d;
      }
    }
  }
  return z;
}

// dilate, then erode by r: closes pixel gaps between parts
function closeMask(mask, W, H, r) {
  const pass = (src, want) => {
    let cur = src;
    for (const step of [1, W]) {
      const next = new Uint8Array(cur.length);
      for (let i = 0; i < cur.length; i++) {
        let hit = cur[i] === want;
        for (let k = 1; k <= r && !hit; k++) hit = cur[i - k * step] === want || cur[i + k * step] === want;
        next[i] = hit ? want : 1 - want;
      }
      cur = next;
    }
    return cur;
  };
  return pass(pass(mask, 1), 0);
}

// contour loops of a binary mask along the pixel borders, inside on the right
function contours(mask, W, H) {
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : mask[y * W + x]);
  const S = W + 1;
  const from = new Map();
  const add = (x0, y0, x1, y1) => {
    const k = y0 * S + x0;
    if (!from.has(k)) from.set(k, []);
    from.get(k).push([x1, y1]);
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) add(x, y, x + 1, y);
      if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!at(x - 1, y)) add(x, y + 1, x, y);
    }
  }
  const loops = [];
  for (const [start, outs] of from) {
    while (outs.length) {
      const loop = [[start % S, Math.floor(start / S)]];
      let next = outs.pop();
      while (next && next[1] * S + next[0] !== start) {
        loop.push(next);
        next = from.get(next[1] * S + next[0])?.pop();
      }
      loops.push(loop);
    }
  }
  return loops;
}

const areaOf = (l) => {
  let a = 0;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) a += l[j][0] * l[i][1] - l[i][0] * l[j][1];
  return Math.abs(a / 2);
};

function featureEdges(p, crease) {
  const ids = new Map();
  const xyz = [];
  const vertex = (i) => {
    // weld by position (1/8 px): the same corner exists once per face in glTF
    const k = `${Math.round(p[i] * 8)},${Math.round(p[i + 1] * 8)},${Math.round(p[i + 2] * 8)}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = ids.size;
      ids.set(k, id);
      xyz.push(p[i], p[i + 1], p[i + 2]);
    }
    return id;
  };
  const edges = new Map();
  for (let i = 0; i < p.length; i += 9) {
    const v = [vertex(i), vertex(i + 3), vertex(i + 6)];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2];
    const wx = p[i + 6] - p[i], wy = p[i + 7] - p[i + 1], wz = p[i + 8] - p[i + 2];
    const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const l = Math.hypot(...n);
    if (l < 1e-9) continue;
    for (let k = 0; k < 3; k++) {
      const a = Math.min(v[k], v[(k + 1) % 3]);
      const b = Math.max(v[k], v[(k + 1) % 3]);
      const key = a * 2 ** 26 + b;
      const e = edges.get(key);
      const unit = [n[0] / l, n[1] / l, n[2] / l];
      if (e) e.n.push(unit);
      else edges.set(key, { a, b, n: [unit] });
    }
  }
  const cos = Math.cos((crease * Math.PI) / 180);
  const out = [];
  for (const { a, b, n } of edges.values()) {
    let feature = n.length === 1;
    for (let i = 1; i < n.length && !feature; i++) {
      const dot = n[0][0] * n[i][0] + n[0][1] * n[i][1] + n[0][2] * n[i][2];
      feature = dot < cos || n[0][2] * n[i][2] < -1e-6;
    }
    if (feature) out.push([xyz.slice(a * 3, a * 3 + 3), xyz.slice(b * 3, b * 3 + 3)]);
  }
  return out;
}

function visibleParts(edges, z, W, H) {
  const BIAS = 1.5; // px in depth
  const seen = (x, y, d) => {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const X = cx + i;
        const Y = cy + j;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        if (d >= z[Y * W + X] - BIAS) return true;
      }
    }
    return false;
  };
  const parts = [];
  for (const [a, b] of edges) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.5) continue; // vertical, a dot from above
    const n = Math.max(1, Math.ceil(len));
    let start = null;
    const pt = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [x, y] = pt(t);
      const vis = seen(x, y, a[2] + (b[2] - a[2]) * t);
      if (vis && start === null) start = t;
      if ((!vis || i === n) && start !== null) {
        const stop = vis ? t : (i - 1) / n;
        if (stop > start) parts.push([pt(start), pt(stop)]);
        start = null;
      }
    }
  }
  return parts;
}

// joins segments end to end, always taking the straightest continuation
function chain(parts) {
  const key = ([x, y]) => `${Math.round(x)},${Math.round(y)}`;
  const ends = new Map();
  parts.forEach((s, i) => {
    for (const e of [0, 1]) {
      const k = key(s[e]);
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push([i, e]);
    }
  });
  const used = new Uint8Array(parts.length);
  const grow = (line) => {
    for (;;) {
      const p = line[line.length - 1];
      const q = line[line.length - 2];
      const dir = [p[0] - q[0], p[1] - q[1]];
      let best = null;
      let bestCos = 0.5; // max 60 degrees of a turn
      for (const [i, e] of ends.get(key(p)) || []) {
        if (used[i]) continue;
        const o = parts[i][1 - e];
        const d = [o[0] - p[0], o[1] - p[1]];
        const cos = (dir[0] * d[0] + dir[1] * d[1]) / (Math.hypot(...dir) * Math.hypot(...d) || 1);
        if (cos > bestCos) { bestCos = cos; best = [i, o]; }
      }
      if (!best) return line;
      used[best[0]] = 1;
      line.push(best[1]);
    }
  };
  const length = (l) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0);
  const order = parts.map((s, i) => [length(s), i]).sort((a, b) => b[0] - a[0]);
  const lines = [];
  for (const [, i] of order) {
    if (used[i]) continue;
    used[i] = 1;
    lines.push(grow(grow([...parts[i]]).reverse()));
  }
  return lines.map((l) => [length(l), l]).sort((a, b) => b[0] - a[0]);
}

// longest lines first; what runs along an existing line is cut away
function thinOut(lines, taken, W, H, { minLine, spacing, maxLines }) {
  const r = Math.max(1, Math.round(spacing));
  const mark = (x, y) => {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const X = Math.floor(x) + i;
        const Y = Math.floor(y) + j;
        if (X >= 0 && Y >= 0 && X < W && Y < H) taken[Y * W + X] = 1;
      }
    }
  };
  const out = [];
  for (const [len, line] of lines) {
    if (len < minLine || out.length >= maxLines) break;
    const pts = [];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    // a few covered points (a crossing line) do not interrupt a line
    const runs = [];
    let run = [];
    let covered = 0;
    for (const p of pts) {
      if (taken[Math.floor(p[1]) * W + Math.floor(p[0])]) covered++;
      else covered = 0;
      run.push(p);
      if (covered > r * 3) {
        runs.push(run.slice(0, -covered));
        run = [];
      }
    }
    runs.push(run.slice(0, run.length - covered));
    for (const s of runs) {
      if (s.length < minLine) continue;
      s.forEach(([x, y]) => mark(x, y));
      out.push(s);
    }
  }
  return out;
}

/**
 * @param {Float32Array|number[]} tris 9 numbers per triangle: x (right),
 *   y (towards the TAIL), z (up), any unit
 * @returns {{ svg, hulls, lines }}
 */
export function trianglesToSvg(tris, options = {}) {
  const o = { ...DEFAULTS, ...options };
  if (!tris.length) throw new Error("no triangles");
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) {
    x0 = Math.min(x0, tris[i]); x1 = Math.max(x1, tris[i]);
    y0 = Math.min(y0, tris[i + 1]); y1 = Math.max(y1, tris[i + 1]);
  }
  const s = o.size / Math.max(x1 - x0, y1 - y0);
  if (!Number.isFinite(s)) throw new Error("model has no extent");
  const M = 6;
  const p = new Float32Array(tris.length);
  for (let i = 0; i < tris.length; i += 3) {
    p[i] = (tris[i] - x0) * s + M;
    p[i + 1] = (tris[i + 1] - y0) * s + M;
    p[i + 2] = tris[i + 2] * s;
  }
  const W = Math.ceil((x1 - x0) * s) + 2 * M;
  const H = Math.ceil((y1 - y0) * s) + 2 * M;

  const z = rasterize(p, W, H);
  const mask = closeMask(Uint8Array.from(z, (d) => (d > -Infinity ? 1 : 0)), W, H, 3);
  const loops = contours(mask, W, H).filter((l) => areaOf(l) > W * H * 0.0004);

  const taken = new Uint8Array(W * H);
  const r = Math.max(1, Math.round(o.spacing));
  for (const l of loops) {
    for (const [x, y] of l) {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (x + i >= 0 && y + j >= 0 && x + i < W && y + j < H) taken[(y + j) * W + x + i] = 1;
      }
    }
  }
  const lines = thinOut(chain(visibleParts(featureEdges(p, o.crease), z, W, H)), taken, W, H, o);

  // longer side = o.out units
  const k = o.out / Math.max(W, H);
  const f = (v) => String(Math.round(v * k * 10) / 10);
  const d = (pts, close) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L")}${close ? "Z" : ""}`;
  // too much path data: the outline gets coarser until it fits ...
  let hull = "";
  for (let eps = 1.3, i = 0; i < 12; i++, eps *= 1.6) {
    hull = loops.map((l) => d(simplifyLoop(l, eps), true)).join("");
    if (hull.length <= o.maxChars) break;
  }
  if (hull.length > o.maxChars) throw new Error(`outline does not fit into ${o.maxChars} characters`);
  // ... and the shortest lines go (they come longest first)
  let detail = "";
  let kept = 0;
  for (const l of lines) {
    const part = d(rdp(l, 0.9), false);
    if (hull.length + detail.length + part.length > o.maxChars) break;
    detail += part;
    kept++;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(W)} ${f(H)}" fill="none" stroke="currentColor">\n` +
    `<path class="hull" fill-rule="evenodd" d="${hull}"/>\n` +
    (detail ? `<path class="detail" d="${detail}"/>\n` : "") +
    `</svg>\n`;
  return { svg, hulls: loops.length, lines: kept };
}
