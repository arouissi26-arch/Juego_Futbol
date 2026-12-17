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
for (let half of [1, -1])
  for (let team of [0, 1]) {
    await p.evaluate(
      ({ half, team }) => {
        let d = __footballDebug;
        d.testSetup();
        d.testHalf(half);
        d.restart(team, 'PENALTI', 0, 0);
        d.testPenaltyTime(1.3);
        d.simulate(1, 1 / 60, 1);
        d.cameraAdvance(120);
      },
      { half, team },
    );
    let a = await p.evaluate(() => ({
      pen: __footballDebug.penaltyInfo(),
      view: __footballDebug.cameraState(),
      clock: __footballDebug.clockInfo(),
    }));
    console.log('VISTA', half, team, JSON.stringify(a));
    assert.equal(a.pen.cameraMode, 'PENALTI CINEMÁTICO');
    assert.ok(Math.abs(a.view.ball[0]) < 1 && Math.abs(a.view.ball[1]) < 1);
    assert.ok(a.clock.stopped);
    if (team === 0) {
      await p.keyboard.down('ArrowRight');
      await p.evaluate(() => __footballDebug.simulate(50, 1 / 60, 20));
      await p.keyboard.up('ArrowRight');
      let aim = (await p.evaluate(() => __footballDebug.penaltyInfo())).aim;
      assert.ok(aim * half > 1);
      await p.keyboard.down('c');
      await p.waitForTimeout(120);
      await p.keyboard.up('c');
      let s = await p.evaluate(() => {
        let d = __footballDebug;
        for (let i = 0; i < 100 && d.penaltyInfo().phase === 'setup'; i++) d.simulate(1, 1 / 60, 20);
        return { state: d.getState(), info: d.penaltyInfo() };
      });
      assert.equal(s.info.phase, 'flight');
      assert.equal(s.info.cameraMode, 'PENALTI CINEMÁTICO');
      assert.ok(s.state.velocity[0] * half > 10);
      assert.ok(s.state.velocity[2] * half > 0);
      console.log('LANZAMIENTO', half, JSON.stringify(s.info), s.state.velocity);
    } else {
      await p.keyboard.down('ArrowRight');
      await p.evaluate(() => __footballDebug.simulate(15, 1 / 60, 10));
      await p.keyboard.up('ArrowRight');
      let moved = await p.evaluate(() => __footballDebug.penaltyInfo());
      assert.ok(moved.keeper.z * half < -0.5);
      await p.evaluate(() => {
        let d = __footballDebug;
        for (let i = 0; i < 100 && d.penaltyInfo().phase === 'setup'; i++) d.simulate(1, 1 / 60, 20);
      });
      assert.equal((await p.evaluate(() => __footballDebug.penaltyInfo())).phase, 'flight');
      await p.keyboard.press('q');
      let dive = await p.evaluate(() => {
        let d = __footballDebug;
        d.simulate(8, 1 / 60, 1);
        return d.penaltyInfo();
      });
      console.log('PORTERO Q', half, JSON.stringify(dive));
      assert.equal(dive.keeper.mode, 'dive');
      assert.equal(dive.keeper.direction, -dive.side);
      assert.ok(Math.abs(dive.keeper.bank) > 0.3);
    }
  }
for (let half of [1, -1]) {
  await p.evaluate((half) => {
    let d = __footballDebug;
    d.testSetup();
    d.testHalf(half);
    d.restart(1, 'PENALTI', 0, 0);
    d.testPenaltyTime(1.3);
    d.simulate(1);
  }, half);
  await p.keyboard.press('p');
  let info = await p.evaluate(() => {
    let d = __footballDebug;
    d.simulate(8);
    return d.penaltyInfo();
  });
  console.log('PORTERO P', half, JSON.stringify(info));
  assert.equal(info.keeper.mode, 'dive');
  assert.equal(info.keeper.direction, info.side);
}
assert.deepEqual(errors, []);
await b.close();
