import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1000, height: 700 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href));
await p.waitForTimeout(1200);
await p.click('[data-open=play]');
await p.click('#start');
assert.equal(await p.locator('#presentationOverlay').isVisible(), true);
assert.equal(await p.locator('#clock').innerText(), '00:00');
await p.locator('#presentationSkip').click();
assert.equal(await p.locator('#presentationOverlay').isVisible(), false);
await p.keyboard.press('x');
await p.waitForTimeout(900);
assert.equal(await p.locator('#hud').isVisible(), true);
assert.deepEqual(errors, []);
console.log('HTML normal: intro visible, botón saltar funcional, inicio con X');
await b.close();
