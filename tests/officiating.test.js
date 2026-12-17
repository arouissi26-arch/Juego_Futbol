import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createOfficiating,
  recordDecision,
  beginAdvantage,
  assessAdvantage,
  assistantTarget,
} from '../officiating.js';
const situation = { team: 0, x: 10, z: 2, now: 10, attack: 1, nearbyOpponent: 6, velocity: 3 };
test('conservador: solo se aplica ventaja al existir espacio y movimiento', () => {
  for (const change of [{ nearbyOpponent: 3 }, { velocity: 0 }, { bookable: true }, { inPenaltyArea: true }])
    assert.equal(beginAdvantage(createOfficiating(), { ...situation, ...change }), false);
  let a = createOfficiating();
  assert.ok(beginAdvantage(a, situation));
  assert.equal(a.events[0].kind, 'ventaja');
});
test('ventaja se recupera tras pérdida y se consolida al avanzar', () => {
  let a = createOfficiating();
  beginAdvantage(a, situation);
  assert.equal(assessAdvantage(a, { now: 11, ownerTeam: 1, ballX: 10, lastTouch: 1 }).type, 'recall');
  assert.equal(assessAdvantage(a, { now: 11, ownerTeam: 1, ballX: 10, lastTouch: 1 }), null);
  beginAdvantage(a, situation);
  assert.equal(assessAdvantage(a, { now: 11, ownerTeam: 0, ballX: 14, lastTouch: 0 }).type, 'played');
});
test('asistentes siguen segunda defensa o balón, en su mitad', () => {
  assert.equal(assistantTarget(1, [{ x: 48 }, { x: 30 }, { x: 10 }], 35), 35);
  assert.equal(assistantTarget(-1, [{ x: -49 }, { x: -29 }, { x: 0 }], -20), -29);
  assert.equal(assistantTarget(1, [{ x: -10 }, { x: -20 }], -5), 0);
});
test('el historial es secuencial y acotado', () => {
  let a = createOfficiating();
  for (let i = 0; i < 180; i++) recordDecision(a, 'test', i);
  assert.equal(a.events.length, 150);
  assert.equal(a.events.at(-1).id, 180);
});
import { isPenaltyOffence } from '../officiating.js';
test('falta directa en el área propia del infractor: penalti, con líneas incluidas', () => {
  for (const s of [-1, 1]) {
    assert.equal(isPenaltyOffence(s * 40, 0, s), true);
    assert.equal(isPenaltyOffence(s * 36, 20.16, s), true);
    assert.equal(isPenaltyOffence(s * 35.9, 0, s), false);
    assert.equal(isPenaltyOffence(s * 40, 20.17, s), false);
    assert.equal(isPenaltyOffence(-s * 40, 0, s), false);
  }
});
