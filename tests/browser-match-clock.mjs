import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
let initial = await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(180, 1 / 60, 30);
  return {
    clock: d.clockInfo(),
    restart: d.getState().restart,
    status: document.querySelector('#clockStatus').textContent,
  };
});
console.log('INICIO', JSON.stringify(initial));
assert.equal(initial.clock.matchElapsed, 0);
assert.equal(initial.clock.clock, '00:00');
assert.ok(initial.clock.stopped && initial.status.includes('PARADO'));
assert.equal(initial.restart.type, 'SAQUE INICIAL');
let play = await p.evaluate(() => {
  let d = __footballDebug;
  d.testChargeRelease('x', 0.1, 1, 0);
  d.simulate(1);
  let kick = d.clockInfo();
  d.simulate(30, 1 / 60, 15);
  return { kick, after: d.clockInfo(), state: d.getState() };
});
console.log('JUEGO', JSON.stringify(play));
assert.ok(play.after.matchElapsed > play.kick.matchElapsed + 0.45);
let foul = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSlideFoul(0, 0, true);
  d.simulate(1);
  let a = d.clockInfo(),
    r = d.getState().restart;
  d.simulate(300, 1 / 60, 30);
  let b = d.clockInfo(),
    status = document.querySelector('#clockStatus').textContent;
  return { a, b, r, status };
});
console.log('FALTA', JSON.stringify(foul));
assert.equal(foul.r.type, 'TIRO LIBRE DIRECTO');
assert.equal(foul.a.matchElapsed, foul.b.matchElapsed);
assert.equal(foul.a.clock, foul.b.clock);
assert.equal(foul.a.lost, foul.b.lost);
assert.ok(foul.status.includes('FALTA'));
let resume = await p.evaluate(() => {
  let d = __footballDebug;
  for (let i = 0; i < 500 && d.getState().restart?.time > 0; i++) d.simulate(1, 1 / 60, 30);
  d.testChargeRelease('x', 0.1, 1, 0);
  d.simulate(1);
  let a = d.clockInfo();
  d.simulate(50, 1 / 60, 20);
  return { a, b: d.clockInfo(), state: d.getState() };
});
console.log('TRAS FALTA', JSON.stringify({ a: resume.a, b: resume.b, owner: resume.state.owner }));
assert.ok(resume.b.matchElapsed > resume.a.matchElapsed + 0.7);
let half = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testClock(0, 0.02);
  d.simulate(3);
  let begin = d.clockInfo(),
    all = [];
  let firstKick = false,
    positions = null;
  for (let i = 0; i < 2600; i++) {
    let before = d.getState();
    if (before.restart?.type === 'SAQUE INICIAL') {
      let c = d.clockInfo();
      all.push({ time: c.matchElapsed, text: c.clock, ready: d.kickoffStatus().restart?.ready });
    }
    d.simulate(1, 1 / 60, 30);
    if (d.lastKickoff()) {
      firstKick = true;
      positions = d.lastKickoff();
      break;
    }
  }
  let afterKick = d.clockInfo();
  d.simulate(30, 1 / 60, 30);
  return { begin, all, firstKick, positions, afterKick, after: d.clockInfo() };
});
console.log(
  'DESCANSO',
  JSON.stringify({
    begin: half.begin,
    frames: half.all.length,
    firstKick: half.firstKick,
    afterKick: half.afterKick,
    after: half.after,
  }),
);
assert.equal(half.begin.halfDone, true);
assert.equal(half.begin.clock, '45:00');
assert.ok(half.begin.halfBreak > 0);
assert.ok(half.all.length > 120);
assert.ok(half.all.every((x) => Math.abs(x.time - half.begin.matchElapsed) < 1e-9 && x.text === '45:00'));
assert.ok(half.firstKick);
assert.ok(half.positions.ready);
assert.ok(
  half.positions.players
    .filter((q) => !(q.team === half.positions.team && q.i === half.positions.taker))
    .every((q) => q.x * q.attack <= 0.04),
);
assert.ok(half.after.matchElapsed > half.afterKick.matchElapsed + 0.45);
assert.deepEqual(errors, []);
await b.close();
