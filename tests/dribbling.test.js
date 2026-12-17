import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDribble, dribbleFrame } from '../dribbling.js';
test('guide moves differ by phase and are limited in duration', () => {
  let types = new Set();
  for (let random of [0.1, 0.3, 0.6, 0.9]) {
    let m = makeDribble({ index: 10, quality: 0.8, direction: { x: 1, z: 0 }, side: 1, random });
    types.add(m.type);
    assert.ok(m.duration < 1);
    let early = dribbleFrame(m, m.duration * 0.8),
      later = dribbleFrame(m, m.duration * 0.3);
    assert.ok(Math.abs(early.lateral) <= 2 && Math.abs(later.lateral) <= 2);
    if (m.type !== 'recorte') assert.ok(early.lateral * later.lateral < 0);
  }
  assert.equal(types.size, 4);
});
test('keepers use simple safer moves and direction is normalised', () => {
  for (let random of [0, 0.5, 0.99]) {
    let m = makeDribble({ index: 0, quality: 0.8, direction: { x: 3, z: 4 }, random });
    assert.ok(['recorte', 'amago'].includes(m.type));
    assert.ok(Math.abs(Math.hypot(m.direction.x, m.direction.z) - 1) < 1e-8);
  }
});
