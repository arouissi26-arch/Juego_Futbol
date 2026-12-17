import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1000, height: 700 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1700);
await p.click('[data-open=play]');
await p.click('#start');
let r = await p.evaluate(() => {
  __footballDebug.simulate(3);
  return __footballDebug.officialBatchComparison();
});
console.log('RENDER MISMA ESCENA', JSON.stringify(r));
assert.ok(r.batched.calls < r.unbatched.calls, JSON.stringify(r));
assert.ok(r.parts > r.batches);
assert.deepEqual(errors, []);
await b.close();
