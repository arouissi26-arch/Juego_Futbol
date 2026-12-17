import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
for (let press of [false, true]) {
  await p.evaluate(() => {
    let d = __footballDebug;
    d.testSetup();
    d.crossScenario();
    d.testChargeRelease('v', 0.5, 0, -1);
    d.simulate(1);
    if (!d.testHeaderApproach()) throw Error('no aerial cross');
  });
  if (press) await p.keyboard.down('c');
  let result = await p.evaluate(() => {
    let d = __footballDebug;
    let trace = [];
    for (let i = 0; i < 20; i++) {
      d.simulate(1);
      let a = d.getState();
      trace.push({
        ball: a.ball,
        velocity: a.velocity,
        owner: a.owner,
        notice: document.body.innerText.includes('¡REMATE DE CABEZA!'),
      });
      if (trace.at(-1).notice) break;
    }
    return trace;
  });
  if (press) await p.keyboard.up('c');
  let hit = result.some((x) => x.notice);
  console.log('HEADER', press, JSON.stringify(result));
  assert.equal(hit, press);
}
assert.deepEqual(errors, []);
await b.close();
