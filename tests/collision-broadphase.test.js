import test from 'node:test';
import assert from 'node:assert/strict';
import { sweptNearXZ } from '../collision-broadphase.js';
test('broadphase includes high-speed segment crossings and boundary', () => {
  assert.equal(sweptNearXZ({ x: -20, z: 0 }, { x: 20, z: 0 }, { x: 0, z: 0 }, 0.62), true);
  assert.equal(sweptNearXZ({ x: -1, z: 0.62 }, { x: 1, z: 0.62 }, { x: 0, z: 0 }, 0.62), true);
});
test('broadphase rejects separated segments on either axis', () => {
  assert.equal(sweptNearXZ({ x: -20, z: 3 }, { x: 20, z: 4 }, { x: 0, z: 0 }, 2), false);
  assert.equal(sweptNearXZ({ x: 5, z: 0 }, { x: 20, z: 0 }, { x: 0, z: 0 }, 4), false);
});
test('broadphase is conservative for sampled intersections', () => {
  for (let i = 0; i < 2000; i++) {
    let a = { x: Math.sin(i) * 30, z: Math.cos(i * 0.31) * 20 },
      b = { x: Math.sin(i * 0.47) * 30, z: Math.cos(i * 0.71) * 20 },
      p = { x: Math.sin(i * 0.23) * 15, z: Math.cos(i * 0.93) * 15 },
      r = 2;
    for (let j = 0; j <= 40; j++) {
      let t = j / 40,
        x = a.x + (b.x - a.x) * t,
        z = a.z + (b.z - a.z) * t;
      if (Math.hypot(x - p.x, z - p.z) <= r) assert.ok(sweptNearXZ(a, b, p, r));
    }
  }
});
