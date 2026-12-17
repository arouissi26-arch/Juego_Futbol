import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('error', e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(2000);
await p.click('[data-open=play]');
await p.click('#start');
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul(40, 0);
  d.simulate(1);
  d.simulate(80);
  d.cameraAdvance(80);
});
await p.waitForTimeout(800);
await p.screenshot({ path: '/home/user/penalty-check.png', timeout: 30000 });
await b.close();
