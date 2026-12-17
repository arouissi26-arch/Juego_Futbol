import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  err = [];
p.on('pageerror', (e) => err.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
let red = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul(0, 0, true);
  d.simulate(1);
  let first = d.officials();
  d.testSlideFoul(0, 0, true);
  d.simulate(1);
  return { first, second: d.officials(), state: d.getState(), integrity: d.batchIntegrity() };
});
console.log(
  'DOBLE AMARILLA',
  JSON.stringify({
    first: red.first.events,
    second: red.second.events,
    panel: red.second.panel,
    referee: red.second.referee,
    active: red.second.active.filter((q) => q.team === 1).length,
    dismissed: red.second.dismissed,
    restart: red.state.restart?.type,
  }),
);
assert.deepEqual(red.integrity, { stale: 0, visibleSource: 0 });
assert.equal(red.second.active.filter((q) => q.team === 1).length, 10);
assert.equal(red.second.dismissed.length, 1);
assert.equal(red.second.dismissed[0].yellows, 2);
assert.equal(red.second.panel.text, 'TARJETA ROJA');
assert.equal(red.second.referee.signal, 'red');
assert.equal(red.state.restart.type, 'TIRO LIBRE DIRECTO');
let direct = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul(0, 0, 'red');
  d.simulate(1);
  return d.officials();
});
console.log('ROJA DIRECTA', JSON.stringify(direct.events));
assert.ok(direct.events.some((e) => e.kind === 'roja' && e.reason === 'red'));
assert.equal(direct.dismissed.length, 1);
assert.equal(direct.dismissed[0].yellows, 0);
let kickoff = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testCaution(0, 10);
  d.testCaution(0, 10);
  d.kickoff(0);
  d.simulate(300);
  return { o: d.officials(), k: d.kickoffStatus() };
});
assert.equal(kickoff.o.active.filter((p) => p.team === 0).length, 10);
assert.notEqual(kickoff.k.restart?.taker, 10);
console.log('OK saque sin expulsado', kickoff.k.restart?.taker);
let keeper = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testCaution(1, 0);
  d.testCaution(1, 0);
  d.simulate(20);
  return d.officials();
});
assert.equal(keeper.active.filter((p) => p.team === 1).length, 10);
assert.equal(keeper.active.filter((p) => p.team === 1 && p.i === 0).length, 1);
assert.ok(keeper.events.some((e) => e.kind === 'portero_designado'));
console.log('OK sustitución de rol de portero en campo');
let abandon = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  for (let i = 1; i <= 5; i++) {
    d.testCaution(1, i);
    d.testCaution(1, i);
  }
  return { o: d.officials(), text: document.querySelector('#card').innerText };
});
assert.equal(abandon.o.active.filter((x) => x.team === 1).length, 6);
assert.ok(abandon.text.includes('MENOS DE SIETE'));
console.log('OK suspensión por menos de siete');
await p.evaluate(() => {
  document.querySelector('#again').click();
});
let cl = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testClock(10);
  d.simulate(12);
  return { clock: d.clockInfo(), officials: d.officials() };
});
console.log(
  'CUARTO',
  JSON.stringify({ clock: cl.clock, events: cl.officials.events, fourth: cl.officials.fourth }),
);
assert.ok(cl.clock.allowance >= 5.9);
assert.ok(cl.officials.fourth.board);
assert.ok(cl.officials.events.some((e) => e.kind === 'tiempo_anadido'));
assert.ok(cl.clock.clock.startsWith('45:00 +'));
let halftime = await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(400);
  return d.clockInfo();
});
assert.equal(halftime.halfDone, true);
console.log('OK termina añadido y descanso', JSON.stringify(halftime));
let goal = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.goalScenario(1);
  for (let i = 0; i < 50; i++) d.simulate(1);
  return { events: d.officials().events, state: d.getState(), panel: d.officials().panel };
});
console.log('VAR LINEA', JSON.stringify(goal.events));
assert.ok(goal.events.some((e) => e.kind === 'var_linea' && e.result === 'goal'));
assert.equal(goal.state.score[0], 1);
assert.deepEqual(err, []);
await b.close();
