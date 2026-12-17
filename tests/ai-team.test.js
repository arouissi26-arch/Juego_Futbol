import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeamState, updateTeamState, planTeamShape, softSeparation } from '../ai.js';
const make = (t, i, x, z) => ({ team: t, i, home: { x, z }, g: { position: { x, z } }, vel: { x: 0, z: 0 } });
function group() {
  return [
    make(0, 0, -49, 0),
    ...Array.from({ length: 10 }, (_, i) => make(0, i + 1, -34 + i * 3.3, (i - 5) * 5)),
    make(1, 0, 49, 0),
    ...Array.from({ length: 10 }, (_, i) => make(1, i + 1, 34 - i * 3.3, (i - 5) * 5)),
  ];
}
test('team state reacts after 0.4 seconds and enters transition', () => {
  let s = createTeamState();
  updateTeamState(s, { team: 1 }, 1, 0, 0.1);
  assert.equal(s.phase, 'defensa');
  updateTeamState(s, { team: 0 }, 0, 0, 0.39);
  assert.equal(s.phase, 'defensa');
  updateTeamState(s, { team: 0 }, 0, 0, 0.01);
  assert.equal(s.phase, 'transición');
  updateTeamState(s, { team: 0 }, 0, 0, 1.5);
  assert.equal(s.phase, 'ataque');
});
test('at most two pressers, tactical block and other targets are bounded', () => {
  let players = group(),
    owner = players[14];
  for (let ball of [
    { x: -52, z: -34 },
    { x: 52, z: 34 },
  ]) {
    let p = planTeamShape({ players, team: 0, ball, owner, lastTouch: 1, attack: 1, phase: 'defensa' });
    assert.ok(
      [...p.roles.values()].filter((r) => r === 'presión al balón' || r === 'apoyo a presión').length <= 2,
    );
    for (const [q, t] of p.targets) {
      if (p.roles.get(q) === 'presión al balón') continue;
      assert.ok(Math.abs(t.x - q.home.x) <= 18.00001);
      assert.ok(Math.abs(t.z - q.home.z) <= 12.00001);
    }
    assert.ok(Math.abs(p.block.x) <= 18 && Math.abs(p.block.z) <= 12);
  }
});
test('attacking team creates two forward runs and preserves user control', () => {
  let players = group(),
    owner = players[6];
  let p = planTeamShape({
    players,
    team: 0,
    ball: point(owner),
    owner,
    lastTouch: 0,
    attack: 1,
    controlled: owner,
    phase: 'ataque',
  });
  assert.equal([...p.roles.values()].filter((r) => r === 'ruptura diagonal').length, 2);
  assert.equal(p.targets.has(owner), false);
  assert.ok([...p.roles.values()].includes('apoyo cercano'));
});
function point(p) {
  return p.g.position;
}
test('soft repulsion activates inside 6m without teleporting', () => {
  let a = make(0, 1, 0, 0),
    b = make(0, 2, 3, 0);
  assert.ok(softSeparation(a, [a, b]).x < 0);
  b.g.position.x = 7;
  assert.deepEqual(softSeparation(a, [a, b]), { x: 0, z: 0 });
});
test('defensive block goals span at most 30 m apart excluding the two pressers', () => {
  let players = group(),
    owner = players[16];
  for (const x of [-52, -20, 0, 20, 52]) {
    let r = planTeamShape({
        players,
        team: 0,
        ball: { x, z: 15 },
        owner,
        lastTouch: 1,
        attack: 1,
        phase: 'defensa',
      }),
      xs = [...r.targets]
        .filter(([p]) => !['presión al balón', 'balón suelto', 'apoyo a presión'].includes(r.roles.get(p)))
        .map(([, v]) => v.x);
    assert.ok(Math.max(...xs) - Math.min(...xs) <= 30.00001);
  }
});
test('intended receiver is assigned to intercept without adding a third chaser', () => {
  let players = group(),
    receiver = players.find((q) => q.team === 0 && q.i === 8);
  receiver.g.position = { x: 8, z: 3 };
  let r = planTeamShape({
    players,
    team: 0,
    ball: { x: 0, z: 0 },
    ballVelocity: { x: 8, z: 0 },
    owner: null,
    lastTouch: 0,
    attack: 1,
    incoming: { team: 0, receiver },
  });
  assert.equal(r.roles.get(receiver), 'recepción de pase');
  assert.ok(
    [...r.roles.values()].filter((x) => ['recepción de pase', 'balón suelto', 'apoyo a presión'].includes(x))
      .length <= 2,
  );
  assert.ok(r.targets.get(receiver).x > 0);
});
