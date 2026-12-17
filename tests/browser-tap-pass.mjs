import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1700);
await p.click('[data-open=play]');
await p.click('#start');
let r = await p.evaluate(() => {
  let rows = [];
  for (let distance of [10, 18, 26])
    for (let seed0 = 1; seed0 <= 20; seed0++) {
      let seed = seed0;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let d = __footballDebug;
      let others = [];
      for (let t of [0, 1])
        for (let i = 1; i <= 10; i++)
          if (!(t === 0 && (i === 10 || i === 8)))
            others.push({ team: t, i, x: t === 0 ? -45 : 45, z: (i - 5) * 6 });
      d.testSetup({
        players: [...others, { team: 0, i: 10, x: 0, z: 0 }, { team: 0, i: 8, x: distance, z: 2 }],
        owner: [0, 10],
        controlled: 10,
        ball: [0.65, 0.2, 0],
        cooldown: 20,
      });
      d.testChargeRelease('x', 0.05, 1, 0);
      d.simulate(1);
      let launch = d.getState(),
        chosen = d.selectedPlayer().i,
        received = false,
        other = false,
        frame = 0;
      for (let i = 0; i < 240; i++) {
        d.simulate(1);
        let s = d.getState();
        if (s.owner !== null) {
          received = s.owner === 0 && d.selectedPlayer().i === 8;
          other = !received;
          frame = i;
          break;
        }
      }
      rows.push({
        distance,
        seed: seed0,
        received,
        other,
        frame,
        chosen,
        speed: Math.hypot(launch.velocity[0], launch.velocity[2]),
        vy: launch.velocity[1],
      });
    }
  return rows;
});
console.log(
  'RESULT',
  JSON.stringify({
    groups: [10, 18, 26].map((x) => {
      let v = r.filter((y) => y.distance === x);
      return {
        distance: x,
        total: v.length,
        received: v.filter((y) => y.received).length,
        meanFrames:
          v.filter((y) => y.received).reduce((a, b) => a + b.frame, 0) /
          Math.max(1, v.filter((y) => y.received).length),
        other: v.filter((y) => y.other).length,
        chosen: v.filter((y) => y.chosen === 8).length,
        speed: v[0].speed,
        vy: v[0].vy,
      };
    }),
    errors,
  }),
);
await b.close();
