import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTeamShape } from '../ai.js';
import { keeperHandling, predictReachableCross } from '../goalkeeper-ai.js';
import { TacticalFSM } from '../tactical-ai.js';
const p = (team, i, x, z) => ({
  team,
  i,
  home: { x, z },
  g: { position: { x, z } },
  vel: { x: 0, z: 0 },
  quality: 0.8,
  stamina: 1,
});
test('portero de élite mejora agarre sin garantía automática y gestiona presión', () => {
  let c = { speed: 24, quality: 0.8, height: 1.5, pressure: 0, balance: 0, part: 'hand' },
    normal = keeperHandling(c),
    elite = keeperHandling({ ...c, elite: true });
  assert.ok(elite.catchChance > normal.catchChance);
  assert.ok(elite.catchChance < 1);
  assert.equal(normal.punch, true);
  assert.equal(elite.punch, false);
  assert.ok(keeperHandling({ ...c, pressure: 4, elite: true }).punch);
});
test('modo extremo mantiene dos perseguidores, marca y protege la línea al rival más observado', () => {
  let ps = [
      p(1, 0, 49, 0),
      ...Array.from({ length: 10 }, (_, i) => p(1, i + 1, 30 - i * 4, (i - 5) * 3)),
      p(0, 0, -49, 0),
      ...Array.from({ length: 10 }, (_, i) => p(0, i + 1, 20 - i * 3, (i - 5) * 3)),
    ],
    owner = ps[17],
    dom = ps[18];
  let plan = planTeamShape({
    players: ps,
    team: 1,
    ball: owner.g.position,
    owner,
    lastTouch: 0,
    attack: -1,
    phase: 'defensa',
    extreme: true,
    scouting: { dominant: dom, focus: 1 },
    profile: { urgency: true },
  });
  assert.equal([...plan.roles.values()].filter((r) => r === 'presión al balón').length, 1);
  assert.ok([...plan.roles.values()].includes('marcaje individual'));
  assert.ok([...plan.roles.values()].includes('cierre de pase'));
  assert.ok([...plan.targets.values()].every((t) => Number.isFinite(t.x) && Number.isFinite(t.z)));
});
test('el portero solo anticipa centros alcanzables en área', () => {
  let b = { x: 45, y: 1.6, z: 3 },
    v = { x: 2, y: 3, z: -2 },
    w = { x: 0, y: 0, z: 0 };
  assert.ok(predictReachableCross(b, v, w, { x: 49, z: 0 }, 1, 0.8, true));
  assert.equal(predictReachableCross(b, v, w, { x: 49, z: -20 }, 1, 0.8, true), null);
});
test('pase de primera elige apoyo legal y despejado, no al emisor ni una línea cerrada', async () => {
  let { firstTouchOutlet } = await import('../combination-play.js');
  let r = p(1, 7, 0, 0),
    from = p(1, 5, 6, 0),
    ok = p(1, 8, -8, 5),
    bad = p(1, 9, -8, -5),
    opp = p(0, 4, -4, -2.5);
  let a = firstTouchOutlet({
    receiver: r,
    passer: from,
    teammates: [r, from, ok, bad],
    opponents: [opp],
    attack: -1,
  });
  assert.equal(a.player, ok);
  let b = firstTouchOutlet({
    receiver: r,
    passer: from,
    teammates: [r, from, ok, bad],
    opponents: [opp],
    attack: -1,
    forbidden: new Set([ok]),
  });
  assert.equal(b, null);
});
test('pase corto calcula potencia para el destino adelantado, sin predecir el futuro', async () => {
  let { shortPassPlan, passTravel } = await import('../pass-mechanics.js');
  let r = p(1, 8, 12, 0);
  r.vel = { x: 7, z: 0 };
  let plan = shortPassPlan({ x: 0, z: 0 }, r);
  assert.ok(plan.target.x > 12 && plan.target.x <= 13.4);
  assert.ok(passTravel(plan.power, plan.travel, 1 / 60).reached);
});
test('el receptor que corre en sentido opuesto frena sin invertir velocidad instantáneamente', async () => {
  let { advanceReceptionVelocity } = await import('../movement-model.js');
  let a = advanceReceptionVelocity({ x: -4, z: 0 }, { x: 7, z: 0 }, 1 / 60);
  assert.ok(a.x > -4 && a.x < 0);
  for (let i = 0; i < 20; i++) a = advanceReceptionVelocity(a, { x: 7, z: 0 }, 1 / 60);
  assert.ok(a.x > 0);
});
test('IA competitiva aprovecha espacio y escoge tiro si la zona está libre', () => {
  let k = p(0, 0, 49, 0),
    r = p(1, 9, 26, 0),
    team = [p(1, 0, -49, 0), r, p(1, 7, 15, 12)],
    f = new TacticalFSM(1);
  f.update({
    players: [...team, k],
    ball: r.g.position,
    owner: r,
    lastTouch: 1,
    attack: 1,
    restart: null,
    dt: 0.1,
    competitive: true,
  });
  assert.equal(f.decide(false).type, 'shot');
});
