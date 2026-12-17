import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1000, height: 700 } });
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1700);
await p.click('[data-open=play]');
await p.click('#start');
await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testClock(10);
  d.simulate(12);
  document.querySelector('#toast').classList.add('hidden');
  d.officialFocus('fourth');
});
await p.screenshot({ path: '/home/user/cuarto-arbitro-comprobacion.png' });
await b.close();
