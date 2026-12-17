import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardForSlide, goalLineCrossing, stoppageAllowance } from '../officiating.js';
test('tarjetas para contactos ya detectados y segunda amarilla', () => {
  assert.equal(cardForSlide({ behind: false, relativeSpeed: 20, bodyDistance: 0.1 }), null);
  assert.equal(cardForSlide({ behind: true, relativeSpeed: 5, bodyDistance: 0.8 }), 'yellow');
  assert.equal(
    cardForSlide({ behind: true, relativeSpeed: 5, bodyDistance: 0.8, previousYellows: 1 }),
    'second-yellow',
  );
  assert.equal(cardForSlide({ behind: true, relativeSpeed: 12, bodyDistance: 0.4 }), 'red');
});
test('interpolación al cruzar la línea con el balón entero, ambos lados', () => {
  for (let side of [1, -1]) {
    let c = goalLineCrossing({ x: side * 52.5, y: 1, z: 0 }, { x: side * 52.9, y: 1.4, z: 4 }, side);
    assert.ok(Math.abs(c.t - 0.5) < 1e-10);
    assert.ok(Math.abs(c.z - 2) < 1e-10);
    assert.equal(goalLineCrossing({ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 }, side), null);
  }
});
test('tiempo añadido razonable y acotado', () => {
  assert.equal(stoppageAllowance(10, 90), 6);
  assert.equal(stoppageAllowance(100, 90), 13.5);
  assert.equal(stoppageAllowance(-1, 90), 0);
});

test('VAR comprueba la zona de penalti con punto de contacto aproximado y se puede desactivar', async () => {
  const { reviewPenaltyLocation } = await import('../officiating.js');
  let a = reviewPenaltyLocation({ victim: { x: 36.1, z: 0 }, tackler: { x: 35.5, z: 0 }, attack: 1 });
  assert.equal(a.initial, true);
  assert.equal(a.penalty, false);
  assert.equal(a.checked, true);
  let b = reviewPenaltyLocation({ victim: { x: -35.9, z: 0 }, tackler: { x: -36.5, z: 0 }, attack: -1 });
  assert.equal(b.initial, false);
  assert.equal(b.penalty, true);
  let c = reviewPenaltyLocation({
    victim: { x: 36.1, z: 0 },
    tackler: { x: 35.5, z: 0 },
    attack: 1,
    enabled: false,
  });
  assert.equal(c.checked, false);
  assert.equal(c.penalty, true);
  let d = reviewPenaltyLocation({ victim: { x: 2, z: 0 }, tackler: { x: 1, z: 0 }, attack: 1 });
  assert.equal(d.checked, false);
});
