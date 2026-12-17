import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
let card = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul(0, 0, true);
  d.simulate(1);
  return { o: d.officials(), s: d.getState() };
});
console.log('AMARILLA', JSON.stringify(card.o));
assert.equal(card.s.restart?.type, 'TIRO LIBRE DIRECTO');
assert.ok(card.o.events.some((e) => e.kind === 'amarilla'));
assert.equal(card.o.referee.signal, 'card');
assert.equal(card.o.referee.card, true);
assert.equal(card.o.panel.text, 'TARJETA AMARILLA');
await p.evaluate(() => {
  __footballDebug.cameraAdvance(60);
});
await p.waitForTimeout(500);
await p.screenshot({ path: '/home/user/arbitro-captura.png' });
for (const type of ['FUERA DE JUEGO', 'CÓRNER', 'SAQUE DE BANDA', 'SAQUE DE PUERTA', 'PENALTI']) {
  let r = await p.evaluate((type) => {
    let d = __footballDebug;
    d.testSetup();
    d.restart(0, type, 40, 5);
    d.simulate(1);
    return d.officials();
  }, type);
  assert.equal(r.panel.text, type);
  assert.equal(r.referee.signal, type === 'FUERA DE JUEGO' ? 'indirect' : 'point');
  if (
    type === 'FUERA DE JUEGO' ||
    type === 'CÓRNER' ||
    type === 'SAQUE DE BANDA' ||
    type === 'SAQUE DE PUERTA'
  )
    assert.ok(r.assistants.some((q) => q.signal === type));
  console.log('OK decisión', type, r.referee.signal);
}
let adv = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul(0, 0, 'advantage');
  d.simulate(1);
  return d.officials();
});
assert.equal(adv.referee.signal, 'advantage', JSON.stringify(adv));
assert.equal(adv.panel.text, 'LEY DE LA VENTAJA');
assert.ok(adv.pending);
console.log('OK ventaja por falta real', JSON.stringify(adv));
let mov = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.cameraMove(20, 0);
  let x = d.officials().referee.x;
  d.simulate(120);
  return { x, after: d.officials().referee.x };
});
assert.ok(mov.after > mov.x + 2, JSON.stringify(mov));
console.log('OK árbitro sigue balón', JSON.stringify(mov));
assert.deepEqual(errors, []);
await b.close();
