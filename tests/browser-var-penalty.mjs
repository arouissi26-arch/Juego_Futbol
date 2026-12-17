import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
for (const enabled of [true, false]) {
  let r = await p.evaluate((enabled) => {
    let d = __footballDebug;
    d.testSetup();
    d.testVarEnabled(enabled);
    let old = Math.random;
    Math.random = () => 0;
    d.testSlideFoul(36.1, 0, true);
    d.simulate(1);
    Math.random = old;
    return { state: d.getState(), o: d.officials(), toast: document.querySelector('#toast').textContent };
  }, enabled);
  console.log(
    'BORDER',
    enabled,
    JSON.stringify({ restart: r.state.restart?.type, events: r.o.events, toast: r.toast, panel: r.o.panel }),
  );
  assert.ok(r.o.events.some((e) => e.kind === 'amarilla' && e.number === 5));
  if (enabled) {
    assert.equal(r.state.restart.type, 'TIRO LIBRE DIRECTO');
    assert.ok(
      r.o.events.some(
        (e) => e.kind === 'var_penalti' && e.initial === 'PENALTI' && e.result === 'TIRO LIBRE DIRECTO',
      ),
    );
    assert.ok(r.toast.includes('VAR'));
  } else {
    assert.equal(r.state.restart.type, 'PENALTI');
    assert.ok(!r.o.events.some((e) => e.kind === 'var_penalti'));
  }
}
assert.deepEqual(errors, []);
await b.close();
