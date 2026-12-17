import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 700 } });
let errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(3000);
await p.screenshot({ path: '/home/user/visual-menu.png' });
await p.click('[data-open=play]');
await p.click('#start');
await p.waitForTimeout(4000);
await p.screenshot({ path: '/home/user/visual-match.png' });
console.log(
  'ERRORS',
  errors,
  'camera',
  await p.evaluate(() => __footballDebug.cameraState()),
  'game',
  await p.evaluate(() => __footballDebug.getState()),
);
await b.close();
