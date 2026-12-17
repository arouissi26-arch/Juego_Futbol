import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assistedPassDirection } from '../passing.js';
test('the pass follows aim even when no teammate is available', () => {
  const d = assistedPassDirection({ x: 0, z: 0 }, { x: 0, z: -1 }, []);
  assert.equal(d.x, 0);
  assert.equal(d.z, -1);
  assert.equal(d.assisted, false);
});
test('does not choose teammates behind the player', () => {
  const d = assistedPassDirection({ x: 0, z: 0 }, { x: 1, z: 0 }, [
    { x: -5, z: 0 },
    { x: 0, z: 8 },
  ]);
  assert.equal(d.x, 1);
  assert.equal(d.z, 0);
});
test('only mildly assists teammates in the aimed direction', () => {
  const d = assistedPassDirection({ x: 0, z: 0 }, { x: 1, z: 0 }, [{ x: 10, z: 5 }]);
  assert.equal(d.assisted, true);
  assert.ok(d.x > 0.95 && d.z > 0 && d.z < 0.3);
});
