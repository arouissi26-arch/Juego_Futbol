import test from 'node:test';
import assert from 'node:assert/strict';
import { selectCross, crossInterceptPoint } from '../crossing.js';
import { shotParameters } from '../shot-power.js';
const p = (team, i, x, z, vx = 0, vz = 0) => ({ team, i, g: { position: { x, z } }, vel: { x: vx, z: vz } });
test('chooses a plausible available attacker and predicts movement', () => {
  let carrier = p(1, 7, -30, 23),
    att = p(1, 9, -38, 3, -1, 0),
    gk = p(0, 0, -49, 0),
    other = p(1, 8, -20, 29);
  let c = selectCross({ carrier, teammates: [carrier, att, other], opponents: [gk], attack: -1 });
  assert.equal(c.receiver, att);
  assert.ok(c.target.x < att.g.position.x);
  assert.ok(c.lift > 0 && c.flight > 0);
});
test('aim assistance never targets behind the selected aim', () => {
  let carrier = p(0, 7, 30, 24),
    att = p(0, 9, 38, 2),
    c = selectCross({ carrier, teammates: [att], opponents: [], attack: 1, aim: { x: 0, z: 1 } });
  assert.equal(c, null);
});
test('short clear byline cutback and obstructed distant cross have different trajectories', () => {
  let carrier = p(0, 7, 40, 18),
    att = p(0, 9, 39, 4),
    cross = selectCross({ carrier, teammates: [att], opponents: [], attack: 1 });
  assert.equal(cross.style, 'raso');
  let c2 = p(0, 7, 30, 23),
    a2 = p(0, 9, 39, 1),
    op = p(1, 3, 34.5, 12),
    lob = selectCross({ carrier: c2, teammates: [a2], opponents: [op], attack: 1 });
  assert.equal(lob.style, 'bombeado');
  assert.ok(lob.lift > cross.lift);
});
test('late cross interception follows observed flight within pitch', () => {
  let aerial = { flight: 1, start: 0, target: { x: 20, z: 10 } },
    pt = crossInterceptPoint(aerial, { x: 0, z: 0 }, { x: 10, z: 5 }, 0.8);
  assert.ok(pt.x < 20);
  assert.ok(Math.abs(pt.x) <= 50);
});
test('shot charging affects power and lift but degrades precision', () => {
  let tap = shotParameters('b', 0.1, 0.8),
    full = shotParameters('b', 1.2, 0.8),
    over = shotParameters('b', 2.3, 0.8),
    skilled = shotParameters('b', 2.3, 0.95);
  assert.ok(full.power > tap.power && full.lift > tap.lift);
  assert.ok(over.angularError > full.angularError);
  assert.ok(skilled.angularError < over.angularError);
});

test('wing play can choose an evaluated cross through the actual tactical decision system', async () => {
  let { TacticalFSM } = await import('../tactical-ai.js');
  let carrier = p(1, 7, -30, 23),
    att = p(1, 9, -39, 3),
    field = [carrier, att, p(1, 8, -29, 14), p(1, 5, -10, 0)],
    opps = [p(0, 0, -49, 0), p(0, 2, -47, -20), p(0, 3, -46, 20)];
  for (const q of [...field, ...opps]) q.home = { ...q.g.position };
  let f = new TacticalFSM(1);
  f.update({
    players: [...field, ...opps],
    ball: carrier.g.position,
    owner: carrier,
    lastTouch: 1,
    attack: -1,
    dt: 0.1,
  });
  let decision = f.decide();
  assert.ok(decision.cross, JSON.stringify(decision));
  assert.equal(decision.receiver, att);
});
