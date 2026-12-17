import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1000, height: 700 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1200);
await p.click('[data-open=play]');
await p.click('#start');
for (let type of ['TIRO LIBRE DIRECTO', 'TIRO LIBRE INDIRECTO']) {
  await p.evaluate((type) => {
    let d = __footballDebug;
    d.testSetup();
    d.testHalf(-1);
    d.restart(0, type, -25, 4);
    d.simulate(650, 1 / 60, 25);
    d.cameraAdvance(120);
  }, type);
  let r = await p.evaluate(() => ({
    f: __footballDebug.freeKickInfo(),
    view: __footballDebug.cameraState(),
  }));
  assert.equal(r.f.cameraMode, 'FALTA MANUAL');
  assert.equal(r.f.wall.length, 3);
  assert.ok(Math.abs(r.view.ball[0]) < 1 && Math.abs(r.view.ball[1]) < 1);
  assert.ok(r.view.position[0] > -25);
  await p.keyboard.down('ArrowRight');
  await p.evaluate(() => __footballDebug.simulate(30, 1 / 60, 15));
  await p.keyboard.up('ArrowRight');
  assert.ok((await p.evaluate(() => __footballDebug.freeKickInfo().aim)) < -0.8);
  await p.keyboard.press('c');
  let shot = await p.evaluate(() => {
    let d = __footballDebug;
    d.simulate(1);
    return d.getState();
  });
  assert.equal(shot.restart, null);
  assert.ok(shot.velocity[0] < -10);
  console.log(type, 'mitad invertida OK', shot.velocity);
}
assert.deepEqual(errors, []);
await b.close();
