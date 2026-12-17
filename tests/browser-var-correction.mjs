import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
for (let enabled of [false, true]) {
  let r = await p.evaluate((enabled) => {
    let d = __footballDebug;
    d.testSetup({ ball: [52.68, 1, 3.4], velocity: [25, 0, 12], lastTouch: 0, cooldown: 20 });
    d.testVarEnabled(enabled);
    d.simulate(1);
    return { state: d.getState(), events: d.officials().events, panel: d.officials().panel };
  }, enabled);
  console.log(
    'VAR',
    enabled,
    JSON.stringify({
      score: r.state.score,
      restart: r.state.restart?.type,
      events: r.events,
      panel: r.panel,
    }),
  );
  if (enabled) {
    assert.equal(r.state.score[0], 1);
    assert.ok(
      r.events.some((e) => e.kind === 'var_linea' && e.original === 'goalKick' && e.result === 'goal'),
    );
  } else {
    assert.equal(r.state.score[0], 0);
    assert.equal(r.state.restart.type, 'SAQUE DE PUERTA');
    assert.ok(!r.events.some((e) => e.kind === 'var_linea'));
  }
}
let denied = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup({ ball: [52.68, 1, 3.5], velocity: [25, 0, -7], lastTouch: 0, cooldown: 20 });
  d.testVarEnabled(true);
  d.simulate(1);
  return { state: d.getState(), events: d.officials().events, panel: d.officials().panel };
});
console.log(
  'VAR ANULA',
  JSON.stringify({
    score: denied.state.score,
    restart: denied.state.restart?.type,
    events: denied.events,
    panel: denied.panel,
  }),
);
assert.equal(denied.state.score[0], 0);
assert.equal(denied.state.restart.type, 'SAQUE DE PUERTA');
assert.ok(
  denied.events.some((e) => e.kind === 'var_linea' && e.original === 'goal' && e.result === 'goalKick'),
);
assert.equal(denied.panel.text, 'VAR · GOL ANULADO');
assert.deepEqual(errors, []);
await b.close();
