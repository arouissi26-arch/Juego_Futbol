import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceStamina,
  advanceVelocity,
  advanceHeading,
  speedFactor,
  stealChance,
} from '../movement-model.js';
test('sprint drains stamina while rest recovers within limits', () => {
  assert.ok(advanceStamina(0.7, 9, 1) < 0.7);
  assert.ok(advanceStamina(0.7, 0, 1) > 0.7);
  assert.equal(advanceStamina(1, 0, 10), 1);
  assert.equal(advanceStamina(0, 10, 10), 0);
  assert.ok(speedFactor(0.1) < speedFactor(1));
});
test('acceleration, braking and turning are bounded', () => {
  let v = advanceVelocity({ x: 0, z: 0 }, { x: 10, z: 0 }, 0.1);
  assert.ok(v.x <= 0.91);
  assert.equal(v.z, 0);
  let w = advanceVelocity({ x: 10, z: 0 }, { x: 0, z: 0 }, 0.1);
  assert.ok(w.x >= 8.69);
  assert.ok(Math.abs(advanceHeading(0, Math.PI, 0.1)) <= 0.7 + 1e-10);
});
test('a stationary carrier is never a guaranteed automatic steal', () => {
  for (let d of ['Fácil', 'Normal', 'Difícil']) assert.ok(stealChance(d, 0, 9) < 1);
});
