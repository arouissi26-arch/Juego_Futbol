import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TacticalFSM,
  Phase,
  tacticalMetrics,
  passTarget,
  passLaneClearance,
  tacticalProfile,
} from '../tactical-ai.js';
const p = (team, i, x, z) => ({ team, i, g: { position: { x, z } }, home: { x, z }, vel: { x: 0, z: 0 } });
function setup() {
  let ai = [p(1, 0, -48, 0), ...Array.from({ length: 10 }, (_, i) => p(1, i + 1, -20 + i * 3, (i - 5) * 3))],
    other = [p(0, 0, 48, 0), ...Array.from({ length: 10 }, (_, i) => p(0, i + 1, 20 - i * 2, (i - 5) * 3))];
  return [...ai, ...other];
}
const advance = (fsm, players, ball, owner, lastTouch, attack = 1, dt = 0.1, restart = null) =>
  fsm.update({ players, ball, owner, lastTouch, attack, dt, restart });
test('FSM enters transition when possession is regained and expires to build', () => {
  let a = setup(),
    f = new TacticalFSM(1);
  advance(f, a, { x: 0, z: 0 }, a[11], 0);
  advance(f, a, { x: 0, z: 0 }, a[6], 1);
  assert.equal(f.phase, Phase.TRANSITION);
  advance(f, a, { x: 0, z: 0 }, a[6], 1, 1, 5);
  assert.equal(f.phase, Phase.BUILD);
});
test('after a loss in rival half three players press for five seconds', () => {
  let a = setup(),
    f = new TacticalFSM(1);
  advance(f, a, { x: 20, z: 0 }, a[6], 1);
  advance(f, a, { x: 20, z: 0 }, a[12], 0);
  assert.equal(f.phase, Phase.DEFENSE);
  assert.ok(f.pressRemaining > 4.8);
  assert.equal(f.positions.size, 10);
  advance(f, a, { x: 20, z: 0 }, a[12], 0, 1, 5.1);
  assert.equal(f.pressRemaining, 0);
});
test('a pass in flight is not treated as loss of possession', () => {
  let a = setup(),
    f = new TacticalFSM(1);
  advance(f, a, { x: 15, z: 0 }, a[6], 1);
  advance(f, a, { x: 16, z: 0 }, null, 1);
  assert.notEqual(f.phase, Phase.DEFENSE);
  assert.equal(f.pressRemaining, 0);
});
test('restart has a dedicated phase and does not perform open-play actions', () => {
  let a = setup(),
    f = new TacticalFSM(1);
  advance(f, a, { x: 52, z: 33 }, a[6], 1, 1, 0.1, { type: 'CÓRNER' });
  assert.equal(f.phase, Phase.SET_PIECE);
  assert.equal(f.decide(), null);
});
test('density, centre-back gap and passing lanes use distances in metres', () => {
  let a = setup();
  a.find((p) => p.team === 0 && p.i === 2).g.position.z = -8;
  a.find((p) => p.team === 0 && p.i === 3).g.position.z = 8;
  let m = tacticalMetrics(a, 1, { x: 0, z: 0 }, 1);
  assert.ok(m.centralGap > 8);
  assert.ok(passLaneClearance({ x: 0, z: 0 }, { x: 20, z: 0 }, [p(0, 2, 10, 1)]) === 1);
});
test('wing activation and support trajectories remain inside pitch', () => {
  let a = setup(),
    f = new TacticalFSM(1);
  a[10].g.position = { x: 26, z: 25 };
  advance(f, a, { x: 26, z: 25 }, a[10], 1);
  assert.equal(f.phase, Phase.WIDE);
  for (const t of f.positions.values()) {
    assert.ok(Math.abs(t.x) <= 50);
    assert.ok(Math.abs(t.z) <= 31);
  }
});
test('lead pass follows movement and stays within pitch', () => {
  let r = p(1, 8, 49, 30);
  r.vel = { x: 10, z: 10 };
  let t = passTarget(r, { x: 0, z: 0 }, 15, 1);
  assert.equal(t.x, 50);
  assert.equal(t.z, 31);
});
test('clear shooting position chooses shot instead of endlessly passing', () => {
  let a = setup().filter((q) => q.team === 1 || q.i === 0);
  a[10].g.position = { x: 35, z: 0 };
  let f = new TacticalFSM(1);
  advance(f, a, { x: 35, z: 0 }, a[10], 1);
  assert.equal(f.decide().type, 'shot');
});
test('decision log compares options and is bounded and resettable', () => {
  let a = setup(),
    f = new TacticalFSM(1);
  advance(f, a, { x: 0, z: 0 }, a[6], 1);
  for (let i = 0; i < 55; i++) f.decide();
  assert.equal(f.decisionLog.length, 48);
  assert.ok(f.decisionLog[0].options.length >= 1);
  assert.ok(f.decisionLog[0].options.every((x) => Number.isFinite(x.score)));
  f.reset();
  assert.equal(f.decisionLog.length, 0);
});

test('match context adjusts defensive block without ignoring fatigue', () => {
  let base = {
    team: 0,
    matchScore: [0, 1],
    elapsed: 165,
    durationSeconds: 180,
    stamina: 0.8,
    dominance: 0.5,
  };
  assert.equal(tacticalProfile(base).block, 'alto');
  assert.equal(tacticalProfile({ ...base, matchScore: [1, 0] }).block, 'bajo');
  assert.equal(tacticalProfile({ ...base, matchScore: [0, 0], dominance: 0.2 }).block, 'alto');
  assert.equal(tacticalProfile({ ...base, matchScore: [0, 0], stamina: 0.2 }).block, 'bajo');
});
test('advanced goalkeeper can trigger a chip in a clear shooting position', () => {
  let a = setup().filter((q) => q.team === 1 || q.i === 0);
  a[10].g.position = { x: 35, z: 0 };
  a.find((q) => q.team === 0 && q.i === 0).g.position = { x: 43, z: 4 };
  let f = new TacticalFSM(1);
  advance(f, a, { x: 35, z: 0 }, a[10], 1);
  let shot = f.decide();
  assert.equal(shot.type, 'shot');
  assert.equal(shot.shotStyle, 'vaselina');
  assert.ok(shot.lift > 5);
});
