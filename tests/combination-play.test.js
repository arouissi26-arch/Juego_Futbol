import test from 'node:test';
import assert from 'node:assert/strict';
import { startOneTwo, wallReturnEligible, finishAssessment } from '../combination-play.js';
import { keeperHandling } from '../goalkeeper-ai.js';
const p = (team, i, x, z) => ({ team, i, g: { position: { x, z } } });
test('a pressured short pass schedules a forward supporting run and a legal return', () => {
  let a = p(1, 7, 0, 0),
    b = p(1, 8, -8, 4),
    opps = [p(0, 0, -49, 0), p(0, 1, -23, 0), p(0, 2, 3, 3)];
  let wall = startOneTwo(a, b, -1, opps, 10);
  assert.ok(wall);
  assert.ok(wall.target.x < 0);
  assert.ok(wallReturnEligible(wall, { owner: b, legal: [a] }, 12, 2));
  assert.equal(wallReturnEligible(wall, { owner: b, legal: [] }, 12, 2), false);
  assert.equal(wallReturnEligible(wall, { owner: b, legal: [a] }, 14, 2), false);
  assert.equal(wallReturnEligible(wall, { owner: b, legal: [a] }, 12, 0.5), false);
});
test('wall is not triggered by an unpressured player or long pass', () => {
  let a = p(1, 7, 0, 0),
    b = p(1, 8, -25, 0),
    opps = [p(0, 0, -49, 0), p(0, 1, -30, 0)];
  assert.equal(startOneTwo(a, b, -1, opps, 1), null);
});
test('finishing distinguishes ground volley and header and avoids better teammate', () => {
  let c = { distanceToGoal: 12, height: 0.2, speed: 9, quality: 0.8, pressure: 3, betterTeammate: false };
  assert.equal(finishAssessment(c).style, 'primera');
  assert.equal(finishAssessment({ ...c, height: 0.9 }).style, 'volea');
  assert.equal(finishAssessment({ ...c, height: 1.4 }).style, 'cabeza');
  assert.equal(finishAssessment({ ...c, betterTeammate: true }).attempt, false);
});
test('keeper punches high difficult hands, while pressure and balance lower catch chance', () => {
  let c = { speed: 20, quality: 0.8, height: 1.5, pressure: 1, balance: 0, part: 'hand' };
  assert.equal(keeperHandling(c).punch, true);
  assert.equal(keeperHandling({ ...c, height: 0.5 }).punch, false);
  assert.ok(keeperHandling({ ...c, pressure: 3, balance: 1 }).catchChance < keeperHandling(c).catchChance);
  assert.equal(keeperHandling({ ...c, part: 'body' }).punch, false);
});
