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
  let all = [];
  for (let scenario = 0; scenario < 3; scenario++)
    for (let seed0 = 1; seed0 <= 30; seed0++) {
      let seed = seed0;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let d = __footballDebug;
      let coords = scenario === 0 ? [12, 0] : scenario === 1 ? [17, 4] : [22, -4];
      let players = [
        { team: 0, i: 10, x: 0, z: 0 },
        { team: 0, i: 8, x: coords[0], z: coords[1], vz: scenario === 1 ? 1 : 0 },
      ];
      if (scenario === 2) players.push({ team: 1, i: 3, x: 14, z: -3 + [-4, -2, 0, 2, 4][seed0 % 5] });
      d.testSetup({ players, owner: [0, 10], controlled: 10, ball: [0.65, 0.2, 0], cooldown: 20 });
      d.testChargeRelease('x', 0.65, 1, 0);
      d.simulate(1);
      let intent = d.passIntent()?.receiver,
        selected = d.selectedPlayer().i,
        received = false,
        other = false,
        frames = 0;
      for (let i = 0; i < 210; i++) {
        d.simulate(1);
        let state = d.getState();
        if (state.owner !== null) {
          received = state.owner === 0 && d.selectedPlayer().i === 8;
          other = !received;
          frames = i;
          break;
        }
      }
      all.push({ scenario, seed: seed0, intent, selected, received, other, frames });
    }
  return all;
});
let groups = [0, 1, 2].map((s) => {
  let rows = r.filter((x) => x.scenario === s);
  return {
    scenario: s,
    attempts: rows.length,
    targeted: rows.filter((x) => x.intent === 8).length,
    immediateSelected: rows.filter((x) => x.selected === 8).length,
    received: rows.filter((x) => x.received).length,
    other: rows.filter((x) => x.other).length,
  };
});
console.log('RESULT', JSON.stringify({ groups, total: r.filter((x) => x.received).length, errors }));
await b.close();
