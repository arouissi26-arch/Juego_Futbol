// Headless CPU comparison; simulation cost only, not a GPU/FPS measurement.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] });
let p = await b.newPage({ viewport: { width: 800, height: 600 } });
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
let data = await p.evaluate(() => {
  Math.random = () => 0.5;
  let d = __footballDebug,
    results = [];
  for (let r = 0; r < 5; r++) {
    d.testSetup({ ball: [0, 5, 0], velocity: [0, 0, 0], cooldown: 999 });
    let st = performance.now();
    d.simulate(600, 1 / 60);
    results.push(performance.now() - st);
  }
  return results;
});
console.log(JSON.stringify(data));
await b.close();
