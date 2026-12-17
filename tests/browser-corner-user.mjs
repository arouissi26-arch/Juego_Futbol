import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }),
  errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
for (let x of [-52, 52])
  for (let z of [-33, 33])
    for (let key of ['x', 'v']) {
      await p.evaluate(
        ({ x, z }) => {
          let d = __footballDebug;
          d.testSetup();
          d.restart(0, 'CÓRNER', x, z);
          d.simulate(900, 1 / 60, 20);
          d.cameraAdvance(120);
        },
        { x, z },
      );
      let a = await p.evaluate(() => ({
        info: __footballDebug.cornerAimInfo(),
        projection: __footballDebug.cornerProjection(),
        camera: __footballDebug.cameraMetrics(),
      }));
      assert.equal(a.info.cameraMode, 'CÓRNER MANUAL');
      assert.ok(a.info.guide);
      assert.ok(a.camera.position[1] < 5);
      assert.ok(Math.abs(a.projection.ball[0]) < 1 && Math.abs(a.projection.ball[1]) < 1);
      await p.keyboard.down('ArrowUp');
      await p.evaluate(() => __footballDebug.simulate(30, 1 / 60, 10));
      await p.keyboard.up('ArrowUp');
      let target = await p.evaluate(() => __footballDebug.cornerAimInfo().aim);
      assert.ok(target.z < a.info.aim.z - 3);
      await p.keyboard.down(key);
      await p.waitForTimeout(110);
      await p.keyboard.up(key);
      let result = await p.evaluate(() => {
        let d = __footballDebug;
        d.simulate(1, 1 / 60, 1);
        let s = d.getState(),
          info = d.cornerAimInfo();
        d.cameraAdvance(120);
        return { s, info, after: d.cornerAimInfo(), camera: d.cameraMetrics() };
      });
      console.log(
        'CORNER',
        x,
        z,
        key,
        JSON.stringify({
          target,
          velocity: result.s.velocity,
          owner: result.s.owner,
          info: result.info,
          mode: result.after.cameraMode,
          height: result.camera.position[1],
        }),
      );
      assert.equal(result.s.restart, null);
      assert.equal(result.info.guide, false);
      assert.equal(result.after.cameraMode, null);
      assert.ok(result.camera.position[1] > 10);
      assert.ok(key === 'v' ? result.s.velocity[1] > 1 : Math.abs(result.s.velocity[1]) < 0.3);
    }
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.crossScenario();
  d.testChargeRelease('v', 0.5, 0, -1);
  d.simulate(1);
  if (!d.testHeaderApproach()) throw Error('cross');
});
await p.keyboard.down('p');
let c = await p.evaluate(() => {
  let d = __footballDebug;
  for (let i = 0; i < 20; i++) {
    d.simulate(1);
    if (document.body.innerText.includes('¡CHILENA!')) {
      let state = d.getState();
      d.simulate(10);
      return { hit: true, state, anim: d.animationState() };
    }
  }
  return { hit: false, state: d.getState() };
});
await p.keyboard.up('p');
console.log('CHILENA', JSON.stringify(c));
assert.ok(c.hit);
assert.equal(c.state.owner, null);
assert.ok(c.anim.pitch < -0.1);
assert.deepEqual(errs, []);
await b.close();
