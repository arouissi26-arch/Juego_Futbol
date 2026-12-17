// Kickoff setup in metres. attack(team) gives the current direction of attack.
const RADIUS = 9.15;
export function kickoffLayout(players, team, taker, attack) {
  const positions = new Map();
  for (const p of players) {
    if (p === taker) continue;
    let dir = attack(p.team),
      x = p.home.x,
      z = p.home.z;
    if (x * dir > -0.3) x = -dir * 0.3;
    let limit = p.team === team ? 2.6 : RADIUS + 0.35,
      d = Math.hypot(x, z);
    if (d < limit) {
      if (d < 0.001) {
        x = -dir * limit;
        z = 0;
      } else {
        x *= limit / d;
        z *= limit / d;
      }
      if (x * dir > -0.3) x = -dir * 0.3;
      let rem = Math.sqrt(Math.max(0, limit * limit - x * x));
      if (Math.abs(z) < rem) z = (z < 0 ? -1 : 1) * rem;
    }
    positions.set(p, { x, z });
  }
  return positions;
}
export function kickoffReady(players, team, taker, attack) {
  let tp = taker.g.position,
    spotX = -attack(team) * 0.7;
  if (Math.hypot(tp.x - spotX, tp.z) > 0.38) return false;
  return players.every((p) => {
    if (p === taker) return true;
    let q = p.g.position;
    if (q.x * attack(p.team) > 0.04) return false;
    return p.team === team || Math.hypot(q.x, q.z) >= RADIUS - 0.02;
  });
}
