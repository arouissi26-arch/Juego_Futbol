import test from 'node:test';
import assert from 'node:assert/strict';
import { groundPassSpeed, passTravel, interceptionTarget } from '../pass-mechanics.js';
test('ground pass speed increases with distance and has playable arrival speed', () => {
  let prev = 0;
  for (const d of [5, 10, 20, 30]) {
    let speed = groundPassSpeed(d),
      r = passTravel(speed, d);
    assert.ok(speed > prev);
    assert.ok(r.reached && r.arrival >= 3.45);
    assert.ok(r.arrival < 5);
    prev = speed;
  }
});
test('interception anticipates moving ball, stops at field boundary, and handles stationary ball', () => {
  let p = { x: 0, z: 0 };
  assert.deepEqual(interceptionTarget({ x: 2, z: 3 }, { x: 0, z: 0 }, p), { x: 2, z: 3 });
  let q = interceptionTarget({ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 5, z: 0 });
  assert.ok(q.x > 0 && q.x < 8);
  let e = interceptionTarget({ x: 51.9, z: 0 }, { x: 15, z: 0 }, { x: 50, z: 0 });
  assert.ok(e.x <= 52.3);
});
