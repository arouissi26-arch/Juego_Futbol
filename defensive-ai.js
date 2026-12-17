// Decisions from present positions and velocities, never from hidden intentions.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function anticipateCarrier(position, velocity, quality) {
  let lead = 0.12 + clamp(quality ?? 0.75, 0, 1) * 0.22;
  return {
    x: clamp(position.x + (velocity?.x || 0) * lead, -50, 50),
    z: clamp(position.z + (velocity?.z || 0) * lead, -30.5, 30.5),
  };
}
export function tackleOpportunity({ distance, ballDistance, closingSpeed, quality, stamina, slideCooldown }) {
  if (
    slideCooldown > 0 ||
    distance > 3.3 ||
    distance < 1.05 ||
    ballDistance > 3.4 ||
    closingSpeed < -0.6 ||
    stamina < 0.22
  )
    return 0;
  return clamp(0.12 + (quality - 0.65) * 0.55 + Math.max(0, closingSpeed) * 0.04, 0.08, 0.45);
}
export function tackleSuccessChance(difficulty, carrierSpeed, defenderSpeed, quality) {
  const base =
    difficulty === 'Fácil' ? 0.43 : difficulty === 'Extremo' ? 0.73 : difficulty === 'Difícil' ? 0.66 : 0.55;
  return clamp(base + (defenderSpeed - carrierSpeed) * 0.025 + (quality - 0.75) * 0.28, 0.18, 0.82);
}
// Run toward a reachable meeting point using only the current carrier velocity.
// A small goal-side offset lets the defender confront a sprint rather than trail it.
export function containTarget(defender, carrier, velocity, attack, quality = 0.75) {
  let dx = carrier.x - defender.x,
    dz = carrier.z - defender.z,
    d = Math.hypot(dx, dz),
    speed = Math.hypot(velocity?.x || 0, velocity?.z || 0),
    lead = clamp((d / 8) * (0.16 + clamp(quality, 0, 1) * 0.12), 0.14, 0.35);
  if (speed < 0.7) lead = 0.12;
  let goalSide = clamp(d * 0.04, 0.15, 0.45);
  return {
    x: clamp(carrier.x + (velocity?.x || 0) * lead - attack * goalSide, -50, 50),
    z: clamp(carrier.z + (velocity?.z || 0) * lead, -31.5, 31.5),
  };
}
