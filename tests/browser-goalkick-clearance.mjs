import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  err = [];
p.on('pageerror', (e) => err.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
let rows = await p.evaluate(() => {
  let d = __footballDebug,
    rows = [];
  for (let half of [1, -1])
    for (let team of [0, 1])
      for (let spread of [0, 8, 16]) {
        let side = (team === 0 ? -1 : 1) * half,
          spot = 47.5 * side,
          ps = [];
        for (let t of [0, 1]) for (let i = 0; i <= 10; i++) ps.push({ team: t, i, x: 0, z: (i - 5) * 4 });
        for (let i = 1; i <= 10; i++)
          ps.push({ team: 1 - team, i, x: side * (45 + (i % 3) * 2), z: (i % 2 ? 1 : -1) * spread });
        ps.push({ team, i: 0, x: side * 49, z: 0 });
        d.testSetup({ players: ps });
        d.testHalf(half);
        d.out(side * 53, 10, 1 - team);
        d.simulate(1);
        if (team === 0) d.testChargeRelease('x', 0.15, -side, 0);
        let wait = 0,
          st;
        for (; wait < 1800; wait++) {
          d.simulate(1, 1 / 60, 30);
          st = d.getState();
          if (!st.restart) break;
        }
        rows.push({
          half,
          team,
          spread,
          wait,
          restart: st.restart?.type || null,
          inside: st.restart?.opponents.filter((q) => q.x * side > 36 && Math.abs(q.z) < 20.16).length ?? 0,
          record: d.lastGoalKick(),
        });
      }
  return rows;
});
console.log(
  JSON.stringify(rows.map(({ record, ...rest }) => ({ ...rest, opponents: record?.opponents?.length }))),
);
for (const r of rows) {
  assert.equal(r.restart, null, JSON.stringify(r));
  assert.ok(r.wait < 900, JSON.stringify(r));
  assert.ok(r.record.opponents.every((q) => q.x * r.record.side <= 36 || Math.abs(q.z) >= 20.16));
}
assert.deepEqual(err, []);
await b.close();
