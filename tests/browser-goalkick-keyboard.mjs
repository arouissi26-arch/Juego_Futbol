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
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup({
    players: [
      { team: 0, i: 0, x: -49, z: 0 },
      { team: 0, i: 4, x: -28, z: 0 },
    ],
    ball: [-53, 0.2, 10],
  });
  d.out(-53, 10, 1);
  d.simulate(1);
});
assert.equal(await p.evaluate(() => __footballDebug.getState().restart.type), 'SAQUE DE PUERTA');
await p.keyboard.press('x');
let after = await p.evaluate(() => {
  let d = __footballDebug;
  for (let i = 0; i < 1800 && d.getState().restart; i++) d.simulate(1, 1 / 60, 30);
  return { state: d.getState(), last: d.lastGoalKick(), selected: d.selectedPlayer() };
});
console.log(
  'TECLADO REAL',
  JSON.stringify({
    restart: after.state.restart?.type,
    velocity: after.state.velocity,
    last: after.last,
    selected: after.selected,
  }),
);
assert.equal(after.state.restart, null);
assert.ok(after.last);
assert.ok(Math.hypot(after.state.velocity[0], after.state.velocity[2]) > 5);
assert.deepEqual(errors, []);
await b.close();
