import test from 'node:test';
import assert from 'node:assert/strict';
import { predictGoalkeeperThreat, predictReachableCross, selectKeeperOutlet } from '../goalkeeper-ai.js';
import { selectGoalTarget } from '../finishing-ai.js';
const p = (team, i, x, z) => ({ team, i, g: { position: { x, z } }, vel: { x: 0, z: 0 } });
test('goalkeeper prediction follows observed spin and curved trajectory', () => {
  let ball = { x: 30, y: 1, z: 0 },
    v = { x: 20, y: 3, z: 0 },
    left = predictGoalkeeperThreat(ball, v, 49, { x: 0, y: 35, z: 0 }),
    right = predictGoalkeeperThreat(ball, v, 49, { x: 0, y: -35, z: 0 });
  assert.ok(left && right);
  assert.ok(left.z * right.z < 0);
  assert.ok(left.time > 0.9);
});
test('a ground shot that stops before goal is not predicted as a threat', () => {
  let t = predictGoalkeeperThreat({ x: 0, y: 0.2, z: 0 }, { x: 4, y: 0, z: 0 }, 49);
  assert.equal(t, null);
});
test('cross decisions are based on reachable future position and legal area', () => {
  let ball = { x: 45, y: 1.6, z: 3 },
    v = { x: 2, y: 3, z: -2 },
    spin = { x: 0, y: 0, z: 0 },
    keeper = { x: 49, z: 0 };
  let yes = predictReachableCross(ball, v, spin, keeper, 1, 0.8),
    no = predictReachableCross(ball, v, spin, { x: 49, z: -20 }, 1, 0.8);
  assert.ok(yes && yes.time > 0);
  assert.equal(no, null);
});
test('keeper distributes to an open outlet instead of the nearest pressured teammate', () => {
  let k = p(1, 0, 49, 0),
    near = p(1, 2, 39, 0),
    open = p(1, 4, 38, 12),
    opp = p(0, 9, 39, 1);
  let out = selectKeeperOutlet(k, [k, near, open], [opp], -1);
  assert.equal(out.player, open);
});
test('finisher chooses a target away from the current goalkeeper position', () => {
  let from = { x: 34, z: 0 },
    keeper = p(0, 0, 50, 2.5);
  let a = selectGoalTarget(from, 1, [keeper]);
  assert.ok(a.target.z < 0);
  keeper.g.position.z = -2.5;
  let b = selectGoalTarget(from, 1, [keeper]);
  assert.ok(b.target.z > 0);
});
