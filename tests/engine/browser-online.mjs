// Prueba de navegador del online: servidor real + proxy con latencia y pérdida + dos páginas de Chromium.
// Uso: node tests/engine/browser-online.mjs http://localhost:5173/ [latencia_ms=100] [pérdida=0.02]
// (con `npm run dev` en marcha). Una página crea la sala, la otra se une con el código, el anfitrión
// empieza y una persona corre con el teclado; se comprueba que ambas ven el mismo partido.
import { chromium } from 'playwright';
import { WebSocketServer, WebSocket } from 'ws';
import { startServer } from '../../server/index.js';

const base = process.argv[2] || 'http://localhost:5173/';
const delay = +(process.argv[3] ?? 100);
const loss = +(process.argv[4] ?? 0.02);
const srv = await startServer({ port: 0, log: () => {} });
// proxy: retrasa ambos sentidos y pierde un % de los paquetes de entrada del cliente
const proxy = new WebSocketServer({ port: 0 });
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
proxy.on('connection', (client) => {
  const up = new WebSocket(`ws://127.0.0.1:${srv.port}`);
  const q = [];
  up.on('open', () => q.splice(0).forEach((d) => up.send(d)));
  client.on('message', (d) => {
    const s = d.toString();
    if (s.includes('"t":"in"') && rnd() < loss) return;
    setTimeout(() => (up.readyState === 1 ? up.send(s) : q.push(s)), delay / 2);
  });
  up.on('message', (d) => setTimeout(() => client.readyState === 1 && client.send(d.toString()), delay / 2));
  client.on('close', () => up.close());
  up.on('close', () => client.close());
});
const proxyUrl = `ws://127.0.0.1:${proxy.address().port}`;
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
let failed = false;
const fail = (m) => {
  console.error('FALLO:', m);
  failed = true;
};
try {
  const pages = [];
  for (let i = 0; i < 2; i++) {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } });
    p.on('pageerror', (e) => fail('error en la página ' + i + ': ' + e.message));
    await p.goto(base + '?quality=low');
    await p.waitForSelector('[data-a="online"]', { timeout: 120000 });
    await p.click('[data-a="online"]');
    await p.fill('.name', 'Persona' + (i + 1));
    await p.fill('.url', proxyUrl);
    pages.push(p);
  }
  await pages[0].selectOption('.mode', 'm2');
  await pages[0].click('[data-a="create"]');
  await pages[0].waitForSelector('.rf-room', { timeout: 10000 });
  const code = (await pages[0].textContent('.rf-room')).trim();
  await pages[1].fill('.code', code);
  await pages[1].click('[data-a="join"]');
  await pages[0].waitForFunction(
    () =>
      document.querySelectorAll('.rf-chip').length &&
      [...document.querySelectorAll('.rf-chip')].filter((c) => /Persona/.test(c.textContent)).length === 2,
    null,
    { timeout: 10000 },
  );
  await pages[0].click('[data-a="start"]');
  for (const p of pages)
    await p.waitForFunction(() => window.__rfGame && window.__rfGame.state === 'play', null, {
      timeout: 120000,
    });
  // la persona 1 corre hacia la derecha 3 s
  const pos = () =>
    pages[0].evaluate(() => {
      const g = window.__rfGame;
      const h = g.sim.humans[g.net.you];
      const p = g.sim.players[h.fixed];
      return { x: p.x, z: p.z, tick: g.sim.tick };
    });
  const a = await pos();
  await pages[0].keyboard.down('KeyD');
  await pages[0].waitForTimeout(3000);
  await pages[0].keyboard.up('KeyD');
  await pages[0].waitForTimeout(1500);
  const bpos = await pos();
  const other = await pages[1].evaluate(() => {
    const g = window.__rfGame;
    // el jugador de la persona 1 visto desde la página 2
    const h = g.sim.humans.find((x, k) => k !== g.net.you);
    const p = g.sim.players[h.fixed];
    return { x: p.x, z: p.z, tick: g.sim.tick, score: g.sim.score };
  });
  const moved = Math.hypot(bpos.x - a.x, bpos.z - a.z);
  const diff = Math.hypot(bpos.x - other.x, bpos.z - other.z);
  console.log(
    JSON.stringify({
      delay,
      loss,
      moved: +moved.toFixed(2),
      diffBetweenPages: +diff.toFixed(3),
      ticks: [bpos.tick, other.tick],
    }),
  );
  if (moved < 5) fail('el jugador no se movió lo suficiente: ' + moved.toFixed(2));
  if (diff > 1.0) fail('las dos páginas no ven al jugador en el mismo sitio: ' + diff.toFixed(2) + ' m');
} catch (e) {
  fail(e.message);
} finally {
  await b.close();
  proxy.close();
  srv.close();
}
console.log(failed ? 'browser-online: FALLO' : 'browser-online: OK');
process.exit(failed ? 1 : 0);
