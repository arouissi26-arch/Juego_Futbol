import { test } from 'node:test';
import assert from 'node:assert/strict';
import { highCrossTrajectory, predictCrossFlight } from '../crossing.js';
test('centros V se elevan a altura estimada de cabeza y crecen con carga', () => {
  let previous = 0;
  for (let s of [0, 0.5, 1, 1.5, 2, 3]) {
    let t = highCrossTrajectory(20, 18, s),
      flight = predictCrossFlight(20, 18, t.lift);
    assert.ok(Math.abs(flight.height - t.targetHeight) < 0.01);
    assert.ok(flight.height > previous);
    previous = flight.height;
  }
});
test('trayectoria limitada se declara sin prometer alcance', () => {
  let t = highCrossTrajectory(1000, 7, 0);
  assert.ok(t.limited || !predictCrossFlight(1000, 7, t.lift).reached);
});
