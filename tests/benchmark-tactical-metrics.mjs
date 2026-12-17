import { performance } from 'node:perf_hooks';
import { tacticalMetrics } from '../tactical-ai.js';
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
  pos = (p) => p.g?.position || p.position || p;
function old(players, team, ball, attack, pressRadius = 15) {
  let allies = players.filter((p) => p.team === team),
    opponents = players.filter((p) => p.team !== team),
    field = allies.filter((p) => p.i !== 0),
    near = opponents.filter((p) => dist(pos(p), ball) < pressRadius),
    centre = opponents.filter((p) => Math.abs(pos(p).z) < 12 && Math.abs(pos(p).x - ball.x) < 15),
    centrals = opponents.filter((p) => p.i === 2 || p.i === 3),
    gap = centrals.length === 2 ? dist(pos(centrals[0]), pos(centrals[1])) : 0,
    spaceLeft = opponents.filter(
      (p) => p.g.position.z < -17 && Math.abs(p.g.position.x - ball.x) < 18,
    ).length,
    spaceRight = opponents.filter(
      (p) => p.g.position.z > 17 && Math.abs(p.g.position.x - ball.x) < 18,
    ).length;
  return {
    allies,
    field,
    opponents,
    near,
    centralDensity: Math.min(1, centre.length / 6),
    centralGap: gap,
    spaceLeft,
    spaceRight,
    progress: ball.x * attack,
  };
}
let players = Array.from({ length: 22 }, (_, k) => ({
    team: Math.floor(k / 11),
    i: k % 11,
    g: { position: { x: ((k * 37) % 105) - 52, z: ((k * 19) % 68) - 34 } },
  })),
  ball = { x: 1, z: 3 },
  runs = { old: [], current: [] };
for (let round = 0; round < 12; round++)
  for (let [name, fn] of round % 2
    ? [
        ['current', tacticalMetrics],
        ['old', old],
      ]
    : [
        ['old', old],
        ['current', tacticalMetrics],
      ]) {
    let st = performance.now(),
      sum = 0;
    for (let j = 0; j < 15000; j++) sum += fn(players, j % 2, ball, 1).centralGap;
    if (round > 1) runs[name].push(performance.now() - st);
    if (!Number.isFinite(sum)) throw Error('invalid');
  }
for (let k in runs) runs[k].sort((a, b) => a - b);
console.log(
  JSON.stringify({ iterations: 15000, medianMs: { old: runs.old[5], current: runs.current[5] }, runs }),
);
