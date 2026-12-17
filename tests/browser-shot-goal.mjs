import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
await p.evaluate(() => {
  Math.random = () => 0.5;
  __footballDebug.testSetup({
    players: [
      { team: 0, i: 10, x: 42, z: 0 },
      { team: 1, i: 0, x: 49, z: 12 },
      ...Array.from({ length: 10 }, (_, i) => ({ team: 1, i: i + 1, x: 0, z: -25 + i * 5 })),
    ],
    owner: [0, 10],
    controlled: 10,
    ball: [42.65, 0.2, 0],
    cooldown: 20,
  });
});
await p.keyboard.down('ArrowRight');
await p.keyboard.down('b');
await p.waitForTimeout(170);
await p.keyboard.up('b');
let r = await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(1);
  let velocity = d.getState().velocity;
  d.simulate(120);
  return { velocity, state: d.getState() };
});
await p.keyboard.up('ArrowRight');
assert.ok(r.velocity[0] > 5);
assert.equal(
  r.state.score[0],
  1,
  JSON.stringify({ score: r.state.score, velocity: r.velocity, ball: r.state.ball }),
);
assert.deepEqual(errors, []);
console.log('OK gol de tiro manual en situación despejada', r.velocity, r.state.score);
await b.close();
