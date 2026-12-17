import test from 'node:test';
import assert from 'node:assert/strict';
import { planTeamShape, openDribbleTarget } from '../team-shape.js';
const p = (team, i, x, z) => ({ team, i, g: { position: { x, z } }, home: { x, z } });
function setup() {
  return [
    p(0, 0, -49, 0),
    ...Array.from({ length: 10 }, (_, i) => p(0, i + 1, -30 + i * 4, (i - 5) * 5)),
    p(1, 0, 49, 0),
    ...Array.from({ length: 10 }, (_, i) => p(1, i + 1, 30 - i * 4, (i - 5) * 5)),
  ];
}
test('possession assigns two supports, runs and cover without taking over manual player', () => {
  let players = setup(),
    owner = players[8],
    plan = planTeamShape({
      players,
      team: 0,
      ball: point(owner),
      owner,
      lastTouch: 0,
      attack: 1,
      controlled: owner,
    });
  assert.equal(plan.targets.size, 9);
  assert.ok(!plan.targets.has(owner));
  assert.ok([...plan.roles.values()].includes('apoyo cercano'));
  assert.ok([...plan.roles.values()].includes('apoyo de seguridad'));
  assert.ok([...plan.roles.values()].includes('ruptura diagonal'));
  assert.ok([...plan.roles.values()].includes('cobertura'));
});
function point(p) {
  return p.g.position;
}
test('defense has a bounded number of pressers and covers passing lanes', () => {
  let players = setup(),
    owner = players[15],
    plan = planTeamShape({
      players,
      team: 0,
      ball: point(owner),
      owner,
      lastTouch: 1,
      attack: 1,
      pressRemaining: 0,
    });
  assert.equal([...plan.roles.values()].filter((x) => x === 'presión al balón').length, 1);
  assert.ok([...plan.roles.values()].includes('cierre de pase'));
  assert.ok([...plan.roles.values()].includes('bloque'));
});
test('counterpress selects at most three while everyone stays inside pitch', () => {
  let players = setup(),
    owner = players[15],
    plan = planTeamShape({
      players,
      team: 0,
      ball: point(owner),
      owner,
      lastTouch: 1,
      attack: 1,
      pressRemaining: 3,
    });
  assert.equal([...plan.roles.values()].filter((x) => x.includes('presión')).length, 3);
  for (let t of plan.targets.values()) {
    assert.ok(Math.abs(t.x) <= 50 && Math.abs(t.z) <= 30.5);
  }
});
test('open dribble steers away from a blocker straight ahead', () => {
  let c = p(1, 10, 0, 0),
    enemy = p(0, 2, 5, 0),
    target = openDribbleTarget(c, [enemy], 1);
  assert.ok(Math.abs(target.z) > 1);
  assert.ok(target.x > 0);
});
test('support and runs avoid obvious offside positions on both attack directions', () => {
  for (const team of [0, 1]) {
    let players = setup(),
      owner = players.find((q) => q.team === team && q.i === 7),
      attack = team === 0 ? 1 : -1,
      plan = planTeamShape({ players, team, ball: point(owner), owner, lastTouch: team, attack });
    let opponents = players.filter((q) => q.team !== team),
      line = opponents.map((q) => q.g.position.x * attack).sort((a, b) => b - a)[1],
      max = Math.max(line, point(owner).x * attack);
    for (const t of plan.targets.values()) assert.ok(t.x * attack <= 0 || t.x * attack <= max);
  }
});

test('wide attack assigns runs toward both posts and rebound', () => {
  let players = setup(),
    owner = players.find((q) => q.team === 0 && q.i === 5);
  owner.g.position = { x: 30, z: 22 };
  let plan = planTeamShape({ players, team: 0, ball: point(owner), owner, lastTouch: 0, attack: 1 });
  let roles = [...plan.roles.values()];
  assert.ok(roles.includes('primer palo'));
  assert.ok(roles.includes('segundo palo'));
  assert.ok(roles.includes('rechace'));
});
test('high and low blocks change depth and number of pressers', () => {
  let players = setup(),
    owner = players[15],
    args = { players, team: 0, ball: point(owner), owner, lastTouch: 1, attack: 1 };
  let high = planTeamShape({ ...args, profile: { block: 'alto' } }),
    low = planTeamShape({ ...args, profile: { block: 'bajo' } });
  assert.equal([...high.roles.values()].filter((x) => x.includes('presión')).length, 2);
  assert.equal([...low.roles.values()].filter((x) => x.includes('presión')).length, 1);
  let p = players.find((q) => high.roles.get(q) === 'bloque' && low.roles.get(q) === 'bloque');
  assert.ok(p);
  assert.ok(high.targets.get(p).x > low.targets.get(p).x);
});
