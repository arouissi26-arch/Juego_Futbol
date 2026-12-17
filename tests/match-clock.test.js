import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchClockRuns, clockStopReason } from '../match-clock.js';
test('reloj solo avanza con balón en juego', () => {
  assert.equal(matchClockRuns({}), true);
  for (const s of [
    { restart: { type: 'SAQUE INICIAL' } },
    { restart: { type: 'TIRO LIBRE DIRECTO' } },
    { restart: { type: 'SAQUE DE BANDA' } },
    { halfBreak: 2 },
    { subStage: {} },
    { paused: true },
  ])
    assert.equal(matchClockRuns(s), false);
});
test('estado distingue descanso, colocación, faltas y sustituciones', () => {
  assert.equal(clockStopReason({ halfBreak: 1 }), 'DESCANSO');
  assert.equal(clockStopReason({ restart: { type: 'SAQUE INICIAL' } }), 'COLOCACIÓN · SAQUE INICIAL');
  assert.equal(clockStopReason({ restart: { type: 'TIRO LIBRE DIRECTO' } }), 'FALTA O REANUDACIÓN');
  assert.equal(clockStopReason({ subStage: {} }), 'SUSTITUCIÓN');
  assert.equal(clockStopReason({}), '');
});
