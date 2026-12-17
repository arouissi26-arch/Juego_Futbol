import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 960, height: 720 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
let init = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'CÓRNER', 52, 33);
  d.simulate(1);
  return d.officials();
});
assert.equal(init.assistants.length, 2);
assert.equal(init.events.at(-1).type, 'CÓRNER');
assert.equal(init.assistants.find((x) => x.side === 1).signal, 'CÓRNER');
console.log('OK evento real córner y bandera', JSON.stringify(init));
let advantage = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  if (!d.testAdvantage()) throw Error('failed to apply advantage');
  d.testLoseAdvantage();
  d.simulate(1);
  return { rules: d.officials(), match: d.getState() };
});
assert.equal(advantage.match.restart.type, 'TIRO LIBRE DIRECTO');
assert.equal(advantage.match.restart.team, 0);
assert.equal(advantage.rules.events.filter((e) => e.kind === 'ventaja_anulada').length, 1);
console.log('OK ventaja y retorno tras pérdida', JSON.stringify(advantage.rules));
let foul = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul();
  d.simulate(1);
  return { rules: d.officials(), match: d.getState() };
});
assert.equal(foul.match.restart?.type, 'TIRO LIBRE DIRECTO');
assert.ok(foul.rules.events.some((e) => e.kind === 'falta'));
console.log('OK falta de segada por colisión y libre directo', JSON.stringify(foul.rules));
let other = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(1, 'FUERA DE JUEGO', -24, -5);
  d.simulate(1);
  return d.officials();
});
assert.equal(other.assistants.find((x) => x.side === -1).signal, 'FUERA DE JUEGO');
console.log('OK señal de fuera de juego', JSON.stringify(other));
assert.deepEqual(errors, []);
await b.close();
