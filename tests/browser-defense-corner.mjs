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
const corner = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'CÓRNER', 52, 33);
  d.simulate(900);
  let before = d.testPlayers(),
    r1 = d.getState().restart;
  d.simulate(360);
  let after = d.testPlayers(),
    r2 = d.getState().restart;
  let movements = before
    .filter((q) => !(q.team === 0 && q.i === r1.taker))
    .map((q) => {
      let p = after.find((x) => x.team === q.team && x.i === q.i);
      return Math.hypot(q.x - p.x, q.z - p.z);
    });
  return {
    r1: r1?.type,
    time1: r1?.time,
    r2: r2?.type,
    time2: r2?.time,
    mean: movements.reduce((a, b) => a + b, 0) / movements.length,
    max: Math.max(...movements),
    over1: movements.filter((d) => d > 1).length,
    ball: d.getState().ball,
  };
});
console.log('CÓRNER', JSON.stringify(corner));
await p.keyboard.down('ArrowRight');
await p.keyboard.down('Shift');
let sprints = await p.evaluate(() => {
  let out = [];
  for (let seed0 = 1; seed0 <= 12; seed0++) {
    let seed = seed0;
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let d = __footballDebug;
    d.testSetup({
      players: [
        { team: 0, i: 10, x: 0, z: 0 },
        { team: 1, i: 3, x: 10, z: 0 },
        { team: 1, i: 4, x: 18, z: 5 },
        { team: 1, i: 6, x: 22, z: -5 },
      ],
      owner: [0, 10],
      controlled: 10,
      ball: [0.65, 0.2, 0],
      lastTouch: 0,
    });
    let stopped = null,
      max = 0,
      reason = '';
    for (let i = 0; i < 360; i++) {
      d.simulate(1);
      let state = d.getState(),
        player = d.testPlayers().find((q) => q.team === 0 && q.i === 10);
      max = Math.max(max, player.x);
      if (state.owner !== 0) {
        stopped = i / 60;
        reason = state.restart?.type || String(state.owner);
        break;
      }
      if (state.restart) {
        reason = state.restart.type;
        break;
      }
    }
    out.push({ seed: seed0, stopped, max, reason });
  }
  return out;
});
await p.keyboard.up('Shift');
await p.keyboard.up('ArrowRight');
console.log('SPRINT', JSON.stringify(sprints));
console.log(
  'RESUMEN',
  JSON.stringify({
    stopped: sprints.filter((x) => x.stopped !== null).length,
    medianMax: sprints.map((x) => x.max).sort((a, b) => a - b)[6],
  }),
);
assert.deepEqual(errors, []);
await b.close();
