// Prueba de humo en navegador: abre cada modo con IA contra IA y comprueba
// que no hay errores de página y que la simulación avanza.
// Uso: node tests/engine/browser-smoke.mjs [url_base]   (por defecto http://localhost:5173/)
// Requiere `npm run dev` en marcha.
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://localhost:5173/';
const modes = ['f11', 'sala', 'm3', 'm2', 'm1'];
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
let fail = 0;

// menú principal
{
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base);
  await p.waitForSelector('.rf-btn', { timeout: 60000 });
  const n = await p.locator('.rf-btn').count();
  const ok = errs.length === 0 && n >= 4;
  console.log(JSON.stringify({ screen: 'menu', buttons: n, errors: errs }), ok ? 'OK' : 'FALLO');
  if (!ok) fail++;
  await p.close();
}

for (const mode of modes) {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${base}?play=${mode}&ai=1&seed=3&quality=low&replays=0`);
  let r = null;
  try {
    await p.waitForFunction(() => window.__rfGame && window.__rfGame.state === 'play', null, {
      timeout: 120000,
    });
    const t0 = await p.evaluate(() => window.__rfGame.sim.tick);
    await p.waitForTimeout(5000);
    r = await p.evaluate(() => {
      const g = window.__rfGame;
      const ball = g.sim.ball;
      return {
        tick: g.sim.tick,
        phase: g.sim.phase,
        finite: [ball.x, ball.y, ball.z].every(Number.isFinite),
        calls: g.lastInfo?.calls,
      };
    });
    r.advanced = r.tick - t0;
  } catch (e) {
    errs.push('timeout: ' + e.message.split('\n')[0]);
  }
  const ok = errs.length === 0 && r && r.advanced > 30 && r.finite;
  console.log(JSON.stringify({ mode, ...r, errors: errs }), ok ? 'OK' : 'FALLO');
  if (!ok) fail++;
  await p.close();
}
await b.close();
console.log(fail ? `browser-smoke: ${fail} fallos` : 'browser-smoke: OK');
process.exit(fail ? 1 : 0);
