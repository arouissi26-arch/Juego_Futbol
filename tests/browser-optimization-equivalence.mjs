import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  results = [];
for (const file of process.argv.slice(2)) {
  let p = await b.newPage({ viewport: { width: 800, height: 600 } });
  await p.goto((/^https?:/.test(file) ? file : pathToFileURL(file).href) + '?test=1');
  await p.waitForTimeout(1200);
  await p.click('[data-open=play]');
  await p.click('#start');
  let r = await p.evaluate(() => {
    let d = __footballDebug,
      out = [];
    for (let mode of ['play', 'corner', 'foul', 'keeper']) {
      let seed = 1234;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      d.testSetup({ ball: [0, 0.2, 0], velocity: [0, 0, 0], cooldown: 10 });
      if (mode === 'corner') d.restart(0, 'CÓRNER', 52, 33);
      if (mode === 'foul') d.restart(0, 'TIRO LIBRE DIRECTO', 25, 4);
      if (mode === 'keeper') d.keeperShot(1, 2, 1, 0);
      if (mode === 'play') d.give();
      d.simulate(200, 1 / 60, 20);
      let s = d.getState();
      delete s.renderCalls;
      delete s.triangles;
      out.push({
        state: s,
        players: d.testPlayers(),
        officials: d.officials().events,
        clock: d.clockInfo().matchElapsed,
      });
    }
    return out;
  });
  results.push(r);
  await p.close();
}
assert.deepEqual(results[1], results[0]);
console.log('MISMO ESTADO: juego, córner, falta, disparo a portería, 200 pasos por escenario');
await b.close();
