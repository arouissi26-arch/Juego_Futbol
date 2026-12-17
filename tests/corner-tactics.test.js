import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornerSlots } from '../corner-tactics.js';
test('corner tactics put six attackers in the box and retain cover', () => {
  for (const side of [-1, 1]) {
    let { attack, defense } = cornerSlots(side);
    assert.equal(attack.length, 9);
    assert.equal(defense.length, 10);
    let inBox = attack.filter((p) => p.x * side >= 36 && p.x * side <= 52.5 && Math.abs(p.z) <= 20.16);
    assert.equal(inBox.length, 6);
    assert.equal(attack.filter((p) => p.x * side < 0).length, 2);
  }
});
