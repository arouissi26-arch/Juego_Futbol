import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
let result = await p.evaluate(
  (team) => {
    let side = team === 1 ? 1 : -1,
      scorer = 1 - team;
    let rows = [];
    for (let z of [0, 1.4, 2.6, 3.1])
      for (let speed of [18, 25, 30])
        for (let y of [0.3, 1.3])
          for (let seed0 = 1; seed0 <= 3; seed0++) {
            let seed = seed0;
            Math.random = () => {
              seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
              return seed / 4294967296;
            };
            let d = __footballDebug,
              players = [{ team, i: 0, x: side * 49, z: 0 }];
            for (let t of [0, 1])
              for (let i = 1; i <= 10; i++)
                players.push({ team: t, i, x: 0, z: (i % 2 ? 1 : -1) * (24 + i * 0.7) });
            d.testSetup({
              players,
              ball: [side * 38, y, 0],
              velocity: [side * speed, 0, (speed * z) / 14.5],
              lastTouch: scorer,
              cooldown: 20,
            });
            let blocked = false,
              goal = false,
              caught = false;
            for (let i = 0; i < 100; i++) {
              d.simulate(1);
              let s = d.getState();
              if (s.score[scorer]) {
                goal = true;
                break;
              }
              if (s.owner === team) {
                blocked = true;
                caught = true;
                break;
              }
              if (s.velocity[0] * side < -1) {
                blocked = true;
                break;
              }
              if (s.restart) break;
            }
            rows.push({ z, speed, y, seed: seed0, blocked, caught, goal });
          }
    return rows;
  },
  Number(process.argv[3] || 1),
);
console.log(
  'RESULT',
  JSON.stringify({
    total: result.length,
    blocked: result.filter((x) => x.blocked).length,
    caught: result.filter((x) => x.caught).length,
    goals: result.filter((x) => x.goal).length,
    other: result.filter((x) => !x.goal && !x.blocked).length,
    byZ: [0, 1.4, 2.6, 3.1].map((z) => ({
      z,
      goals: result.filter((x) => x.z === z && x.goal).length,
      saved: result.filter((x) => x.z === z && x.blocked).length,
    })),
    errors,
  }),
);
await b.close();
