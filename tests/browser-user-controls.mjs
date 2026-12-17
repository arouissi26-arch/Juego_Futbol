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
const setup = async () =>
  p.evaluate(() =>
    __footballDebug.testSetup({
      players: [
        { team: 0, i: 10, x: 0, z: 0 },
        { team: 0, i: 8, x: 15, z: 2 },
      ],
      owner: [0, 10],
      controlled: 10,
      ball: [0.65, 0.2, 0],
      cooldown: 20,
    }),
  );
let sw = await p.evaluate(() => {
  let d = __footballDebug;
  d.testSetup({
    players: [
      { team: 0, i: 10, x: -15, z: 0 },
      { team: 0, i: 5, x: 2, z: 0 },
    ],
    ball: [0, 0.2, 0],
    velocity: [0, 0, 0],
    controlled: 10,
    cooldown: 20,
  });
  d.simulate(1);
  return d.selectedPlayer();
});
assert.equal(sw.i, 5);
console.log('OK cambio automático al compañero cercano', sw.i);
await setup();
await p.keyboard.down('ArrowRight');
let motion = await p.evaluate(() => {
  let d = __footballDebug;
  d.simulate(60);
  let x1 = d.testPlayers().find((q) => q.team === 0 && q.i === 10).x;
  return x1;
});
await p.keyboard.up('ArrowRight');
await p.keyboard.down('ArrowLeft');
let x2 = await p.evaluate(() => {
  __footballDebug.simulate(35);
  return {
    player: __footballDebug.testPlayers().find((q) => q.team === 0 && q.i === 10),
    state: __footballDebug.getState().owner,
    selected: __footballDebug.selectedPlayer(),
  };
});
await p.keyboard.up('ArrowLeft');
assert.ok(x2.player.x < motion - 1, JSON.stringify({ motion, x2 }));
console.log('OK giro rápido con inversión de dirección', motion, x2);
await setup();
await p.evaluate(() => {
  let opt = { key: ' ', bubbles: true };
  window.dispatchEvent(new KeyboardEvent('keydown', opt));
  window.dispatchEvent(new KeyboardEvent('keyup', opt));
  window.dispatchEvent(new KeyboardEvent('keydown', opt));
  __footballDebug.simulate(1);
});
let dr = await p.evaluate(() => ({
  state: __footballDebug.duelState(),
  owner: __footballDebug.getState().owner,
}));
await p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true })));
assert.ok(dr.state.feint > 0, JSON.stringify(dr));
assert.equal(dr.owner, 0);
await p.waitForTimeout(450);
assert.equal(await p.evaluate(() => __footballDebug.getState().owner), 0);
console.log('OK doble espacio activa regate sin lanzar pase');
await setup();
await p.evaluate(() => {
  let opt = { key: ' ', bubbles: true };
  window.dispatchEvent(new KeyboardEvent('keydown', opt));
  window.dispatchEvent(new KeyboardEvent('keyup', opt));
});
await p.waitForFunction(() => __footballDebug.getState().owner === null, null, { timeout: 5000 });
console.log('OK un espacio rápido sigue siendo pase');
await setup();
await p.keyboard.down('ArrowRight');
await p.keyboard.down('b');
await p.waitForTimeout(1250);
await p.keyboard.up('b');
let shot = await p.evaluate(() => {
  __footballDebug.simulate(1);
  return __footballDebug.getState();
});
await p.keyboard.up('ArrowRight');
assert.ok(shot.velocity[1] > 5, JSON.stringify(shot.velocity));
console.log('OK tiro cargado se eleva', shot.velocity);
for (const key of ['x', 'v']) {
  let data = await p.evaluate((key) => {
    let d = __footballDebug;
    Math.random = () => 0.5;
    d.testSetup({
      players: [
        { team: 0, i: 10, x: 0, z: 0 },
        { team: 0, i: 8, x: 15, z: 2 },
      ],
      owner: [0, 10],
      controlled: 10,
      ball: [0.65, 0.2, 0],
      cooldown: 20,
    });
    let evt = (kind, k) => window.dispatchEvent(new KeyboardEvent(kind, { key: k, bubbles: true }));
    evt('keydown', 'ArrowRight');
    d.testChargeRelease(key, key === 'v' ? 0.5 : 0.1, 1, 0);
    d.simulate(1);
    evt('keyup', 'ArrowRight');
    let launch = d.getState().velocity,
      received = false,
      frame = 0;
    for (let i = 0; i < 240; i++) {
      d.simulate(1);
      if (d.getState().owner === 0 && d.selectedPlayer().i === 8) {
        received = true;
        frame = i;
        break;
      }
    }
    evt('keyup', 'ArrowRight');
    return { launch, received, frame };
  }, key);
  assert.ok(data.received, JSON.stringify({ key, data }));
  if (key === 'v') assert.ok(data.launch[1] > 1);
  console.log('OK pase ' + key + ' guiado y recepción real', data);
}
let c = await p.evaluate(() => {
  let d = __footballDebug;
  Math.random = () => 0.3;
  d.testSetup({
    players: [
      { team: 0, i: 5, x: 0, z: 0 },
      { team: 0, i: 10, x: -20, z: 0 },
    ],
    ball: [-4, 0.2, 0.85],
    velocity: [9, 0, 0],
    lastTouch: 0,
    controlled: 10,
    cooldown: 20,
  });
  d.simulate(50);
  return { owner: d.getState().owner, selected: d.selectedPlayer() };
});
assert.equal(c.owner, 0, JSON.stringify(c));
assert.equal(c.selected.i, 5);
console.log('OK control de balón que pasa cerca', c);
assert.deepEqual(errors, []);
await b.close();
