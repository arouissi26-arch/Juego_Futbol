import test from 'node:test';
import assert from 'node:assert/strict';
import { kickoffLayout, kickoffReady } from '../kickoff-rules.js';
const p = (team, i, x, z) => ({ team, i, home: { x, z }, g: { position: { x, z } } });
for (const half of [1, -1])
  for (const team of [0, 1])
    test(`kickoff layout respects both halves and circle: team ${team}, half ${half}`, () => {
      let attack = (t) => (t === 0 ? 1 : -1) * half,
        players = [
          p(0, 10, 0, 0),
          p(0, 9, 1, 0),
          p(0, 1, -30 * half, 10),
          p(1, 10, 0, 0),
          p(1, 9, -1, 0),
          p(1, 1, 30 * half, -10),
        ],
        taker = players.find((q) => q.team === team && q.i === 10);
      let layout = kickoffLayout(players, team, taker, attack);
      assert.equal(layout.size, players.length - 1);
      for (const [q, v] of layout) {
        assert.ok(v.x * attack(q.team) <= 0);
        assert.ok(Math.hypot(v.x, v.z) >= (q.team === team ? 2.6 : 9.5) - 1e-9);
        q.g.position = { ...v };
      }
      taker.g.position = { x: -attack(team) * 0.7, z: 0 };
      assert.ok(kickoffReady(players, team, taker, attack));
      let opponent = players.find((q) => q.team !== team);
      opponent.g.position = { x: 0, z: 0 };
      assert.equal(kickoffReady(players, team, taker, attack), false);
    });
