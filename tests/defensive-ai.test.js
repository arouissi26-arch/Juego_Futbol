import test from 'node:test';
import assert from 'node:assert/strict';
import { anticipateCarrier, tackleOpportunity, tackleSuccessChance } from '../defensive-ai.js';
import { planTeamShape } from '../team-shape.js';
const p = (team, i, x, z) => ({
  team,
  i,
  g: { position: { x, z } },
  home: { x, z },
  vel: { x: 0, z: 0 },
  quality: 0.8,
});
test('anticipation uses observed speed and quality with bounded pitch targets', () => {
  let low = anticipateCarrier({ x: 0, z: 0 }, { x: 5, z: 2 }, 0.5),
    high = anticipateCarrier({ x: 0, z: 0 }, { x: 5, z: 2 }, 0.95);
  assert.ok(high.x > low.x);
  assert.equal(anticipateCarrier({ x: 50, z: 30 }, { x: 10, z: 10 }, 0.9).x, 50);
});
test('slide decision requires contact range, movement, energy and cooldown', () => {
  let c = { distance: 2, ballDistance: 2, closingSpeed: 2, quality: 0.8, stamina: 0.9, slideCooldown: 0 };
  assert.ok(tackleOpportunity(c) > 0);
  for (const change of [
    { distance: 5 },
    { ballDistance: 5 },
    { stamina: 0.1 },
    { slideCooldown: 1 },
    { closingSpeed: -2 },
  ])
    assert.equal(tackleOpportunity({ ...c, ...change }), 0);
});
test('defensive quality increases but does not guarantee tackle success', () => {
  assert.ok(tackleSuccessChance('Normal', 5, 5, 0.95) > tackleSuccessChance('Normal', 5, 5, 0.6));
  assert.ok(tackleSuccessChance('Difícil', 0, 10, 1) < 1);
});
test('a pressing defender receives coverage and danger near goal receives a shot block', () => {
  let team = [
      p(0, 0, -49, 0),
      ...Array.from({ length: 10 }, (_, i) => p(0, i + 1, -40 + i * 4, (i - 5) * 4)),
    ],
    opps = [p(1, 0, 49, 0), p(1, 9, -36, -15), p(1, 10, -35, -10)],
    owner = opps[2],
    plan = planTeamShape({
      players: [...team, ...opps],
      team: 0,
      ball: owner.g.position,
      owner,
      lastTouch: 1,
      attack: 1,
    });
  let roles = [...plan.roles.values()];
  assert.ok(roles.includes('presión al balón'));
  assert.ok(roles.includes('cobertura al defensor'));
  assert.ok(roles.includes('cierre de pase'));
  assert.ok(roles.includes('bloqueo de disparo'));
});
