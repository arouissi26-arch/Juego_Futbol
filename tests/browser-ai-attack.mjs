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
let rows = [];
for (let seed0 = 1; seed0 <= 10; seed0++) {
  let r = await p.evaluate((seed0) => {
    let d = __footballDebug,
      seed = seed0;
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let shape = [
        [-49, 0],
        [-28, -14],
        [-30, -5],
        [-30, 5],
        [-28, 14],
        [-16, -10],
        [-17, 0],
        [-16, 10],
        [-4, -10],
        [-5, 0],
        [-4, 10],
      ],
      ps = [];
    for (let t of [0, 1])
      for (let i = 0; i <= 10; i++) {
        let [x, z] = shape[i];
        ps.push({ team: t, i, x: t === 0 ? x : -x, z: t === 0 ? z : -z });
      }
    ps.push({ team: 1, i: 7, x: 7, z: 0 });
    d.testSetup({ players: ps, owner: [1, 7], ball: [6.35, 0.2, 0], decision: 0, cooldown: 0 });
    let min = 100,
      own = 0,
      turnovers = 0,
      prev = 1;
    for (let i = 0; i < 1200; i++) {
      d.simulate(1, 1 / 60, 30);
      let st = d.getState();
      if (st.owner === 1) {
        own++;
        min = Math.min(min, st.ball[0]);
      }
      if (st.owner === 0 && prev !== 0) turnovers++;
      if (st.owner !== null) prev = st.owner;
    }
    return { seed: seed0, minX: min, ownership: own, turnovers, score: d.getState().score };
  }, seed0);
  await p.click('#pauseButton');
  await p.click('#statsButton');
  let stats = await p.locator('#card .row').allTextContents(),
    line = stats.find((s) => s.includes('Tiros'));
  r.shots = Number(line.match(/Tiros\s*(\d+)/)?.[1] ?? -1);
  await p.click('#backPause');
  await p.click('#resume');
  rows.push(r);
}
console.log(
  JSON.stringify({
    total: rows.length,
    shots: rows.reduce((s, r) => s + r.shots, 0),
    withShot: rows.filter((r) => r.shots > 0).length,
    area: rows.filter((r) => r.minX <= -36).length,
    rows,
  }),
);
assert.ok(rows.filter((r) => r.shots > 0).length >= 5, 'El rival apenas finaliza en ataques preparados');
assert.deepEqual(errors, []);
await b.close();
