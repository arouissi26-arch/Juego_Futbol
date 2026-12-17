import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  err = [];
p.on('pageerror', (e) => err.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
for (let half of [1, -1])
  for (let team of [0, 1]) {
    let r = await p.evaluate(
      ({ half, team }) => {
        let d = __footballDebug;
        d.testSetup();
        d.testHalf(half);
        d.restart(team, 'PENALTI', 0, 0);
        if (team === 0) d.testChargeRelease('c', 0.4, 0, 1);
        d.simulate(1);
        let fired = d.officials().events.some((e) => e.kind === 'penalti_lanzado'),
          initial = d.getState();
        for (let i = 0; i < 240; i++) d.simulate(1);
        let s = d.getState();
        return {
          fired,
          initial: { ball: initial.ball, velocity: initial.velocity, restart: initial.restart?.type },
          final: { score: s.score, ball: s.ball, owner: s.owner, restart: s.restart?.type },
          events: d.officials().events.map((e) => e.kind),
        };
      },
      { half, team },
    );
    assert.ok(r.fired, JSON.stringify(r));
    assert.ok(Math.hypot(...r.initial.velocity) > 5, JSON.stringify(r));
    assert.ok(r.final.ball.every(Number.isFinite));
    console.log('PENALTI', team, half, JSON.stringify(r));
  }
assert.deepEqual(err, []);
await b.close();
