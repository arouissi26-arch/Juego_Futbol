import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
let rows = await p.evaluate(() => {
  let d = __footballDebug,
    out = [];
  for (let half of [1, -1])
    for (let dist of [10, 20, 30])
      for (let seed = 1; seed <= 4; seed++) {
        Math.random = () => 0.5;
        d.testSetup();
        d.testHalf(half);
        let side = -half,
          spot = side * 47.5,
          ps = [];
        for (let t of [0, 1])
          for (let i = 0; i <= 10; i++) ps.push({ team: t, i, x: t === 0 ? -side * 10 : 0, z: (i - 5) * 5 });
        ps.push(
          { team: 0, i: 0, x: spot - side, z: 0 },
          { team: 0, i: 4, x: spot - side * dist, z: 0 },
          { team: 1, i: 0, x: -side * 49, z: 0 },
        );
        d.testSetup({ players: ps, ball: [spot, 0.2, 0], cooldown: 20 });
        d.testHalf(half);
        d.out(side * 53, 10, 1);
        d.simulate(1, 1 / 60, 30);
        for (let i = 0; i < 1300 && d.getState().restart?.time > 0; i++) d.simulate(1, 1 / 60, 30);
        d.testChargeRelease('x', 0.1, -side, 0);
        d.simulate(1);
        let initial = d.getState(),
          selected = d.selectedPlayer(),
          result = 'none';
        for (let i = 0; i < 240; i++) {
          d.simulate(1, 1 / 60, 30);
          let owner = d.ownerPlayer();
          if (owner || d.getState().restart) {
            result = owner?.team === 0 && owner?.i === 4 ? 'target' : owner ? 'other' : 'restart';
            break;
          }
        }
        out.push({
          half,
          dist,
          seed,
          speed: Math.hypot(initial.velocity[0], initial.velocity[2]),
          selected: selected.i,
          result,
        });
      }
  return out;
});
console.log(
  JSON.stringify({ total: rows.length, target: rows.filter((x) => x.result === 'target').length, rows }),
);
assert.deepEqual(errors, []);
await b.close();
