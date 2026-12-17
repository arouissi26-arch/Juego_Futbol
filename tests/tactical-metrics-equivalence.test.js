import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tacticalMetrics } from '../tactical-ai.js';
const pos = (p) => p.g?.position || p.position || p;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function reference(players, team, ball, attack, pressRadius = 15) {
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
test('métricas optimizadas coinciden con filtros previos, incluso expulsiones y límites', () => {
  let seed = 7,
    rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let n = 0; n < 1000; n++) {
    let players = [];
    for (let t = 0; t < 2; t++)
      for (let i = 0; i < 11; i++)
        if (rand() > 0.08)
          players.push({ team: t, i, g: { position: { x: (rand() - 0.5) * 105, z: (rand() - 0.5) * 68 } } });
    let ball = { x: (rand() - 0.5) * 105, z: (rand() - 0.5) * 68 },
      team = n % 2,
      attack = n % 3 ? 1 : -1;
    assert.deepEqual(tacticalMetrics(players, team, ball, attack), reference(players, team, ball, attack));
  }
  let players = [
    { team: 1, i: 2, g: { position: { x: 15, z: 0 } } },
    { team: 1, i: 3, g: { position: { x: 0, z: -17 } } },
    { team: 0, i: 0, g: { position: { x: 0, z: 0 } } },
  ];
  assert.deepEqual(tacticalMetrics(players, 0, { x: 0, z: 0 }, 1), reference(players, 0, { x: 0, z: 0 }, 1));
});
