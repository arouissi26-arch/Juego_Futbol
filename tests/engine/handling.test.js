// Manejo del jugador humano: entradas guionizadas y medidas de respuesta y conducción.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measure } from '../../tools/handling-bench.mjs';

const r = measure();

test('cambio de sentido en sprint en ≤ 1,1 s', () => assert.ok(r.reverseSprint <= 1.1, JSON.stringify(r)));
test('recorte de 90° con balón: rápido y sin perderlo', () => {
  assert.ok(r.cut90 <= 0.45, `cut90 ${r.cut90}`);
  assert.equal(r.cut90Lost, false);
});
test('zigzag con balón: no se pierde y el balón va cerca (< 1,3 m)', () => {
  assert.equal(r.zigzagLost, false);
  assert.ok(r.zigzagMaxBall < 1.3, `máx ${r.zigzagMaxBall}`);
});
test('sprint con balón: conducción larga (≤ 2 m) sin perderlo', () => {
  assert.equal(r.sprintLost, false);
  assert.ok(r.sprintMaxBall <= 2, `máx ${r.sprintMaxBall}`);
});
test('media vuelta con balón en ≤ 0,8 s sin perderlo', () => {
  assert.ok(r.turn180 != null && r.turn180 <= 0.8, `turn180 ${r.turn180}`);
  assert.equal(r.turn180Lost, false);
});
test('parada con balón en < 1,2 m sin perderlo', () => {
  assert.ok(r.stopDist < 1.2, `stop ${r.stopDist}`);
  assert.equal(r.stopLost, false);
});
test('conducción pegada: más lenta y con el balón más cerca que la normal', () => {
  assert.equal(r.closeLost, false);
  assert.ok(r.closeMaxBall < r.zigzagMaxBall, `pegada ${r.closeMaxBall} / normal ${r.zigzagMaxBall}`);
  assert.ok(r.closeTop < 4, `velocidad ${r.closeTop}`);
});
