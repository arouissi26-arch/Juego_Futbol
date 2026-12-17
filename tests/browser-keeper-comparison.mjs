import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } });
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
let r = await p.evaluate(() => {
  let rows = [];
  for (let z of [0, 1.3, 2.4, 3.1])
    for (let y of [0.4, 1.3])
      for (let seed0 of [1, 2, 3]) {
        let seed = seed0;
        Math.random = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        __footballDebug.testSetup();
        __footballDebug.keeperShot(1, z, y, 0);
        let saved = false,
          goal = false;
        for (let i = 0; i < 100; i++) {
          __footballDebug.simulate(1);
          let s = __footballDebug.getState();
          if (s.owner === 1 || s.velocity[0] < 0) saved = true;
          if (s.score[0]) {
            goal = true;
            break;
          }
        }
        rows.push({ z, y, seed: seed0, saved: saved && !goal, goal });
      }
  return rows;
});
console.log(
  JSON.stringify({
    total: r.length,
    saved: r.filter((x) => x.saved).length,
    goals: r.filter((x) => x.goal).length,
    rows: r,
  }),
);
await b.close();
