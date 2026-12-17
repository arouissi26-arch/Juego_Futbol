import { chromium } from 'playwright';
const [url, out, w = 800, h = 800] = process.argv.slice(2);
const b = await chromium.launch({
  executablePath: '/opt/pw-browsers/chromium',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'],
});
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('pageerror', (e) => console.log('ERR', e.message));
p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
await p.goto(url);
await p.waitForFunction(() => window.done, null, { timeout: 60000 });
console.log(JSON.stringify(await p.evaluate(() => window.info)));
await p.screenshot({ path: out });
await b.close();
