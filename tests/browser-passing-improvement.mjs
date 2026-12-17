import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] }),
  p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(process.argv[2]) ? process.argv[2] : pathToFileURL(process.argv[2]).href) + '?test=1');
await p.waitForTimeout(1600);
await p.click('[data-open=play]');
await p.click('#start');
for (const team of [0, 1]) {
  let r = await p.evaluate((team) => {
    Math.random = () => 0;
    let f = __footballDebug.testIncomingPass(team),
      intent = __footballDebug.passIntent();
    __footballDebug.simulate(10);
    let roles = __footballDebug.teamShape(team).roles,
      receiver = roles.find((q) => q.i === f.to),
      i = 10;
    while (i++ < 180 && __footballDebug.getState().owner === null) __footballDebug.simulate(1);
    return {
      f,
      intent,
      role: receiver?.role,
      state: __footballDebug.getState(),
      controlled: __footballDebug.duelState().controlled,
      steps: i,
    };
  }, team);
  assert.equal(r.intent.team, team);
  assert.equal(r.intent.receiver, 8);
  if (team === 1) assert.equal(r.role, 'recepción de pase');
  assert.equal(r.state.owner, team);
  if (team === 0) assert.equal(r.controlled, 8);
  assert.ok(r.steps < 180);
  console.log(`OK pase equipo ${team}, receptor real y control ${r.steps} fotogramas`);
}
assert.deepEqual(errors, []);
console.log('OK sin errores JavaScript');
await b.close();
