import test from 'node:test';
import assert from 'node:assert/strict';
import { sweepCapsule, surfaceBounce } from '../ball-contact.js';
import { passAngularError } from '../shot-power.js';
const a = { x: 0, y: 0, z: 0 },
  post = { x: 0, y: 2.44, z: 0 };
test('fast ball strikes a post in the middle of a time step', () => {
  let hit = sweepCapsule({ x: -2, y: 1, z: 0 }, { x: 2, y: 1, z: 0 }, a, post, 0.26);
  assert.ok(hit);
  assert.ok(hit.t > 0.4 && hit.t < 0.5);
  assert.ok(hit.normal.x < -0.9);
});
test('a near miss does not become a spurious post hit', () => {
  assert.equal(sweepCapsule({ x: -2, y: 1, z: 0.4 }, { x: 2, y: 1, z: 0.4 }, a, post, 0.26), null);
});
test('glancing collision reverses only the normal component and changes spin', () => {
  let x = surfaceBounce({ x: 15, y: 0, z: 4 }, { x: 0, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 0.5, 0.2, 0.2);
  assert.ok(Math.abs(x.velocity.x + 7.5) < 0.001);
  assert.ok(x.velocity.z > 0);
  assert.notEqual(x.spin.y, 0);
});
test('ball moving away from the surface does not bounce backwards', () => {
  let v = { x: -4, y: 0, z: 2 };
  assert.deepEqual(surfaceBounce(v, { x: 0, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }).velocity, v);
});
test('ground bounce transfers tangential motion to spin and is dissipative', () => {
  let v = { x: 10, y: -7, z: 0 },
    r = surfaceBounce(v, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 0.28, 0.2, 0.2);
  assert.ok(r.velocity.y > 0);
  assert.ok(r.velocity.x < 10);
  assert.ok(r.spin.z < 0);
  assert.ok(Math.hypot(r.velocity.x, r.velocity.y) < Math.hypot(v.x, v.y));
});
test('quality and stamina influence error but no player has perfect passing', () => {
  assert.ok(passAngularError(0.95, 1, 0.2) < passAngularError(0.65, 0.4, 0.2));
  assert.ok(passAngularError(1, 1, 0) > 0);
});

test('close AI choices can be occasionally less optimal, with quality affecting frequency', async () => {
  let { TacticalFSM } = await import('../tactical-ai.js');
  let p = (team, i, x, z) => ({
    team,
    i,
    g: { position: { x, z } },
    home: { x, z },
    vel: { x: 0, z: 0 },
    quality: 0.65,
  });
  let a = p(1, 5, 30, 0),
    others = [p(1, 8, 35, 9), p(0, 0, 49, 3), p(0, 1, 48, 19), p(0, 2, 46, -20)],
    f = new TacticalFSM(1);
  f.update({ players: [a, ...others], ball: a.g.position, owner: a, lastTouch: 1, attack: 1, dt: 0.1 });
  let original = Math.random;
  try {
    Math.random = () => 0.05;
    a.quality = 0.65;
    assert.equal(f.decide().type, 'shot');
    a.quality = 0.95;
    assert.equal(f.decide().type, 'pass');
  } finally {
    Math.random = original;
  }
});
