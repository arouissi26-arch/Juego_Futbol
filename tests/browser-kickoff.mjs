// Run with the standalone HTML path and a Playwright Chromium installation.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] });
const p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.selectOption('#formation', '4-3-3');
await p.click('#start');
const check = (s, team) => {
  assert.equal(s.team, team);
  assert.equal(s.taker, 10);
  assert.equal(s.ready, true);
  assert.ok(Math.abs(s.ball[0]) < 0.001 && Math.abs(s.ball[2]) < 0.001);
  assert.ok(s.opponents.every((q) => Math.hypot(q.x, q.z) >= 9.13));
  assert.ok(
    s.players.filter((q) => !(q.team === team && q.i === s.taker)).every((q) => q.x * q.attack <= 0.04),
  );
};
const waitReady = () =>
  p.evaluate(() => {
    for (let i = 0; i < 1600; i++) {
      let s = __footballDebug.kickoffStatus();
      if (!s.restart || s.restart.time === 0) return s;
      __footballDebug.simulate(1);
    }
    throw Error('El saque quedó atascado');
  });
async function userKick() {
  await p.keyboard.down('x');
  await p.waitForTimeout(200);
  await p.keyboard.up('x');
  await p.waitForFunction(() => __footballDebug.lastKickoff() != null, null, { timeout: 20000 });
}
let s = await waitReady();
assert.equal(s.restart?.team, 0);
assert.equal(s.restart.ready, true);
assert.ok(s.players.filter((q) => q.team === 1).every((q) => Math.hypot(q.x, q.z) >= 9.13));
assert.deepEqual(s.velocity, [0, 0, 0]);
await userKick();
check(await p.evaluate(() => __footballDebug.lastKickoff()), 0);
console.log('OK saque inicial manual con formación 4-3-3');
for (const half of [1, -1])
  for (const side of [1, -1]) {
    let data = await p.evaluate(
      ({ half, side }) => {
        __footballDebug.testSetup();
        __footballDebug.testHalf(half);
        __footballDebug.goalScenario(side);
        __footballDebug.simulate(15);
        return { score: __footballDebug.getState().score, restart: __footballDebug.kickoffStatus().restart };
      },
      { half, side },
    );
    let scoringTeam = side === half ? 0 : 1,
      conceding = 1 - scoringTeam;
    assert.equal(data.score[scoringTeam], 1);
    assert.equal(data.restart?.type, 'SAQUE INICIAL');
    assert.equal(data.restart.team, conceding);
    s = await waitReady();
    if (conceding === 0) {
      assert.equal(s.restart?.ready, true);
      await userKick();
    }
    let e = await p.evaluate(() => __footballDebug.lastKickoff());
    assert.ok(e, 'el rival no sacó');
    check(e, conceding);
    console.log(`OK gol equipo ${scoringTeam}, saca ${conceding}, mitad ${half}`);
  }
assert.deepEqual(errors, []);
console.log('OK sin errores de JavaScript');
await b.close();
