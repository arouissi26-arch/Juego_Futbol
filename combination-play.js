// A short-lived, observable two-pass combination. It never changes possession itself.
const pos = (p) => p.g.position;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function startOneTwo(passer, receiver, attack, opponents, now) {
  const a = pos(passer),
    b = pos(receiver),
    d = distance(a, b);
  const pressure = Math.min(30, ...opponents.filter((o) => o.i !== 0).map((o) => distance(pos(o), a)));
  if (passer.i === 0 || receiver.i === 0 || d < 5 || d > 17 || pressure > 9 || a.x * attack > 37) return null;
  const line = opponents.map((o) => pos(o).x * attack).sort((x, y) => y - x)[1] ?? 52;
  const max = Math.max(line, a.x * attack) - 1;
  let progress = Math.min(a.x * attack + 9, Math.max(0, max));
  let target = { x: clamp(attack * progress, -50, 50), z: clamp(a.z + (a.z >= b.z ? 4 : -4), -29, 29) };
  return { runner: passer, receiver, target, expires: now + 3.8, team: passer.team };
}
export function wallReturnEligible(wall, context, now, lane) {
  if (
    !wall ||
    wall.returned ||
    now > wall.expires ||
    !context ||
    context.owner !== wall.receiver ||
    !context.legal.includes(wall.runner)
  )
    return false;
  let d = distance(pos(wall.runner), pos(wall.receiver));
  return d > 3 && d < 22 && lane > 1;
}
// The decision is deliberately simple: a free teammate in a much better position discourages a rushed shot.
export function finishAssessment({ distanceToGoal, height, speed, quality, pressure, betterTeammate }) {
  if (distanceToGoal > 18 || speed < 4 || height > 1.65 || betterTeammate)
    return { attempt: false, style: 'control' };
  let chance = Math.max(
    0.08,
    Math.min(0.75, 0.2 + quality * 0.2 + (pressure < 4 ? 0.1 : 0) - (distanceToGoal > 13 ? 0.08 : 0)),
  );
  return { attempt: true, chance, style: height > 1.15 ? 'cabeza' : height > 0.55 ? 'volea' : 'primera' };
}
// Choose a short, legal first-touch outlet from visible positions only.
export function firstTouchOutlet({ receiver, passer, teammates, opponents, attack, forbidden = new Set() }) {
  const a = pos(receiver),
    pointSegment = (q, b) => {
      let dx = b.x - a.x,
        dz = b.z - a.z,
        l = dx * dx + dz * dz,
        t = l ? clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / l, 0, 1) : 0;
      return Math.hypot(q.x - a.x - dx * t, q.z - a.z - dz * t);
    };
  let best = null;
  for (const mate of teammates) {
    if (mate === receiver || mate === passer || mate.i === 0 || forbidden.has(mate)) continue;
    let b = pos(mate),
      d = distance(a, b),
      progress = (b.x - a.x) * attack;
    if (d < 4 || d > 18 || progress < 1.5) continue;
    let lane = Math.min(12, ...opponents.map((o) => pointSegment(pos(o), b))),
      room = Math.min(12, ...opponents.map((o) => distance(pos(o), b)));
    if (lane < 1.35 || room < 2.3) continue;
    let score = progress * 0.65 + Math.min(lane, 5) + Math.min(room, 8) * 0.7 - d * 0.18;
    if (!best || score > best.score) best = { player: mate, score, lane, room };
  }
  return best;
}
