const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pos = (p) => p.g.position;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function segmentDistance(p, a, b) {
  let x = b.x - a.x,
    z = b.z - a.z,
    l = x * x + z * z,
    t = l ? clamp(((p.x - a.x) * x + (p.z - a.z) * z) / l, 0, 1) : 0;
  return Math.hypot(p.x - a.x - x * t, p.z - a.z - z * t);
}
// Shot targets come from current visible positions, not future keeper intentions.
export function selectGoalTarget(from, attack, opponents) {
  let keeper = opponents.find((p) => p.i === 0),
    out = [];
  for (const z of [-2.95, -2.7, -1.35, 0, 1.35, 2.7, 2.95]) {
    let target = { x: attack * 52, z },
      defenders = opponents.filter((p) => p.i !== 0),
      lane = defenders.length ? Math.min(...defenders.map((p) => segmentDistance(pos(p), from, target))) : 10,
      keeperGap = keeper ? Math.abs(z - pos(keeper).z) : 3;
    let score =
      Math.min(lane, 4) * 1.1 +
      Math.min(keeperGap, 4) * 0.85 -
      dist(from, target) * 0.035 -
      Math.abs(z) * 0.08;
    out.push({ target, lane, score });
  }
  out.sort((a, b) => b.score - a.score);
  return out[0];
}
