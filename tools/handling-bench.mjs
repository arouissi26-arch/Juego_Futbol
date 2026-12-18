// Banco de pruebas del manejo: entradas guionizadas a un jugador humano, sin rivales cerca.
// node tools/handling-bench.mjs  → JSON con medidas (también lo usa tests/engine/handling.test.js)
import { createMatch, step, emptyCmd, DT } from '../src/sim/match.js';

export function scenario(name, script, { secs = 4, withBall = true } = {}) {
  const m = createMatch({
    mode: 'f11',
    seed: 7,
    humans: [{ team: 0, fixed: 9 }],
    difficulty: ['normal', 'normal'],
  });
  m.phase = 'play';
  m.restart = null;
  const p = m.players[9];
  // aparta a todos los demás para medir solo el manejo
  for (const q of m.players)
    if (q !== p) {
      q.x = q.team ? 45 : -45;
      q.z = (q.i % 11) * 3 - 15;
      q.off = true;
    }
  p.x = -20;
  p.z = 0;
  p.yaw = Math.PI / 2;
  p.vx = p.vz = 0;
  const b = m.ball;
  Object.assign(b, {
    x: p.x + 0.5,
    y: m.bc.r,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: withBall ? p.i : -1,
    held: -1,
  });
  const out = { lost: false, t: [], speed: [], x: [], z: [], ballD: [] };
  for (let i = 0; i < secs / DT; i++) {
    const t = i * DT;
    const cmd = { ...emptyCmd(), ...script(t, p, m) };
    step(m, [cmd]);
    out.t.push(t);
    out.speed.push(p.speed);
    out.x.push(p.x);
    out.z.push(p.z);
    out.ballD.push(Math.hypot(b.x - p.x, b.z - p.z));
    if (withBall && b.owner !== p.i && !out.lostAt) {
      out.lost = true;
      out.lostAt = +t.toFixed(2);
    }
  }
  out.p = p;
  out.m = m;
  return out;
}

export function measure() {
  const r = {};
  // 1) cambio de sentido en sprint (sin balón): tiempo hasta ir a >4 m/s en sentido contrario
  {
    const s = scenario('reverse', (t) => ({ mx: t < 2 ? 1 : -1, mz: 0, sprint: 1 }), { withBall: false });
    const i = s.t.findIndex((t, k) => t > 2 && s.x[k] < s.x[k - 1] && (s.x[k - 1] - s.x[k]) / DT > 4);
    r.reverseSprint = +(s.t[i] - 2).toFixed(2);
  }
  // 2) giro de 90° con balón a velocidad de carrera: tiempo hasta ir a >70° de la dirección inicial y balón conservado
  {
    const s = scenario('cut90', (t) => ({ mx: t < 1.5 ? 1 : 0, mz: t < 1.5 ? 0 : 1 }));
    const i = s.t.findIndex(
      (t, k) => t > 1.5 && Math.atan2(s.z[k] - s.z[k - 1], s.x[k] - s.x[k - 1]) > (70 * Math.PI) / 180,
    );
    r.cut90 = +(s.t[i] - 1.5).toFixed(2);
    r.cut90Lost = s.lost;
  }
  // 3) zigzag con balón a velocidad de carrera (cambio cada 0,6 s)
  {
    const s = scenario('zigzag', (t) => ({ mx: 0.7, mz: Math.floor(t / 0.6) % 2 ? 0.7 : -0.7 }), { secs: 5 });
    r.zigzagLost = s.lost ? s.lostAt : false;
    r.zigzagMaxBall = +Math.max(...s.ballD.slice(30)).toFixed(2);
  }
  // 3b) zigzag en conducción pegada (mantener «entrada» con balón)
  {
    const s = scenario(
      'zigzagClose',
      (t) => ({ mx: 0.7, mz: Math.floor(t / 0.6) % 2 ? 0.7 : -0.7, tackle: 1 }),
      { secs: 5 },
    );
    r.closeLost = s.lost ? s.lostAt : false;
    r.closeMaxBall = +Math.max(...s.ballD.slice(30)).toFixed(2);
    r.closeTop = +Math.max(...s.speed).toFixed(2);
  }
  // 4) sprint con balón: distancia máxima del balón (conducción larga) y conservación
  {
    const s = scenario('sprint', () => ({ mx: 1, sprint: 1 }), { secs: 4 });
    r.sprintLost = s.lost ? s.lostAt : false;
    r.sprintMaxBall = +Math.max(...s.ballD.slice(30)).toFixed(2);
    r.sprintTop = +Math.max(...s.speed).toFixed(2);
  }
  // 5) media vuelta con balón (180°) a carrera
  {
    const s = scenario('turn180', (t) => ({ mx: t < 1.5 ? 1 : -1 }), { secs: 3.5 });
    const i = s.t.findIndex((t, k) => t > 1.5 && (s.x[k - 1] - s.x[k]) / DT > 2.5);
    r.turn180 = i > 0 ? +(s.t[i] - 1.5).toFixed(2) : null;
    r.turn180Lost = s.lost ? s.lostAt : false;
  }
  // 6) parada en seco con balón: distancia de frenado desde carrera
  {
    const s = scenario('stop', (t) => ({ mx: t < 1.5 ? 1 : 0 }), { secs: 3 });
    const k0 = s.t.findIndex((t) => t >= 1.5);
    const k1 = s.speed.findIndex((v, k) => k > k0 && v < 0.3);
    r.stopDist = +(s.x[k1] - s.x[k0]).toFixed(2);
    r.stopLost = s.lost ? s.lostAt : false;
  }
  return r;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(measure(), null, 1));
