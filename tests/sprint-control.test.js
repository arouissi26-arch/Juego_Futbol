import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceAgileVelocity, advanceStamina, paceFactor, sprintExposure } from '../movement-model.js';
import { fieldControlChance } from '../goalkeeper-ai.js';
import { planTeamShape } from '../team-shape.js';
const p = (team, i, x, z) => ({
  team,
  i,
  g: { position: { x, z } },
  home: { x, z },
  vel: { x: 0, z: 0 },
  quality: 0.8,
});
test('high speed turns gradually, slows down, and eventually reverses', () => {
  let v = { x: 9, z: 0 };
  v = advanceAgileVelocity(v, { x: -9, z: 0 }, 1 / 60);
  assert.ok(v.x > 8.5);
  for (let i = 0; i < 180; i++) v = advanceAgileVelocity(v, { x: -9, z: 0 }, 1 / 60);
  assert.ok(v.x < 0);
});
test('sprinting consumes stamina with actual effort; rest recovers it', () => {
  let f = 1;
  for (let i = 0; i < 600; i++) f = advanceStamina(f, 8, 1 / 60, undefined, true);
  assert.ok(f < 0.5);
  for (let i = 0; i < 600; i++) f = advanceStamina(f, 0, 1 / 60);
  assert.ok(f > 0.42);
});
test('individual pace varies within bounded limits and sprint ball exposure rises', () => {
  assert.notEqual(paceFactor(2, 0), paceFactor(3, 0));
  assert.ok(paceFactor(2, 0) < 1.1);
  assert.ok(sprintExposure(9, 0.7) > sprintExposure(6, 0.7));
  assert.equal(sprintExposure(5, 0.9), 0);
});
test('hard ball and pressure and player speed lower the chance to control', () => {
  let easy = fieldControlChance(5, 0.2, 0.8, {
    runningSpeed: 2,
    opponentDistance: 7,
    stamina: 1,
    alignment: 1,
  });
  let hard = fieldControlChance(18, 1.2, 0.8, {
    runningSpeed: 9,
    opponentDistance: 1,
    stamina: 0.3,
    alignment: -1,
  });
  assert.ok(hard < easy);
  assert.ok(hard > 0);
});
test('each team sends one automatic player to a loose ball even when last touch was theirs', () => {
  let players = [
      p(0, 0, -49, 0),
      p(0, 1, -5, 0),
      p(0, 2, -15, 4),
      p(1, 0, 49, 0),
      p(1, 1, 5, 0),
      p(1, 2, 15, 5),
    ],
    ball = { x: 0, z: 0 };
  for (let t of [0, 1]) {
    let plan = planTeamShape({
      players,
      team: t,
      ball,
      owner: null,
      lastTouch: 0,
      attack: t ? -1 : 1,
      ballVelocity: { x: 2, z: 0 },
    });
    assert.equal([...plan.roles.values()].filter((x) => x === 'balón suelto').length, 1);
  }
});
