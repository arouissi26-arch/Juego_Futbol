import { ballForces } from './ball-physics.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Approximate arrival on level turf using the same ground friction and spin rules.
export function passTravel(speed, distance, dt = 1 / 30) {
  let v = { x: speed, y: 0, z: 0 },
    w = { x: 0, y: 0, z: 0 },
    x = 0,
    t = 0;
  while (x < distance && t < 6 && v.x > 0.2) {
    let next = ballForces(v, w, dt, true);
    v = next.velocity;
    w = next.spin;
    x += v.x * dt;
    t += dt;
  }
  return { distance: x, time: t, arrival: v.x, reached: x >= distance };
}
export function groundPassSpeed(distance, arrivalSpeed = 3.5) {
  let lo = 5,
    hi = 23;
  for (let i = 0; i < 11; i++) {
    let mid = (lo + hi) / 2,
      r = passTravel(mid, Math.max(0, distance));
    if (r.reached && r.arrival >= arrivalSpeed) hi = mid;
    else lo = mid;
  }
  return clamp(hi, 5, 23);
}
// Based only on the ball's current observed state; no opponent intent or forced control.
export function interceptionTarget(ball, velocity, player) {
  let speed = Math.hypot(velocity.x, velocity.z);
  if (speed < 0.25) return { x: ball.x, z: ball.z };
  let ux = velocity.x / speed,
    uz = velocity.z / speed;
  for (let t = 0.2; t <= 1.8; t += 0.2) {
    let travel = Math.max(0, Math.min((speed * speed) / 4.6, speed * t - 1.15 * t * t));
    let x = ball.x + ux * travel,
      z = ball.z + uz * travel;
    if (Math.hypot(x - player.x, z - player.z) <= Math.max(0, t - 0.12) * 6.5 + 0.65)
      return { x: clamp(x, -52.3, 52.3), z: clamp(z, -33.8, 33.8) };
  }
  return {
    x: clamp(ball.x + velocity.x * 0.15, -52.3, 52.3),
    z: clamp(ball.z + velocity.z * 0.15, -33.8, 33.8),
  };
}
// A short tap already reaches the chosen nearby teammate; holding adds reach.
// With no suitable recipient the direction stays manual and the ball remains free.
export function manualGroundPassSpeed(distance, seconds, hasReceiver = true) {
  const fraction = clamp(seconds / 1.2, 0, 1),
    base = hasReceiver ? groundPassSpeed(distance, 3) : 11;
  return base + (Math.min(30, hasReceiver ? base + 11 : 29) - base) * fraction;
}
export function manualPassRange(seconds) {
  return 34 + 34 * clamp(seconds / 1.2, 0, 1);
}
// Aim near the receiver, not far beyond a player who may change direction to meet it.
// Velocity is only a short observed lead; the intended teammate can move to intercept.
export function shortPassPlan(from, receiver) {
  const p = receiver.g.position,
    v = receiver.vel || { x: 0, z: 0 };
  const distance = Math.hypot(p.x - from.x, p.z - from.z);
  const leadTime = Math.min(0.28, Math.max(0.08, distance / 65));
  let dx = (v.x || 0) * leadTime,
    dz = (v.z || 0) * leadTime,
    n = Math.hypot(dx, dz);
  if (n > 1.4) {
    dx *= 1.4 / n;
    dz *= 1.4 / n;
  }
  const target = { x: clamp(p.x + dx, -51, 51), z: clamp(p.z + dz, -32, 32) };
  const travel = Math.max(1, Math.hypot(target.x - from.x, target.z - from.z) - 0.65);
  return { target, power: groundPassSpeed(travel, 4.5), travel };
}
