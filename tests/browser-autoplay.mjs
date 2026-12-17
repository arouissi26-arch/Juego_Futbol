import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let seedValue = Number(process.argv[3] || 20261104);
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] });
let p = await b.newPage({ viewport: { width: 1000, height: 700 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
await p.evaluate((seed) => {
  Math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}, seedValue);
await p.keyboard.press('F2');
await p.waitForFunction(() => __footballDebug.autoplayReport()?.status === 'en curso');
assert.equal(await p.locator('#cameraDebug').isVisible(), true);
let initial = await p.evaluate(() => __footballDebug.autoplayReport());
assert.equal(initial.acceleration, 4);
await p.waitForTimeout(1200);
let progress = await p.evaluate(() => __footballDebug.autoplayReport());
assert.ok(progress.simulatedSeconds > initial.simulatedSeconds);
console.log('OK F2 activa IA contra IA y F1; avanza en tiempo real');
let result = await p.evaluate((seed) => {
  Math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  __footballDebug.autoplayStart();
  for (let i = 0; i < 70 && __footballDebug.autoplayReport().status !== 'completo'; i++)
    __footballDebug.simulate(1200, 1 / 60, 30);
  return __footballDebug.autoplayReport();
}, seedValue);
assert.equal(result.status, 'completo');
assert.ok(result.simulatedSeconds >= 299.9 && result.simulatedSeconds < 300.1);
assert.ok(result.samples >= 400); // substitution animations stop sampling while the match clock advances
assert.ok(result.passes[0] > 0 && result.passes[1] > 0);
assert.ok(result.possession[0] > 0 && result.possession[1] > 0);
assert.deepEqual(errors, []);
console.log('RESULTADO', JSON.stringify(result));
console.log('PANEL', JSON.stringify(await p.locator('#cameraDebug').textContent()));
await b.close();
