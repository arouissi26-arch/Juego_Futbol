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
for (let team of [0, 1])
  for (let z of [-2.5, 2.5]) {
    let r = await p.evaluate(
      ({ team, z }) => {
        let d = __footballDebug;
        Math.random = () => 0.5;
        d.testSetup();
        d.keeperShot(team, z, 1.3, 0);
        if (team === 0) {
          d.testSelect(0, 0, true);
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
        }
        let peak = 0,
          low = 0,
          dive = false,
          saved = false,
          goal = false;
        for (let i = 0; i < 110; i++) {
          d.simulate(1, 1 / 60, 15);
          let s = d.getState(),
            k = d.keepers().find((q) => q.team === team);
          if (k.mode === 'dive') {
            dive = true;
            peak = Math.max(peak, Math.abs(k.tilt));
            low = Math.min(low, k.visualOffset);
          }
          if (s.score[1 - team]) {
            goal = true;
            break;
          }
          if (s.owner === team || s.velocity[0] * (team ? 1 : -1) < -1) {
            saved = true;
            break;
          }
          if (s.restart) break;
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }));
        return { team, z, dive, peak, low, saved, goal };
      },
      { team, z },
    );
    console.log('DIVE', JSON.stringify(r));
    assert.ok(r.dive);
    assert.ok(r.peak > 0.7, JSON.stringify(r));
    assert.ok(r.low < -0.05);
    assert.ok(r.saved && !r.goal);
  }
assert.deepEqual(errors, []);
await b.close();
