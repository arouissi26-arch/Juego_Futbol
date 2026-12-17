import test from 'node:test';
import assert from 'node:assert/strict';
import { MatchObserver, personalityProfile } from '../match-intelligence.js';
import { TacticalFSM } from '../tactical-ai.js';
const p = (team, i, x, z) => ({
  team,
  i,
  name: `${team}-${i}`,
  g: { position: { x, z } },
  home: { x, z },
  vel: { x: 0, z: 0 },
  stamina: 1,
  personality: personalityProfile(i, team),
});
test('footballers have stable varied styles and bounded traits', () => {
  let a = personalityProfile(3, 0),
    b = personalityProfile(5, 0);
  assert.equal(a.style, 'agresivo');
  assert.ok(a.aggression > b.aggression);
  assert.ok(b.passing > a.passing);
  assert.deepEqual(personalityProfile(5, 0), b);
});
test('observer records possession, completed passes, shots and identified threat from actual events', () => {
  let m = new MatchObserver(),
    a = p(0, 5, 0, -20),
    mate = p(0, 7, 4, -22),
    enemy = p(1, 3, 10, 0),
    players = [a, mate, enemy],
    attack = () => 1;
  m.update({ players, owner: a, dt: 5, now: 5, attack });
  m.pass(a, 'Pase', 5);
  m.update({ players, owner: mate, dt: 0.1, now: 5.1, attack });
  m.shot(a);
  let sc = m.read(1, players, { x: 0, z: 0 });
  assert.equal(sc.focus, -1);
  assert.equal(sc.dominant, a);
  assert.equal(m.record(a).completed, 1);
  assert.equal(m.record(a).shots, 1);
});
test('pass success estimate has minimum samples and changes preference only within limits', () => {
  let m = new MatchObserver(),
    a = p(1, 5, 0, 0),
    b = p(1, 7, 6, 0),
    players = [a, b, p(0, 3, 10, 0)];
  for (let i = 0; i < 3; i++) {
    m.pass(a, 'Combinación', i);
    m.update({ players, owner: b, dt: 0.1, now: i + 0.1, attack: () => 1 });
  }
  assert.equal(m.read(1, players, { x: 0, z: 0 }).playBias['Combinación'], 2);
  m.reset();
  assert.equal(Object.keys(m.read(1, players, { x: 0, z: 0 }).playBias).length, 0);
});
test('observer flags a defender passed after a genuine close encounter', () => {
  let m = new MatchObserver(),
    a = p(1, 9, 0, 0),
    d = p(0, 3, 1, 0),
    players = [a, d];
  m.update({ players, owner: a, dt: 0.5, now: 1, attack: () => 1 });
  a.g.position.x = 5;
  m.update({ players, owner: a, dt: 0.5, now: 1.5, attack: () => 1 });
  assert.equal(m.record(d).beaten, 1);
});
test('passing and shooting personalities influence the decision utilities, not guarantees', () => {
  let a = p(1, 5, 30, 0),
    friend = p(1, 7, 32, 8),
    enemy = p(0, 0, 49, 4),
    others = [p(0, 1, 47, 18), p(0, 2, 46, -20)],
    players = [a, friend, enemy, ...others],
    f = new TacticalFSM(1);
  let run = (personality) => {
    a.personality = personality;
    f.update({ players, ball: a.g.position, owner: a, lastTouch: 1, attack: 1, dt: 0.1 });
    f.decide();
    return f.decisionLog.at(-1).options;
  };
  let passes = run({ ...personalityProfile(5, 1), passing: 0.1, finishing: 0.1, risk: 0.5 }),
    striker = run({ ...personalityProfile(5, 1), passing: 0.9, finishing: 0.9, risk: 0.5 });
  assert.ok(striker.find((q) => q.type === 'pass').score > passes.find((q) => q.type === 'pass').score);
  assert.ok(striker.find((q) => q.type === 'shot').score > passes.find((q) => q.type === 'shot').score);
});
