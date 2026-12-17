import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1200);
await p.click('[data-open=play]');
await p.click('#start');
let ui = await p.evaluate(() => ({
  home: document.querySelector('#homeBadge').textContent,
  away: document.querySelector('#awayBadge').textContent,
  clock: document.querySelector('#clock').textContent,
  score: document.querySelector('#score').textContent,
  panel: document.querySelector('#controlledPanel').textContent,
  map: document.querySelector('#minimap').getBoundingClientRect().toJSON(),
}));
console.log('HUD INICIAL', JSON.stringify(ui));
assert.equal(ui.home, 'RIV');
assert.equal(ui.away, 'ATL');
assert.equal(ui.clock, '00:00');
assert.equal(ui.score, '0 - 0');
assert.ok(ui.panel.includes('CONTROLADO'));
assert.ok(ui.panel.includes('DELANTERO'));
assert.ok(ui.map.width <= 150);
assert.equal(await p.locator('.card-chip').count(), 0);
await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(340, 1 / 60, 10);
});
assert.equal(await p.locator('#controlledPanel').evaluate((e) => e.classList.contains('hud-idle')), true);
await p.keyboard.down('x');
await p.waitForTimeout(100);
await p.evaluate(() => __footballDebug.simulate(2));
assert.equal(await p.locator('#powerMeter').isVisible(), true);
assert.equal(await p.locator('#controlledPanel').evaluate((e) => e.classList.contains('hud-idle')), false);
await p.keyboard.up('x');
await p.evaluate(() => __footballDebug.simulate(2));
assert.equal(await p.locator('#powerMeter').isVisible(), false);
console.log('PANEL: ocultación automática y potencia visible solo durante carga');
let cards = await p.evaluate(() => {
  let d = __footballDebug;
  d.testCaution(0, 4);
  d.testCaution(0, 4);
  d.testCaution(1, 4);
  d.simulate(1);
  return {
    home: document.querySelector('#homeCards').innerText,
    away: document.querySelector('#awayCards').innerText,
    red: d.officials().dismissed.length,
    labels: [
      document.querySelector('#homeCards').getAttribute('aria-label'),
      document.querySelector('#awayCards').getAttribute('aria-label'),
    ],
  };
});
console.log('TARJETAS', cards);
assert.equal(cards.home, '2\n1');
assert.equal(cards.away, '1');
assert.equal(cards.red, 1);
assert.ok(cards.labels[0].includes('2 amarillas y 1 rojas'));
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testClock(10, 0.01);
  d.simulate(30, 1 / 60, 1);
});
let clock = await p.locator('#clock').textContent();
assert.ok(clock.includes('+'), clock);
console.log('TIEMPO AÑADIDO', clock);
for (let size of [
  { width: 390, height: 844 },
  { width: 800, height: 600 },
]) {
  await p.setViewportSize(size);
  await p.evaluate(() => __footballDebug.simulate(2));
  let dims = await p.evaluate(() => {
    let ids = ['clock', 'homeBadge', 'score', 'awayBadge', 'minimap'];
    return ids.map((x) => ({ id: x, ...document.getElementById(x).getBoundingClientRect().toJSON() }));
  });
  assert.ok(dims.every((q) => q.left >= 0 && q.right <= size.width && q.top >= 0 && q.bottom <= size.height));
  console.log(
    'RESPONSIVE',
    size,
    JSON.stringify(dims.map((x) => [x.id, Math.round(x.width), Math.round(x.height)])),
  );
}
assert.deepEqual(errors, []);
await b.close();
