import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
let all = [];
for (let [width, height] of [
  [1280, 720],
  [1024, 768],
  [390, 844],
]) {
  await p.setViewportSize({ width, height });
  for (let x of [-52, 52])
    for (let z of [-33, 33]) {
      let m = await p.evaluate(
        ({ x, z }) => {
          let d = __footballDebug;
          d.testSetup();
          d.restart(0, 'CÓRNER', x, z);
          d.simulate(900);
          d.cameraAdvance(120);
          return { projection: d.cornerProjection(), camera: d.cameraMetrics(), state: d.getState().restart };
        },
        { x, z },
      );
      let visible = (q) => q && Math.abs(q[0]) <= 1 && Math.abs(q[1]) <= 1 && q[2] >= -1 && q[2] <= 1;
      let report = {
        width,
        height,
        x,
        z,
        ball: visible(m.projection.ball),
        taker: visible(m.projection.taker),
        area: m.projection.area.filter(visible).length,
        total: m.projection.area.length,
        playersVisible: m.projection.players.filter(visible).length,
        playersInArea: m.projection.players.length,
        fov: m.camera.zoom,
        pose: m.camera.position,
      };
      all.push(report);
      console.log('CORNER', JSON.stringify(report));
      if (width === 1280 && x === 52 && z === 33) {
        await p.waitForTimeout(200);
        await p.screenshot({ path: '/home/user/prueba-corner-visual.png', timeout: 30000 });
      }
    }
}
assert.deepEqual(errors, []);
console.log(
  'TOTAL',
  JSON.stringify({
    tested: all.length,
    ball: all.filter((x) => x.ball).length,
    taker: all.filter((x) => x.taker).length,
    areaFull: all.filter((x) => x.area === x.total).length,
  }),
);
await b.close();
