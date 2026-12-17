import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { passTravel } from '../pass-mechanics.js';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
for (const half of [1, -1])
  for (const key of ['x', 'v'])
    for (const seconds of [0.1, 1.5, 2.8]) {
      let data = await p.evaluate(
        ({ half, key, seconds }) => {
          let d = __footballDebug;
          d.testSetup();
          d.testHalf(half);
          d.kickoff(0);
          for (let i = 0; i < 1800; i++) {
            if (d.kickoffStatus().restart?.time === 0) break;
            d.simulate(1);
          }
          if (d.kickoffStatus().restart?.time !== 0) throw Error('saque no listo');
          d.testChargeRelease(key, seconds, half, 0);
          d.simulate(1);
          let first = d.getState();
          let maxY = first.ball[1];
          for (let i = 0; i < 12; i++) {
            d.simulate(1);
            maxY = Math.max(maxY, d.getState().ball[1]);
          }
          return { vy: first.velocity[1], y: first.ball[1], maxY, done: d.lastKickoff() != null };
        },
        { half, key, seconds },
      );
      assert.ok(data.done);
      assert.equal(data.vy, 0, JSON.stringify(data));
      assert.ok(data.maxY < 0.201, JSON.stringify(data));
      console.log('OK saque de centro raso', half, key, seconds);
    }
for (const half of [1, -1]) {
  let data = await p.evaluate((half) => {
    let d = __footballDebug;
    d.testSetup();
    d.testHalf(half);
    d.kickoff(1);
    for (let i = 0; i < 1800 && d.kickoffStatus().restart; i++) d.simulate(1);
    let s = d.getState();
    return { vy: s.velocity[1], y: s.ball[1], done: d.lastKickoff()?.team === 1 };
  }, half);
  assert.ok(data.done);
  assert.equal(data.vy, 0);
  assert.ok(data.y <= 0.201);
  console.log('OK saque IA raso', half);
}
let speeds = [];
for (let seconds of [0.1, 0.6, 1.2]) {
  let s = await p.evaluate((seconds) => {
    let d = __footballDebug;
    Math.random = () => 0.5;
    d.testSetup({
      players: [
        { team: 0, i: 10, x: 0, z: 0 },
        { team: 0, i: 8, x: 18, z: 0 },
      ],
      owner: [0, 10],
      controlled: 10,
      ball: [0.65, 0.2, 0],
      cooldown: 20,
    });
    d.testChargeRelease('x', seconds, 1, 0);
    d.simulate(1);
    return { state: d.getState(), selected: d.selectedPlayer(), intent: d.passIntent() };
  }, seconds);
  assert.equal(s.state.velocity[1], 0);
  assert.equal(s.selected.i, 8);
  assert.equal(s.intent.receiver, 8);
  speeds.push(Math.hypot(s.state.velocity[0], s.state.velocity[2]));
}
assert.ok(speeds[0] < speeds[1] && speeds[1] < speeds[2], JSON.stringify(speeds));
let ranges = speeds.map((v) => passTravel(v, 100, 1 / 60).distance);
assert.ok(ranges[0] < ranges[1] && ranges[1] < ranges[2]);
console.log('OK pase raso: más carga, más velocidad y recorrido', speeds, ranges, 'y cambio inmediato');
let manual = await p.evaluate(() => {
  let d = __footballDebug;
  Math.random = () => 0.5;
  d.testSetup({
    players: [
      { team: 0, i: 10, x: 0, z: 0 },
      { team: 0, i: 8, x: 18, z: 0 },
    ],
    owner: [0, 10],
    controlled: 10,
    ball: [0.65, 0.2, 0],
    cooldown: 20,
  });
  d.testChargeRelease('x', 0.6, 1, 0);
  d.simulate(1);
  let selected = d.selectedPlayer().i,
    before = d.testPlayers().find((q) => q.team === 0 && q.i === 8).z;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  d.simulate(20);
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true }));
  let after = d.testPlayers().find((q) => q.team === 0 && q.i === 8).z;
  return { selected, before, after };
});
assert.equal(manual.selected, 8);
assert.ok(manual.after < manual.before - 0.5, JSON.stringify(manual));
console.log('OK receptor controlable inmediatamente con flechas', manual);
let switched = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup({
    players: [
      { team: 0, i: 10, x: -20, z: 0 },
      { team: 0, i: 5, x: 0, z: 0 },
      { team: 0, i: 8, x: 20, z: 0 },
    ],
    ball: [0.2, 0.2, 0],
    velocity: [0, 0, 0],
    controlled: 10,
    cooldown: 20,
  });
  d.simulate(60);
  let first = d.selectedPlayer().i;
  d.out(19.8, 0, 0);
  d.simulate(60);
  return { first, second: d.selectedPlayer().i };
});
assert.equal(switched.first, 5);
assert.equal(switched.second, 8);
console.log('OK cambio por proximidad', switched);
assert.deepEqual(errors, []);
await b.close();
