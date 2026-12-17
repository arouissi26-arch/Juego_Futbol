import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargeFraction, chargedSpeed } from '../shot-power.js';
test('a longer hold produces a stronger kick and caps at the maximum', () => {
  assert.ok(chargedSpeed(7, 18, 0.9) > chargedSpeed(7, 18, 0.1));
  assert.equal(chargedSpeed(7, 18, 4), 18);
  assert.equal(chargeFraction(-1), 0);
});
import { overholdError } from '../shot-power.js';
test('overholding may reduce precision and quality moderates the penalty', () => {
  assert.equal(overholdError(1.2, 0.8), 0);
  assert.ok(overholdError(3, 0.6) > overholdError(3, 0.9));
  assert.ok(overholdError(3, 0.9) > 0);
});
