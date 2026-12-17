import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
let b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 900, height: 650 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1500);
await p.click('[data-open=play]');
await p.click('#start');
for (const team of [0, 1]) {
  let result = await p.evaluate((team) => {
    let d = __footballDebug,
      side = team === 0 ? -1 : 1,
      att = 1 - team,
      ps = [];
    for (let t of [0, 1])
      for (let i = 0; i <= 10; i++) ps.push({ team: t, i, x: side * -15, z: (i - 5) * 5 });
    ps.push({ team, i: 0, x: side * 45, z: 0 }, { team: att, i: 10, x: side * 43.9, z: 0 });
    d.testSetup({
      players: ps,
      owner: [att, 10],
      controlled: 10,
      decision: 100,
      ball: [side * 44.55, 0.2, 0],
    });
    d.simulate(1);
    return {
      state: d.getState(),
      keeper: d.keepers().find((k) => k.team === team),
      toast: document.querySelector('#toast').textContent,
    };
  }, team);
  console.log(
    'KEEPER',
    team,
    JSON.stringify({ owner: result.state.owner, keeper: result.keeper, toast: result.toast }),
  );
  assert.equal(result.state.owner, team);
  assert.equal(result.keeper.holding, true);
  assert.equal(result.toast, '¡ATRAPA EL PORTERO!');
}
let own = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup({
    players: [
      { team: 1, i: 0, x: 45, z: 0 },
      { team: 1, i: 10, x: 43.9, z: 0 },
    ],
    owner: [1, 10],
    decision: 100,
    ball: [44.55, 0.2, 0],
    cooldown: 10,
  });
  d.simulate(1);
  return d.ownerPlayer();
});
assert.equal(own.team, 1);
assert.equal(own.i, 10);
console.log('Sin captura de balón del compañero');
let far = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup({
    players: [
      { team: 1, i: 0, x: 45, z: 0 },
      { team: 0, i: 10, x: 42, z: 4 },
    ],
    owner: [0, 10],
    ball: [42.65, 0.2, 4],
    cooldown: 10,
  });
  d.simulate(1);
  return d.ownerPlayer();
});
assert.equal(far.team, 0);
console.log('Sin capturas a distancia');
assert.deepEqual(errors, []);
await b.close();
