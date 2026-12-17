import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1700);
await p.click('[data-open=play]');
await p.click('#start');
let r = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'PENALTI', 40, 0);
  d.testClock(0, -1);
  d.testChargeRelease('b', 0.5, 0, 0);
  d.simulate(1);
  let start = { clock: d.clockInfo(), state: d.getState() };
  d.simulate(1);
  let flying = { clock: d.clockInfo(), state: d.getState() };
  d.simulate(180);
  return { start, flying, end: d.clockInfo() };
});
console.log(JSON.stringify({ start: r.start.clock, flying: r.flying.clock, end: r.end }));
assert.equal(r.start.clock.penaltyInFlight, true);
assert.equal(r.flying.clock.halfDone, false);
assert.equal(r.end.halfDone, true);
assert.deepEqual(errors, []);
await b.close();
