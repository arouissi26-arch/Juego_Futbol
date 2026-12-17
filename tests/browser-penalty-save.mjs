import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1300);
await p.click('[data-open=play]');
await p.click('#start');
for (let half of [1, -1]) {
  await p.evaluate((half) => {
    let d = __footballDebug;
    d.testSetup();
    d.testHalf(half);
    Math.random = () => 0.95;
    d.restart(1, 'PENALTI', 0, 0);
    d.testPenaltyTime(0.02);
    d.simulate(3, 1 / 60, 5);
  }, half);
  let key = half === 1 ? 'q' : 'p';
  await p.keyboard.down(key);
  let report = await p.evaluate(() => {
    let d = __footballDebug,
      trace = [];
    for (let i = 0; i < 50; i++) {
      d.simulate(1, 1 / 60, 10);
      let s = d.getState();
      trace.push({
        owner: s.owner,
        velocity: s.velocity,
        score: s.score,
        ball: s.ball,
        info: d.penaltyInfo(),
      });
      if (s.owner || s.restart) break;
    }
    return trace;
  });
  await p.keyboard.up(key);
  console.log('SAVE', half, JSON.stringify(report.at(-1)));
  assert.ok(report.some((s) => s.velocity[0] * half > 0 || s.owner === 0));
  assert.deepEqual(report.at(-1).score, [0, 0]);
}
assert.deepEqual(errors, []);
await b.close();
