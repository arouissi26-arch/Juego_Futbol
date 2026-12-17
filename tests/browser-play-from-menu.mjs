import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] });
for (let view of ['3D', '2D']) {
  let p = await b.newPage({ viewport: { width: 1000, height: 700 } }),
    errors = [],
    dialogs = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', async (d) => {
    dialogs.push(d.message());
    await d.accept();
  });
  await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
  await p.waitForTimeout(1800);
  await p.click('[data-open=play]');
  await p.click('#start');
  if (view === '2D') await p.keyboard.press('F3');
  let setup = await p.evaluate(() => ({
    kickoff: __footballDebug.kickoffStatus(),
    message: document.querySelector('#toast').textContent,
  }));
  assert.equal(setup.kickoff.restart.type, 'SAQUE INICIAL');
  assert.equal(setup.kickoff.restart.ready, true, JSON.stringify(setup));
  console.log('READY', view, setup.message, JSON.stringify(setup.kickoff.restart));
  await p.keyboard.down('ArrowRight');
  await p.keyboard.press('x');
  await p.keyboard.up('ArrowRight');
  await p.waitForFunction(() => __footballDebug.getState().restart === null, null, { timeout: 30000 });
  let after = await p.evaluate(() => ({
    state: __footballDebug.getState(),
    selected: __footballDebug.selectedPlayer(),
  }));
  assert.ok(
    Math.abs(after.state.velocity[0]) > 1 || Math.abs(after.state.ball[0]) > 0.3,
    JSON.stringify(after),
  );
  console.log(
    'SAQUE CON TECLADO',
    view,
    JSON.stringify({ ball: after.state.ball, velocity: after.state.velocity, selected: after.selected }),
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(dialogs, []);
  await p.close();
}
await b.close();
