import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offsideCandidates, goalLineOutcome } from '../rules.js';
const p = (team, x) => ({ team, g: { position: { x } } });
test('offside requires opponent half, ball and second last defender', () => {
  let kicker = p(0, 10),
    on = p(0, 24),
    off = p(0, 36),
    d1 = p(1, 48),
    d2 = p(1, 30);
  let result = offsideCandidates(0, 1, 12, kicker, [kicker, on, off, d1, d2]);
  assert.equal(result.has(off), true);
  assert.equal(result.has(on), false);
});
test('offside works in the other direction', () => {
  let kicker = p(1, -10),
    off = p(1, -38),
    d1 = p(0, -49),
    d2 = p(0, -30);
  assert.equal(offsideCandidates(1, -1, -15, kicker, [kicker, off, d1, d2]).has(off), true);
});
test('goal line decisions follow last touch and sides', () => {
  assert.deepEqual(goalLineOutcome(1, 0, 1, 0, 0.5), { type: 'goal', team: 0 });
  assert.deepEqual(goalLineOutcome(1, 1, 1, 10, 0.5), { type: 'corner', team: 0 });
  assert.deepEqual(goalLineOutcome(1, 0, 1, 10, 0.5), { type: 'goalKick', team: 1 });
  assert.deepEqual(goalLineOutcome(1, 0, -1, 0, 0.5), { type: 'goal', team: 1 });
});
import { directRestartGoal } from '../rules.js';
test('direct restart goal constraints', () => {
  assert.deepEqual(directRestartGoal('SAQUE DE BANDA', 0, 0), { type: 'goalKick', team: 1 });
  assert.deepEqual(directRestartGoal('FUERA DE JUEGO', 0, 0), { type: 'goalKick', team: 1 });
  assert.deepEqual(directRestartGoal('CÓRNER', 0, 0), { type: 'goal', team: 0 });
  assert.deepEqual(directRestartGoal('SAQUE INICIAL', 0, 1), { type: 'corner', team: 1 });
});
import { cornerPlacement } from '../rules.js';
test('corner spot is inside the nearest corner quadrant', () => {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const p = cornerPlacement(sx, sz);
      assert.ok(Math.hypot(p.x - sx * 52.5, p.z - sz * 34) <= 1);
      assert.ok(Math.abs(p.x) <= 52.5 && Math.abs(p.z) <= 34);
    }
});
