import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { predictCrossFlight } from '../crossing.js';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
for (let type of ['b', 'c', 'v', 'cross']) {
  let results = [];
  for (let seconds of [0.5, 1, 1.5, 2, 2.5]) {
    let sample = await p.evaluate(
      ({ type, seconds }) => {
        let d = __footballDebug;
        Math.random = () => 0.5;
        if (type === 'cross') d.crossScenario();
        else
          d.testSetup({
            players:
              type === 'b' || type === 'c'
                ? [{ team: 0, i: 10, x: 32.5, z: 0 }]
                : [
                    { team: 0, i: 10, x: 0, z: 0 },
                    { team: 0, i: 8, x: 20, z: 0 },
                  ],
            owner: [0, 10],
            controlled: 10,
            ball: type === 'b' || type === 'c' ? [33.15, 0.2, 0] : [0.65, 0.2, 0],
            cooldown: 20,
          });
        d.testChargeRelease(
          type === 'cross' ? 'v' : type,
          seconds,
          type === 'cross' ? 0 : 1,
          type === 'cross' ? -1 : 0,
        );
        d.simulate(1);
        return {
          ball: d.getState().ball,
          velocity: d.getState().velocity,
          cross: d.crossState(),
          intent: d.passIntent(),
          selected: d.selectedPlayer(),
        };
      },
      { type, seconds },
    );
    let v = sample.velocity,
      speed = Math.hypot(v[0], v[2]);
    assert.ok(speed > 5, JSON.stringify({ type, seconds, sample }));
    let distance;
    if (type === 'b' || type === 'c') distance = ((52.5 - sample.ball[0]) * speed) / v[0];
    else if (type === 'cross') {
      assert.ok(sample.cross, JSON.stringify(sample));
      let t = sample.cross.target;
      distance = ((t.x - sample.ball[0]) * v[0] + (t.z - sample.ball[2]) * v[2]) / speed;
    } else distance = 20 - sample.ball[0];
    let flight = predictCrossFlight(distance, speed, v[1]);
    let expected =
      type === 'cross'
        ? seconds <= 1.5
          ? 1.75 + (0.69 * seconds) / 1.5
          : 2.44 + (2.24 * (seconds - 1.5)) / 1.5
        : 0.2 + (2.24 * seconds) / 1.5;
    assert.ok(
      Math.abs(flight.height - expected) < 0.08,
      JSON.stringify({ type, seconds, distance, expected, flight, sample }),
    );
    results.push({ seconds, height: +flight.height.toFixed(2), lift: +v[1].toFixed(2) });
  }
  console.log('OK altura proporcional', type, JSON.stringify(results));
}
let actual = await p.evaluate(() => {
  let d = __footballDebug;
  Math.random = () => 0.5;
  d.testSetup({
    players: [
      { team: 0, i: 10, x: 32.5, z: 0 },
      { team: 1, i: 0, x: 49, z: 29 },
      ...Array.from({ length: 10 }, (_, i) => ({ team: 1, i: i + 1, x: 0, z: -25 + i * 5 })),
    ],
    owner: [0, 10],
    controlled: 10,
    ball: [33.15, 0.2, 0],
    cooldown: 20,
  });
  d.testChargeRelease('b', 1.5, 1, 0);
  d.simulate(1);
  let initial = d.getState(),
    before = initial,
    after = initial;
  for (let i = 0; i < 100; i++) {
    before = d.getState();
    d.simulate(1);
    after = d.getState();
    if (after.ball[0] >= 49 || after.owner !== null) break;
  }
  let t = (49 - before.ball[0]) / (after.ball[0] - before.ball[0]);
  return { initial, after, height: before.ball[1] + (after.ball[1] - before.ball[1]) * t };
});
let expectedAt49 = predictCrossFlight(
  49 - actual.initial.ball[0],
  Math.hypot(actual.initial.velocity[0], actual.initial.velocity[2]),
  actual.initial.velocity[1],
).height;
assert.ok(
  Math.abs(actual.height - expectedAt49) < 0.08,
  JSON.stringify({ height: actual.height, expectedAt49 }),
);
console.log('OK trayectoria física real hasta x=49', actual.height.toFixed(2), 'm');
// The on-screen timer and ordinary key release remain functional with a real hold.
await p.evaluate(() =>
  __footballDebug.testSetup({
    players: [{ team: 0, i: 10, x: 32.5, z: 0 }],
    owner: [0, 10],
    controlled: 10,
    ball: [33.15, 0.2, 0],
    cooldown: 20,
  }),
);
await p.keyboard.down('ArrowRight');
await p.keyboard.down('b');
await p.waitForFunction(
  () => parseFloat(document.querySelector('#chargeReadout').textContent.replace(',', '.')) >= 1.5,
  null,
  { timeout: 20000 },
);
let label = await p.locator('#chargeReadout').textContent();
await p.keyboard.up('b');
await p.waitForFunction(() => __footballDebug.getState().owner === null, null, { timeout: 10000 });
await p.keyboard.up('ArrowRight');
assert.ok(parseFloat(label.replace(',', '.')) >= 1.5, label);
console.log('OK pulsación real y temporizador visible', label);
assert.deepEqual(errors, []);
await b.close();
