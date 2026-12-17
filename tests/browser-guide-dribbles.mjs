import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
for (let index of [0, 3, 10]) {
  let styles = [];
  for (let rnd of [0.1, 0.3, 0.6, 0.9]) {
    let r = await p.evaluate(
      ({ index, rnd }) => {
        let d = __footballDebug;
        Math.random = () => rnd;
        d.testSetup({
          players: [{ team: 0, i: index, x: 0, z: 0 }],
          owner: [0, index],
          controlled: index,
          ball: [0.65, 0.2, 0],
          cooldown: 20,
        });
        let fire = (kind) => window.dispatchEvent(new KeyboardEvent(kind, { key: ' ', bubbles: true }));
        fire('keydown');
        fire('keyup');
        fire('keydown');
        d.simulate(1);
        fire('keyup');
        d.simulate(6);
        return { move: d.dribbleState(), pos: d.testPlayers().find((q) => q.team === 0 && q.i === index) };
      },
      { index, rnd },
    );
    assert.ok(r.move.remaining > 0, JSON.stringify(r));
    assert.equal(r.move.owner, index);
    assert.ok(
      r.move.legsZ.some((x) => Math.abs(x) > 0.01),
      JSON.stringify(r),
    );
    styles.push(r.move.type);
  }
  let unique = [...new Set(styles)];
  assert.ok(unique.length > 1, JSON.stringify({ index, styles }));
  console.log('OK doble Espacio con posesión', index, unique.join(', '));
}
assert.deepEqual(errors, []);
await b.close();
