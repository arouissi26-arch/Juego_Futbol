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
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.cameraMove(0, 0);
  d.cameraAdvance(180);
});
let tv = await p.evaluate(() => ({ m: __footballDebug.cameraMetrics(), s: __footballDebug.cameraState() }));
console.log('TV', JSON.stringify(tv));
assert.ok(tv.m.angle > 32.8 && tv.m.angle < 33.2);
assert.ok(Math.abs(tv.s.ball[0]) < 1 && Math.abs(tv.s.ball[1]) < 1);
for (let [key, expected] of [
  ['F4', 'VISTA tactical'],
  ['F4', 'VISTA close'],
  ['F4', null],
]) {
  await p.keyboard.press(key);
  let result = await p.evaluate(() => {
    let d = __footballDebug;
    d.cameraAdvance(100);
    return { m: d.cameraMetrics(), s: d.cameraState(), game: d.getState() };
  });
  console.log(
    'VISTA',
    expected,
    JSON.stringify({
      mode: result.m.mode,
      angle: result.m.angle,
      height: result.m.height,
      ball: result.s.ball,
    }),
  );
  assert.equal(result.m.mode, expected);
  assert.ok(Math.abs(result.s.ball[0]) < 1 && Math.abs(result.s.ball[1]) < 1);
  assert.equal(result.game.score.join(','), '0,0');
}
for (let size of [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
]) {
  await p.setViewportSize(size);
  for (let view = 0; view < 3; view++) {
    for (let [x, z] of [
      [0, 0],
      [52, 34],
      [-52, -34],
      [0, 34],
      [0, -34],
      [52, -34],
      [-52, 34],
    ]) {
      let r = await p.evaluate(
        ({ x, z }) => {
          let d = __footballDebug;
          d.testSetup();
          d.cameraMove(x, z);
          d.cameraAdvance(180);
          return { ball: d.cameraState().ball, m: d.cameraMetrics() };
        },
        { x, z },
      );
      assert.ok(Math.abs(r.ball[0]) < 1 && Math.abs(r.ball[1]) < 1, JSON.stringify({ size, view, x, z, r }));
      assert.ok(Math.abs(r.m.position[0]) <= 58.51 && Math.abs(r.m.position[2]) <= 40.01);
    }
    await p.keyboard.press('F4');
  }
  console.log('ENCUADRE', size, '21/21');
}
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'CÓRNER', 52, 33);
  d.simulate(300, 1 / 60, 30);
  d.cameraAdvance(120);
});
let corner = await p.evaluate(() => __footballDebug.cornerAimInfo());
assert.equal(corner.cameraMode, 'CÓRNER MANUAL');
await p.keyboard.press('F4');
assert.equal((await p.evaluate(() => __footballDebug.cornerAimInfo())).cameraMode, 'CÓRNER MANUAL');
assert.deepEqual(errors, []);
await b.close();
