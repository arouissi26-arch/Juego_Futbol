import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } });
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1200);
await p.click('[data-open=play]');
await p.click('#start');
let r = await p.evaluate(() => {
  let d = __footballDebug,
    r = [];
  d.presentationTestEnable(true);
  for (let i = 0; i < 8; i++) {
    Math.random = () => 0.5;
    d.testSetup({ ball: [0, 5, 0], velocity: [0, 0, 0], cooldown: 999 });
    let t = performance.now();
    d.simulate(600, 1 / 60, 1);
    r.push(performance.now() - t);
  }
  return r;
});
console.log(JSON.stringify(r));
await b.close();
