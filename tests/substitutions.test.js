import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSubState, canQueueSub, commitSub } from '../substitutions.js';
const make = (team = 0) => ({ team, i: 5, number: 6 }),
  bench = (team = 0) => ({ team, role: 'field', number: 12, status: 'bench' });
test('solo titulares activos y suplentes nombrados del mismo equipo y puesto de portero', () => {
  let s = createSubState(),
    p = make(),
    b = bench();
  assert.equal(canQueueSub(s, { team: 0, out: p, incoming: b }), null);
  assert.ok(canQueueSub(s, { team: 1, out: p, incoming: b }));
  assert.ok(canQueueSub(s, { team: 0, out: { ...p, i: 0 }, incoming: b }));
  assert.ok(canQueueSub(s, { team: 0, out: p, incoming: { ...b, status: 'used' } }));
  assert.ok(canQueueSub(s, { team: 0, out: { ...p, sentOff: true }, incoming: b }));
});
test('máximo cinco cambios, tres ventanas y varios en la misma', () => {
  let s = createSubState();
  s.stoppageId = 1;
  for (let i = 0; i < 2; i++) commitSub(s, { team: 0, out: { number: i }, incoming: { number: i + 12 } });
  assert.equal(s.windows[0], 1);
  s.stoppageId = 2;
  commitSub(s, { team: 0, out: { number: 3 }, incoming: { number: 15 } });
  s.stoppageId = 3;
  commitSub(s, { team: 0, out: { number: 4 }, incoming: { number: 16 } });
  assert.equal(s.windows[0], 3);
  s.stoppageId = 4;
  assert.ok(canQueueSub(s, { team: 0, out: make(), incoming: bench() }));
  assert.equal(canQueueSub(s, { team: 0, out: make(), incoming: bench(), halfTime: true }), null);
  commitSub(s, { team: 0, out: { number: 5 }, incoming: { number: 17 } }, true);
  assert.equal(s.used[0], 5);
  assert.ok(canQueueSub(s, { team: 0, out: make(), incoming: bench(), halfTime: true }));
});
