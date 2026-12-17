// Swept ball-vs-capsule contact and an approximate rigid-surface impulse.
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const mul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function closestPoint(p, a, b) {
  let ab = sub(b, a),
    l = dot(ab, ab),
    t = l ? clamp(dot(sub(p, a), ab) / l, 0, 1) : 0;
  return add(a, mul(ab, t));
}
function sphereTime(o, d, c, r) {
  let q = sub(o, c),
    a = dot(d, d),
    b = dot(q, d),
    cc = dot(q, q) - r * r;
  if (cc <= 0) return 0;
  if (a < 1e-12) return null;
  let h = b * b - a * cc;
  if (h < 0) return null;
  let t = (-b - Math.sqrt(h)) / a;
  return t >= 0 && t <= 1 ? t : null;
}
export function sweepCapsule(start, end, a, b, r) {
  let d = sub(end, start),
    ba = sub(b, a),
    oa = sub(start, a),
    baba = dot(ba, ba),
    bard = dot(ba, d),
    baoa = dot(ba, oa),
    rdoa = dot(d, oa),
    aa = baba * dot(d, d) - bard * bard,
    bb = baba * rdoa - baoa * bard,
    cc = baba * dot(oa, oa) - baoa * baoa - r * r * baba,
    all = [];
  let q0 = closestPoint(start, a, b);
  if (dot(sub(start, q0), sub(start, q0)) <= r * r) all.push(0);
  if (Math.abs(aa) > 1e-12) {
    let h = bb * bb - aa * cc;
    if (h >= 0) {
      let t = (-bb - Math.sqrt(h)) / aa,
        y = baoa + t * bard;
      if (t >= 0 && t <= 1 && y >= 0 && y <= baba) all.push(t);
    }
  }
  for (const c of [a, b]) {
    let t = sphereTime(start, d, c, r);
    if (t !== null) all.push(t);
  }
  if (!all.length) return null;
  let t = Math.min(...all),
    point = add(start, mul(d, t)),
    axisPoint = closestPoint(point, a, b),
    n = sub(point, axisPoint),
    nlen = Math.hypot(n.x, n.y, n.z);
  if (nlen < 1e-8) {
    let dl = Math.hypot(d.x, d.y, d.z) || 1;
    n = mul(d, -1 / dl);
  } else n = mul(n, 1 / nlen);
  return { t, point, normal: n };
}
export function surfaceBounce(velocity, spin, normal, restitution = 0.35, friction = 0.2, radius = 0.2) {
  let nlen = Math.hypot(normal.x, normal.y, normal.z) || 1,
    n = mul(normal, 1 / nlen),
    vn = dot(velocity, n);
  if (vn >= 0) return { velocity: { ...velocity }, spin: { ...spin } };
  let v = add(velocity, mul(n, -(1 + restitution) * vn)),
    arm = mul(n, -radius),
    contact = add(velocity, cross(spin, arm)),
    tangent = sub(contact, mul(n, dot(contact, n))),
    ts = Math.hypot(tangent.x, tangent.y, tangent.z);
  if (ts > 1e-8) {
    let jt = Math.min(ts / 2.5, friction * (1 + restitution) * -vn),
      impulse = mul(tangent, -jt / ts);
    v = add(v, impulse);
    spin = add(spin, mul(cross(arm, impulse), 1 / ((2 / 3) * radius * radius)));
  }
  return { velocity: v, spin: { ...spin } };
}
