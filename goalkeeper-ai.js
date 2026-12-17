import { BALL_PHYSICS, ballForces } from './ball-physics.js';
import { surfaceBounce } from './ball-contact.js';
// Short-horizon prediction from the observable ball state using the same forces as play.
export function observedBallPath(ball, velocity, spin = { x: 0, y: 0, z: 0 }, horizon = 1.8, step = 0.045) {
  let p = { x: ball.x, y: ball.y, z: ball.z },
    v = { x: velocity.x, y: velocity.y, z: velocity.z },
    w = { x: spin.x, y: spin.y, z: spin.z },
    out = [{ time: 0, position: { ...p } }],
    r = BALL_PHYSICS.radius;
  for (let t = step; t <= horizon + 1e-6; t += step) {
    let grounded = p.y <= r + 0.001 && v.y <= 0.05;
    if (!grounded) v.y -= BALL_PHYSICS.gravity * step;
    let force = ballForces(v, w, step, grounded);
    v = force.velocity;
    w = force.spin;
    p = { x: p.x + v.x * step, y: p.y + v.y * step, z: p.z + v.z * step };
    if (p.y < r) {
      p.y = r;
      if (v.y < -0.65) {
        let bounce = surfaceBounce(v, w, { x: 0, y: 1, z: 0 }, BALL_PHYSICS.restitution, 0.2, r);
        v = bounce.velocity;
        w = bounce.spin;
      } else v.y = 0;
    }
    out.push({ time: t, position: { ...p } });
  }
  return out;
}
export function predictGoalkeeperThreat(ball, velocity, keeperX, spin = { x: 0, y: 0, z: 0 }) {
  if (Math.abs(velocity.x) < 1 || (keeperX - ball.x) * velocity.x <= 0) return null;
  let path = observedBallPath(ball, velocity, spin);
  for (let i = 1; i < path.length; i++) {
    let a = path[i - 1],
      b = path[i];
    if ((a.position.x - keeperX) * (b.position.x - keeperX) > 0) continue;
    let dx = b.position.x - a.position.x;
    if (Math.abs(dx) < 1e-9) continue;
    let k = (keeperX - a.position.x) / dx,
      z = a.position.z + (b.position.z - a.position.z) * k,
      y = a.position.y + (b.position.y - a.position.y) * k,
      time = a.time + (b.time - a.time) * k;
    if (Math.abs(z) > 4.8 || y > 3.5) return null;
    return { time, z, y: Math.max(0.2, y) };
  }
  return null;
}
// Claim only a reachable trajectory in the keeper's box; no access to the passer's intent.
export function predictReachableCross(ball, velocity, spin, keeper, side, quality, elite = false) {
  let reaction = elite ? 0.035 + (1 - quality) * 0.08 : 0.14 + (1 - quality) * 0.25,
    speed = elite ? 7.8 + quality : 6.2 + quality,
    goal = side * 52.5;
  for (const point of observedBallPath(ball, velocity, spin, 1.5, 0.06).slice(1)) {
    let p = point.position,
      inside = side * p.x > 36.2 && side * p.x < 52 && Math.abs(p.z) < 18.5,
      height = p.y > 0.65 && p.y < 2.15,
      distance = Math.hypot(p.x - keeper.x, p.z - keeper.z);
    if (
      inside &&
      height &&
      point.time > reaction &&
      distance < Math.max(0, point.time - reaction) * speed + 0.65 &&
      Math.abs(p.x - goal) < 11
    )
      return { x: p.x, z: p.z, time: point.time, y: p.y };
  }
  return null;
}
// Earliest 3D segment-sphere contact, including ball radius in `radius`.
export function sweptSphere(start, end, centre, radius) {
  let dx = end.x - start.x,
    dy = end.y - start.y,
    dz = end.z - start.z,
    fx = start.x - centre.x,
    fy = start.y - centre.y,
    fz = start.z - centre.z,
    a = dx * dx + dy * dy + dz * dz,
    c = fx * fx + fy * fy + fz * fz - radius * radius;
  if (c <= 0) return 0;
  if (a < 1e-12) return null;
  let b = 2 * (fx * dx + fy * dy + fz * dz),
    disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  let t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}
export function keeperCatchChance(speed, quality, part) {
  let base = part === 'hand' ? 0.93 : 0.67;
  return Math.max(0.12, Math.min(0.94, base + (quality - 0.75) * 0.35 - Math.max(0, speed - 10) * 0.019));
}
export function fieldControlChance(speed, height, quality, context = {}) {
  let running = Math.max(0, (context.runningSpeed || 0) - 5) * 0.025,
    pressure = Math.max(0, 3 - (context.opponentDistance ?? 10)) * 0.035,
    alignment = context.alignment ?? 1,
    awkward = (1 - Math.max(-1, Math.min(1, alignment))) * 0.035,
    fatigue = (1 - (context.stamina ?? 1)) * 0.05;
  return Math.max(
    0.15,
    Math.min(
      0.97,
      0.96 +
        (quality - 0.75) * 0.35 -
        Math.max(0, speed - 8) * 0.023 -
        (height > 1.25 ? 0.12 : height > 0.65 ? 0.04 : 0) -
        running -
        pressure -
        awkward -
        fatigue,
    ),
  );
}

// Catch or punch is decided only after contact; hands must actually meet the ball.
export function keeperHandling({ speed, quality, height, pressure, balance, part, elite = false }) {
  const chance = keeperCatchChance(speed, quality, part);
  const catchChance = Math.max(
    0.08,
    Math.min(
      elite ? 0.97 : 0.94,
      chance +
        (elite ? 0.14 : 0) -
        Math.max(0, pressure - 1) * (elite ? 0.035 : 0.06) -
        Math.max(0, balance) * (elite ? 0.05 : 0.1),
    ),
  );
  return {
    catchChance,
    punch:
      part === 'hand' && height > 1.05 && (elite ? pressure >= 3 && speed > 20 : speed > 15 || pressure >= 2),
  };
}
// Pick a nearby outlet with space and a clear passing corridor.
export function selectKeeperOutlet(keeper, teammates, opponents, attack) {
  const from = keeper.g.position,
    ds = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  let best = null;
  for (const p of teammates) {
    if (p === keeper || p.i === 0) continue;
    let q = p.g.position,
      d = ds(from, q);
    if (d < 4 || d > 42) continue;
    let dx = q.x - from.x,
      dz = q.z - from.z,
      l = dx * dx + dz * dz,
      room = opponents.length ? Math.min(...opponents.map((o) => ds(o.g.position, q))) : 15,
      lane = opponents.length
        ? Math.min(
            ...opponents.map((o) => {
              let v = o.g.position,
                t = Math.max(0, Math.min(1, ((v.x - from.x) * dx + (v.z - from.z) * dz) / l));
              return Math.hypot(v.x - from.x - t * dx, v.z - from.z - t * dz);
            }),
          )
        : 10,
      advance = (q.x - from.x) * attack,
      score = Math.min(room, 12) * 0.8 + Math.min(lane, 5) * 1.2 + advance * 0.08 - d * 0.08;
    if (!best || score > best.score) best = { player: p, distance: d, score };
  }
  return best;
}
