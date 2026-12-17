import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
let rows = await p.evaluate(() => {
  let d = __footballDebug,
    out = [];
  for (let team of [0, 1])
    for (let dist of [4, 8, 14, 24])
      for (let z of [0, 1.5, 2.8])
        for (let y of [0.3, 1.4])
          for (let speed of [20, 28]) {
            let side = team ? 1 : -1,
              ps = [{ team, i: 0, x: side * 49, z: 0 }];
            for (let t of [0, 1])
              for (let i = 1; i <= 10; i++)
                ps.push({ team: t, i, x: 0, z: (i % 2 ? 1 : -1) * (25 + i * 0.5) });
            Math.random = () => 0.5;
            d.testSetup({
              players: ps,
              ball: [side * (49 - dist), y, 0],
              velocity: [side * speed, 0, (speed * z) / dist],
              lastTouch: 1 - team,
              cooldown: 20,
            });
            let saved = false,
              goal = false,
              dive = false,
              caught = false;
            for (let i = 0; i < 150; i++) {
              d.simulate(1, 1 / 60, 30);
              let st = d.getState(),
                k = d.keepers().find((q) => q.team === team);
              dive ||= k.mode === 'dive';
              if (st.score[1 - team]) {
                goal = true;
                break;
              }
              if (st.owner === team) {
                saved = true;
                caught = true;
                break;
              }
              if (st.velocity[0] * side < -1) {
                saved = true;
                break;
              }
              if (st.restart) break;
            }
            out.push({ team, dist, z, y, speed, goal, saved, caught, dive });
          }
  return out;
});
console.log(
  JSON.stringify({
    total: rows.length,
    saved: rows.filter((q) => q.saved).length,
    caught: rows.filter((q) => q.caught).length,
    goals: rows.filter((q) => q.goal).length,
    dives: rows.filter((q) => q.dive).length,
    byDist: [4, 8, 14, 24].map((dist) => ({
      dist,
      saved: rows.filter((q) => q.dist === dist && q.saved).length,
      goals: rows.filter((q) => q.dist === dist && q.goal).length,
      dives: rows.filter((q) => q.dist === dist && q.dive).length,
    })),
    rows,
  }),
);
assert.deepEqual(errors, []);
await b.close();
