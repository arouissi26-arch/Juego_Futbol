import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1100, height: 700 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1400);
await p.click('[data-open=play]');
await p.evaluate(() => __footballDebug.presentationTestEnable(true));
await p.click('#start');
let initial = await p.evaluate(() => ({
  s: __footballDebug.presentationInfo(),
  c: __footballDebug.clockInfo(),
}));
assert.equal(initial.s.scene, 'intro');
await p.evaluate(() => __footballDebug.presentationAdvance(4));
let home = await p.locator('#presentationCard').innerText();
assert.ok(home.includes('ALINEACIÓN INICIAL') && home.includes('PORTERO'));
assert.equal(await p.locator('#presentationCard .bc-lineup div').count(), 11);
await p.evaluate(() => __footballDebug.presentationAdvance(5));
let away = await p.locator('#presentationCard').innerText();
assert.ok(away.includes('ATLÉTICO NORTE'));
assert.equal(await p.locator('#presentationCard .bc-lineup div').count(), 11);
assert.equal((await p.evaluate(() => __footballDebug.clockInfo())).matchElapsed, initial.c.matchElapsed);
await p.keyboard.press('x');
assert.equal((await p.evaluate(() => __footballDebug.presentationInfo())).scene, null);
await p.evaluate(() => {
  let d = __footballDebug;
  if (d.getState().restart) {
    d.testChargeRelease('x', 0.1, 1, 0);
    d.simulate(1);
  }
});
assert.equal((await p.evaluate(() => __footballDebug.getState())).restart, null);
console.log('INTRO · 11 por equipo, reloj detenido y X salta/comienza');
let goal = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.simulate(120, 1 / 60, 30);
  d.frameShot(0, 0.4, 25, 0);
  d.presentationTestKicker(0, 9);
  d.simulate(15, 1 / 60, 5);
  return {
    info: d.presentationInfo(),
    state: d.getState(),
    clock: d.clockInfo(),
    first: d.presentationReplaySample(0),
  };
});
console.log('GOL', JSON.stringify({ info: goal.info, state: goal.state.score, clock: goal.clock }));
assert.equal(goal.info.scene, 'goal');
assert.equal(goal.state.score[0], 1);
assert.ok(goal.info.frameCount >= 3);
assert.equal(goal.info.goals[0].scorer.number, 11);
let before = goal.clock.matchElapsed;
let motion = await p.evaluate(() => {
  let d = __footballDebug;
  let a = d.testPlayers();
  d.presentationAdvance(3);
  let c = d.testPlayers();
  return {
    count: a.filter((q, i) => q.team === 0 && Math.hypot(q.x - c[i].x, q.z - c[i].z) > 0.4).length,
    clock: d.clockInfo(),
  };
});
assert.ok(motion.count >= 8);
assert.equal(motion.clock.matchElapsed, before);
await p.evaluate(() => __footballDebug.presentationAdvance(1.7));
assert.ok((await p.locator('#presentationCard').innerText()).includes('REPETICIÓN'));
let replay = await p.evaluate(() => ({
  sample: __footballDebug.presentationReplaySample(0),
  ball: __footballDebug.getState().ball,
}));
assert.ok(Math.hypot(...replay.ball.map((v, i) => v - replay.sample.ball[i])) < 5);
await p.evaluate(() => __footballDebug.presentationSkip());
let resumed = await p.evaluate(() => ({
  s: __footballDebug.presentationInfo(),
  game: __footballDebug.getState(),
  clock: __footballDebug.clockInfo(),
}));
assert.equal(resumed.s.scene, null);
assert.equal(resumed.game.score[0], 1);
assert.equal(resumed.game.restart.type, 'SAQUE INICIAL');
assert.equal(resumed.clock.matchElapsed, before);
console.log('GOL · movimiento colectivo, repetición registrada, saque sin reiniciar marcador');
let halftime = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testClock(0, 0.02);
  d.simulate(3);
  return { info: d.presentationInfo(), clock: d.clockInfo() };
});
assert.equal(halftime.info.scene, 'halftime');
let halfTime = halftime.clock.matchElapsed;
await p.evaluate(() => __footballDebug.presentationAdvance(1));
assert.ok((await p.locator('#presentationCard').innerText()).includes('POSESIÓN'));
assert.equal((await p.evaluate(() => __footballDebug.clockInfo())).matchElapsed, halfTime);
await p.evaluate(() => __footballDebug.presentationSkip());
let afterHalf = await p.evaluate(() => ({
  clock: __footballDebug.clockInfo(),
  game: __footballDebug.getState(),
}));
assert.equal(afterHalf.clock.halfDone, true);
assert.ok(afterHalf.clock.halfBreak > 0);
assert.equal(afterHalf.game.restart.type, 'SAQUE INICIAL');
console.log('DESCANSO · estadísticas reales y reloj detenido');
let ending = await p.evaluate(() => {
  let d = __footballDebug;
  for (let i = 0; i < 2600 && d.getState().restart; i++) d.simulate(1, 1 / 60, 30);
  if (d.getState().restart) throw Error('saque de segunda parte bloqueado');
  d.testClock(0, 0.03);
  d.simulate(4, 1 / 60, 1);
  return { info: d.presentationInfo(), clock: d.clockInfo() };
});
assert.equal(ending.info.scene, 'fulltime');
assert.equal(ending.clock.stopped, true);
await p.evaluate(() => __footballDebug.presentationAdvance(1));
assert.ok((await p.locator('#presentationCard').innerText()).includes('RESULTADO FINAL'));
await p.evaluate(() => __footballDebug.presentationSkip());
assert.equal(await p.locator('#again').isVisible(), true);
console.log('FINAL · estadísticas, transición y menú');
assert.deepEqual(errors, []);
await b.close();
