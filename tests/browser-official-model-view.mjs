import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1000, height: 700 } });
p.on('pageerror', (e) => console.log('ERROR', e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul(0, 0, true);
  d.simulate(1);
  d.officialFocus('referee');
});
await p.screenshot({ path: '/home/user/arbitro-modelo.png' });
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'CÓRNER', 52, 33);
  d.simulate(1);
  d.officialFocus('assistant');
});
await p.screenshot({ path: '/home/user/arbitro-banderin.png' });
await b.close();
