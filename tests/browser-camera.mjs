import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
assert.equal(await p.locator('#cameraDebug').isHidden(), true);
await p.keyboard.press('F1');
assert.equal(await p.locator('#cameraDebug').isVisible(), true);
assert.match(await p.locator('#cameraDebug').textContent(), /Jugadores visibles/);
await p.keyboard.press('F1');
assert.equal(await p.locator('#cameraDebug').isHidden(), true);
console.log('OK panel F1 abre y cierra');
let initial = await p.evaluate(() => {
  __footballDebug.simulate(180);
  return __footballDebug.cameraMetrics();
});
assert.ok(initial.visible >= 8);
assert.ok(initial.smallest >= 40);
console.log('OK inicio 1280×720:', initial.visible, 'jugadores, mínimo', initial.smallest.toFixed(1), 'px');
let samples = await p.evaluate(() => {
  let d = __footballDebug,
    out = [];
  for (const [x, z] of [
    [0, 0],
    [52, 34],
    [-52, -34],
    [0, 34],
    [0, -34],
    [52, -34],
    [-52, 34],
  ]) {
    d.testSetup();
    d.cameraMove(x, z);
    d.cameraAdvance(300);
    let m = d.cameraMetrics(),
      ball = d.cameraState().ball;
    out.push({ x, z, m, ball });
  }
  return out;
});
for (const s of samples) {
  assert.ok(Math.abs(s.m.position[0]) <= 58.51 && Math.abs(s.m.position[2]) <= 40.01);
  assert.ok(s.m.height >= 13.99 && s.m.height <= 22.01);
  assert.ok(s.m.angle >= 34.99 && s.m.angle <= 40.01);
  assert.ok(Math.abs(s.ball[0]) < 1 && Math.abs(s.ball[1]) < 1);
  assert.ok(Math.abs(s.m.position[0] - s.m.look[0]) < 1e-6);
}
console.log('OK límites, horizonte, ángulo y balón en 7 posiciones');
console.log(
  'MUESTRAS EXTREMAS',
  JSON.stringify(
    samples.map((s) => ({
      x: s.x,
      z: s.z,
      visible: s.m.visible,
      minPx: Math.round(s.m.smallest),
      altura: +s.m.height.toFixed(1),
    })),
  ),
);
for (const [type, x, z] of [
  ['SAQUE DE BANDA', 0, 34],
  ['CÓRNER', 52, 34],
  ['SAQUE DE PUERTA', 46, 0],
  ['PENALTI', 41, 0],
  ['TIRO LIBRE INDIRECTO', 5, 8],
]) {
  let a = await p.evaluate(
    ({ type, x, z }) => {
      let d = __footballDebug;
      d.testSetup();
      d.restart(0, type, x, z);
      d.simulate(100);
      return { m: d.cameraMetrics(), ball: d.cameraState().ball };
    },
    { type, x, z },
  );
  assert.equal(a.m.mode, type);
  assert.equal(a.m.transition, null);
  assert.ok(Math.abs(a.m.position[0]) <= 58.51 && Math.abs(a.m.position[2]) <= 40.01);
  assert.ok(Math.abs(a.ball[0]) < 1 && Math.abs(a.ball[1]) < 1, JSON.stringify(a));
  console.log('OK plano', type, `altura ${a.m.height.toFixed(1)} m`, `visibles ${a.m.visible}`);
}
assert.deepEqual(errors, []);
console.log('OK sin errores JavaScript');
await b.close();
