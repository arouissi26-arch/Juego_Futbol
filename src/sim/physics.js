// Física del balón: gravedad, arrastre cuadrático, Magnus, bote, rodadura, postes, red, paredes.
// Todo en metros y segundos; se ejecuta con subpasos cuando el balón va rápido.
export const G = 9.81;
const RHO = 1.2;
const CD = 0.25;
const MAGNUS = 0.012;

export function ballConsts(mode) {
  const b = mode.ball;
  const area = Math.PI * b.radius * b.radius;
  return {
    r: b.radius,
    drag: (0.5 * RHO * CD * area) / b.mass,
    rest: b.restitution,
    c0: b.roll * G, // deceleración de rodadura constante
    c1: mode.venue === 'pavilion' ? 0.18 : 0.3, // deceleración proporcional (césped frena más que parqué)
  };
}

// Distancia recorrida rodando desde v0 hasta vf con a = −(c0 + c1·v)
export function rollDistance(v0, vf, c) {
  if (v0 <= vf) return 0;
  return (v0 - vf) / c.c1 - (c.c0 / (c.c1 * c.c1)) * Math.log((c.c0 + c.c1 * v0) / (c.c0 + c.c1 * vf));
}
export function groundSpeedFor(dist, arrive, c) {
  let lo = arrive,
    hi = 45;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (rollDistance(mid, arrive, c) < dist) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
// tiempo que tarda en recorrer dist rodando desde v0 (Infinity si no llega)
export function rollTime(v0, dist, c) {
  if (rollDistance(v0, 0.05, c) < dist) return Infinity;
  // v(t) = (v0 + c0/c1) e^(−c1 t) − c0/c1 ; s(t) = (v0 + c0/c1)(1 − e^(−c1 t))/c1 − c0 t / c1
  let lo = 0,
    hi = 20;
  const k = v0 + c.c0 / c.c1;
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2;
    const s = (k * (1 - Math.exp(-c.c1 * t))) / c.c1 - (c.c0 * t) / c.c1;
    if (s < dist) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}

// Avanza el balón dt segundos. Devuelve eventos de colisión en ev.
export function stepBall(m, dt, ev) {
  const ball = m.ball;
  const c = m.bc;
  if (ball.held >= 0) return;
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  const sub = speed > 26 ? 4 : speed > 12 ? 2 : 1;
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    const air = ball.y > c.r + 0.004 || ball.vy > 0.3;
    if (air) {
      const v = Math.hypot(ball.vx, ball.vy, ball.vz);
      const d = c.drag * v;
      // Magnus: ω × v
      const mx = ball.sy * ball.vz - ball.sz * ball.vy;
      const my = ball.sz * ball.vx - ball.sx * ball.vz;
      const mz = ball.sx * ball.vy - ball.sy * ball.vx;
      ball.vx += (-d * ball.vx + MAGNUS * mx) * h;
      ball.vy += (-G - d * ball.vy + MAGNUS * my) * h;
      ball.vz += (-d * ball.vz + MAGNUS * mz) * h;
      const sd = Math.exp(-0.5 * h);
      ball.sx *= sd;
      ball.sy *= sd;
      ball.sz *= sd;
    } else {
      // rodando
      const v = Math.hypot(ball.vx, ball.vz);
      if (v > 0) {
        const dec = (c.c0 + c.c1 * v) * h;
        const nv = Math.max(0, v - dec);
        ball.vx *= nv / v;
        ball.vz *= nv / v;
      }
      ball.vy = 0;
      ball.y = c.r;
      // el efecto lateral curva un poco la rodadura y se disipa rápido
      const sd = Math.exp(-3 * h);
      ball.sx *= sd;
      ball.sy *= sd;
      ball.sz *= sd;
    }
    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;
    if (ball.y < c.r) {
      ball.y = c.r;
      if (ball.vy < -0.6) {
        const impact = -ball.vy;
        ball.vy = impact * c.rest;
        ball.vx *= 0.88;
        ball.vz *= 0.88;
        ev.push({ t: 'bounce', v: impact, x: ball.x, z: ball.z });
      } else ball.vy = 0;
    }
    collideGoals(m, ev);
    if (m.mode.walls) collideWalls(m, ev);
  }
}

function collideCylinderXZ(ball, cx, cz, rad, r, ev, kind, m) {
  // poste vertical (cilindro) hasta la altura del larguero
  const dx = ball.x - cx,
    dz = ball.z - cz;
  const d = Math.hypot(dx, dz);
  const min = rad + r;
  if (d < min && ball.y < m.mode.goalH + r) {
    const nx = dx / (d || 1),
      nz = dz / (d || 1);
    const vn = ball.vx * nx + ball.vz * nz;
    if (vn < 0) {
      ball.vx -= 1.65 * vn * nx;
      ball.vz -= 1.65 * vn * nz;
      ev.push({ t: kind, v: -vn, x: ball.x, y: ball.y, z: ball.z });
    }
    ball.x = cx + nx * min;
    ball.z = cz + nz * min;
  }
}

export function collideGoals(m, ev) {
  const { ball, mode } = m;
  const r = m.bc.r;
  const hx = mode.length / 2,
    gw = mode.goalW / 2,
    gh = mode.goalH,
    depth = mode.goalDepth;
  const post = 0.06;
  for (const sx of [-1, 1]) {
    const gx = sx * hx;
    if (Math.abs(ball.x - gx) > 2.5 + depth) continue;
    collideCylinderXZ(ball, gx + sx * post, -gw - post, post, r, ev, 'post', m);
    collideCylinderXZ(ball, gx + sx * post, gw + post, post, r, ev, 'post', m);
    // larguero (cilindro horizontal a lo largo de z)
    if (Math.abs(ball.z) < gw + post) {
      const dx = ball.x - (gx + sx * post),
        dy = ball.y - (gh + post);
      const d = Math.hypot(dx, dy);
      if (d < post + r) {
        const nx = dx / (d || 1),
          ny = dy / (d || 1);
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          ball.vx -= 1.6 * vn * nx;
          ball.vy -= 1.6 * vn * ny;
          ev.push({ t: 'bar', v: -vn, x: ball.x, y: ball.y, z: ball.z });
        }
        ball.x = gx + sx * post + nx * (post + r);
        ball.y = gh + post + ny * (post + r);
      }
    }
    // red: el balón dentro de la portería se frena contra el fondo, los laterales y el techo
    const inside = sx * (ball.x - gx) > 0 && Math.abs(ball.z) < gw && ball.y < gh;
    if (inside) {
      const back = gx + sx * (depth - r);
      if (sx * (ball.x - back) > 0) {
        ball.x = back;
        if (sx * ball.vx > 0) {
          ev.push({ t: 'net', v: Math.abs(ball.vx), x: ball.x, y: ball.y, z: ball.z });
          ball.vx *= -0.12;
          ball.vz *= 0.4;
          ball.vy *= 0.4;
        }
      }
      if (Math.abs(ball.z) > gw - r) {
        ball.z = Math.sign(ball.z) * (gw - r);
        ball.vz *= -0.15;
      }
      if (ball.y > gh - r) {
        ball.y = gh - r;
        ball.vy = -Math.abs(ball.vy) * 0.2;
      }
    } else if (sx * (ball.x - gx) > 0 && sx * (ball.x - gx) < depth + r && ball.y < gh + r) {
      // golpea la red por fuera (laterales)
      if (Math.abs(ball.z) < gw + r + 0.02 && Math.abs(ball.z) > gw - 0.05) {
        ball.z = Math.sign(ball.z) * (gw + r + 0.02);
        ball.vz = Math.abs(ball.vz) * 0.2 * Math.sign(ball.z);
        ball.vx *= 0.5;
      }
    }
  }
}

function collideWalls(m, ev) {
  const { ball, mode } = m;
  const r = m.bc.r;
  const hx = mode.length / 2 + 0.6,
    hz = mode.width / 2 + 0.6;
  const wallH = 1.1;
  if (ball.y > wallH + 1.5) return;
  if (Math.abs(ball.z) > hz - r) {
    ball.z = Math.sign(ball.z) * (hz - r);
    if (ball.vz * Math.sign(ball.z) > 0) {
      ev.push({ t: 'wall', v: Math.abs(ball.vz), x: ball.x, z: ball.z });
      ball.vz *= -0.7;
      ball.vx *= 0.9;
    }
  }
  if (Math.abs(ball.x) > hx - r && Math.abs(ball.z) > mode.goalW / 2 + 0.06) {
    ball.x = Math.sign(ball.x) * (hx - r);
    if (ball.vx * Math.sign(ball.x) > 0) {
      ev.push({ t: 'wall', v: Math.abs(ball.vx), x: ball.x, z: ball.z });
      ball.vx *= -0.7;
      ball.vz *= 0.9;
    }
  }
}

// Predicción simple de la trayectoria (sin colisiones) para IA y porteros.
export function predictBall(m, tAhead, out = { x: 0, y: 0, z: 0 }) {
  const b = m.ball;
  const c = m.bc;
  let x = b.x,
    y = b.y,
    z = b.z,
    vx = b.vx,
    vy = b.vy,
    vz = b.vz;
  const h = 1 / 30;
  for (let t = 0; t < tAhead; t += h) {
    if (y > c.r + 0.01 || vy > 0.3) {
      const v = Math.hypot(vx, vy, vz);
      vx -= c.drag * v * vx * h;
      vy -= (G + c.drag * v * vy) * h;
      vz -= c.drag * v * vz * h;
    } else {
      const v = Math.hypot(vx, vz);
      if (v > 0) {
        const nv = Math.max(0, v - (c.c0 + c.c1 * v) * h);
        vx *= nv / v;
        vz *= nv / v;
      }
      vy = 0;
    }
    x += vx * h;
    y += vy * h;
    z += vz * h;
    if (y < c.r) {
      y = c.r;
      vy = vy < -0.6 ? -vy * c.rest : 0;
    }
  }
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}
