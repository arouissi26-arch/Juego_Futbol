import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotParameters } from '../shot-power.js';
import { fieldControlChance, keeperCatchChance } from '../goalkeeper-ai.js';
import { assistedPassDirection } from '../passing.js';
test('long shot charge lifts ball more, tap stays low', () => {
  for (const key of ['b', 'c']) {
    let tap = shotParameters(key, 0),
      held = shotParameters(key, 1.2);
    assert.ok(tap.lift < 1);
    assert.ok(held.lift >= 6);
    assert.ok(held.power > tap.power);
  }
});
test('reception is easier without guaranteeing fast awkward controls', () => {
  let a = fieldControlChance(12, 0.5, 0.8),
    b = fieldControlChance(25, 1.5, 0.65, {
      runningSpeed: 9,
      opponentDistance: 1,
      stamina: 0.4,
      alignment: -1,
    });
  assert.ok(a > 0.85);
  assert.ok(b > 0 && b < a);
  assert.ok(keeperCatchChance(12, 0.8, 'hand') < 1);
});
test('stronger assistance still follows forward aim', () => {
  let a = assistedPassDirection({ x: 0, z: 0 }, { x: 1, z: 0 }, [{ x: 10, z: 5 }], 42, 0.8);
  assert.ok(a.assisted);
  assert.ok(a.x > 0 && a.z > 0 && a.z < 0.5);
});
