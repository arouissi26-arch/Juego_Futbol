// Event ledger and a deliberately conservative advantage model. Distances in metres,
// times in simulated seconds. This does not infer contact or replace ball physics.
export function createOfficiating() {
  return { events: [], pending: null, sequence: 0 };
}
export function recordDecision(state, kind, time, details = {}) {
  let e = { id: ++state.sequence, kind, time, ...details };
  state.events.push(e);
  if (state.events.length > 150) state.events.shift();
  return e;
}
export function beginAdvantage(
  state,
  { team, x, z, now, attack, nearbyOpponent, velocity, bookable = false, inPenaltyArea = false },
) {
  if (state.pending || bookable || inPenaltyArea || velocity < 1.5 || nearbyOpponent < 4) return false;
  state.pending = { team, x, z, started: now, attack };
  recordDecision(state, 'ventaja', now, { team, x, z });
  return true;
}
export function assessAdvantage(state, { now, ownerTeam, ballX, lastTouch }) {
  const p = state.pending;
  if (!p) return null;
  if ((ownerTeam !== null && ownerTeam !== p.team) || (ownerTeam === null && lastTouch !== p.team)) {
    state.pending = null;
    return { type: 'recall', ...p };
  }
  if ((ballX - p.x) * p.attack >= 4 || now - p.started >= 2.5) {
    state.pending = null;
    return { type: 'played', ...p };
  }
  return null;
}
// Assistants cover opposite halves. Track the more goalward of ball and second-last defender.
export function assistantTarget(side, defenders, ballX) {
  let xs = defenders.map((p) => p.x).sort((a, b) => side * (b - a));
  let line = xs.length >= 2 ? xs[1] : ballX;
  return Math.max(-51, Math.min(51, side * Math.max(0, side * line, side * ballX)));
}
// A direct-free-kick offence in the offending team's penalty area is a penalty.
export function isPenaltyOffence(x, z, attackingDirection) {
  return x * attackingDirection >= 36 && x * attackingDirection <= 52.5 && Math.abs(z) <= 20.16;
}
// Card severity is an approximation limited to already-detected sliding contacts.
export function cardForSlide({ behind, relativeSpeed, bodyDistance, previousYellows = 0 }) {
  if (behind && relativeSpeed > 11 && bodyDistance < 0.5) return 'red';
  if (behind) return previousYellows >= 1 ? 'second-yellow' : 'yellow';
  return null;
}
// A factual line check from two positions bracketing the whole-ball crossing.
export function goalLineCrossing(start, end, side, radius = 0.2) {
  let boundary = side * (52.5 + radius),
    dx = end.x - start.x;
  if (Math.abs(dx) < 1e-9) return null;
  let t = (boundary - start.x) / dx;
  if (t < 0 || t > 1) return null;
  return { t, x: boundary, y: start.y + (end.y - start.y) * t, z: start.z + (end.z - start.z) * t };
}
export function stoppageAllowance(lostSeconds, halfLength) {
  return Math.min(Math.max(0, lostSeconds) * 0.6, halfLength * 0.15);
}
// The contact location is approximated by the midpoint of the two players' centres.
// Only detected sliding fouls are checked; this is not a video review or exact anatomy.
export function reviewPenaltyLocation({ victim, tackler, attack, enabled = true }) {
  const initial = isPenaltyOffence(victim.x, victim.z, attack);
  if (!enabled) return { checked: false, initial, penalty: initial, point: null };
  const point = { x: (victim.x + tackler.x) / 2, z: (victim.z + tackler.z) / 2 };
  const penalty = isPenaltyOffence(point.x, point.z, attack);
  // Check only plausible boundary incidents, not every routine free kick.
  const ax = point.x * attack,
    az = Math.abs(point.z);
  const nearFront = Math.abs(ax - 36) <= 1.5 && az <= 21.66;
  const nearSide = Math.abs(az - 20.16) <= 1.5 && ax >= 34.5 && ax <= 54;
  const nearGoal = Math.abs(ax - 52.5) <= 1.5 && az <= 21.66;
  return {
    checked: nearFront || nearSide || nearGoal,
    initial,
    penalty: nearFront || nearSide || nearGoal ? penalty : initial,
    point,
  };
}
