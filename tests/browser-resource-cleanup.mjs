import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1300);
await p.click('[data-open=play]');
await p.click('#start');
let r = await p.evaluate(() => {
  let d = __footballDebug,
    out = [];
  for (let i = 0; i < 4; i++) {
    d.testSetup();
    d.restart(0, 'SAQUE DE BANDA', 0, 34);
    let q = d.testQueueSub(0, 9, 13);
    if (q !== null) throw Error(q);
    d.simulate(1000, 1 / 60, 40);
    if (d.subInfo().used[0] !== 1) throw Error('cambio incompleto');
    out.push(d.resourceInfo());
  }
  d.testSetup();
  out.push(d.resourceInfo());
  return out;
});
console.log('TEXTURAS DE SUPLENTES', JSON.stringify(r));
assert.deepEqual(
  r.map((x) => x.individualKitLive),
  [1, 1, 1, 1, 0],
);
assert.equal(r.at(-1).individualKitCreated, r.at(-1).individualKitDisposed);
assert.deepEqual(errors, []);
await b.close();
