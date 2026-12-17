const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// A stride cycle is advanced by world-space distance, so idle animation never runs on the spot.
export function advanceStride(phase, speed, dt) {
  if (speed < 0.12) return phase;
  let stride = clamp(1.65 + speed * 0.2, 1.65, 3.4);
  return (phase + (speed * dt * 2 * Math.PI) / stride) % (2 * Math.PI);
}
export function locomotionPose({ phase, speed, acceleration = 0, lateralAcceleration = 0, actionTime = 0 }) {
  const amplitude = clamp(speed * 0.092, 0, 0.72),
    swing = Math.sin(phase) * amplitude,
    strike = actionTime > 0 ? Math.sin(clamp(1 - actionTime / 0.35, 0, 1) * Math.PI) * 0.85 : 0;
  return {
    legs: [swing, -swing - strike],
    arms: [-swing * 0.7, swing * 0.7],
    knees: [Math.max(0, -swing) * 0.7, Math.max(0, swing) * 0.7 + strike * 0.35],
    lean: clamp(speed * 0.012 + acceleration * 0.012, -0.1, 0.16),
    bank: clamp(-lateralAcceleration * 0.012, -0.13, 0.13),
  };
}
export function jumpHeight(timeLeft, duration = 0.6) {
  if (timeLeft <= 0) return 0;
  let phase = 1 - clamp(timeLeft / duration, 0, 1);
  return Math.sin(Math.PI * phase) * 0.22;
}
