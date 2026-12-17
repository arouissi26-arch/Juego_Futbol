import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
let rows = await p.evaluate(() => {
  let d = __footballDebug,
    rows = [];
  for (let dist of [6, 12, 20, 28])
    for (let mode of ['still', 'toward', 'away', 'lateral'])
      for (let seed0 = 1; seed0 <= 5; seed0++) {
        let seed = seed0;
        Math.random = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        let ps = [];
        for (let t of [0, 1])
          for (let i = 0; i <= 10; i++) ps.push({ team: t, i, x: t === 0 ? -49 : 40, z: (i - 5) * 5 });
        let v =
          mode === 'toward'
            ? { vx: 4, vz: 0 }
            : mode === 'away'
              ? { vx: -4, vz: 0 }
              : mode === 'lateral'
                ? { vx: 0, vz: 4 }
                : { vx: 0, vz: 0 };
        ps.push({ team: 1, i: 7, x: 15, z: 0 }, { team: 1, i: 8, x: 15 - dist, z: 0, ...v });
        d.testSetup({ players: ps, owner: [1, 7], ball: [14.35, 0.2, 0], decision: 100, cooldown: 10 });
        d.testAIPass(1, 7, 8);
        let outcome = 'miss',
          who = null;
        for (let i = 0; i < 240; i++) {
          d.simulate(1, 1 / 60, 30);
          let q = d.ownerPlayer();
          if (q || d.getState().restart) {
            who = q;
            outcome = q?.team === 1 && q.i === 8 ? 'received' : q ? 'other' : 'out';
            break;
          }
        }
        rows.push({ dist, mode, seed: seed0, outcome, who });
      }
  return rows;
});
console.log(
  JSON.stringify({
    total: rows.length,
    received: rows.filter((q) => q.outcome === 'received').length,
    breakdown: [6, 12, 20, 28].map((dist) => ({
      dist,
      received: rows.filter((q) => q.dist === dist && q.outcome === 'received').length,
    })),
    byMode: ['still', 'toward', 'away', 'lateral'].map((mode) => ({
      mode,
      received: rows.filter((q) => q.mode === mode && q.outcome === 'received').length,
    })),
    rows,
  }),
);
assert.ok(
  rows.filter((q) => q.outcome === 'received').length >= 75,
  'Fallan demasiados pases sin rivales próximos',
);
assert.deepEqual(errors, []);
await b.close();
