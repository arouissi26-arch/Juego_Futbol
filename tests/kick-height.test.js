import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chargedKickTrajectory, requestedKickHeight, heightIndicator } from '../kick-height.js';
test('1.5 seconds aims at crossbar height, more time aims progressively higher', () => {
  assert.equal(requestedKickHeight(1.5), 2.44);
  assert.ok(requestedKickHeight(2) > 2.44);
  assert.equal(heightIndicator(1.5), 0.5);
  assert.equal(heightIndicator(10), 1);
  for (let [distance, speed] of [
    [8, 20],
    [20, 30],
    [30, 24],
  ]) {
    let last = -Infinity;
    for (let seconds of [0.25, 0.5, 1, 1.5, 2, 3]) {
      let p = chargedKickTrajectory(distance, speed, seconds);
      assert.ok(p.lift > last);
      last = p.lift;
      assert.ok(
        Math.abs(p.estimatedHeight - requestedKickHeight(seconds)) < 0.02,
        JSON.stringify({ distance, speed, seconds, p }),
      );
    }
  }
});
test('very short touch is low and excessive height is bounded', () => {
  assert.equal(chargedKickTrajectory(20, 20, 0).lift, 0);
  assert.equal(requestedKickHeight(9), requestedKickHeight(3));
  let limited = chargedKickTrajectory(35, 13, 1.5);
  assert.ok(limited.limited);
});
