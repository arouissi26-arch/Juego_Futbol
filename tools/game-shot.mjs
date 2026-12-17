// Captura del juego real: node tools/game-shot.mjs "<url>" salida.png [ancho alto espera_ms]
import { chromium } from 'playwright';
const [url, out, w = 1280, h = 720, wait = 4000] = process.argv.slice(2);
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('pageerror', (e) => console.log('ERR', e.message, e.stack?.split('\n').slice(0, 3).join(' | ')));
p.on(
  'console',
  (m) => ['error', 'warning'].includes(m.type()) && console.log('CONSOLE', m.type(), m.text().slice(0, 300)),
);
await p.goto(url);
if (url.includes('play=')) {
  await p.waitForFunction(
    () => window.__rfGame && window.__rfGame.state && window.__rfGame.state !== 'loading',
    null,
    { timeout: 120000 },
  );
}
await p.waitForTimeout(+wait);
const info = await p.evaluate(() => {
  const g = window.__rfGame;
  if (!g) return null;
  const ri = g.r.info;
  return {
    state: g.state,
    tick: g.sim.tick,
    score: g.sim.score,
    phase: g.sim.phase,
    msPerFrame: +(g.stats.ms / Math.max(1, g.stats.frames)).toFixed(1),
    frames: g.stats.frames,
    calls: g.lastInfo?.calls,
    tris: g.lastInfo?.tris,
    geos: ri.memory.geometries,
    tex: ri.memory.textures,
  };
});
console.log(JSON.stringify(info));
await p.screenshot({ path: out });
await b.close();
