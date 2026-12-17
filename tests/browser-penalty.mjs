import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 1100, height: 700 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1900);
await p.click('[data-open=play]');
await p.click('#start');
let f = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup();
  d.testSlideFoul(40, 0);
  d.simulate(1);
  return { state: d.getState(), events: d.officials() };
});
assert.equal(f.state.restart?.type, 'PENALTI', JSON.stringify(f));
assert.equal(f.state.ball[0], 41.5);
console.log('PENALTI por falta real', JSON.stringify(f.events));
let ready = await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(95);
  return { state: d.getState(), players: d.testPlayers() };
});
assert.equal(ready.state.restart.time, 0);
let goalkeeper = ready.players.find((q) => q.team === 1 && q.i === 0);
console.log('jugadores', JSON.stringify(ready.players.slice(0, 2)), 'portero', JSON.stringify(goalkeeper));
for (const q of ready.players.filter(
  (q) => !(q.team === 0 && q.i === ready.state.restart.taker) && q !== goalkeeper,
)) {
  assert.ok(q.x <= 36 && Math.hypot(q.x - 41.5, q.z) >= 9.15, JSON.stringify(q));
}
assert.ok(Math.abs(goalkeeper.x - 52.15) < 0.1);
await p.keyboard.down('ArrowDown');
await p.keyboard.down('c');
await p.waitForTimeout(140);
await p.keyboard.up('c');
await p.keyboard.up('ArrowDown');
await p.waitForFunction(() => __footballDebug.getState().restart === null, null, { timeout: 15000 });
let shot = await p.evaluate(() => ({
  state: __footballDebug.getState(),
  events: __footballDebug.officials(),
}));
assert.ok(shot.state.velocity[0] > 5, JSON.stringify(shot));
assert.ok(shot.events.events.some((e) => e.kind === 'penalti_lanzado'));
console.log(
  'LANZAMIENTO REAL',
  JSON.stringify({ ball: shot.state.ball, velocity: shot.state.velocity, events: shot.events.events }),
);
let end = await p.evaluate(() => {
  let d = __footballDebug;
  for (let i = 0; i < 180; i++) d.simulate(1);
  return { state: d.getState(), events: d.officials() };
});
console.log(
  'CONTINUIDAD',
  JSON.stringify({
    score: end.state.score,
    restart: end.state.restart?.type,
    ball: end.state.ball,
    owner: end.state.owner,
  }),
);
assert.ok(end.state.ball.every(Number.isFinite));
for (let team of [0, 1])
  for (let half of [1, -1]) {
    let r = await p.evaluate(
      ({ team, half }) => {
        let d = __footballDebug;
        d.testSetup();
        d.testHalf(half);
        d.restart(team, 'PENALTI', 0, 0);
        return d.getState();
      },
      { team, half },
    );
    assert.equal(r.restart.type, 'PENALTI');
    assert.equal(r.restart.x, (team === 0 ? 1 : -1) * half * 41.5);
    console.log('PUNTO', half, team, r.restart.x);
  }
assert.deepEqual(errors, []);
await b.close();
