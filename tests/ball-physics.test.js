import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollingVelocity, sweptContact } from '../ball-physics.js';
test('rolling slows without changing direction or reversing', () => {
  let a = rollingVelocity(10, 0, 1, 3);
  assert.equal(a.x, 7);
  assert.equal(a.z, 0);
  assert.equal(rollingVelocity(1, 0, 1, 3).x, 0);
});
test('fast ball cannot pass through a player between samples', () => {
  assert.notEqual(sweptContact({ x: 0, y: 0.16, z: 0 }, { x: 3, y: 0.16, z: 0 }, { x: 1.5, z: 0 }), null);
});
test('high ball passes over player', () => {
  assert.equal(sweptContact({ x: 0, y: 3, z: 0 }, { x: 3, y: 3, z: 0 }, { x: 1.5, z: 0 }), null);
});
import { BALL_PHYSICS, ballForces, groundBounce } from '../ball-physics.js';
test('mass and contact parameters are plausible, and a weak impact settles', () => {
  assert.equal(BALL_PHYSICS.mass, 0.43);
  assert.equal(groundBounce(-0.4), 0);
  assert.ok(Math.abs(groundBounce(-10) - 2.8) < 1e-9);
});
test('a rolling ball decelerates and never changes travel direction on grass', () => {
  let v = { x: 8, y: 0, z: 0 },
    w = { x: 0, y: 0, z: -40 };
  for (let i = 0; i < 1200; i++) {
    let q = ballForces(v, w, 0.01, true);
    v = q.velocity;
    w = q.spin;
    assert.ok(v.x >= -1e-8);
    assert.ok(Math.abs(v.z) < 1e-8);
  }
  assert.equal(v.x, 0);
});
test('ground friction converts slipping motion into rotation', () => {
  let a = ballForces({ x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 0.1, true);
  assert.ok(a.velocity.x < 10);
  assert.ok(a.spin.z < 0);
});
test('air drag dissipates speed and opposite spins bend oppositely', () => {
  let v = { x: 22, y: 2, z: 0 },
    a = ballForces(v, { x: 0, y: 35, z: 0 }, 0.1, false),
    b = ballForces(v, { x: 0, y: -35, z: 0 }, 0.1, false),
    plain = ballForces(v, { x: 0, y: 0, z: 0 }, 0.1, false);
  assert.ok(Math.hypot(plain.velocity.x, plain.velocity.y) < Math.hypot(v.x, v.y));
  assert.ok(a.velocity.z * b.velocity.z < 0);
  assert.equal(plain.velocity.z, 0);
  assert.ok(Math.abs(a.spin.y) < 35);
});

test('grass braking limits the rolling distance of a 10 m/s pass', () => {
  let v = { x: 10, y: 0, z: 0 },
    w = { x: 0, y: 0, z: 0 },
    distance = 0;
  for (let i = 0; i < 1500 && v.x > 0.001; i++) {
    let a = ballForces(v, w, 0.01, true);
    v = a.velocity;
    w = a.spin;
    distance += v.x * 0.01;
  }
  assert.ok(distance > 12 && distance < 19, `distance: ${distance}`);
});
