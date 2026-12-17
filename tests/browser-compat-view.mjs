import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1100, height: 700 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
await p.click('#viewButton');
await p.waitForTimeout(1500);
assert.equal(await p.locator('#fallbackView').isVisible(), true);
await p.screenshot({ path: '/home/user/vista-compat-prueba.png' });
await p.evaluate(() => __footballDebug.give());
await p.keyboard.down('ArrowRight');
let a = await p.evaluate(() => __footballDebug.testPlayers().find((q) => q.team === 0 && q.i === 10).x);
await p.evaluate(() => __footballDebug.simulate(60));
let z = await p.evaluate(() => __footballDebug.testPlayers().find((q) => q.team === 0 && q.i === 10).x);
await p.keyboard.up('ArrowRight');
assert.ok(z > a + 1);
await p.keyboard.press('F3');
assert.equal(await p.locator('#fallbackView').isVisible(), false);
assert.deepEqual(errors, []);
console.log('OK vista 2D, movimiento real, regreso a 3D y sin errores', a, z);
await b.close();
