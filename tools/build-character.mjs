// Genera public/assets/footballer.glb a partir de la malla base de MakeHuman (CC0).
// Uso: node tools/build-character.mjs
// Solo se usan RECURSOS de MakeHuman (CC0: malla, rig, pesos y targets). El código es propio.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

const SRC = new URL('./makehuman-cc0/', import.meta.url);
const OUT_DIR = new URL('../public/assets/', import.meta.url);
const META_OUT = new URL('../src/actors/rig-meta.js', import.meta.url);
const UNIT = 0.1; // MakeHuman trabaja en decímetros
const TARGET_HEIGHT = 1.8;

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

// ---------- lectura ----------
function readObj(file) {
  const v = [];
  const faces = [];
  const groups = new Map();
  let g = '';
  for (const line of readFileSync(new URL(file, SRC), 'utf8').split('\n')) {
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.trim().split(/\s+/);
      v.push(+x, +y, +z);
    } else if (line.startsWith('g ')) g = line.slice(2).trim();
    else if (line.startsWith('f ')) {
      const idx = line
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((t) => parseInt(t, 10) - 1);
      faces.push({ g, idx });
      if (!groups.has(g)) groups.set(g, new Set());
      for (const i of idx) groups.get(g).add(i);
    }
  }
  return { v: Float64Array.from(v), faces, groups };
}
function readTarget(name) {
  const t = [];
  for (const line of readFileSync(new URL('targets/' + name + '.target', SRC), 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const [i, x, y, z] = line.trim().split(/\s+/).map(Number);
    if (Number.isFinite(i)) t.push([i, x, y, z]);
  }
  return t;
}

const obj = readObj('base.obj');
const NV = obj.v.length / 3;
const skel = JSON.parse(readFileSync(new URL('default.mhskel', SRC), 'utf8'));
const mhw = JSON.parse(readFileSync(new URL('default_weights.mhw', SRC), 'utf8')).weights;
const T = {
  maxMuscle: readTarget('universal-male-young-maxmuscle-averageweight'),
  thin: readTarget('universal-male-young-averagemuscle-minweight'),
  lean: readTarget('universal-male-young-minmuscle-minweight'),
  heavyMuscle: readTarget('universal-male-young-maxmuscle-maxweight'),
  heavy: readTarget('universal-male-young-averagemuscle-maxweight'),
  afr: readTarget('african-male-young'),
  asi: readTarget('asian-male-young'),
  cau: readTarget('caucasian-male-young'),
  vshape: readTarget('torso-vshape-incr'),
  pecs: readTarget('torso-muscle-pectoral-incr'),
  calfL: readTarget('l-lowerleg-muscle-incr'),
  calfR: readTarget('r-lowerleg-muscle-incr'),
};
function shape(weights) {
  const p = Float64Array.from(obj.v);
  for (const [k, w] of Object.entries(weights)) {
    if (!w) continue;
    for (const [i, x, y, z] of T[k]) {
      p[i * 3] += x * w;
      p[i * 3 + 1] += y * w;
      p[i * 3 + 2] += z * w;
    }
  }
  return p;
}
const RACE = { afr: 1 / 3, asi: 1 / 3, cau: 1 / 3 };
const BUILDS = {
  medium: { maxMuscle: 0.55, vshape: 0.7, pecs: 0.3, calfL: 0.8, calfR: 0.8, ...RACE },
  thin: { thin: 0.75, maxMuscle: 0.2, vshape: 0.45, calfL: 0.5, calfR: 0.5, ...RACE },
  robust: { heavyMuscle: 0.55, heavy: 0.2, vshape: 0.8, pecs: 0.55, calfL: 1, calfR: 1, ...RACE },
  explosive: { maxMuscle: 1, vshape: 1, pecs: 0.65, calfL: 1, calfR: 1, ...RACE },
};
const FACES = {
  faceA: { ...BUILDS.medium, afr: 0.85, asi: 0.05, cau: 0.1 },
  faceB: { ...BUILDS.medium, afr: 0.05, asi: 0.85, cau: 0.1 },
  faceC: { ...BUILDS.medium, afr: 0.05, asi: 0.1, cau: 0.85 },
};
const base = shape(BUILDS.medium);

// ---------- articulaciones ----------
function jointPos(p, name) {
  const ids = skel.joints[name];
  const r = [0, 0, 0];
  for (const i of ids) for (let k = 0; k < 3; k++) r[k] += p[i * 3 + k];
  return r.map((x) => x / ids.length);
}
const headOf = (p, b) => jointPos(p, skel.bones[b].head);

// Esqueleto reducido, nombres compatibles con Mixamo (sin prefijo).
const SIDE = { L: 'Left', R: 'Right' };
const BONES = [
  ['Root', null, null],
  ['Hips', 'Root', 'root'],
  ['Spine', 'Hips', 'spine04'],
  ['Spine1', 'Spine', 'spine03'],
  ['Spine2', 'Spine1', 'spine01'],
  ['Neck', 'Spine2', 'neck01'],
  ['Head', 'Neck', 'head'],
];
for (const s of ['L', 'R']) {
  const n = SIDE[s];
  BONES.push(
    [n + 'Shoulder', 'Spine2', 'clavicle.' + s],
    [n + 'Arm', n + 'Shoulder', 'upperarm01.' + s],
    [n + 'ForeArm', n + 'Arm', 'lowerarm01.' + s],
    [n + 'Hand', n + 'ForeArm', 'wrist.' + s],
    [n + 'HandThumb1', n + 'Hand', 'finger1-1.' + s],
    [n + 'HandThumb2', n + 'HandThumb1', 'finger1-2.' + s],
    [n + 'HandIndex1', n + 'Hand', 'finger2-1.' + s],
    [n + 'HandIndex2', n + 'HandIndex1', 'finger2-2.' + s],
    [n + 'HandMiddle1', n + 'Hand', 'finger3-1.' + s],
    [n + 'HandMiddle2', n + 'HandMiddle1', 'finger3-2.' + s],
    [n + 'UpLeg', 'Hips', 'upperleg01.' + s],
    [n + 'Leg', n + 'UpLeg', 'lowerleg01.' + s],
    [n + 'Foot', n + 'Leg', 'foot.' + s],
    [n + 'ToeBase', n + 'Foot', 'toe3-1.' + s],
  );
}
const BONE_INDEX = new Map(BONES.map((b, i) => [b[0], i]));
// Correspondencia de huesos MakeHuman → huesos propios (pesos).
function mapMH(b) {
  const m = b.match(/\.(L|R)$/);
  const s = m ? SIDE[m[1]] : '';
  const core = b.replace(/\.(L|R)$/, '');
  const direct = {
    root: 'Hips',
    spine05: 'Hips',
    pelvis: 'Hips',
    spine04: 'Spine',
    spine03: 'Spine1',
    spine02: 'Spine1',
    spine01: 'Spine2',
    breast: 'Spine2',
    neck01: 'Neck',
    neck02: 'Neck',
    neck03: 'Head',
    clavicle: s + 'Shoulder',
    shoulder01: s + 'Arm',
    upperarm01: s + 'Arm',
    upperarm02: s + 'Arm',
    lowerarm01: s + 'ForeArm',
    lowerarm02: s + 'ForeArm',
    wrist: s + 'Hand',
    upperleg01: s + 'UpLeg',
    upperleg02: s + 'UpLeg',
    lowerleg01: s + 'Leg',
    lowerleg02: s + 'Leg',
    foot: s + 'Foot',
  };
  if (direct[core]) return direct[core];
  if (core.startsWith('metacarpal')) return s + 'Hand';
  let f = core.match(/^finger(\d)-(\d)$/);
  if (f) {
    const [fi, seg] = [+f[1], +f[2]];
    const name = fi === 1 ? 'Thumb' : fi === 2 ? 'Index' : 'Middle';
    return s + 'Hand' + name + (seg === 1 ? 1 : 2);
  }
  if (core.startsWith('toe')) return s + 'ToeBase';
  return null;
}
function resolveMH(b) {
  let cur = b;
  while (cur) {
    const r = mapMH(cur);
    if (r) return r;
    cur = skel.bones[cur].parent;
  }
  return 'Head';
}

// ---------- geometría del cuerpo ----------
const bodyFaces = obj.faces.filter((f) => f.g === 'body');
const used = new Int32Array(NV).fill(-1);
const vmap = [];
for (const f of bodyFaces)
  for (const i of f.idx)
    if (used[i] < 0) {
      used[i] = vmap.length;
      vmap.push(i);
    }
const tri = [];
for (const f of bodyFaces) {
  const a = f.idx.map((i) => used[i]);
  tri.push(a[0], a[1], a[2]);
  if (a.length === 4) tri.push(a[0], a[2], a[3]);
}
const N = vmap.length;

// Escala y suelo: se calculan con la malla media.
let minY = Infinity,
  maxY = -Infinity;
for (const i of vmap) {
  minY = Math.min(minY, base[i * 3 + 1]);
  maxY = Math.max(maxY, base[i * 3 + 1]);
}
const STUD = 0.012,
  SOLE = 0.008;
const SCALE = (TARGET_HEIGHT - STUD - SOLE) / ((maxY - minY) * UNIT);
const toM = (p) => [p[0] * UNIT * SCALE, (p[1] - minY) * UNIT * SCALE + STUD + SOLE, p[2] * UNIT * SCALE];

function bodyPositions(p) {
  const out = new Float32Array(N * 3);
  for (let k = 0; k < N; k++) {
    const m = toM([p[vmap[k] * 3], p[vmap[k] * 3 + 1], p[vmap[k] * 3 + 2]]);
    out.set(m, k * 3);
  }
  return out;
}
const pos = bodyPositions(base);

// Posiciones de huesos en metros (pose de reposo = pose A de MakeHuman)
const boneWorld = BONES.map(([name, , mh]) => (mh ? toM(headOf(base, mh)) : [0, 0, 0]));
// Ajustes: Hips un poco por encima del centro pélvico; puntera en la base de los dedos
const bw = (n) => boneWorld[BONE_INDEX.get(n)];

// ---------- pesos ----------
const accW = Array.from({ length: N }, () => new Map());
for (const [mhBone, list] of Object.entries(mhw)) {
  const ours = BONE_INDEX.get(resolveMH(mhBone));
  for (const [vi, w] of list) {
    const k = used[vi];
    if (k < 0) continue;
    accW[k].set(ours, (accW[k].get(ours) || 0) + w);
  }
}
const joints = new Uint16Array(N * 4);
const weights = new Float32Array(N * 4);
const dominant = new Int32Array(N);
for (let k = 0; k < N; k++) {
  let arr = [...accW[k].entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (!arr.length) {
    // vértice sin pesos: hueso más cercano
    let best = 1,
      bd = Infinity;
    boneWorld.forEach((b, i) => {
      if (i === 0) return;
      const d = Math.hypot(b[0] - pos[k * 3], b[1] - pos[k * 3 + 1], b[2] - pos[k * 3 + 2]);
      if (d < bd) [bd, best] = [d, i];
    });
    arr = [[best, 1]];
  }
  const sum = arr.reduce((s, a) => s + a[1], 0);
  arr.forEach(([b, w], j) => {
    joints[k * 4 + j] = b;
    weights[k * 4 + j] = w / sum;
  });
  dominant[k] = arr[0][0];
}

// ---------- zonas de equipación ----------
// _KIT.x: 1 tronco, 2 brazo, 4 pierna, 6 pie/bota, 7 cabeza/cuello, 8 mano, 9 suela/tacos
// _KIT.y: parámetro a lo largo del miembro (0 raíz → 1 extremo); _KIT.z: lado (+1 izq, -1 dcha)
const kit = new Float32Array(N * 4);
const nameOf = (i) => BONES[i][0];
const L = (s) => (s > 0 ? 'Left' : 'Right');
function seg(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2);
  return Math.min(1, Math.max(0, t));
}
const neckY = bw('Neck')[1];
for (let k = 0; k < N; k++) {
  const n = nameOf(dominant[k]);
  const p = [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
  const side = p[0] >= 0 ? 1 : -1;
  let zone = 1,
    t = 0;
  if (n === 'Head') zone = 7;
  else if (n === 'Neck') zone = p[1] < neckY + 0.012 ? 1 : 7;
  else if (/Arm$/.test(n) || /ForeArm$/.test(n)) {
    zone = 2;
    t = seg(p, bw(L(side) + 'Arm'), bw(L(side) + 'Hand'));
  } else if (/Hand/.test(n)) zone = 8;
  else if (/UpLeg$|Leg$/.test(n)) {
    zone = 4;
    t = seg(p, bw(L(side) + 'UpLeg'), bw(L(side) + 'Foot'));
  } else if (/Foot$|ToeBase$/.test(n)) zone = 6;
  kit.set([zone, t, side, 0], k * 4);
}
const legLen = Math.hypot(...[0, 1, 2].map((i) => bw('LeftUpLeg')[i] - bw('LeftFoot')[i]));
const kneeT = seg(bw('LeftLeg'), bw('LeftUpLeg'), bw('LeftFoot'));
const armElbowT = seg(bw('LeftForeArm'), bw('LeftArm'), bw('LeftHand'));
const shirtBottom = bw('Hips')[1] - 0.035;

// ---------- normales ----------
function normals(p, idx) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) {
      n[o] += nx;
      n[o + 1] += ny;
      n[o + 2] += nz;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}
const adj = Array.from({ length: N }, () => new Set());
for (let i = 0; i < tri.length; i += 3)
  for (let j = 0; j < 3; j++) {
    adj[tri[i + j]].add(tri[i + ((j + 1) % 3)]);
    adj[tri[i + j]].add(tri[i + ((j + 2) % 3)]);
  }

// ---------- ropa y botas (aplicado a la malla y a los morphs por igual) ----------
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function dress(p) {
  // 1) los pies descalzos quedan ocultos dentro de la bota (malla aparte)
  const n = normals(p, tri);
  // 2) holgura por zonas
  for (let k = 0; k < N; k++) {
    const [zone, t] = [kit[k * 4], kit[k * 4 + 1]];
    const y = p[k * 3 + 1];
    let d = 0;
    if (zone === 1) {
      if (y > shirtBottom) d = 0.011 + 0.012 * (1 - smoothstep(shirtBottom, shirtBottom + 0.22, y));
      else d = 0.012;
      // cuello: la camiseta se ciñe
      d *= 1 - smoothstep(neckY - 0.06, neckY + 0.01, y) * 0.8;
    } else if (zone === 2) d = t < 0.34 ? 0.012 - 0.004 * (t / 0.34) : 0;
    else if (zone === 4) {
      if (t < 0.3) d = 0.011 + 0.007 * (t / 0.3);
      else if (t > 0.6) {
        d = 0.0035;
        const front = n[k * 3 + 2];
        if (front > 0.2 && t > 0.64 && t < 0.9)
          d += 0.006 * smoothstep(0.2, 0.7, front) * Math.sin(((t - 0.64) / 0.26) * Math.PI);
      }
    } else if (zone === 6) d = 0.001;
    p[k * 3] += n[k * 3] * d;
    p[k * 3 + 1] += n[k * 3 + 1] * d;
    p[k * 3 + 2] += n[k * 3 + 2] * d;
  }
  return p;
}
dress(pos);

// ---------- tacos (geometría añadida, rígida al pie / puntera) ----------
const extraPos = [],
  extraIdx = [],
  extraJ = [],
  extraKit = [];
// extraJ: [hueso0, hueso1, peso0]
function addStud(cx, cz, r, bone, side) {
  const base0 = N + extraPos.length / 3;
  const seg = 6;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    extraPos.push(cx + Math.cos(a) * r, STUD + SOLE * 0.25, cz + Math.sin(a) * r);
    extraPos.push(cx + Math.cos(a) * r * 0.6, 0.0005, cz + Math.sin(a) * r * 0.6);
  }
  extraPos.push(cx, 0, cz);
  for (let i = 0; i < seg; i++) {
    const a = base0 + i * 2,
      b = base0 + ((i + 1) % seg) * 2;
    extraIdx.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, base0 + seg * 2);
  }
  for (let i = 0; i < seg * 2 + 1; i++) {
    extraJ.push([BONE_INDEX.get(bone), 0, 1]);
    extraKit.push(9, 0, side, 0);
  }
}
function addBoot(s) {
  const sd = L(s);
  const F = bw(sd + 'Foot'),
    Tt = bw(sd + 'ToeBase');
  let fx = Tt[0] - F[0],
    fz = Tt[2] - F[2];
  const fl = Math.hypot(fx, fz);
  fx /= fl;
  fz /= fl;
  const lx = fz * s,
    lz = -fx * s;
  const back = 0.062,
    front = 0.072;
  const heel = [F[0] - fx * back, F[2] - fz * back];
  const len = fl + back + front;
  const uToe = (fl + back) / len;
  const soleY = STUD + SOLE * 0.2;
  const rings = 26,
    seg = 20,
    nE = 2.8;
  const start = N + extraPos.length / 3;
  const ringPts = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    const pe = u > 0.5 ? 2.3 : 3.2;
    const e = Math.pow(Math.max(0, 1 - Math.abs(2 * u - 1) ** pe), 1 / pe);
    const halfW =
      (0.034 + 0.016 * smoothstep(0.05, 0.6, u) - 0.012 * smoothstep(0.82, 1, u)) * Math.max(e, 0.001);
    const halfH = 0.056 - 0.022 * smoothstep(0.38, 1, u);
    const cx = heel[0] + fx * u * len,
      cz = heel[1] + fz * u * len;
    const cy = soleY + halfH;
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      const c = Math.cos(th),
        sn = Math.sin(th);
      const x = Math.sign(c) * Math.abs(c) ** (2 / nE) * halfW;
      let y = Math.sign(sn) * Math.abs(sn) ** (2 / nE) * halfH * (0.35 + 0.65 * e);
      y = Math.max(y, -halfH * 0.995);
      if (y < 0) y += 0.009 * smoothstep(0.8, 1, u) * (1 + y / halfH);
      // la parte superior de la caña baja hacia la puntera
      if (y > 0) y *= 1 - 0.1 * smoothstep(0.5, 1, u);
      extraPos.push(cx + lx * x, cy + y, cz + lz * x);
      const wToe = smoothstep(uToe - 0.08, uToe + 0.06, u);
      extraJ.push([BONE_INDEX.get(sd + 'Foot'), BONE_INDEX.get(sd + 'ToeBase'), 1 - wToe]);
      extraKit.push(6, u, s, 0);
    }
    ringPts.push(i);
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < seg; j++) {
      const a = start + i * seg + j,
        b = start + i * seg + ((j + 1) % seg),
        c = a + seg,
        d = b + seg;
      extraIdx.push(a, c, b, b, c, d);
    }
  // tapas
  for (const [ring, flip] of [
    [0, 1],
    [rings, 0],
  ]) {
    const ci = N + extraPos.length / 3;
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let j = 0; j < seg; j++) {
      const k = (start + ring * seg + j - N) * 3;
      sx += extraPos[k];
      sy += extraPos[k + 1];
      sz += extraPos[k + 2];
    }
    extraPos.push(sx / seg, sy / seg, sz / seg);
    extraJ.push(extraJ[start + ring * seg - N]);
    extraKit.push(6, ring / rings, s, 0);
    for (let j = 0; j < seg; j++) {
      const a = start + ring * seg + j,
        b = start + ring * seg + ((j + 1) % seg);
      if (flip) extraIdx.push(ci, b, a);
      else extraIdx.push(ci, a, b);
    }
  }
}
for (const s of [1, -1]) addBoot(s);
for (const s of [1, -1]) {
  const foot = bw(L(s) + 'Foot'),
    toe = bw(L(s) + 'ToeBase');
  const heelZ = foot[2] - 0.035,
    x = foot[0];
  addStud(x - 0.018, heelZ, 0.0065, L(s) + 'Foot', s);
  addStud(x + 0.018, heelZ, 0.0065, L(s) + 'Foot', s);
  for (const [dx, dz] of [
    [-0.022, -0.012],
    [0.024, -0.008],
    [-0.016, 0.03],
    [0.02, 0.034],
  ])
    addStud(toe[0] + dx * 0.9, toe[2] + dz, 0.006, dz > 0.02 ? L(s) + 'ToeBase' : L(s) + 'Foot', s);
}
const NT = N + extraPos.length / 3;
function withExtra(arr, extra, comp) {
  const o = new arr.constructor(NT * comp);
  o.set(arr);
  o.set(extra, N * comp);
  return o;
}
const POS = withExtra(pos, extraPos, 3);
const triBody = [];
for (let i = 0; i < tri.length; i += 3)
  if (!(kit[tri[i] * 4] === 6 && kit[tri[i + 1] * 4] === 6 && kit[tri[i + 2] * 4] === 6))
    triBody.push(tri[i], tri[i + 1], tri[i + 2]);
const IDX = Uint32Array.from([...triBody, ...extraIdx]);
const JOINTS = withExtra(
  joints,
  extraJ.flatMap((j) => [j[0], j[1], 0, 0]),
  4,
);
const WEIGHTS = withExtra(
  weights,
  extraJ.flatMap((j) => [j[2], 1 - j[2], 0, 0]),
  4,
);
const KIT = withExtra(kit, extraKit, 4);
const NORM = normals(POS, IDX);

// ---------- LOD ----------
function simplify(idx, targetTris, lockBorders = false) {
  const attrs = new Float32Array(NT * 4);
  for (let i = 0; i < NT; i++) {
    attrs[i * 4] = NORM[i * 3];
    attrs[i * 4 + 1] = NORM[i * 3 + 1];
    attrs[i * 4 + 2] = NORM[i * 3 + 2];
    attrs[i * 4 + 3] = KIT[i * 4] * 0.05;
  }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(
    idx,
    POS,
    3,
    attrs,
    4,
    [0.4, 0.4, 0.4, 1],
    null,
    targetTris * 3,
    0.2,
    lockBorders ? ['LockBorder'] : [],
  );
  return out;
}
const LODS = [simplify(IDX, 13000), simplify(IDX, 3200), simplify(IDX, 900)];
// Los tacos se quitan del LOD2 (no se ven desde lejos)
console.log(
  'triángulos LOD:',
  LODS.map((l) => l.length / 3),
);

// ---------- ojos ----------
function centroidGroup(name) {
  const s = [...obj.groups.get(name)];
  const c = [0, 0, 0];
  for (const i of s) for (let k = 0; k < 3; k++) c[k] += base[i * 3 + k];
  const cm = toM(c.map((x) => x / s.length));
  let r = 0;
  for (const i of s) {
    const m = toM([base[i * 3], base[i * 3 + 1], base[i * 3 + 2]]);
    r = Math.max(r, Math.hypot(m[0] - cm[0], m[1] - cm[1], m[2] - cm[2]));
  }
  return { c: cm, r };
}
function sphere(c, r, ws = 12, hs = 8) {
  const p = [],
    idx = [];
  for (let j = 0; j <= hs; j++)
    for (let i = 0; i <= ws; i++) {
      const th = (j / hs) * Math.PI,
        ph = (i / ws) * Math.PI * 2;
      p.push(
        c[0] + r * Math.sin(th) * Math.sin(ph),
        c[1] + r * Math.cos(th),
        c[2] + r * Math.sin(th) * Math.cos(ph),
      );
    }
  for (let j = 0; j < hs; j++)
    for (let i = 0; i < ws; i++) {
      const a = j * (ws + 1) + i,
        b = a + ws + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  return { p, idx };
}
const eyeL = centroidGroup('helper-l-eye'),
  eyeR = centroidGroup('helper-r-eye');

// ---------- pelo y barba (cáscaras sobre el cuero cabelludo) ----------
const headIdx = [];
for (let k = 0; k < N; k++) if (kit[k * 4] === 7) headIdx.push(k);
const headC = [0, 0, 0];
{
  let mn = [Infinity, Infinity, Infinity],
    mx = [-Infinity, -Infinity, -Infinity];
  for (const k of headIdx)
    for (let a = 0; a < 3; a++) {
      mn[a] = Math.min(mn[a], POS[k * 3 + a]);
      mx[a] = Math.max(mx[a], POS[k * 3 + a]);
    }
  for (let a = 0; a < 3; a++) headC[a] = (mn[a] + mx[a]) / 2;
  headC[1] = mx[1] - 0.115; // centro aproximado del cráneo
  headC[2] -= 0.012;
}
const hash3 = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function vnoise(x, y, z) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    fz = Math.floor(z);
  const ux = x - fx,
    uy = y - fy,
    uz = z - fz;
  const s = (t) => t * t * (3 - 2 * t);
  let r = 0;
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++)
      for (let k = 0; k < 2; k++)
        r +=
          hash3(fx + i, fy + j, fz + k) *
          (i ? s(ux) : 1 - s(ux)) *
          (j ? s(uy) : 1 - s(uy)) *
          (k ? s(uz) : 1 - s(uz));
  return r;
}
function coverage(d, low = 0) {
  // d: dirección normalizada desde el centro del cráneo (x lado, y arriba, z frente)
  const front = d[2],
    up = d[1],
    side = Math.abs(d[0]);
  const hairline = 0.2 + 0.55 * Math.max(0, front) ** 1.6 - low;
  let c = smoothstep(hairline - 0.05, hairline + 0.05, up);
  // nuca y laterales por encima de la oreja
  if (front < 0.1) c = Math.max(c, smoothstep(-0.62 - low, -0.52 - low, up) * smoothstep(0.1, -0.25, front));
  if (side > 0.55 && front < 0.35) c = Math.max(c, smoothstep(-0.05 - low, 0.08 - low, up));
  // patillas
  if (side > 0.7 && front > 0.05 && front < 0.4) c = Math.max(c, smoothstep(-0.25, -0.1, up) * 0.9);
  return c;
}
const HAIR_STYLES = {
  rapado: (d) => [coverage(d), 0.0022],
  corto: (d) => [coverage(d), 0.006 + 0.008 * smoothstep(0.2, 0.9, d[1])],
  tupe: (d) => [coverage(d), 0.003 + 0.032 * smoothstep(0.35, 0.85, d[1]) * smoothstep(-0.3, 0.6, d[2])],
  afro: (d) => [coverage(d, 0.06), 0.03 + 0.018 * smoothstep(-0.2, 0.9, d[1]), 0.25],
  melena: (d) => [coverage(d, 0.32), 0.016 + 0.006 * smoothstep(0, 1, d[1])],
  coleta: (d) => [coverage(d), 0.007],
  mono: (d) => [coverage(d), 0.007],
  cresta: (d) => {
    const strip = 1 - smoothstep(0.12, 0.24, Math.abs(d[0]));
    return [coverage(d), 0.0015 + 0.04 * strip * smoothstep(0.1, 0.6, d[1] + 0.3 * (1 - Math.abs(d[2])))];
  },
  rizos: (d) => [coverage(d, 0.02), 0.014, 0.55],
};
function shell(fn, simplifyTo) {
  const keep = new Int32Array(N).fill(-1),
    p = [],
    idx = [];
  for (const k of headIdx) {
    const v = [POS[k * 3] - headC[0], POS[k * 3 + 1] - headC[1], POS[k * 3 + 2] - headC[2]];
    const l = Math.hypot(...v);
    const d = v.map((x) => x / l);
    const [cov, th, rough = 0.12] = fn(d);
    if (cov <= 0.02) continue;
    const nz = vnoise(d[0] * 9, d[1] * 9, d[2] * 9);
    const t = Math.max(0.0016, cov * th * (1 + rough * (nz - 0.5) * 2));
    keep[k] = p.length / 3;
    p.push(
      POS[k * 3] + NORM[k * 3] * t,
      POS[k * 3 + 1] + NORM[k * 3 + 1] * t,
      POS[k * 3 + 2] + NORM[k * 3 + 2] * t,
    );
  }
  for (let i = 0; i < tri.length; i += 3) {
    const a = keep[tri[i]],
      b = keep[tri[i + 1]],
      c = keep[tri[i + 2]];
    if (a >= 0 && b >= 0 && c >= 0) idx.push(a, b, c);
  }
  return finishRigid(p, idx, simplifyTo);
}
function blob(c, r, sy = 1) {
  const s = sphere([0, 0, 0], r, 10, 7);
  for (let i = 0; i < s.p.length; i += 3) {
    const n = vnoise(s.p[i] * 120, s.p[i + 1] * 120, s.p[i + 2] * 120);
    const f = 1 + (n - 0.5) * 0.25;
    s.p[i] = c[0] + s.p[i] * f;
    s.p[i + 1] = c[1] + s.p[i + 1] * f * sy;
    s.p[i + 2] = c[2] + s.p[i + 2] * f;
  }
  return s;
}
function merge(a, b) {
  const off = a.p.length / 3;
  return { p: [...a.p, ...b.p], idx: [...a.idx, ...b.idx.map((i) => i + off)] };
}
function finishRigid(p, idx, simplifyTo) {
  let I = Uint32Array.from(idx);
  const P = Float32Array.from(p);
  if (simplifyTo && I.length / 3 > simplifyTo)
    [I] = MeshoptSimplifier.simplify(I, P, 3, simplifyTo * 3, 0.1, []);
  return { p: P, idx: I, n: normals(P, I) };
}
// ---------- morph targets (complexiones y caras) ----------
function morph(weightsSet, isFace) {
  const p = dress(bodyPositions(shape(weightsSet)));
  const full = withExtra(p, extraPos, 3);
  const d = new Float32Array(NT * 3);
  for (let i = 0; i < N * 3; i++) d[i] = full[i] - POS[i];
  // la cabeza no cambia con la complexión; las caras solo cambian el rostro (no el cráneo bajo el pelo)
  for (let k = 0; k < N; k++) {
    let f = isFace ? 0 : 1;
    if (kit[k * 4] === 7 || (kit[k * 4] === 1 && pos[k * 3 + 1] > neckY - 0.02)) {
      if (!isFace) f = 0;
      else {
        const v = [pos[k * 3] - headC[0], pos[k * 3 + 1] - headC[1], pos[k * 3 + 2] - headC[2]];
        const l = Math.hypot(...v);
        f = 1 - coverage(v.map((x) => x / l), 0.35);
      }
    }
    d[k * 3] *= f;
    d[k * 3 + 1] *= f;
    d[k * 3 + 2] *= f;
  }
  const nn = normals(full, IDX);
  const dn = new Float32Array(NT * 3);
  for (let i = 0; i < N * 3; i++) dn[i] = nn[i] - NORM[i];
  return { d, dn };
}
const MORPHS = {
  thin: morph(BUILDS.thin),
  robust: morph(BUILDS.robust),
  explosive: morph(BUILDS.explosive),
  faceA: morph(FACES.faceA, true),
  faceB: morph(FACES.faceB, true),
  faceC: morph(FACES.faceC, true),
};

const top = Math.max(...headIdx.map((k) => POS[k * 3 + 1]));
const hairMeshes = {};
for (const [name, fn] of Object.entries(HAIR_STYLES)) {
  let h = shell(fn);
  if (name === 'coleta') {
    let m = { p: [...h.p], idx: [...h.idx] };
    m = merge(m, blob([headC[0], headC[1] + 0.02, headC[2] - 0.105], 0.03));
    m = merge(m, blob([headC[0], headC[1] - 0.06, headC[2] - 0.12], 0.028, 2.2));
    h = finishRigid(m.p, m.idx);
  }
  if (name === 'mono') {
    const m = merge(
      { p: [...h.p], idx: [...h.idx] },
      blob([headC[0], top - 0.005, headC[2] - 0.06], 0.042, 0.8),
    );
    h = finishRigid(m.p, m.idx);
  }
  hairMeshes[name] = h;
}
// Barba: mandíbula y mentón, sin labios
const beard = shell((d) => {
  const jaw = smoothstep(-0.05, -0.35, d[1]) * smoothstep(-0.35, 0.1, d[2]);
  const lips = Math.abs(d[0]) < 0.28 && d[2] > 0.7 && d[1] > -0.62 && d[1] < -0.32 ? 0 : 1;
  const cheek =
    smoothstep(0.3, 0.6, Math.abs(d[0])) * smoothstep(0.25, -0.05, d[1]) * smoothstep(-0.2, 0.2, d[2]);
  return [Math.max(jaw * lips, cheek) * (d[1] < -0.95 ? 0 : 1), 0.004, 0.3];
});

// ---------- escritura glTF ----------
const doc = new Document();
const buffer = doc.createBuffer();
const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buffer);
const scene = doc.createScene('Footballer');
const nodes = BONES.map(([name], i) => {
  const parent = BONES[i][1];
  const w = boneWorld[i];
  const pw = parent ? boneWorld[BONE_INDEX.get(parent)] : [0, 0, 0];
  return doc.createNode(name).setTranslation([w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]]);
});
BONES.forEach(([, parent], i) => {
  if (parent) nodes[BONE_INDEX.get(parent)].addChild(nodes[i]);
});
const ibm = new Float32Array(BONES.length * 16);
boneWorld.forEach((w, i) => ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1], i * 16));
const skin = doc.createSkin('Skeleton').setSkeleton(nodes[0]).setInverseBindMatrices(acc(ibm, 'MAT4'));
nodes.forEach((n) => skin.addJoint(n));

const aPos = acc(POS, 'VEC3'),
  aNorm = acc(NORM, 'VEC3'),
  aJ = acc(JOINTS, 'VEC4'),
  aW = acc(WEIGHTS, 'VEC4'),
  aKit = acc(KIT, 'VEC4');
const morphNames = Object.keys(MORPHS);
const morphAcc = morphNames.map((k) => [acc(MORPHS[k].d, 'VEC3'), acc(MORPHS[k].dn, 'VEC3')]);
const bodyMat = doc.createMaterial('kit').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.8);
const root = doc.createNode('Footballer');
scene.addChild(root);
root.addChild(nodes[0]);
LODS.forEach((idx, li) => {
  const prim = doc
    .createPrimitive()
    .setIndices(acc(li === 2 ? idx.filter((_, i, a) => true) : idx, 'SCALAR'))
    .setAttribute('POSITION', aPos)
    .setAttribute('NORMAL', aNorm)
    .setAttribute('JOINTS_0', aJ)
    .setAttribute('WEIGHTS_0', aW)
    .setAttribute('_KIT', aKit)
    .setMaterial(bodyMat);
  morphAcc.forEach(([d, dn], ti) => {
    prim.addTarget(
      doc.createPrimitiveTarget(morphNames[ti]).setAttribute('POSITION', d).setAttribute('NORMAL', dn),
    );
  });
  const mesh = doc.createMesh('body_lod' + li).addPrimitive(prim);
  mesh.setWeights(morphNames.map(() => 0));
  mesh.setExtras({ targetNames: morphNames });
  root.addChild(
    doc
      .createNode('body_lod' + li)
      .setMesh(mesh)
      .setSkin(skin),
  );
});
const headW = boneWorld[BONE_INDEX.get('Head')];
function rigidNode(name, g, mat) {
  const P = Float32Array.from(g.p);
  for (let i = 0; i < P.length; i += 3) {
    P[i] -= headW[0];
    P[i + 1] -= headW[1];
    P[i + 2] -= headW[2];
  }
  const prim = doc
    .createPrimitive()
    .setIndices(acc(Uint32Array.from(g.idx), 'SCALAR'))
    .setAttribute('POSITION', acc(P, 'VEC3'))
    .setAttribute('NORMAL', acc(g.n || normals(P, g.idx), 'VEC3'))
    .setMaterial(mat);
  if (g.color) prim.setAttribute('COLOR_0', acc(Float32Array.from(g.color), 'VEC4'));
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim));
  nodes[BONE_INDEX.get('Head')].addChild(node);
}
const hairMat = doc.createMaterial('hair').setRoughnessFactor(0.6);
for (const [k, h] of Object.entries(hairMeshes)) rigidNode('hair_' + k, h, hairMat);
rigidNode('beard', beard, hairMat);
const eyeMat = doc.createMaterial('eye').setRoughnessFactor(0.12);
for (const [k, e] of [
  ['eye_L', eyeL],
  ['eye_R', eyeR],
]) {
  const r = e.r * 0.98;
  const sp = sphere(e.c, r, 22, 16);
  const col = [];
  for (let i = 0; i < sp.p.length; i += 3) {
    const dz = (sp.p[i + 2] - e.c[2]) / r;
    const iris = smoothstep(0.86, 0.9, dz),
      pupil = smoothstep(0.955, 0.97, dz);
    const c = [0.93 - 0.6 * iris - 0.3 * pupil, 0.91 - 0.66 * iris - 0.22 * pupil, 0.88 - 0.72 * iris - 0.14 * pupil];
    col.push(...c.map((x) => Math.max(0.02, x)), 1);
  }
  rigidNode(k, { p: sp.p, idx: sp.idx, color: col }, eyeMat);
}

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const rawBytes = await io.writeBinary(doc);
// Compresión meshopt SIN cuantizar posiciones: el shader de equipación necesita la posición de reposo en metros.
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
const glb = await io.writeBinary(doc);
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(new URL('footballer.glb', OUT_DIR), glb);

const meta = {
  generated: 'tools/build-character.mjs',
  height: TARGET_HEIGHT,
  bones: BONES.map(([n, p]) => [n, p]),
  rest: Object.fromEntries(BONES.map(([n], i) => [n, boneWorld[i].map((x) => +x.toFixed(4))])),
  legLength: +legLen.toFixed(4),
  kneeT: +kneeT.toFixed(3),
  elbowT: +armElbowT.toFixed(3),
  shirtBottom: +shirtBottom.toFixed(4),
  neckY: +neckY.toFixed(4),
  headCenter: headC.map((x) => +x.toFixed(4)),
  eyes: { L: eyeL.c.map((x) => +x.toFixed(4)), R: eyeR.c.map((x) => +x.toFixed(4)), r: +eyeL.r.toFixed(4) },
  morphs: morphNames,
  hair: Object.keys(hairMeshes),
  lodTriangles: LODS.map((l) => l.length / 3),
  hairTriangles: Object.fromEntries(Object.entries(hairMeshes).map(([k, h]) => [k, h.idx.length / 3])),
  bytes: { raw: rawBytes.byteLength, compressed: glb.byteLength },
};
writeFileSync(
  META_OUT,
  '// Generado por tools/build-character.mjs: no editar a mano.\nexport default ' +
    JSON.stringify(meta, null, 1) +
    ';\n',
);
console.log(
  'GLB',
  (rawBytes.byteLength / 1024).toFixed(0),
  'KB →',
  (glb.byteLength / 1024).toFixed(0),
  'KB (meshopt)',
);
console.log('vértices', NT, 'huesos', BONES.length, 'pelo', meta.hairTriangles);
