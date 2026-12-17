// Run: node tests/browser-scenarios.mjs /absolute/path/to/standalone.html
// Requires Playwright/Chromium and WebGL software rendering in headless environments.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const file = process.argv[2];
if (!file) throw new Error('Pass the standalone HTML path');
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] });
const p = await b.newPage({ viewport: { width: 800, height: 600 } }),
  errors = [],
  results = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto((/^https?:/.test(file) ? file : pathToFileURL(file).href) + '?test=1');
await p.waitForTimeout(1800);
await p.click('[data-open=play]');
await p.click('#start');
async function check(name, fn) {
  try {
    let value = await fn();
    results.push({ name, pass: true, detail: value });
    console.log('OK', name);
  } catch (e) {
    results.push({ name, pass: false, error: e.message });
    console.log('FAIL', name, e.message);
  }
}
await p.evaluate(() => {
  window.savedRandom = Math.random;
  Math.random = () => 0;
});
await check('Porteros: reaccionan a tiros bajos y altos', () =>
  p.evaluate(() => {
    let all = [];
    for (let [y, vy] of [
      [0.4, 0],
      [1.6, 1],
    ]) {
      __footballDebug.testSetup();
      __footballDebug.keeperShot(1, 2.4, y, vy);
      let modes = [];
      for (let i = 0; i < 45; i++) {
        __footballDebug.simulate(1);
        modes.push(__footballDebug.keepers()[1].mode);
      }
      all.push([...new Set(modes)]);
    }
    if (!all.every((x) => x.includes('dive'))) throw Error('Sin estirada detectada');
    return all;
  }),
);
await check('Porteros: contacto de manos y atrapada', () =>
  p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.keeperHandShot(1);
    for (let i = 0; i < 25 && !__footballDebug.keepers()[1].holding; i++) __footballDebug.simulate(1);
    if (!__footballDebug.keepers()[1].holding) throw Error('No atrapó');
    return true;
  }),
);
await check('Portero: sale hacia un centro alcanzable', () =>
  p.evaluate(() => {
    __footballDebug.testSetup({
      players: [{ team: 1, i: 0, x: 49, z: 0 }],
      ball: [45, 1.6, 3],
      velocity: [2, 3, -2],
      lastTouch: 0,
      cooldown: 3,
    });
    __footballDebug.simulate(1);
    let k = __footballDebug.keepers()[1];
    if (k.mode !== 'cross') throw Error('Modo: ' + k.mode);
    __footballDebug.simulate(20);
    let next = __footballDebug.keepers()[1];
    if (Math.abs(next.x - k.x) + Math.abs(next.z - k.z) < 0.1)
      throw Error('Sin movimiento hacia la trayectoria');
    return { before: k.mode, after: next.mode, x: next.x, z: next.z };
  }),
);
await check('Defensas: interceptan balón en movimiento', () =>
  p.evaluate(() => {
    __footballDebug.testSetup({
      players: [{ team: 0, i: 2, x: 0, z: 0 }],
      ball: [-4, 0.2, 0],
      velocity: [10, 0, 0],
      lastTouch: 1,
    });
    __footballDebug.simulate(45);
    let o = __footballDebug.getState().owner;
    if (o !== 0) throw Error('Sin recuperación local: ' + o);
    return o;
  }),
);
await check('Segada automática: preparación y recuperación limpia', () =>
  p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.defenseScenario();
    __footballDebug.simulate(1);
    let start = __footballDebug.defenseState();
    __footballDebug.simulate(75);
    let end = __footballDebug.defenseState(),
      owner = __footballDebug.getState().owner;
    if (start.slide <= 0 || end.slide !== 0 || owner !== 1)
      throw Error(JSON.stringify({ start, end, owner }));
    return { start, end, owner };
  }),
);
await check('Segada: bloqueo de tiro', () =>
  p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.blockScenario();
    __footballDebug.simulate(20);
    let s = document.querySelector('#toast').textContent;
    if (s !== '¡BLOQUEO!') throw Error(s);
    return s;
  }),
);
await check('Control difícil: puede rebotar en vez de quedar pegado', () =>
  p.evaluate(() => {
    __footballDebug.testSetup({
      players: [{ team: 0, i: 2, x: 0, z: 0 }],
      ball: [-4, 0.2, 0],
      velocity: [10, 0, 0],
      lastTouch: 1,
    });
    Math.random = () => 0.999;
    __footballDebug.simulate(26);
    let state = __footballDebug.getState();
    Math.random = () => 0;
    if (state.owner !== null || Math.hypot(...state.velocity) < 0.1)
      throw Error(JSON.stringify({ owner: state.owner, velocity: state.velocity }));
    return { owner: state.owner, velocity: state.velocity };
  }),
);
await check('Apoyos: varios compañeros se mueven sin dirigir al usuario', () =>
  p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.give();
    __footballDebug.simulate(1);
    let a = __footballDebug.teamShape(0);
    __footballDebug.simulate(90);
    let b = __footballDebug.teamShape(0),
      n = b.roles.filter((q) => {
        let x = a.roles.find((v) => v.i === q.i);
        return x && Math.hypot(x.position[0] - q.position[0], x.position[1] - q.position[1]) > 0.25;
      }).length;
    if (n < 5) throw Error('Solo ' + n + ' jugadores movidos');
    return n;
  }),
);
await check('Delantero: remata un balón aéreo de primeras', () =>
  p.evaluate(() => {
    __footballDebug.testSetup({
      players: [{ team: 1, i: 9, x: -38, z: 0 }],
      ball: [-35, 1, 0],
      velocity: [-10, 1, 0],
      lastTouch: 1,
      cooldown: 4,
    });
    __footballDebug.simulate(35);
    let toast = document.querySelector('#toast').textContent;
    if (!['¡VOLEA!', '¡REMATE DE CABEZA!', '¡REMATE DE PRIMERA!'].includes(toast)) throw Error(toast);
    return toast;
  }),
);
await check('Transición: reacción tras pérdida y contraataque', () =>
  p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.give();
    __footballDebug.simulate(1);
    __footballDebug.giveAI(10, 0);
    __footballDebug.simulate(2);
    let h = __footballDebug.teamShape(0),
      a = __footballDebug.teamShape(1),
      roles = h.roles.map((q) => q.role),
      runners = a.roles.filter((q) => q.role === 'ruptura diagonal').length;
    if (!roles.includes('presión al balón') || a.phase !== 'transición rápida' || runners < 1)
      throw Error(JSON.stringify({ roles, phase: a.phase, runners }));
    return { pressure: roles.filter((q) => q.includes('presión')).length, phase: a.phase, runners };
  }),
);
await check('Pared: se realiza el pase de devolución', () =>
  p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.wallScenario();
    __footballDebug.simulate(90);
    let s = __footballDebug.wallState();
    if (s.returns < 1) throw Error(JSON.stringify(s));
    return s.returns;
  }),
);
await check('Postes y larguero: el balón rebota', () =>
  p.evaluate(() => {
    let a = [];
    for (const [z, y] of [
      [3.66, 1],
      [0, 2.44],
    ]) {
      __footballDebug.testSetup();
      __footballDebug.frameShot(z, y);
      __footballDebug.simulate(12);
      let s = __footballDebug.getState();
      if (s.velocity[0] >= 0 || s.score[0] !== 0) throw Error(JSON.stringify(s.velocity));
      a.push(s.velocity);
    }
    return a;
  }),
);
await check('Sprint: consume energía sin velocidad ilimitada', async () => {
  await p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.give();
  });
  await p.keyboard.down('ArrowRight');
  await p.keyboard.down('Shift');
  let d = await p.evaluate(() => {
    let before = __footballDebug.motionState();
    __footballDebug.simulate(180);
    return { before, after: __footballDebug.motionState() };
  });
  await p.keyboard.up('Shift');
  await p.keyboard.up('ArrowRight');
  assert.ok(d.after.stamina < d.before.stamina);
  assert.ok(d.after.speed < 10);
  return d.after;
});
await check('Regate: amago manual y protección', async () => {
  await p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.give();
  });
  await p.keyboard.down('ArrowRight');
  await p.keyboard.down('t');
  await p.waitForFunction(() => __footballDebug.duelState().feintCooldown > 0, null, { timeout: 20000 });
  let d = await p.evaluate(() => __footballDebug.duelState());
  await p.keyboard.up('t');
  await p.keyboard.down('f');
  await p.evaluate(() => __footballDebug.simulate(15));
  await p.keyboard.up('f');
  await p.keyboard.up('ArrowRight');
  assert.ok(d.feint > 0);
  return d;
});
await check('Pase manual', async () => {
  await p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.give();
  });
  await p.keyboard.down('ArrowUp');
  await p.keyboard.down('x');
  await p.waitForTimeout(200);
  await p.keyboard.up('x');
  await p.waitForFunction(() => __footballDebug.getState().velocity[2] < -1, null, { timeout: 20000 });
  await p.keyboard.up('ArrowUp');
  return await p.evaluate(() => __footballDebug.getState().velocity);
});
await check('Centro manual asistido', async () => {
  await p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.crossScenario();
  });
  await p.keyboard.down('ArrowUp');
  await p.keyboard.down('v');
  await p.waitForTimeout(250);
  await p.keyboard.up('v');
  await p.waitForFunction(() => __footballDebug.crossState() != null, null, { timeout: 20000 });
  await p.keyboard.up('ArrowUp');
  return await p.evaluate(() => __footballDebug.crossState());
});
await check('Disparo cargado manual con rosca', async () => {
  await p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.give();
  });
  await p.keyboard.down('ArrowRight');
  await p.keyboard.down('e');
  await p.keyboard.down('b');
  await p.waitForTimeout(300);
  await p.keyboard.up('b');
  await p.waitForFunction(() => __footballDebug.getState().velocity[0] > 2, null, { timeout: 20000 });
  let s = await p.evaluate(() => __footballDebug.getState());
  await p.keyboard.up('e');
  await p.keyboard.up('ArrowRight');
  assert.ok(s.spin[1] > 0);
  return { velocity: s.velocity, spin: s.spin };
});
await check('Córner y saque de banda conservan el estado de reinicio', () =>
  p.evaluate(() => {
    let r = [];
    for (let [kind, x, z] of [
      ['CÓRNER', 52, 33],
      ['SAQUE DE BANDA', 0, 34],
    ]) {
      __footballDebug.testSetup();
      __footballDebug.restart(0, kind, x, z);
      __footballDebug.simulate(10);
      let t = __footballDebug.getState().restart?.type;
      if (t !== kind) throw Error('Reinicio incorrecto: ' + t);
      r.push(t);
    }
    return r;
  }),
);
await check('Uno contra uno: no roba automáticamente desde lejos', async () => {
  await p.evaluate(() => {
    __footballDebug.testSetup({
      players: [
        { team: 0, i: 10, x: 0, z: 0 },
        { team: 1, i: 10, x: 2.8, z: 0 },
      ],
      owner: [1, 10],
      controlled: 10,
      ball: [2.2, 0.2, 0],
      decision: 20,
    });
    Math.random = () => 0;
  });
  await p.keyboard.press('x');
  let s = await p.evaluate(() => {
    __footballDebug.simulate(3);
    return __footballDebug.getState();
  });
  assert.equal(s.owner, 1);
  return s.owner;
});
await check('Uno contra uno: entrada cercana puede fallar', async () => {
  await p.evaluate(() => {
    __footballDebug.testSetup({
      players: [
        { team: 0, i: 10, x: 0, z: 0 },
        { team: 1, i: 10, x: 1.3, z: 0 },
      ],
      owner: [1, 10],
      controlled: 10,
      ball: [0.9, 0.2, 0],
      decision: 20,
    });
    Math.random = () => 0.999;
  });
  await p.keyboard.press('x');
  let s = await p.evaluate(() => {
    __footballDebug.simulate(3);
    return { owner: __footballDebug.getState().owner, toast: document.querySelector('#toast').textContent };
  });
  assert.equal(s.owner, 1);
  assert.equal(s.toast, '¡INTENTO FALLIDO!');
  return s;
});
await p.evaluate(() => {
  Math.random = window.savedRandom;
});
await check('Estabilidad: 20 segundos simulados sin valores inválidos', () =>
  p.evaluate(() => {
    __footballDebug.testSetup();
    __footballDebug.give();
    __footballDebug.simulate(1200);
    let all = __footballDebug.testPlayers(),
      ball = __footballDebug.getState().ball;
    if (
      !all.every((q) => Number.isFinite(q.x) && Number.isFinite(q.z) && Number.isFinite(q.v)) ||
      !ball.every(Number.isFinite)
    )
      throw Error('Valor inválido');
    return { players: all.length, ball };
  }),
);
results.push({ name: 'Errores JavaScript', pass: errors.length === 0, detail: errors });
console.log(JSON.stringify(results, null, 2));
await b.close();
if (results.some((r) => !r.pass)) process.exitCode = 1;
