import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
for (let z of [-12, 0, 12])
  for (let key of ['c', 'b', 'x', 'v']) {
    await p.evaluate((z) => {
      let d = __footballDebug;
      d.testSetup();
      d.restart(0, 'TIRO LIBRE DIRECTO', 25, z);
      d.simulate(650, 1 / 60, 25);
      d.cameraAdvance(120);
    }, z);
    let a = await p.evaluate(() => ({
      f: __footballDebug.freeKickInfo(),
      camera: __footballDebug.cameraState(),
      clock: __footballDebug.clockInfo(),
      state: __footballDebug.getState(),
    }));
    assert.equal(a.f.cameraMode, 'FALTA MANUAL');
    assert.equal(a.f.guide, true);
    assert.equal(a.f.wall.length, 3);
    assert.ok(a.f.wall.every((q) => Math.hypot(q.x - q.target[0], q.z - q.target[1]) < 1.4));
    assert.ok(Math.abs(a.camera.ball[0]) < 1 && Math.abs(a.camera.ball[1]) < 1);
    assert.ok(Math.abs(a.camera.player[0]) < 1 && Math.abs(a.camera.player[1]) < 1);
    let clock = a.clock.matchElapsed;
    await p.keyboard.down('ArrowRight');
    await p.evaluate(() => __footballDebug.simulate(25, 1 / 60, 10));
    await p.keyboard.up('ArrowRight');
    let aim = await p.evaluate(() => __footballDebug.freeKickInfo().aim);
    assert.ok(aim > 0.8);
    assert.equal((await p.evaluate(() => __footballDebug.clockInfo())).matchElapsed, clock);
    await p.keyboard.down(key);
    await p.waitForTimeout(120);
    await p.keyboard.up(key);
    let o = await p.evaluate(() => {
      let d = __footballDebug;
      d.simulate(1);
      let state = d.getState(),
        free = d.freeKickInfo();
      d.cameraAdvance(120);
      return { state, free, mode: d.freeKickInfo().cameraMode };
    });
    console.log('FALTA', z, key, JSON.stringify({ aim, v: o.state.velocity, wall: a.f.wall, mode: o.mode }));
    assert.equal(o.state.restart, null);
    assert.equal(o.state.owner, null);
    assert.equal(o.mode, null);
    assert.equal(o.free.guide, false);
    if (key === 'c' || key === 'b') assert.ok(o.state.velocity[0] > 10);
    if (key === 'x') assert.ok(Math.abs(o.state.velocity[1]) < 0.3);
    if (key === 'v') assert.ok(o.state.velocity[1] > 1);
  }
// Early manual input is remembered while the kicker and barrier prepare.
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'TIRO LIBRE DIRECTO', 25, 0);
  d.simulate(1);
});
await p.keyboard.press('c');
let early = await p.evaluate(() => {
  let d = __footballDebug;
  for (let i = 0; i < 1100 && d.getState().restart; i++) d.simulate(1, 1 / 60, 40);
  return d.getState();
});
assert.equal(early.restart, null);
console.log('EARLY OK');
assert.deepEqual(errors, []);
await b.close();
