import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
for (let half of [1, -1])
  for (let key of ['x', 'v']) {
    let r = await p.evaluate(
      ({ half, key }) => {
        let d = __footballDebug,
          side = -half,
          spot = 47.5 * side,
          ps = [];
        for (let t of [0, 1]) for (let i = 0; i <= 10; i++) ps.push({ team: t, i, x: 0, z: (i - 5) * 5 });
        ps.push(
          { team: 0, i: 0, x: side * 49, z: 0 },
          { team: 0, i: 4, x: spot - side * 20, z: 0 },
          { team: 1, i: 0, x: -side * 49, z: 0 },
        );
        d.testSetup({ players: ps });
        d.testHalf(half);
        d.out(side * 53, 10, 1);
        d.simulate(1, 1 / 60, 30);
        d.testChargeRelease(key, 0.6, -side, 0);
        d.simulate(1);
        let first = d.getState();
        let after = null;
        for (let i = 0; i < 1600; i++) {
          d.simulate(1, 1 / 60, 25);
          after = d.getState();
          if (!after.restart) break;
        }
        return {
          half,
          key,
          firstRestart: first.restart?.type,
          afterRestart: after.restart?.type || null,
          vel: after.velocity,
          selected: d.selectedPlayer(),
          last: d.lastGoalKick(),
        };
      },
      { half, key },
    );
    console.log('EARLY', JSON.stringify(r));
    assert.equal(r.firstRestart, 'SAQUE DE PUERTA');
    assert.equal(r.afterRestart, null);
    assert.ok(r.last);
    assert.ok(Math.hypot(r.vel[0], r.vel[2]) > 8);
    assert.equal(r.key === 'x' ? r.vel[1] === 0 : r.vel[1] > 0, true);
  }
let invalid = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.restart(0, 'SAQUE DE PUERTA', -47.5, 0);
  for (let i = 0; i < 1400 && d.getState().restart?.time > 0; i++) d.simulate(1, 1 / 60, 30);
  d.testChargeRelease('c', 0.3, 1, 0);
  d.simulate(5);
  return d.getState().restart?.type;
});
assert.equal(invalid, 'SAQUE DE PUERTA');
assert.deepEqual(errors, []);
console.log('OK entrada anticipada, X/V y tecla inválida');
await b.close();
