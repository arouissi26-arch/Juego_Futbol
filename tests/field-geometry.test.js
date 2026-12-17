import test from 'node:test';
import assert from 'node:assert/strict';
import { PITCH, makeFieldMarkings, nearMarking } from '../field-geometry.js';
test('105 x 68 field, centre line and centre spot share the centre', () => {
  let m = makeFieldMarkings();
  assert.equal(PITCH.length, 105);
  assert.equal(PITCH.width, 68);
  assert.deepEqual(m.lines[4], [0, -34, 0, 34]);
  assert.deepEqual(m.spots[0], [0, 0]);
  assert.equal(m.arcs[0].r, 9.15);
});
test('identical mirrored penalty and goal areas, correct penalty spots', () => {
  let m = makeFieldMarkings();
  assert.deepEqual(m.spots.slice(1), [
    [-41.5, 0],
    [41.5, 0],
  ]);
  for (let i = 0; i < 6; i++) {
    let a = m.lines[5 + i],
      b = m.lines[11 + i];
    assert.deepEqual(b, [a[0] === 0 ? 0 : -a[0], a[1], a[2] === 0 ? 0 : -a[2], a[3]]);
  }
  assert.equal(PITCH.penaltyDepth, 16.5);
  assert.equal(PITCH.penaltyHalfWidth * 2, 40.32);
  assert.equal(PITCH.goalAreaDepth, 5.5);
  assert.equal(PITCH.goalAreaHalfWidth * 2, 18.32);
});
test('four 1 m corner arcs face infield, grass avoids the paint', () => {
  let m = makeFieldMarkings(),
    corners = m.arcs.filter((a) => a.r === 1);
  assert.equal(corners.length, 4);
  for (const a of corners) {
    assert.equal(a.end - a.start, Math.PI / 2);
    let angle = (a.start + a.end) / 2,
      x = a.x + Math.cos(angle),
      z = a.z + Math.sin(angle);
    assert.ok(Math.abs(x) < 52.5 && Math.abs(z) < 34);
    assert.ok(nearMarking(x, z, m));
  }
  assert.ok(nearMarking(0, 0, m));
  assert.ok(!nearMarking(10, 10, m));
});
