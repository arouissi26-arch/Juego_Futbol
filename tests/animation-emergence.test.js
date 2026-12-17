import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceStride, locomotionPose, jumpHeight } from '../animation-model.js';
import { findRunTarget } from '../team-shape.js';
const p = (team, i, x, z) => ({ team, i, g: { position: { x, z } }, home: { x, z }, vel: { x: 0, z: 0 } });
test('stationary stance does not cycle and running gait follows travelled distance', () => {
  assert.equal(advanceStride(1, 0, 1), 1);
  let a = advanceStride(0, 6, 0.1),
    b = advanceStride(0, 6, 0.2);
  assert.ok(b > a);
  assert.deepEqual(locomotionPose({ phase: 1, speed: 0 }).legs, [0, -0]);
});
test('turns and braking alter upper body lean within bounds', () => {
  let rest = locomotionPose({ phase: 0, speed: 5 }),
    turn = locomotionPose({ phase: 0, speed: 5, acceleration: -8, lateralAcceleration: 8 });
  assert.ok(turn.lean < rest.lean);
  assert.ok(turn.bank < 0 && turn.bank >= -0.13);
});
test('visual jumping arc rises and returns to ground without changing collision position', () => {
  assert.equal(jumpHeight(0.6), 0);
  assert.ok(jumpHeight(0.3) > 0.2);
  assert.equal(jumpHeight(0), 0);
});
test('spatial runs use stable match-specific variation, stay onside and within field', () => {
  let runner = p(0, 9, 0, 10),
    origin = { x: 2, z: 15 },
    ball = { x: 2, z: 15 },
    opponents = [p(1, 0, 49, 0), p(1, 1, 35, 4), p(1, 2, 32, 16)],
    base = { x: 20, z: 10 };
  let args = { base, player: runner, origin, attack: 1, opponents, ball, time: 5 },
    a = findRunTarget({ ...args, seed: 17 }),
    again = findRunTarget({ ...args, seed: 17 });
  assert.deepEqual(a, again);
  let variations = new Set(
    Array.from({ length: 30 }, (_, seed) => JSON.stringify(findRunTarget({ ...args, seed: seed * 1000 }))),
  );
  assert.ok(variations.size > 1);
  for (let s = 0; s < 20; s++) {
    let t = findRunTarget({ ...args, seed: s * 100 });
    assert.ok(t.x <= 35 && Math.abs(t.z) <= 30.5);
  }
});
