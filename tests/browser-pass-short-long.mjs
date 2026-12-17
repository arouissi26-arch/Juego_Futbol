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
let difficulty = await p.locator('#difficulty').inputValue();
assert.equal(difficulty, 'Difícil');
await p.click('#start');
let long = await p.evaluate(() => {
  Math.random = () => 0.2;
  let d = __footballDebug,
    players = [];
  for (let t of [0, 1])
    for (let i = 1; i <= 10; i++)
      if (!(t === 0 && (i === 8 || i === 10)))
        players.push({ team: t, i, x: t === 0 ? -45 : 45, z: (i - 5) * 5 });
  d.testSetup({
    players: [...players, { team: 0, i: 10, x: 0, z: -25 }, { team: 0, i: 8, x: 0, z: 25 }],
    owner: [0, 10],
    controlled: 10,
    ball: [0, 0.2, -24.35],
    cooldown: 20,
  });
  d.testChargeRelease('x', 1.2, 0, 1);
  d.simulate(1);
  let s = d.getState(),
    intent = d.passIntent(),
    chosen = d.selectedPlayer().i;
  let received = false,
    frame = 0;
  for (let i = 0; i < 320; i++) {
    d.simulate(1);
    let state = d.getState();
    if (state.owner !== null) {
      received = state.owner === 0 && d.selectedPlayer().i === 8;
      frame = i;
      break;
    }
  }
  return { velocity: s.velocity, intent, chosen, received, frame };
});
assert.equal(long.intent?.receiver, 8, JSON.stringify(long));
assert.equal(long.chosen, 8);
assert.equal(long.velocity[1], 0);
assert.ok(long.received, JSON.stringify(long));
console.log('OK pase de lado a lado manteniendo X', long);
let noAim = await p.evaluate(() => {
  Math.random = () => 0.5;
  let d = __footballDebug;
  d.testSetup({
    players: [
      { team: 0, i: 10, x: 0, z: 0 },
      { team: 0, i: 8, x: 10, z: 0 },
    ],
    owner: [0, 10],
    controlled: 10,
    ball: [0.65, 0.2, 0],
    cooldown: 20,
  });
  d.testChargeRelease('x', 0.05, 0, 0);
  d.simulate(1);
  return { intent: d.passIntent(), selected: d.selectedPlayer() };
});
assert.equal(noAim.selected.i, 8, JSON.stringify(noAim));
console.log('OK toque sin dirección apunta a compañero cercano', noAim);
// Exercise real keydown and release, not just the deterministic test hook.
await p.evaluate(() => {
  Math.random = () => 0.5;
  __footballDebug.testSetup({
    players: [
      { team: 0, i: 10, x: 0, z: 0 },
      { team: 0, i: 8, x: 10, z: 0 },
    ],
    owner: [0, 10],
    controlled: 10,
    ball: [0.65, 0.2, 0],
    cooldown: 20,
  });
});
await p.keyboard.press('ArrowRight');
await p.keyboard.press('x');
await p.waitForFunction(() => __footballDebug.getState().owner === null, null, { timeout: 12000 });
let after = await p.evaluate(() => ({
  velocity: __footballDebug.getState().velocity,
  selected: __footballDebug.selectedPlayer(),
}));
assert.equal(after.selected.i, 8, JSON.stringify(after));
assert.equal(after.velocity[1], 0);
console.log('OK toque real de X pasa sin mantener', after);
assert.deepEqual(errors, []);
await b.close();
