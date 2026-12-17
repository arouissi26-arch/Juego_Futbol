import test from 'node:test';
import assert from 'node:assert/strict';
import {
  predictGoalkeeperThreat,
  sweptSphere,
  keeperCatchChance,
  fieldControlChance,
} from '../goalkeeper-ai.js';
test('prediction reacts only to shots travelling towards the keeper plane', () => {
  assert.ok(predictGoalkeeperThreat({ x: 0, y: 0.4, z: 0 }, { x: -20, y: 1, z: 1 }, -24));
  assert.equal(predictGoalkeeperThreat({ x: 0, y: 0.4, z: 0 }, { x: 20, y: 1, z: 1 }, -30), null);
});
test('intercept solver detects fast crossings and misses outside reach', () => {
  let a = { x: 0, y: 1, z: 0 },
    b = { x: 10, y: 1, z: 0 };
  assert.ok(sweptSphere(a, b, { x: 5, y: 1, z: 0.4 }, 0.5) !== null);
  assert.equal(sweptSphere(a, b, { x: 5, y: 2, z: 0 }, 0.5), null);
});
test('hard balls are less likely to be caught and skills matter without guarantees', () => {
  assert.ok(keeperCatchChance(25, 0.7, 'hand') < keeperCatchChance(8, 0.7, 'hand'));
  assert.ok(fieldControlChance(20, 1.5, 0.9) > fieldControlChance(20, 1.5, 0.6));
  assert.ok(keeperCatchChance(5, 0.99, 'hand') < 1);
});
