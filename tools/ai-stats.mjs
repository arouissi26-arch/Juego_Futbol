// Estadísticas medias IA contra IA por modo: node tools/ai-stats.mjs [semillas=4] [modos=f11,sala,m3]
import { createMatch, step } from '../src/sim/match.js';
const n = +(process.argv[2] || 4);
const modes = (process.argv[3] || 'f11,sala,m3,m2,m1').split(',');
const out = {};
for (const mode of modes) {
  const a = {
    goals: 0,
    shots: 0,
    onTarget: 0,
    passes: 0,
    passOk: 0,
    tackles: 0,
    fouls: 0,
    saves: 0,
    dribbles: 0,
    cuts: 0,
    lost: 0,
  };
  for (let s = 1; s <= n; s++) {
    const m = createMatch({ mode, seed: 100 + s });
    let owner = -1;
    while (m.phase !== 'end' && m.tick < 60 * 60 * 15) {
      step(m);
      for (const e of m.events)
        if (e.t === 'dribble') {
          a.dribbles++;
          if (e.cut) a.cuts++;
        }
      const o = m.ball.owner;
      if (owner >= 0 && o >= 0 && o !== owner && m.players[o].team !== m.players[owner].team) a.lost++;
      if (o >= 0 || m.ball.held >= 0) owner = o >= 0 ? o : owner;
    }
    const st = m.stats;
    a.goals += m.score[0] + m.score[1];
    for (const k of ['shots', 'onTarget', 'passes', 'passOk', 'tackles', 'fouls', 'saves'])
      a[k] += (st[k]?.[0] ?? 0) + (st[k]?.[1] ?? 0);
  }
  const r = {};
  for (const k in a) r[k] = +(a[k] / n).toFixed(1);
  r.passPct = +((100 * a.passOk) / Math.max(1, a.passes)).toFixed(1);
  out[mode] = r;
}
console.log(JSON.stringify(out, null, 0).replace(/},/g, '},\n'));
