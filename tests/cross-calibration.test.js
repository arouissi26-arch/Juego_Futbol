import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calibrateCross, predictCrossFlight, scaledCross } from '../crossing.js';
import { containTarget } from '../defensive-ai.js';
test('airborne crosses arrive at plausible height across distances and charge levels', () => {
  for (const d of [12, 20, 30, 36])
    for (const power of [16, 20, 24]) {
      let c = calibrateCross(d, power, 'bombeado'),
        r = predictCrossFlight(d, power, c.lift);
      assert.ok(r.reached);
      assert.ok(
        Math.abs(r.height - 1.35) < 0.06 || (c.lift > 13.99 && r.height < 1.35),
        JSON.stringify({ d, power, r, c }),
      );
      assert.ok(c.flight > 0);
    }
});
test('charge changes speed while loft follows physical estimate', () => {
  let c = { d: 22, power: 18, style: 'tenso' };
  let a = scaledCross(c, 0.8),
    b = scaledCross(c, 1.2);
  assert.ok(b.power > a.power);
  for (let v of [a, b]) assert.ok(Math.abs(predictCrossFlight(c.d, v.power, v.lift).height - 0.85) < 0.06);
});
test('defender targets a bounded goal-side meeting point', () => {
  let t = containTarget({ x: 5, z: 0 }, { x: 0, z: 0 }, { x: 5, z: 0 }, -1, 0.8);
  assert.ok(t.x > 0 && t.x < 3);
  assert.ok(Math.abs(t.z) < 1);
});
