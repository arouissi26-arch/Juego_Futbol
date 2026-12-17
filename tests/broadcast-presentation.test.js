import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDirector,
  beginScene,
  endScene,
  advanceScene,
  makeReplayBuffer,
  pushReplay,
  replayAt,
} from '../broadcast-presentation.js';
test('director no solapa escenas y no altera el estado externo', () => {
  let d = createDirector(),
    data = { score: [1, 0] };
  assert.equal(beginScene(d, 'goal', data), true);
  assert.equal(beginScene(d, 'halftime'), false);
  assert.equal(advanceScene(d, 2).time, 2);
  assert.deepEqual(endScene(d), data);
  assert.equal(d.scene, null);
});
test('repetición mantiene solo las muestras reales recientes e interpola sin extrapolar', () => {
  let b = makeReplayBuffer(2, 0.5);
  for (let i = 0; i <= 5; i++) pushReplay(b, { time: i * 0.5, value: i });
  assert.equal(b.frames[0].time, 0.5);
  let p = replayAt(b.frames, 1.25);
  assert.equal(p.a.value, 2);
  assert.equal(p.b.value, 3);
  assert.equal(p.alpha, 0.5);
  assert.equal(replayAt(b.frames, 100).a.value, 5);
});
