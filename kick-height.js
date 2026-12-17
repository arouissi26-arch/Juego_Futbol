import { predictCrossFlight } from './crossing.js';
// Metres at the reference plane: the centre reaches crossbar height at 1.5 s.
// A cap keeps excessive holds playable; power has its own independent cap.
export const MAX_HEIGHT_CHARGE = 3;
export function requestedKickHeight(seconds) {
  return 0.2 + ((2.44 - 0.2) * Math.max(0, Math.min(MAX_HEIGHT_CHARGE, seconds))) / 1.5;
}
export function heightIndicator(seconds) {
  return Math.max(0, Math.min(1, seconds / MAX_HEIGHT_CHARGE));
}
// Same drag/gravity integrator as airborne play. It estimates the launch, never
// forces the ball later. At very low charge blend into a genuinely low kick.
export function chargedKickTrajectory(distance, power, seconds) {
  distance = Math.max(1, Math.min(65, distance));
  power = Math.max(1, power);
  let targetHeight = requestedKickHeight(seconds),
    lo = 0,
    hi = 22;
  for (let i = 0; i < 16; i++) {
    let mid = (lo + hi) / 2,
      r = predictCrossFlight(distance, power, mid);
    if (!r.reached || r.height < targetHeight) lo = mid;
    else hi = mid;
  }
  let calibrated = (lo + hi) / 2,
    blend = Math.max(0, Math.min(1, seconds / 0.25));
  let lift = calibrated * blend,
    result = predictCrossFlight(distance, power, lift);
  return {
    lift,
    flight: result.time,
    targetHeight,
    estimatedHeight: result.height,
    limited: hi > 21.99 && result.height < targetHeight,
  };
}
