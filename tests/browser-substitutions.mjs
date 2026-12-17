import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1024, height: 768 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
await p.click('#pauseButton');
await p.click('#subButton');
await p.selectOption('#subOut', '9');
await p.selectOption('#subIn', '13');
await p.click('#requestSub');
assert.ok((await p.locator('#subFeedback').innerText()).includes('solicitado'));
let queued = await p.evaluate(() => __footballDebug.subInfo());
assert.equal(queued.pending.length, 1);
await p.click('#backPause');
await p.click('#resume');
let stage = await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(2);
  return { sub: d.subInfo(), officials: d.officials() };
});
assert.equal(stage.sub.stage.phase, 'exit');
assert.equal(stage.officials.fourth.board, true);
console.log('SOLICITUD real y salida', JSON.stringify(stage.sub.stage));
let finish = await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(800, 1 / 60, 10);
  return {
    sub: d.subInfo(),
    officials: d.officials(),
    state: d.getState(),
    integrity: d.batchIntegrity(),
    kits: d.kits(),
  };
});
console.log(
  'COMPLETADO',
  JSON.stringify({
    sub: finish.sub,
    events: finish.officials.events.filter((e) => e.kind.startsWith('cambio')),
    active: finish.officials.active.filter((x) => x.team === 0),
    restart: finish.state.restart?.type,
    integrity: finish.integrity,
  }),
);
assert.equal(finish.sub.used[0], 1);
assert.equal(finish.sub.windows[0], 1);
assert.equal(finish.sub.stage, null);
assert.equal(finish.officials.active.filter((x) => x.team === 0).length, 11);
assert.ok(!finish.officials.active.some((x) => x.team === 0 && x.number === 9));
assert.ok(finish.officials.active.some((x) => x.team === 0 && x.number === 13));
assert.equal(finish.kits.find((x) => x.team === 0 && x.number === 13).name, 'A. LÓPEZ');
assert.deepEqual(finish.integrity, { stale: 0, visibleSource: 0 });
assert.equal(finish.state.restart.type, 'SAQUE INICIAL');
let old = await p.evaluate(() => __footballDebug.testQueueSub(0, 9, 14));
assert.ok(old);
let reused = await p.evaluate(() => __footballDebug.testQueueSub(0, 13, 13));
assert.ok(reused);
console.log('OK no retorno ni suplente reutilizado');
let both = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'CÓRNER', 52, 33);
  let a = d.testQueueSub(0, 7, 14),
    b = d.testQueueSub(0, 11, 15);
  d.simulate(1600, 1 / 60, 15);
  return { a, b, sub: d.subInfo(), st: d.getState(), active: d.officials().active };
});
console.log('DOS EN UNA VENTANA', JSON.stringify(both.sub));
assert.equal(both.a, null);
assert.equal(both.b, null);
assert.equal(both.sub.used[0], 2);
assert.equal(both.sub.windows[0], 1);
assert.equal(both.sub.stage, null);
assert.equal(both.active.filter((q) => q.team === 0).length, 11);
let gk = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'SAQUE DE PUERTA', -47.5, 0);
  let invalid = d.testQueueSub(0, 1, 13),
    valid = d.testQueueSub(0, 1, 12);
  d.simulate(1400, 1 / 60, 15);
  return { invalid, valid, sub: d.subInfo(), o: d.officials(), state: d.getState() };
});
console.log(
  'PORTERO',
  JSON.stringify({ invalid: gk.invalid, valid: gk.valid, sub: gk.sub, restart: gk.state.restart?.type }),
);
assert.ok(gk.invalid);
assert.equal(gk.valid, null);
assert.equal(gk.sub.used[0], 1);
assert.equal(gk.o.active.filter((q) => q.team === 0 && q.i === 0)[0].number, 12);
assert.equal(gk.state.restart.taker, 0);
assert.deepEqual(errors, []);
await b.close();
