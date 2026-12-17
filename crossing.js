import { BALL_PHYSICS, ballForces } from './ball-physics.js';
// Cross selection from visible teammate/opponent positions only; ball flight remains physical.
const pos = (p) => p.g.position;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function clearance(a, b, opps) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    l = dx * dx + dz * dz;
  return opps.length
    ? Math.min(
        ...opps.map((p) => {
          let q = pos(p),
            t = l ? clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / l, 0, 1) : 0;
          return Math.hypot(q.x - a.x - dx * t, q.z - a.z - dz * t);
        }),
      )
    : 15;
}
export function selectCross({ carrier, teammates, opponents, attack, aim = null }) {
  const origin = pos(carrier);
  let options = [];
  for (const player of teammates) {
    if (player === carrier || player.i === 0) continue;
    let q = pos(player),
      target = {
        x: clamp(q.x + (player.vel?.x || 0) * 0.35, -50, 50),
        z: clamp(q.z + (player.vel?.z || 0) * 0.35, -30, 30),
      },
      d = dist(origin, target);
    if (d < 7 || d > 36 || Math.abs(target.z) > 20) continue;
    let alignment = aim ? ((target.x - origin.x) * aim.x + (target.z - origin.z) * aim.z) / d : 1;
    if (alignment < 0.6) continue;
    let room = opponents.length ? Math.min(...opponents.map((o) => dist(pos(o), target))) : 15,
      lane = clearance(origin, target, opponents),
      goalDistance = dist(target, { x: attack * 52, z: 0 });
    let score =
      Math.min(room, 12) * 0.9 +
      Math.min(lane, 5) * 0.8 -
      goalDistance * 0.22 -
      d * 0.08 +
      (player.i >= 8 ? 3 : 0) +
      (aim ? alignment * 3 : 0);
    let style = origin.x * attack > 37 && d < 19 && lane > 1.3 ? 'raso' : lane < 1.6 ? 'bombeado' : 'tenso';
    let power =
      style === 'raso'
        ? clamp(10 + d * 0.35, 13, 19)
        : style === 'tenso'
          ? clamp(13 + d * 0.25, 16, 21)
          : clamp(11 + d * 0.22, 14, 19);
    let flight = d / power,
      height = style === 'raso' ? 0.2 : style === 'tenso' ? 0.75 : 1.3;
    let lift = style === 'raso' ? 0.15 : clamp((height - 0.2 + 4.905 * flight * flight) / flight, 2.5, 8);
    options.push({ receiver: player, target, d, score, style, power, lift, flight, lane, room });
  }
  options.sort((a, b) => b.score - a.score);
  let best = options[0];
  return best ? { ...best, ...calibrateCross(best.d, best.power, best.style) } : null;
}
export function crossInterceptPoint(aerial, ball, velocity, now) {
  let remaining = clamp(aerial.flight - (now - aerial.start), 0, 0.9),
    pred = { x: ball.x + velocity.x * remaining, z: ball.z + velocity.z * remaining },
    weight = clamp((now - aerial.start) / Math.max(0.3, aerial.flight), 0, 1) * 0.75;
  return {
    x: clamp(aerial.target.x * (1 - weight) + pred.x * weight, -50, 50),
    z: clamp(aerial.target.z * (1 - weight) + pred.z * weight, -30, 30),
  };
}

// Calibrate loft against the same air drag/gravity as the game, not a fixed arc.
// This is a numerical estimate; it deliberately does not force a catch or target.
export function predictCrossFlight(distance, power, lift, dt = 1 / 60) {
  let x = 0,
    y = 0.2,
    time = 0,
    v = { x: power, y: lift, z: 0 },
    spin = { x: 0, y: 0, z: 0 },
    previous = { x, y, time };
  for (let i = 0; i < 240 && x < distance; i++) {
    previous = { x, y, time };
    v.y -= BALL_PHYSICS.gravity * dt;
    let n = ballForces(v, spin, dt, false);
    v = n.velocity;
    spin = n.spin;
    x += v.x * dt;
    y += v.y * dt;
    time += dt;
    if (v.x < 0.2) break;
  }
  if (x < distance) return { reached: false, height: y, time };
  let ratio = (distance - previous.x) / Math.max(1e-9, x - previous.x);
  return {
    reached: true,
    height: previous.y + (y - previous.y) * ratio,
    time: previous.time + (time - previous.time) * ratio,
  };
}
export function calibrateCross(distance, power, style = 'tenso') {
  if (style === 'raso') return { power, lift: 0.15, flight: distance / Math.max(1, power), style };
  let desired = style === 'bombeado' ? 1.35 : 0.85,
    lo = 1,
    hi = 14;
  for (let i = 0; i < 12; i++) {
    let mid = (lo + hi) / 2,
      result = predictCrossFlight(distance, power, mid);
    if (!result.reached || result.height < desired) lo = mid;
    else hi = mid;
  }
  let lift = clamp((lo + hi) / 2, 1, 14),
    result = predictCrossFlight(distance, power, lift);
  return { power, lift, flight: result.time, style };
}
export function scaledCross(cross, scale) {
  let power = clamp(cross.power * scale, 7, 27);
  return { ...cross, ...calibrateCross(cross.d, power, cross.style) };
}

// A V cross near the attacking wing is lofted even on a tap. Height is the
// estimated ball-centre height at the receiver, not a forced destination.
export function highCrossTrajectory(distance, power, seconds) {
  let t = clamp(seconds, 0, 3),
    desired = t <= 1.5 ? 1.75 + ((2.44 - 1.75) * t) / 1.5 : 2.44 + ((4.68 - 2.44) * (t - 1.5)) / 1.5,
    lo = 0,
    hi = 22;
  for (let i = 0; i < 16; i++) {
    let mid = (lo + hi) / 2,
      r = predictCrossFlight(Math.max(1, distance), power, mid);
    if (!r.reached || r.height < desired) lo = mid;
    else hi = mid;
  }
  let lift = (lo + hi) / 2,
    r = predictCrossFlight(Math.max(1, distance), power, lift);
  return {
    lift,
    flight: r.time,
    targetHeight: desired,
    estimatedHeight: r.height,
    limited: hi > 21.99 && r.height < desired,
  };
}
