import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shotParameters } from '../shot-power.js';
import { chargedKickTrajectory, requestedKickHeight } from '../kick-height.js';
test('manual shots are stronger at tap, half and full charge', () => {
  for (const [key, previous] of [
    ['b', [15, 22.5, 30]],
    ['c', [11, 18, 25]],
  ]) {
    let speeds = [0, 0.6, 1.2].map((t) => shotParameters(key, t).power);
    for (let i = 0; i < 3; i++) assert.ok(speeds[i] > previous[i]);
    assert.ok(speeds[0] < speeds[1] && speeds[1] < speeds[2]);
  }
});
test('height calibration at 1.5 seconds survives the speed change', () => {
  for (const key of ['b', 'c']) {
    let p = shotParameters(key, 1.5);
    let traj = chargedKickTrajectory(20, p.power, 1.5);
    assert.ok(Math.abs(traj.estimatedHeight - requestedKickHeight(1.5)) < 0.02);
  }
});
