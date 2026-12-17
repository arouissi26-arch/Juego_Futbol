import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { predictCrossFlight } from '../crossing.js';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
let samples = await p.evaluate(() => {
  let d = __footballDebug,
    rows = [];
  for (let key of ['c', 'b'])
    for (let seconds of [0, 0.6, 1.2, 1.5]) {
      Math.random = () => 0.5;
      d.testSetup({
        players: [{ team: 0, i: 10, x: 32.5, z: 0 }],
        owner: [0, 10],
        controlled: 10,
        ball: [33.15, 0.2, 0],
        cooldown: 20,
      });
      d.testChargeRelease(key, seconds, 1, 0);
      d.simulate(1);
      let s = d.getState();
      rows.push({ key, seconds, owner: s.owner, ball: s.ball, velocity: s.velocity });
    }
  return rows;
});
for (const key of ['c', 'b']) {
  let r = samples.filter((s) => s.key === key),
    speeds = r.map((s) => Math.hypot(s.velocity[0], s.velocity[2]));
  assert.ok(speeds[0] < speeds[1] && speeds[1] < speeds[2]);
  for (const s of r) assert.equal(s.owner, null);
  let f = r[3],
    h = predictCrossFlight(
      ((52.5 - f.ball[0]) * Math.hypot(f.velocity[0], f.velocity[2])) / f.velocity[0],
      Math.hypot(f.velocity[0], f.velocity[2]),
      f.velocity[1],
    );
  assert.ok(Math.abs(h.height - 2.44) < 0.08, JSON.stringify(h));
  console.log(
    'OK',
    key,
    'velocidades',
    speeds.map((x) => +x.toFixed(2)),
    'altura 1.5s',
    h.height.toFixed(2),
  );
}
assert.deepEqual(errors, []);
await b.close();
