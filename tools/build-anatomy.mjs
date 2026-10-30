// Builds the FitHabit anatomy model from BodyParts3D 4.0 (CC BY 4.0, © The Database Center for Life Science).
// Usage: node build-anatomy.mjs <dataDir with *_list*.txt> <objDir with FJ*.obj> <out.bin> [--inspect]
//
// Output format (little endian):
//   uint32 jsonLength, JSON (utf8, padded to 4 bytes), then for each part in order:
//   Uint16 positions (x,y,z quantized over JSON.box), then Uint16/Uint32 indices (JSON.parts[i].wide → Uint32).

import fs from "node:fs";
import path from "node:path";

const [dataDir, objDir, outFile, flag] = process.argv.slice(2);
const inspect = flag === "--inspect";

// Our muscle ids → BodyParts3D names ({s} = left/right)
const TARGETS = {
  "delt-front": ["clavicular part of {s} deltoid"],
  "delt-side": ["acromial part of {s} deltoid"],
  "delt-rear": ["spinal part of {s} deltoid"],
  "chest-upper": ["clavicular part of {s} pectoralis major"],
  "chest-mid": ["sternocostal part of {s} pectoralis major", "abdominal part of {s} pectoralis major"],
  biceps: ["short head of {s} biceps brachii", "long head of {s} biceps brachii"],
  brachialis: ["{s} brachialis"],
  triceps: ["medial head of {s} triceps brachii", "lateral head of {s} triceps brachii", "long head of {s} triceps brachii"],
  "forearm-flexors": ["{s} flexor carpi radialis", "{s} palmaris longus", "{s} flexor digitorum superficialis",
    "humeral head of {s} flexor carpi ulnaris", "ulnar head of {s} flexor carpi ulnaris"],
  "forearm-extensors": ["{s} brachioradialis", "{s} extensor carpi radialis longus", "{s} extensor carpi radialis brevis",
    "{s} extensor carpi ulnaris", "{s} extensor digitorum"],
  obliques: ["{s} external oblique"],
  serratus: ["{s} serratus anterior"],
  "traps-upper": ["descending part of {s} trapezius"],
  "traps-mid": ["transverse part of {s} trapezius", "{s} rhomboid major", "{s} rhomboid minor"],
  "traps-lower": ["ascending part of {s} trapezius"],
  teres: ["{s} teres major"],
  rotator: ["{s} infraspinatus muscle", "{s} teres minor"],
  "lower-back": ["{s} iliocostalis lumborum", "{s} iliocostalis thoracis", "{s} longissimus thoracis", "{s} spinalis thoracis"],
  "glute-max": ["{s} gluteus maximus"],
  "glute-med": ["{s} gluteus medius"],
  adductors: ["{s} adductor longus", "{s} adductor brevis", "{s} adductor magnus", "{s} pectineus"],
  "hip-flexors": ["{s} psoas major", "{s} iliacus", "{s} tensor fasciae latae"],
  "quads-rf": ["{s} rectus femoris"],
  "quads-vl": ["{s} vastus lateralis"],
  "quads-vm": ["{s} vastus medialis"],
  "hamstrings-bf": ["long head of {s} biceps femoris", "short head of {s} biceps femoris"],
  "hamstrings-st": ["{s} semitendinosus", "{s} semimembranosus"],
  "calves-gastro": ["medial head of {s} gastrocnemius", "lateral head of {s} gastrocnemius"],
  "calves-soleus": ["{s} soleus"],
  tibialis: ["{s} tibialis anterior"],
};

const MUSCLE_ROOT = "FMA5022";
const BONE_ROOT = "FMA5018";

function table(file) {
  return fs.readFileSync(path.join(dataDir, file), "utf8").trim().split(/\r?\n/).slice(1).map((l) => l.split("\t"));
}

// name → concept id, concept → element files, parent → children
const idByName = new Map();
for (const [id, , name] of table("isa_parts_list_e.txt")) idByName.set(name, id);
const files = new Map();
for (const [id, , fj] of table("isa_element_parts.txt")) {
  if (!files.has(id)) files.set(id, new Set());
  files.get(id).add(fj);
}
const children = new Map();
for (const [p, , c] of table("isa_inclusion_relation_list.txt")) {
  if (!children.has(p)) children.set(p, []);
  children.get(p).push(c);
}
function descendants(root) {
  const out = new Set([root]);
  const stack = [root];
  while (stack.length) for (const c of children.get(stack.pop()) || []) if (!out.has(c)) out.add(c), stack.push(c);
  return out;
}
function filesUnder(root) {
  const out = new Set();
  for (const id of descendants(root)) for (const f of files.get(id) || []) out.add(f);
  return out;
}

// ---------- Assign every element file to one part ----------

const assigned = new Map(); // FJ → part key
const parts = []; // { key, id, side, kind, files }
const missing = [];

for (const [id, names] of Object.entries(TARGETS)) {
  for (const side of ["left", "right"]) {
    const fjs = new Set();
    for (const n of names) {
      const name = n.replace("{s}", side);
      const concept = idByName.get(name);
      if (!concept) { missing.push(name); continue; }
      for (const f of filesUnder(concept)) fjs.add(f);
    }
    const key = `${id}:${side}`;
    for (const f of fjs) if (!assigned.has(f)) assigned.set(f, key);
    parts.push({ key, id, side, kind: "muscle" });
  }
}
const deco = [...filesUnder(MUSCLE_ROOT)].filter((f) => !assigned.has(f));
for (const f of deco) assigned.set(f, "deco");
parts.push({ key: "deco", id: "deco", side: null, kind: "deco" });
const bones = [...filesUnder(BONE_ROOT)].filter((f) => !assigned.has(f));
for (const f of bones) assigned.set(f, "bone");
parts.push({ key: "bone", id: "bone", side: null, kind: "bone" });

if (missing.length) console.warn("Names not found:", missing);

// ---------- Read OBJ files ----------

function readObj(fj) {
  const file = path.join(objDir, `${fj}.obj`);
  if (!fs.existsSync(file)) return null;
  const pos = [];
  const idx = [];
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (line.startsWith("v ")) {
      const [, x, y, z] = line.trim().split(/\s+/).map(Number);
      pos.push(x, y, z);
    } else if (line.startsWith("f ")) {
      const v = line.trim().split(/\s+/).slice(1).map((t) => parseInt(t, 10) - 1);
      for (let i = 1; i + 1 < v.length; i++) idx.push(v[0], v[i], v[i + 1]);
    }
  }
  return { pos, idx };
}

// ---------- Read, simplify to a triangle budget, merge ----------

import { MeshoptSimplifier } from "meshoptimizer";
await MeshoptSimplifier.ready;

const BUDGET = { muscle: 3500, deco: 45000, bone: 40000 }; // triangles per merged part

// Join vertices that share a position, so the simplifier can collapse edges between triangles
function weld(obj) {
  const seen = new Map();
  const pos = [];
  const remap = [];
  for (let i = 0; i < obj.pos.length; i += 3) {
    const key = `${obj.pos[i].toFixed(3)},${obj.pos[i + 1].toFixed(3)},${obj.pos[i + 2].toFixed(3)}`;
    if (!seen.has(key)) {
      seen.set(key, pos.length / 3);
      pos.push(obj.pos[i], obj.pos[i + 1], obj.pos[i + 2]);
    }
    remap.push(seen.get(key));
  }
  const idx = [];
  for (let t = 0; t < obj.idx.length; t += 3) {
    const [a, b, c] = [remap[obj.idx[t]], remap[obj.idx[t + 1]], remap[obj.idx[t + 2]]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c); // drop triangles that collapsed to a line
  }
  return { pos, idx };
}

// Each file is simplified on its own, so the error limit is relative to that file's size
function simplify(raw, ratio) {
  const obj = weld(raw);
  const tris = obj.idx.length / 3;
  const target = Math.max(40, Math.round(tris * ratio));
  if (target >= tris) return obj;
  const positions = Float32Array.from(obj.pos);
  const [index] = MeshoptSimplifier.simplify(Uint32Array.from(obj.idx), positions, 3, target * 3, 0.1);
  // Drop vertices no triangle uses any more
  const remap = new Map();
  const pos = [];
  const idx = [];
  for (const i of index) {
    if (!remap.has(i)) {
      remap.set(i, pos.length / 3);
      pos.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    }
    idx.push(remap.get(i));
  }
  return { pos, idx };
}

let missingFiles = 0;
const objs = new Map(parts.map((p) => [p.key, []]));
for (const [fj, key] of assigned) {
  const obj = readObj(fj);
  if (obj) objs.get(key).push(obj);
  else missingFiles++;
}

let before = 0;
let after = 0;
const geo = new Map();
for (const p of parts) {
  const list = objs.get(p.key);
  const tris = list.reduce((n, o) => n + o.idx.length / 3, 0);
  const ratio = Math.min(1, BUDGET[p.kind] / Math.max(1, tris));
  const g = { pos: [], idx: [] };
  for (const raw of list) {
    const obj = simplify(raw, ratio);
    const base = g.pos.length / 3;
    // BodyParts3D: millimetres, Z up, -Y = front, +X = the body's left → metres, Y up, +Z front, +X body's left
    for (let i = 0; i < obj.pos.length; i += 3) g.pos.push(obj.pos[i] / 1000, obj.pos[i + 2] / 1000, -obj.pos[i + 1] / 1000);
    for (const i of obj.idx) g.idx.push(base + i);
  }
  before += tris;
  after += g.idx.length / 3;
  geo.set(p.key, g);
}
console.log(`triangles: ${before} → ${after}`);

// ---------- Sculpt the two muscles BodyParts3D lacks: lats and rectus abdominis ----------
// Rays are cast at the torso to find its surface; a thin, gently bulging sheet is laid over it.

const yRange = (key) => {
  const p = geo.get(key).pos;
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < p.length; i += 3) lo = Math.min(lo, p[i]), hi = Math.max(hi, p[i]);
  return [lo, hi];
};

// Torso triangles, bucketed by height (1 cm) for fast ray tests
const BUCKET = 0.01;
const buckets = new Map();
for (const g of geo.values()) {
  for (let t = 0; t < g.idx.length; t += 3) {
    const v = [0, 1, 2].map((k) => g.idx[t + k] * 3);
    const cx = (g.pos[v[0]] + g.pos[v[1]] + g.pos[v[2]]) / 3;
    if (Math.abs(cx) > 0.155) continue; // skip the arms
    const tri = v.flatMap((i) => [g.pos[i], g.pos[i + 1], g.pos[i + 2]]);
    const ys = [tri[1], tri[4], tri[7]];
    for (let b = Math.floor(Math.min(...ys) / BUCKET); b <= Math.floor(Math.max(...ys) / BUCKET); b++) {
      if (!buckets.has(b)) buckets.set(b, []);
      buckets.get(b).push(tri);
    }
  }
}

// Nearest hit of a horizontal ray (Möller–Trumbore)
function cast(o, d) {
  let best = Infinity;
  for (const t of buckets.get(Math.floor(o[1] / BUCKET)) || []) {
    const e1 = [t[3] - t[0], t[4] - t[1], t[5] - t[2]];
    const e2 = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
    const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
    if (Math.abs(det) < 1e-12) continue;
    const s = [o[0] - t[0], o[1] - t[1], o[2] - t[2]];
    const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det;
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (dist > 0 && dist < best) best = dist;
  }
  return best === Infinity ? null : o.map((c, k) => c + d[k] * best);
}

// Torso centre depth at a height, for rays cast toward the body's axis
function centreZ(y) {
  let lo = Infinity, hi = -Infinity;
  for (const t of buckets.get(Math.floor(y / BUCKET)) || []) for (const z of [t[2], t[5], t[8]]) lo = Math.min(lo, z), hi = Math.max(hi, z);
  return (lo + hi) / 2;
}

// Grid sheet: pointAt(u, v) → [x, y, z] | null. Returns left-side geometry plus its mirror.
function sheet(cols, rows, pointAt) {
  const pos = [];
  const ok = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const p = pointAt(c / cols, r / rows);
    ok.push(!!p);
    pos.push(...(p || [0, 0, 0]));
  }
  const idx = [];
  const at = (c, r) => r * (cols + 1) + c;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [a, b, d, e] = [at(c, r), at(c + 1, r), at(c, r + 1), at(c + 1, r + 1)];
    if (ok[a] && ok[b] && ok[d]) idx.push(a, d, b);
    if (ok[b] && ok[d] && ok[e]) idx.push(b, d, e);
  }
  const mirrored = pos.map((v, i) => (i % 3 === 0 ? -v : v));
  const flipped = [];
  for (let i = 0; i < idx.length; i += 3) flipped.push(idx[i], idx[i + 2], idx[i + 1]);
  return [{ pos, idx }, { pos: mirrored, idx: flipped }];
}

const lerp = (a, b, t) => a + (b - a) * t;
const bump = (t, sharp = 0.6) => Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** sharp;

// Landmarks measured from the real muscles
const chestBottom = yRange("chest-mid:left")[0];
const pubis = yRange("adductors:left")[1];
const iliacCrest = yRange("glute-max:left")[1];
const armpit = yRange("teres:left")[1];
console.log("landmarks", { chestBottom, pubis, iliacCrest, armpit });

// Rectus abdominis: a band either side of the midline, from pubis to just over the lower chest
const absTop = chestBottom + 0.04;
const absBottom = pubis + 0.01;
const intersections = [0.42, 0.62, 0.8]; // tendinous lines as fractions of the height (navel at the first)
const abs = sheet(10, 48, (u, v) => {
  const y = lerp(absBottom, absTop, v);
  const x = lerp(0.008, lerp(0.038, 0.068, v), u);
  const hit = cast([x, y, 0.6], [0, 0, -1]);
  if (!hit) return null;
  // Segment bulges between the tendinous lines give the six-pack look
  const edges = [0, ...intersections, 1];
  const seg = edges.findIndex((e, i) => v >= e && v <= edges[i + 1]);
  const frac = (v - edges[seg]) / (edges[seg + 1] - edges[seg]);
  const lift = 0.0025 + 0.0065 * bump(u, 0.5) * bump(frac, 0.45);
  return [hit[0], hit[1], hit[2] + lift];
});

// Latissimus dorsi: from the spine and iliac crest up to the armpit, wrapping round the side.
// Each row gives the angle range covered at that height (π = middle of the back, π/2 = the side).
const LAT_ROWS = [
  [0.0, Math.PI, Math.PI - 0.85],
  [0.35, Math.PI, Math.PI - 1.25],
  [0.7, Math.PI - 0.08, Math.PI - 1.42],
  [0.85, Math.PI - 0.4, Math.PI - 1.48],
  [1.0, Math.PI - 1.1, Math.PI - 1.5],
];
function latRange(v) {
  const i = Math.max(1, LAT_ROWS.findIndex((r) => r[0] >= v));
  const [v0, a0, b0] = LAT_ROWS[i - 1];
  const [v1, a1, b1] = LAT_ROWS[i];
  const t = (v - v0) / (v1 - v0 || 1);
  return [lerp(a0, a1, t), lerp(b0, b1, t)];
}
const latBottom = iliacCrest - 0.01;
const latTop = armpit + 0.01;
const lats = sheet(28, 36, (u, v) => {
  const y = lerp(latBottom, latTop, v);
  const [a, b] = latRange(v);
  const th = lerp(a, b, u);
  const dir = [Math.sin(th), 0, Math.cos(th)];
  const zc = centreZ(y);
  const hit = cast([dir[0] * 0.6, y, zc + dir[2] * 0.6], dir.map((c) => -c));
  if (!hit) return null;
  const lift = 0.002 + 0.007 * bump(u) * bump(v, 0.4);
  return hit.map((c, k) => c + dir[k] * lift);
});

for (const [id, [left, right]] of [["abs", abs], ["lats", lats]]) {
  for (const [side, g] of [["left", left], ["right", right]]) {
    const key = `${id}:${side}`;
    parts.splice(parts.findIndex((p) => p.kind !== "muscle"), 0, { key, id, side, kind: "muscle" });
    geo.set(key, g);
  }
}
console.log("sculpted", { abs: abs[0].idx.length / 3, lats: lats[0].idx.length / 3 });

// ---------- Inspect mode: print stats and stop ----------

function bbox(p) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], p[i + k]);
    max[k] = Math.max(max[k], p[i + k]);
  }
  return { min, max };
}

if (inspect) {
  console.log(`files: ${assigned.size} assigned, ${missingFiles} missing on disk; deco ${deco.length}, bone ${bones.length}`);
  for (const p of parts) {
    const g = geo.get(p.key);
    const b = bbox(g.pos);
    const c = b.min.map((v, k) => ((v + b.max[k]) / 2).toFixed(3));
    console.log(p.key.padEnd(24), String(g.pos.length / 3).padStart(7), "verts", String(g.idx.length / 3).padStart(7), "tris  centre", c.join(", "));
  }
  process.exit(0);
}

// ---------- Write ----------

// Centre the body on x/z with the feet at y = 0
const all = bbox([...geo.values()].flatMap((g) => g.pos));
const shift = [-(all.min[0] + all.max[0]) / 2, -all.min[1], -(all.min[2] + all.max[2]) / 2];
const box = { min: all.min.map((v, k) => v + shift[k]), max: all.max.map((v, k) => v + shift[k]) };

// Each array is padded to a multiple of 4 bytes so the next one stays aligned
const padded = (typed) => {
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  return [buf, Buffer.alloc((4 - (buf.byteLength % 4)) % 4)];
};

const body = [];
const meta = [];
for (const p of parts) {
  const g = geo.get(p.key);
  const n = g.pos.length / 3;
  if (!n) continue;
  const q = new Uint16Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const k = i % 3;
    q[i] = Math.round(((g.pos[i] + shift[k] - box.min[k]) / (box.max[k] - box.min[k])) * 65535);
  }
  const wide = n > 65535;
  const ix = wide ? Uint32Array.from(g.idx) : Uint16Array.from(g.idx);
  body.push(...padded(q), ...padded(ix));
  meta.push({ id: p.id, side: p.side, kind: p.kind, vertices: n, indices: ix.length, wide });
}

const json = Buffer.from(JSON.stringify({
  source: "BodyParts3D 4.0, © The Database Center for Life Science, CC BY 4.0. Converted to metres/Y-up and grouped by FitHabit.",
  box,
  parts: meta,
}));
const jsonPad = Buffer.alloc((4 - (json.byteLength % 4)) % 4, 0x20);
const head = Buffer.alloc(4);
head.writeUInt32LE(json.byteLength + jsonPad.byteLength);
fs.writeFileSync(outFile, Buffer.concat([head, json, jsonPad, ...body]));
console.log(`wrote ${outFile}: ${(fs.statSync(outFile).size / 1e6).toFixed(2)} MB, ${meta.length} parts`);
