// DSL de poses anatómicas → cuaterniones del esqueleto generado (huesos con reposo sin rotación).
// Ejes del cuerpo: X = izquierda del jugador, Y = arriba, Z = delante.
// Parámetros en grados (traslaciones de cadera en metros). Lados con prefijo l/r:
//   ab (abducción del brazo, 0 colgando, 90 horizontal), af (flexión del brazo hacia delante), at (giro),
//   e (codo), w (muñeca), c (encoger clavícula), cf (adelantar clavícula), f (dedos), th (pulgar),
//   lf (flexión de cadera), la (abducción de pierna), lt (punta hacia fuera), k (rodilla),
//   an (tobillo, + puntera arriba), an2 (inversión), to (dedos del pie).
// Centro: hx hy hz (traslación cadera), hp hyaw hr (cadera), sp sy sr (columna), np ny nr (cuello),
//   hdp hdy hdr (cabeza). hp/sp/np > 0 inclina hacia delante; yaw > 0 gira a la izquierda; r > 0 hacia la izquierda.
import * as THREE from 'three';
import RIG from './rig-meta.js';

const D = Math.PI / 180;
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const R = RIG.rest;
const dir = (a, b) => V(R[b]).sub(V(R[a])).normalize();

export const BONE_NAMES = RIG.bones.map((b) => b[0]);
export const UPPER_BONES = new Set(
  BONE_NAMES.filter((n) => /Spine1|Spine2|Neck|Head|Shoulder|Arm|Hand/.test(n) && n !== 'Spine'),
);

const REST = {};
for (const side of ['Left', 'Right']) {
  const dU = dir(side + 'Arm', side + 'ForeArm');
  const dF = dir(side + 'ForeArm', side + 'Hand');
  const dT = dir(side + 'UpLeg', side + 'Leg');
  const dS = dir(side + 'Leg', side + 'Foot');
  const hE = new THREE.Vector3().crossVectors(dU, dF).normalize();
  const restE = dU.angleTo(dF);
  const hK = new THREE.Vector3().crossVectors(dS, new THREE.Vector3(0, 0, -1)).normalize();
  // bisagra de los dedos: línea de nudillos; el signo se elige para cerrar hacia la palma (hacia el muslo)
  const hF = V(R[side + 'HandIndex1'])
    .sub(V(R[side + 'HandMiddle1']))
    .normalize();
  const dFing = dir(side + 'Hand', side + 'HandMiddle1');
  const inward = new THREE.Vector3(side === 'Left' ? -1 : 1, 0, -0.3).normalize();
  const test = dFing.clone().applyAxisAngle(hF, 0.5).sub(dFing).dot(inward);
  if (test < 0) hF.negate();
  REST[side] = { dU, dF, dT, dS, hE, restE, hK, hF };
}
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const qa = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, deg * D);
const qe = (p, y, r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(p * D, y * D, -r * D, 'YXZ'));
const down = new THREE.Vector3(0, -1, 0);

function limbDir(ab, fl, sideSign) {
  return down
    .clone()
    .applyQuaternion(qa(AX.z, sideSign * ab))
    .applyQuaternion(qa(AX.x, -fl));
}

// Pose neutra de pie (se mezcla debajo de cada keypose)
export const NEUTRAL = {
  lab: 9,
  rab: 9,
  laf: 4,
  raf: 4,
  le: 14,
  re: 14,
  lf: 18,
  rf: 18,
  lth: 10,
  rth: 10,
  lla: 3,
  rla: 3,
  llt: 6,
  rlt: 6,
  lk: 4,
  rk: 4,
  llf: 2,
  rlf: 2,
};

const SIDE_KEYS = [
  'ab',
  'af',
  'at',
  'e',
  'w',
  'c',
  'cf',
  'f',
  'th',
  'lf',
  'la',
  'lt',
  'k',
  'an',
  'an2',
  'to',
];
const NEG_CENTER = ['hx', 'hyaw', 'hr', 'sy', 'sr', 'ny', 'nr', 'hdy', 'hdr'];
export function mirror(p) {
  const o = {};
  for (const [k, v] of Object.entries(p)) {
    if ((k[0] === 'l' || k[0] === 'r') && SIDE_KEYS.includes(k.slice(1)))
      o[(k[0] === 'l' ? 'r' : 'l') + k.slice(1)] = v;
    else o[k] = NEG_CENTER.includes(k) ? -v : v;
  }
  return o;
}

// Convierte una pose a {hueso: Quaternion} y la traslación de la cadera.
export function poseToBones(p, out = {}) {
  const g = (k) => p[k] || 0;
  out.Hips = qe(g('hp'), g('hyaw'), g('hr'));
  out.hipsPos = [R.Hips[0] + g('hx'), R.Hips[1] + g('hy'), R.Hips[2] + g('hz')];
  const sp = g('sp'),
    sy = g('sy'),
    sr = g('sr');
  out.Spine = qe(sp * 0.36, sy * 0.3, sr * 0.36);
  out.Spine1 = qe(sp * 0.34, sy * 0.35, sr * 0.34);
  out.Spine2 = qe(sp * 0.3, sy * 0.35, sr * 0.3);
  out.Neck = qe(g('np'), g('ny'), g('nr'));
  out.Head = qe(g('hdp'), g('hdy'), g('hdr'));
  for (const [s, side, sg] of [
    ['l', 'Left', 1],
    ['r', 'Right', -1],
  ]) {
    const r = REST[side];
    out[side + 'Shoulder'] = qa(AX.z, sg * g(s + 'c')).multiply(qa(AX.y, -sg * g(s + 'cf')));
    const dArm = limbDir(g(s + 'ab'), g(s + 'af'), sg);
    out[side + 'Arm'] = qa(dArm, sg * g(s + 'at')).multiply(
      new THREE.Quaternion().setFromUnitVectors(r.dU, dArm),
    );
    out[side + 'ForeArm'] = qa(r.hE, g(s + 'e') - r.restE / D);
    out[side + 'Hand'] = qa(r.hF, g(s + 'w'));
    const f = g(s + 'f'),
      th = g(s + 'th');
    out[side + 'HandIndex1'] = qa(r.hF, f * 0.8);
    out[side + 'HandIndex2'] = qa(r.hF, f * 1.1);
    out[side + 'HandMiddle1'] = qa(r.hF, f);
    out[side + 'HandMiddle2'] = qa(r.hF, f * 1.2);
    out[side + 'HandThumb1'] = qa(r.hF, th * 0.4);
    out[side + 'HandThumb2'] = qa(r.hF, th * 0.8);
    const dLeg = limbDir(g(s + 'la'), g(s + 'lf'), sg);
    out[side + 'UpLeg'] = qa(dLeg, -sg * g(s + 'lt')).multiply(
      new THREE.Quaternion().setFromUnitVectors(r.dT, dLeg),
    );
    out[side + 'Leg'] = qa(r.hK, g(s + 'k'));
    out[side + 'Foot'] = qa(AX.x, -g(s + 'an')).multiply(qa(AX.z, -sg * g(s + 'an2')));
    out[side + 'ToeBase'] = qa(AX.x, -g(s + 'to'));
  }
  return out;
}

// Interpolación cúbica (Catmull-Rom no uniforme simplificada) de keyposes [[t, pose], ...]
export function samplePose(keys, t, loop, dur) {
  const n = keys.length;
  if (t <= keys[0][0] && !loop) return keys[0][1];
  if (t >= keys[n - 1][0] && !loop) return keys[n - 1][1];
  let i = 0;
  while (i < n - 1 && keys[i + 1][0] <= t) i++;
  const k1 = keys[i],
    k2 = keys[Math.min(n - 1, i + 1)];
  const k0 = keys[i > 0 ? i - 1 : loop ? n - 2 : 0];
  const k3 = keys[i + 2 < n ? i + 2 : loop ? 1 : n - 1];
  const span = k2[0] - k1[0] || 1;
  const u = Math.min(1, Math.max(0, (t - k1[0]) / span));
  const out = {};
  const names = new Set([...Object.keys(k1[1]), ...Object.keys(k2[1])]);
  for (const name of names) {
    const p1 = k1[1][name] ?? 0,
      p2 = k2[1][name] ?? 0;
    const p0 = k0[1][name] ?? p1,
      p3 = k3[1][name] ?? p2;
    // Catmull-Rom con tensión 0,5
    const m1 = (p2 - p0) * 0.5,
      m2 = (p3 - p1) * 0.5;
    const u2 = u * u,
      u3 = u2 * u;
    out[name] =
      (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
  }
  void dur;
  return out;
}

const TRACK_BONES = BONE_NAMES.filter((n) => n !== 'Root');

// Construye un AnimationClip muestreando una función de pose (t → pose).
export function clipFromFn(name, dur, fn, { fps = 30, bones = TRACK_BONES, neutral = NEUTRAL } = {}) {
  const frames = Math.max(2, Math.round(dur * fps) + 1);
  const times = new Float32Array(frames);
  const qv = Object.fromEntries(bones.map((b) => [b, new Float32Array(frames * 4)]));
  const hp = new Float32Array(frames * 3);
  for (let f = 0; f < frames; f++) {
    const t = (f / (frames - 1)) * dur;
    times[f] = t;
    const pose = { ...neutral, ...fn(t) };
    const b = poseToBones(pose);
    for (const bn of bones) b[bn].toArray(qv[bn], f * 4);
    hp.set(b.hipsPos, f * 3);
  }
  const tracks = bones.map((bn) => new THREE.QuaternionKeyframeTrack(bn + '.quaternion', times, qv[bn]));
  if (bones.includes('Hips')) tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hp));
  return new THREE.AnimationClip(name, dur, tracks);
}
export function clipFromKeys(name, dur, keys, opts = {}) {
  const loop = !!opts.loop;
  const base = opts.neutral || NEUTRAL;
  const full = keys.map(([t, p]) => [t, { ...base, ...p }]);
  return clipFromFn(name, dur, (t) => samplePose(full, t, loop, dur), opts);
}
export function upperBodyClip(clip, name = clip.name + '_upper') {
  const tracks = clip.tracks.filter((tr) => UPPER_BONES.has(tr.name.split('.')[0]));
  return new THREE.AnimationClip(name, clip.duration, tracks);
}
export { RIG };
