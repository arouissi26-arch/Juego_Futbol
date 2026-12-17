import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
p.on('dialog', async (d) => {
  console.log('DIALOG', d.message());
  await d.accept();
});
p.on('console', (m) => {
  if (m.type() === 'error') console.log('CONSOLE', m.text());
});
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href));
await p.waitForTimeout(3000);
console.log('menu', (await p.locator('body').innerText()).slice(0, 600));
await p.click('[data-open=play]');
await p.click('#start');
for (let i = 0; i < 4; i++) {
  await p.waitForTimeout(3000);
  console.log('TIME', i, await p.locator('#clock').innerText(), await p.locator('#toast').innerText());
}
await p.screenshot({ path: '/home/user/inicio-partido-diagnostico.png' });
await p.keyboard.down('ArrowRight');
await p.keyboard.down('x');
await p.waitForTimeout(200);
await p.keyboard.up('x');
await p.keyboard.up('ArrowRight');
await p.waitForTimeout(3000);
console.log('after pass', await p.locator('#clock').innerText(), await p.locator('#toast').innerText());
await p.screenshot({ path: '/home/user/despues-pase-diagnostico.png' });
await b.close();
