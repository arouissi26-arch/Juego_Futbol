import { test } from 'node:test';
import assert from 'node:assert/strict';
import { manualGroundPassSpeed, manualPassRange, passTravel } from '../pass-mechanics.js';
test('tap produces a reachable pass without charging, holding adds reach', () => {
  for (let d of [8, 16, 26, 32]) {
    let tap = manualGroundPassSpeed(d, 0, true),
      held = manualGroundPassSpeed(d, 1.2, true);
    assert.ok(passTravel(tap, d - 0.65).reached, JSON.stringify({ d, tap }));
    assert.ok(held > tap);
  }
  assert.ok(manualPassRange(0) < manualPassRange(1.2));
  assert.ok(manualPassRange(1.2) >= 68);
});
test('no target does not force possession or create invalid speed', () => {
  let tap = manualGroundPassSpeed(0, 0, false),
    held = manualGroundPassSpeed(0, 1.2, false);
  assert.ok(tap > 0 && held > tap && held < 30);
});
