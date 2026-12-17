// Symmetric movement/stamina rules for both teams, in metres and seconds.
export const MOTION = {
  acceleration: 9,
  braking: 13,
  turnRate: 7,
  sprintDrain: 0.075,
  recovery: 0.018,
  minSpeedFactor: 0.76,
  teammateSeparation: 1.05,
};
export function advanceStamina(value, speed, dt, cfg = MOTION, sprinting = false) {
  const change =
    (sprinting && speed > 5.6) || speed > 7.3
      ? -cfg.sprintDrain * (speed / 9)
      : cfg.recovery * (speed < 3 ? 1 : 0.55);
  return Math.max(0, Math.min(1, value + change * dt));
}
export function speedFactor(stamina, cfg = MOTION) {
  return cfg.minSpeedFactor + (1 - cfg.minSpeedFactor) * Math.max(0, Math.min(1, stamina));
}
export function advanceVelocity(current, desired, dt, cfg = MOTION) {
  let dx = desired.x - current.x,
    dz = desired.z - current.z,
    d = Math.hypot(dx, dz),
    braking =
      desired.x * current.x + desired.z * current.z < 0 ||
      Math.hypot(desired.x, desired.z) < Math.hypot(current.x, current.z),
    max = (braking ? cfg.braking : cfg.acceleration) * dt;
  if (d > max && d > 0) {
    dx *= max / d;
    dz *= max / d;
  }
  return { x: current.x + dx, z: current.z + dz };
}
export function advanceHeading(current, target, dt, cfg = MOTION) {
  let diff = ((((target - current + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI,
    step = Math.max(-cfg.turnRate * dt, Math.min(cfg.turnRate * dt, diff));
  return current + step;
}
export function stealChance(difficulty, carrierSpeed, defenderSpeed) {
  const base = difficulty === 'Fácil' ? 0.43 : difficulty === 'Difícil' ? 0.66 : 0.55;
  return Math.max(0.22, Math.min(0.78, base + (defenderSpeed - carrierSpeed) * 0.025));
}
// Individual variation in peak speed; index is stable for a given player.
export function paceFactor(index, team) {
  let pace = 0.94 + ((index * 7 + team * 5) % 13) * 0.01;
  return index === 4 ? Math.max(1.05, pace) : pace;
}
// At high speed the desired heading cannot reverse instantly; braking remains possible.
export function advanceAgileVelocity(current, desired, dt, cfg = MOTION) {
  const speed = Math.hypot(current.x, current.z),
    wanted = Math.hypot(desired.x, desired.z);
  if (speed < 2 || wanted < 0.1) return advanceVelocity(current, desired, dt, cfg);
  let old = Math.atan2(current.z, current.x),
    next = Math.atan2(desired.z, desired.x),
    diff = ((((next - old + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  let maxTurn = (5.5 - 3.0 * Math.min(speed / 9, 1)) * dt,
    limited = Math.max(-maxTurn, Math.min(maxTurn, diff));
  let turnSpeed = wanted * (1 - (0.4 * Math.abs(diff)) / Math.PI);
  return advanceVelocity(
    current,
    { x: Math.cos(old + limited) * turnSpeed, z: Math.sin(old + limited) * turnSpeed },
    dt,
    cfg,
  );
}
export function sprintExposure(speed, quality) {
  return Math.max(0, Math.min(0.38, (speed - 6.6) * 0.1 * (1.3 - quality * 0.35)));
}
// Receivers brake before turning for the ball instead of tracing a wide sprinting arc.
// Acceleration remains finite; this only affects automatically directed receptions.
export function advanceReceptionVelocity(current, desired, dt) {
  return advanceVelocity(current, desired, dt, { ...MOTION, acceleration: 12, braking: 20 });
}
