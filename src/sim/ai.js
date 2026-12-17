// IA única para los dos equipos. La dificultad es solo un perfil de parámetros (reacción, ruido,
// precisión, agresividad, velocidad, portero): no hay comportamientos distintos por equipo.
import { rand, chance, randNormal } from '../core/rng.js';
import { ACTIONS } from './actions.js';
import { G, groundSpeedFor } from './physics.js';
import {
  attackDir,
  ownGoalX,
  teamPlayers,
  formationPos,
  requestKick,
  startAction,
  topSpeed,
  isInOwnArea,
} from './match.js';

const hyp = Math.hypot;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const NS = 31; // muestras de trayectoria (0…3 s cada 0,1 s)
const SDT = 0.1;
// velocidad de llegada de un pase raso de juego: firme, como en el fútbol real (≈ 1 s a 10 m)
const WINDUP = ACTIONS.pass.contact;
const passArrive = (d) => clamp(5.5 + d * 0.1, 5.5, 9);

// Trayectoria muestreada una sola vez por tick para todos los jugadores.
function sampleBall(m) {
  const b = m.ball,
    c = m.bc;
  const S = m._samples || (m._samples = Array.from({ length: NS }, () => ({ x: 0, y: 0, z: 0 })));
  let x = b.x,
    y = b.y,
    z = b.z,
    vx = b.vx,
    vy = b.vy,
    vz = b.vz;
  const h = 1 / 60;
  let k = 0;
  for (let i = 0; k < NS; i++) {
    if (i % 6 === 0) {
      S[k].x = x;
      S[k].y = y;
      S[k].z = z;
      k++;
    }
    if (b.owner >= 0 || b.held >= 0) continue;
    if (y > c.r + 0.01 || vy > 0.3) {
      const v = hyp(vx, vy, vz);
      vx -= c.drag * v * vx * h;
      vy -= (G + c.drag * v * vy) * h;
      vz -= c.drag * v * vz * h;
    } else {
      const v = hyp(vx, vz);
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
  return S;
}

// Primer instante en que el jugador puede llegar al balón (a altura jugable).
function intercept(m, p, S, maxY = 1.7) {
  const v = topSpeed(m, p, true);
  for (let k = 0; k < NS; k++) {
    const s = S[k];
    if (s.y > maxY) continue;
    const d = Math.max(0, hyp(s.x - p.x, s.z - p.z) - 0.55);
    const need = d / v + 0.12;
    if (need <= k * SDT) return { k, t: k * SDT, x: s.x, z: s.z };
  }
  const s = S[NS - 1];
  return { k: NS - 1, t: 3 + hyp(s.x - p.x, s.z - p.z) / v, x: s.x, z: s.z };
}

function moveTo(m, p, tx, tz, sprint = false, slowR = 2.5) {
  const md = m.mode;
  tx = clamp(tx, -md.length / 2 - 1, md.length / 2 + 1);
  tz = clamp(tz, -md.width / 2 - 1, md.width / 2 + 1);
  const dx = tx - p.x,
    dz = tz - p.z;
  const d = hyp(dx, dz);
  const top = topSpeed(m, p, sprint);
  if (d < 0.25) {
    p.ai.dvx = p.ai.dvz = 0;
    p.ai.sprint = 0;
    return d;
  }
  const s = Math.min(top, (d / slowR) * top + 0.4);
  p.ai.dvx = (dx / d) * s;
  p.ai.dvz = (dz / d) * s;
  p.ai.sprint = sprint && d > 3 ? 1 : 0;
  return d;
}

// Distancia mínima de un rival a la línea de pase (segmento), con margen de anticipación.
function laneRisk(m, team, ax, az, bx, bz, lofted) {
  let risk = 0;
  const dx = bx - ax,
    dz = bz - az;
  const L = hyp(dx, dz) || 1;
  for (const o of m.players) {
    if (o.team === team || o.off) continue;
    const t = clamp(((o.x - ax) * dx + (o.z - az) * dz) / (L * L), 0, 1);
    if (lofted && t > 0.15 && t < 0.85) continue; // por alto solo cuentan salida y llegada
    const px = ax + dx * t,
      pz = az + dz * t;
    const d = hyp(o.x - px, o.z - pz);
    const margin = lofted ? 1.2 : 0.7 + t * L * 0.3;
    if (d < margin) risk += (margin - d) / margin;
  }
  return risk;
}
// Riesgo de un pase raso por tiempos: para cada rival, el punto más cercano de la línea;
// cuándo llega allí el balón (velocidad media del pase) frente a cuándo llega el rival
// (reacción + distancia / velocidad). 0 = limpio; ≥ 1 = casi seguro que lo corta.
function laneRiskTimed(m, team, ax, az, bx, bz, arrive) {
  const dx = bx - ax,
    dz = bz - az;
  const L = hyp(dx, dz) || 1;
  const v0 = groundSpeedFor(L, arrive, m.bc);
  const vavg = Math.max(3, (v0 + arrive) / 2);
  let risk = 0;
  for (const o of m.players) {
    if (o.team === team || o.off) continue;
    const t = clamp(((o.x - ax) * dx + (o.z - az) * dz) / (L * L), 0, 1);
    const px = ax + dx * t,
      pz = az + dz * t;
    const d = Math.max(0, hyp(o.x - px, o.z - pz) - 0.75); // alcance de pierna
    const tb = WINDUP + (t * L) / vavg; // el armado del golpeo también da tiempo al rival
    const reaction = o.role === 'gk' ? 0.25 : 0.32;
    const to = reaction + d / 6.5;
    // también puede ganar la llegada: al final de la línea basta con estar más cerca que el receptor
    risk += clamp((tb - to + 0.2) / 0.45, 0, 1.2);
  }
  return risk;
}

// Riesgo de un pase por alto: bloqueo en la salida y, sobre todo, quién llega antes a la caída,
// el receptor o algún rival (con el tiempo de vuelo como margen para todos).
function loftRisk(m, team, ax, az, bx, bz, rec) {
  let risk = 0;
  const L = hyp(bx - ax, bz - az);
  const apex = clamp(2.2 + L * 0.12, 2.5, 12);
  const T = WINDUP + (2 * Math.sqrt(2 * G * apex)) / G;
  const tRec = rec ? 0.3 + Math.max(0, hyp(rec.x - bx, rec.z - bz) - 1) / 6.5 : T;
  for (const o of m.players) {
    if (o.team === team || o.off) continue;
    if (hyp(o.x - ax, o.z - az) < 1.6) risk += 0.7; // tapa la salida
    const tOpp = 0.3 + Math.max(0, hyp(o.x - bx, o.z - bz) - 1) / 6.5;
    // el rival solo disputa si también llega antes de que bote el balón (o poco después)
    if (tOpp < T + 0.6) risk += clamp((Math.max(tRec, T * 0.6) - tOpp + 0.35) / 0.6, 0, 1.2);
  }
  return risk;
}

// Peligro de una posición (0…1): cerca de la portería rival y centrado. Sirve para valorar
// pases y conducciones por lo que acercan al gol, no solo por los metros ganados.
function threat(m, team, x, z) {
  const md = m.mode;
  const gx = (attackDir(m, team) * md.length) / 2;
  const d = hyp(gx - x, z);
  const scale = Math.max(6, md.shootRange * 0.55);
  const central = 1 - 0.6 * clamp(Math.abs(z) / (md.width / 2), 0, 1);
  return Math.exp(-d / scale) * central;
}

function nearestOpp(m, team, x, z) {
  let bd = 1e9,
    best = null;
  for (const o of m.players) {
    if (o.team === team || o.off) continue;
    const d = hyp(o.x - x, o.z - z);
    if (d < bd) [bd, best] = [d, o];
  }
  return { d: bd, o: best };
}

// Opciones del poseedor: tiro, pases y conducción, puntuadas con ruido según dificultad.
function bestPass(m, p, opts = {}) {
  const dir = attackDir(m, p.team);
  const md = m.mode;
  const prof = m.diff[p.team];
  let best = null;
  for (const q of teamPlayers(m, p.team)) {
    if (q.i === p.i || q.down > 0) continue;
    if (opts.noKeeper && q.role === 'gk') continue;
    const lead = 0.45;
    let tx = q.x + q.vx * lead,
      tz = q.z + q.vz * lead;
    const d = hyp(tx - p.x, tz - p.z);
    if (d < 3 || d > (md.length > 60 ? 50 : md.length * 0.8)) continue;
    // fuera de juego: no pasar a quien esté adelantado
    if (m.offsideFlagsPreview && m.offsideFlagsPreview.includes(q.i)) continue;
    const progress = ((tx - p.x) * dir) / md.length;
    const open = Math.min(8, nearestOpp(m, p.team, tx, tz).d);
    const lofted = d > 30 || opts.forceLoft;
    let risk = lofted
      ? loftRisk(m, p.team, p.x, p.z, tx, tz, q)
      : laneRiskTimed(m, p.team, p.x, p.z, tx, tz, passArrive(d));
    if (!lofted && risk > 0.6 && d > 14) {
      const r2 = loftRisk(m, p.team, p.x, p.z, tx, tz, q);
      if (r2 < risk * 0.5) {
        risk = r2 + 0.15;
        q._loft = true;
      } else q._loft = false;
    } else q._loft = lofted;
    const backPassGk = q.role === 'gk' ? -0.6 : 0;
    const gain = threat(m, p.team, tx, tz) - threat(m, p.team, p.x, p.z);
    const s =
      progress * 3.2 +
      gain * 5 +
      open * 0.16 -
      risk * 1.9 -
      d * 0.012 +
      backPassGk +
      (randNormal(m.rng) * prof.noise * 0.25 + 0) -
      (q.human >= 0 ? 0 : 0);
    if (!best || s > best.s) best = { q, s, tx, tz, d, lofted: q._loft };
  }
  // pase al hueco: delante del compañero mejor colocado que va hacia portería
  for (const q of teamPlayers(m, p.team)) {
    if (q.i === p.i || q.role === 'gk' || q.down > 0) continue;
    if (m.offsideFlagsPreview && m.offsideFlagsPreview.includes(q.i)) continue;
    const ahead = (q.x - p.x) * dir;
    if (ahead < 2) continue;
    const lead = 5 + rand(m.rng) * 5;
    const tx = clamp(q.x + dir * lead, -md.length / 2 + 2, md.length / 2 - 2),
      tz = clamp(q.z + q.vz * 0.5, -md.width / 2 + 1.5, md.width / 2 - 1.5);
    const d = hyp(tx - p.x, tz - p.z);
    if (d > 38) continue;
    const space = nearestOpp(m, p.team, tx, tz).d;
    const reachOpp = space < 4;
    const risk = laneRiskTimed(m, p.team, p.x, p.z, tx, tz, 6);
    const progress = ((tx - p.x) * dir) / md.length;
    const gain = threat(m, p.team, tx, tz) - threat(m, p.team, p.x, p.z);
    const s =
      progress * 3.6 +
      gain * 5 +
      Math.min(space, 8) * 0.14 -
      risk * 2.1 -
      (reachOpp ? 0.8 : 0) -
      0.25 +
      randNormal(m.rng) * prof.noise * 0.25;
    if (!best || s > best.s) best = { q, s, tx, tz, d, lofted: false, through: true };
  }
  return best;
}

function shotOption(m, p) {
  const dir = attackDir(m, p.team);
  const md = m.mode;
  const gx = (dir * md.length) / 2;
  const d = hyp(gx - p.x, p.z);
  if (d > md.shootRange * 1.15) return null;
  const ang = Math.atan2(md.goalW / 2, d); // apertura angular aproximada
  const lateral = Math.abs(p.z) / Math.max(1, d);
  const gk = teamPlayers(m, 1 - p.team).find((q) => q.role === 'gk');
  // palo contrario al portero
  const gz = gk ? gk.z : 0;
  const side = p.z - gz > 0 ? -1 : 1;
  const tz =
    (gz < 0.3 && gz > -0.3 ? (rand(m.rng) < 0.5 ? -1 : 1) : side) * (md.goalW / 2 - 0.3 - rand(m.rng) * 0.4);
  const blockers = laneRisk(m, p.team, p.x, p.z, gx, tz, false);
  const prof = m.diff[p.team];
  const inBox = d < md.area.depth + 2;
  const s =
    (1 - d / md.shootRange) * 2.6 +
    ang * 2 -
    lateral * 1.1 -
    blockers * 0.8 +
    0.5 +
    (inBox ? 1 : 0) +
    (blockers < 0.3 && d < md.shootRange * 0.9 ? 0.35 : 0) + // portería a la vista
    // tirar «cobra» el peligro de la posición actual (misma escala que la ganancia de un pase)
    threat(m, p.team, p.x, p.z) * (md.keepers ? 4 : 5) * (1 - Math.min(0.6, blockers * 0.3)) +
    randNormal(m.rng) * prof.noise * 0.2;
  const big = md.length > 60;
  const speed = big ? 21 + Math.min(9, d * 0.35) : clamp(12 + d * 0.65, 13, 23);
  const finesse = d < md.shootRange * 0.7 && lateral > 0.25 && chance(m.rng, 0.35);
  const ty = clamp(0.25 + rand(m.rng) * md.goalH * 0.72, 0.15, md.goalH - 0.25);
  return {
    s,
    data: {
      kind: 'shot',
      tx: gx + dir * 0.4,
      tz,
      ty,
      speed: finesse ? speed * 0.82 : speed,
      curl: finesse ? -Math.sign(tz - p.z) * dir * 0.7 : 0,
      err: 1,
    },
    type: finesse ? 'finesse' : 'shot',
  };
}

function dribbleDir(m, p) {
  const dir = attackDir(m, p.team);
  const md = m.mode;
  let fx = dir,
    fz = -p.z * 0.04;
  for (const o of m.players) {
    if (o.team === p.team || o.off) continue;
    const dx = p.x - o.x,
      dz = p.z - o.z;
    const d = hyp(dx, dz);
    if (d < 7 && d > 0.01) {
      // esquivar sobre todo en lateral: huir hacia atrás de un rival es meterse en la propia portería
      const w = Math.min(4, 2.6 / (d * d));
      fx += (dx / d) * w * 0.45;
      fz += (dz / d) * w + (Math.abs(dz) < 0.3 * d ? (p.z > 0 ? -1 : 1) * w * 0.5 : 0);
    }
  }
  {
    // nunca conducir hacia la propia portería cerca de ella; lejos, como mucho un poco hacia atrás
    const l0 = hyp(fx, fz) || 1;
    const back = (fx * dir) / l0;
    const fromOwn = p.x * dir + md.length / 2;
    const minBack = fromOwn < md.length * 0.35 ? 0.05 : -0.45;
    if (back < minBack) fx = dir * minBack * l0;
  }
  // bandas y fondo
  const ez = md.width / 2 - Math.abs(p.z);
  if (ez < 4) fz -= Math.sign(p.z) * (4 - ez) * 0.6;
  const ex = md.length / 2 - Math.abs(p.x);
  if (ex < 4 && Math.sign(p.x) === dir) fz -= Math.sign(p.z || 1) * 0.4;
  const l = hyp(fx, fz) || 1;
  return [fx / l, fz / l];
}

function ownerAI(m, p, ctx) {
  const b = m.ball;
  const prof = m.diff[p.team];
  const md = m.mode;
  const dir = attackDir(m, p.team);
  p.ai.holdT = (p.ai.holdT || 0) + ctx.dt;
  // portero con el balón en las manos: esperar y sacar
  if (b.held === p.i) {
    p.ai.dvx = p.ai.dvz = 0;
    if (p.act) return;
    if (p.ai.holdT < 1.2 + rand(m.rng) * 0.02) return;
    const pass = bestPass(m, p);
    if (pass && pass.d < 32 && pass.s > -0.6) {
      requestKick(m, p, 'gkThrow', {
        kind: pass.d > 18 ? 'lofted' : 'ground',
        apex: 1.6,
        tx: pass.tx,
        tz: pass.tz,
        arrive: 3,
        receiver: pass.q.i,
      });
    } else {
      const tx = p.x + dir * Math.min(md.length * 0.45, 50),
        tz = (rand(m.rng) - 0.5) * md.width * 0.5;
      requestKick(m, p, 'longPass', { kind: 'lofted', tx, tz, apex: md.length > 60 ? 13 : 4 });
    }
    return;
  }
  if (p.act) {
    // durante el control o un gesto: frenar, no seguir la carrera anterior a ciegas
    const k = /trap|chest|thigh/.test(p.act.type) ? 0.5 : 1;
    p.ai.dvx = p.vx * k;
    p.ai.dvz = p.vz * k;
    return;
  }
  p.ai.next -= ctx.dt;
  const press = nearestOpp(m, p.team, p.x, p.z).d;
  const forced = p.ai.holdT > 4.5 || (press < 1.2 && p.ai.holdT > 1.6);
  if (p.ai.next <= 0 || forced) {
    // ritmo de decisión del conductor común a todos los niveles (replanificar a menudo le hace dudar);
    // el nivel se nota en la calidad de la decisión (ruido) y de la ejecución (precisión)
    p.ai.next = 0.42 + rand(m.rng) * 0.16;
    const shot = shotOption(m, p);
    const pass = bestPass(m, p);
    const [ddx, ddz] = dribbleDir(m, p);
    const space = Math.min(10, nearestOpp(m, p.team, p.x + ddx * 3, p.z + ddz * 3).d);
    // rival delante en la trayectoria de conducción (a 1,5–4 m): conducir ahí es perderla
    const blockAhead = Math.min(
      nearestOpp(m, p.team, p.x + ddx * 1.5, p.z + ddz * 1.5).d,
      nearestOpp(m, p.team, p.x + ddx * 4, p.z + ddz * 4).d,
    );
    const dribGain = threat(m, p.team, p.x + ddx * 4, p.z + ddz * 4) - threat(m, p.team, p.x, p.z);
    const dribS =
      space * 0.11 +
      dribGain * 5 +
      0.1 -
      (press < 1.6 ? 0.8 : 0) -
      (blockAhead < 1.6 ? 0.7 : 0) +
      (p.q - 0.7) +
      randNormal(m.rng) * prof.noise * 0.2 -
      (forced ? 3 : 0);
    let choice = 'dribble',
      bs = dribS;
    if (shot && shot.s > bs - 0.25) [choice, bs] = ['shot', shot.s + 0.25];
    if (pass && pass.s > bs) [choice, bs] = ['pass', pass.s];
    // centros desde la banda en el último tercio
    const wide = Math.abs(p.z) > md.width * 0.3 && (p.x * dir) / (md.length / 2) > 0.62 && md.length > 50;
    if (wide && chance(m.rng, 0.55)) {
      const box = teamPlayers(m, p.team).filter(
        (q) => q.i !== p.i && (q.x * dir) / (md.length / 2) > 0.6 && Math.abs(q.z) < md.area.width / 2,
      );
      if (box.length) {
        const q = box[Math.floor(rand(m.rng) * box.length)];
        choice = 'cross';
        p.ai.cross = {
          q: q.i,
          tx: dir * (md.length / 2 - md.penaltySpot - 1) + rand(m.rng) * 3 * dir,
          tz: clamp(q.z, -6, 6),
        };
      }
    }
    if (choice === 'shot') {
      requestKick(m, p, shot.type, shot.data);
      return;
    }
    if (choice === 'cross') {
      const c = p.ai.cross;
      requestKick(m, p, 'cross', {
        kind: 'lofted',
        tx: c.tx,
        tz: c.tz,
        apex: 4.5,
        receiver: c.q,
        landFrac: 0.95,
      });
      return;
    }
    if (choice === 'pass') {
      const k = pass.lofted ? 'lofted' : 'ground';
      const type = pass.lofted ? (pass.d > 25 ? 'longPass' : 'cross') : 'pass';
      const arrive = pass.through ? 6 : passArrive(pass.d) + (press < 2 ? 0.8 : 0);
      requestKick(m, p, type, {
        kind: k,
        tx: pass.tx,
        tz: pass.tz,
        arrive,
        receiver: pass.q.i,
        apex: clamp(2.2 + pass.d * 0.12, 2.5, 12),
      });
      return;
    }
    // regate ocasional contra un rival muy cerca
    if (press < 2.2 && chance(m.rng, 0.12 + (p.q - 0.7))) {
      const types =
        md.length > 60 ? ['stepover', 'croqueta', 'roulette'] : ['solePull', 'croqueta', 'roulette', 'flick'];
      startAction(m, p, types[Math.floor(rand(m.rng) * types.length)], { dir: [ddx, ddz] });
      return;
    }
    // continuidad del rumbo salvo que haya un rival encima
    let ndx = ddx,
      ndz = ddz;
    if (p.ai.drib && press > 2.2) {
      ndx = ddx + p.ai.drib[0] * 0.8;
      ndz = ddz + p.ai.drib[1] * 0.8;
      const l = hyp(ndx, ndz) || 1;
      ndx /= l;
      ndz /= l;
    }
    p.ai.drib = [ndx, ndz, space > 6 && p.stamina > 0.35];
  }
  const [dx, dz, spr] = p.ai.drib || dribbleDir(m, p).concat(false);
  const top = topSpeed(m, p, spr);
  p.ai.dvx = dx * top;
  p.ai.dvz = dz * top;
  p.ai.sprint = spr ? 1 : 0;
  p.ai.face = null;
}

// Posición táctica: formación desplazada con el balón, más compacta defendiendo.
function tacticalPos(m, p, attacking) {
  const md = m.mode;
  const dir = attackDir(m, p.team);
  const [fx, fz] = formationPos(m, p);
  const bx = m.ball.x,
    bz = m.ball.z;
  const L = md.length;
  let x, z;
  if (attacking) {
    // el bloque sube más cuanto más avanzado está el balón; los de arriba atacan el área
    const adv = clamp((bx * dir) / (L / 2), -1, 1);
    const line = md.formation[p.slot]?.[0] ?? 0; // −0,5 portería propia … 0,5 rival
    x = fx + bx * 0.6 + dir * L * (0.11 + 0.07 * Math.max(0, adv));
    if (line > -0.05 && adv > 0.25 && md.area) {
      // delanteros: al área (punto de penalti / segundo palo)
      const boxX = dir * (L / 2 - md.area.depth * (0.45 + (p.slot % 2) * 0.25));
      x = x + (boxX - x) * clamp((adv - 0.25) * 2.2, 0, 1);
    } else if (line > -0.2 && adv > 0.3) {
      // centrocampistas: llegar al borde del área
      const edgeX = dir * (L / 2 - md.area.depth - 3);
      if ((edgeX - x) * dir > 0) x = x + (edgeX - x) * clamp((adv - 0.3) * 1.5, 0, 0.8);
    }
    z = fz * 1.12 + bz * 0.22;
  } else {
    x = fx * 0.85 + bx * 0.5 - dir * L * 0.04;
    z = fz * 0.78 + bz * 0.35;
  }
  // línea del fuera de juego: no adelantarse al penúltimo defensor
  if (md.offside && attacking) {
    const defs = teamPlayers(m, 1 - p.team)
      .map((o) => o.x * dir)
      .sort((a, c) => c - a);
    const line = Math.max(defs[1] ?? 0, bx * dir, 0) - 0.5;
    if (x * dir > line) x = line * dir;
  }
  // nadie (salvo portero) dentro de su propia portería: límites
  const lim = L / 2 - (p.role === 'gk' ? 0.5 : 2);
  x = clamp(x, -lim, lim);
  z = clamp(z, -md.width / 2 + 1, md.width / 2 - 1);
  return [x, z];
}

function keeperAI(m, p, ctx) {
  const md = m.mode;
  const b = m.ball;
  const gx = ownGoalX(m, p.team);
  const dir = attackDir(m, p.team);
  const prof = m.diff[p.team];
  const S = ctx.S;
  if (p.act && /gkDive|gkSmother|gkCatch|gkThrow|gkKick|fall|getUp/.test(p.act.type)) return;
  // amenaza: el balón cruza la línea de gol propia
  if (b.owner < 0 && b.held < 0) {
    const toward = (gx - b.x) * b.vx > 0 && Math.abs(b.vx) > 5;
    if (toward) {
      for (let k = 1; k < NS; k++) {
        const s = S[k];
        if ((s.x - gx) * Math.sign(gx) > -0.4 || (k === NS - 1 && false)) {
          const tc = k * SDT;
          if (Math.abs(s.z) < md.goalW / 2 + 0.6 && s.y < md.goalH + 0.4) {
            // reacción según perfil: el portero tarda en leer el tiro
            p.ai.threat = (p.ai.threat || 0) + ctx.dt;
            if (p.ai.threat < prof.reaction * 0.6) break;
            const dz = s.z - p.z;
            const reachStand = 0.85;
            if (Math.abs(dz) > reachStand && !p.act) {
              const type = s.y < 0.6 ? 'gkDiveLow' : s.y < 1.45 ? 'gkDiveMid' : 'gkDiveHigh';
              const contact = ACTIONS[type].contact;
              if (tc <= contact + 0.08) {
                const err = randNormal(m.rng) * (1 - prof.keeper) * 1.6;
                const lat = clamp((dz - Math.sign(dz) * 0.7 + err) / contact, -7.5, 7.5);
                startAction(m, p, type, { vx: 0, vz: lat, side: dz * dir > 0 ? 'R' : 'L', tz: s.z });
                p.act.data.vx = (gx + dir * 0.3 - p.x) / contact;
                m.events.push({ t: 'dive', p: p.i });
                return;
              }
            }
            moveTo(m, p, gx + dir * 0.4, clamp(s.z, -md.goalW / 2, md.goalW / 2), true, 0.6);
            p.ai.face = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
            return;
          }
          break;
        }
      }
    } else p.ai.threat = 0;
    // balón suelto en el área: salir a por él si llega antes
    if (
      isInOwnArea(m, p.team, ctx.loose.x, ctx.loose.z) &&
      ctx.firstTeam === p.team &&
      ctx.chaser[p.team] === p.i
    ) {
      const ic = ctx.ic[p.i];
      const opp = nearestOpp(m, p.team, ic.x, ic.z);
      if (opp.d < 2 && hyp(ic.x - p.x, ic.z - p.z) < 2.6 && !p.act && chance(m.rng, 0.2)) {
        startAction(m, p, 'gkSmother', { vx: (ic.x - p.x) / 0.34, vz: (ic.z - p.z) / 0.34 });
        return;
      }
      moveTo(m, p, ic.x, ic.z, true, 0.5);
      return;
    }
  }
  // colocación: en la bisectriz balón-portería, más adelantado cuanto más lejos está el balón
  const dx = b.x - gx,
    dz = b.z;
  const d = hyp(dx, dz) || 1;
  const off = clamp(d * 0.09, 0.4, md.length > 60 ? 3.5 : 1.4);
  let tx = gx + (dx / d) * off,
    tz = (dz / d) * off;
  tz = clamp(tz, -md.goalW / 2 + 0.2, md.goalW / 2 - 0.2);
  if ((tx - gx) * dir < 0.3) tx = gx + dir * 0.3;
  moveTo(m, p, tx, tz, false, 1.2);
  p.ai.face = Math.atan2(b.x - p.x, b.z - p.z);
}

// Intento de remate de primeras (volea, cabezazo o tiro) cuando el balón llega por el aire o rodando.
function firstTime(m, p, ctx) {
  const b = m.ball;
  if (p.act || p.cool > 0 || b.owner >= 0 || b.held >= 0) return false;
  const md = m.mode;
  const dir = attackDir(m, p.team);
  const sp = hyp(b.vx, b.vz, b.vy);
  if (sp < 4) return false;
  const S = ctx.S;
  for (const [type, kMin] of [
    ['header', 4],
    ['volley', 3],
  ]) {
    const s = S[kMin];
    const px = p.x + p.vx * kMin * SDT,
      pz = p.z + p.vz * kMin * SDT;
    const d = hyp(s.x - px, s.z - pz);
    const okY = type === 'header' ? s.y > 1.35 && s.y < 2.45 : s.y > 0.45 && s.y < 1.2;
    if (d < 0.75 && okY) {
      const gx = (dir * md.length) / 2;
      const dg = hyp(gx - s.x, s.z);
      const attack = dg < md.shootRange * (type === 'header' ? 0.6 : 0.85);
      // sin ocasión ni presión, mejor controlar que despejar de primeras
      const press = nearestOpp(m, p.team, s.x, s.z).d;
      if (!attack && (press > 3.5 || (type === 'volley' && press > 2))) continue;
      if (attack && type === 'volley' && !chance(m.rng, 0.5)) continue;
      let data;
      if (attack) {
        data = {
          kind: 'shot',
          tx: gx + dir * 0.4,
          tz: (rand(m.rng) - 0.5) * (md.goalW - 0.8),
          ty: type === 'header' ? 0.4 : 0.6,
          speed: type === 'header' ? 13 : 19,
          err: 1.3,
        };
      } else {
        const tx = s.x + dir * 18,
          tz = s.z * 0.6;
        data = { kind: 'lofted', tx, tz, apex: 4, err: 1.2 };
      }
      startAction(m, p, type, data);
      return true;
    }
  }
  return false;
}

function restartAI(m, p, ctx) {
  const r = m.restart;
  const md = m.mode;
  const dir = attackDir(m, r.team);
  const b = m.ball;
  if (p.i === r.taker) {
    if (p.human >= 0) return;
    if (!r.ready) {
      moveTo(
        m,
        p,
        r.x - dir * 0.5,
        r.z - Math.sign(r.z) * (Math.abs(r.z) > md.width / 2 - 0.3 ? 0.35 : 0),
        true,
        0.8,
      );
      return;
    }
    p.ai.dvx = p.ai.dvz = 0;
    if (p.act) return;
    r.aiDelay = r.aiDelay ?? 0.8 + rand(m.rng) * 0.9;
    if (r.readyT < r.aiDelay) return;
    const gx = (dir * md.length) / 2;
    if (r.type === 'penalty') {
      const tz = (rand(m.rng) < 0.5 ? -1 : 1) * (md.goalW / 2 - 0.45 - rand(m.rng) * 0.6);
      requestKick(m, p, 'shot', {
        kind: 'shot',
        tx: gx + dir * 0.4,
        tz,
        ty: 0.3 + rand(m.rng) * md.goalH * 0.6,
        speed: md.length > 60 ? 24 : 17,
        err: 0.8,
      });
      return;
    }
    if (r.type === 'corner') {
      const box = teamPlayers(m, r.team).filter((q) => q.i !== p.i && q.role !== 'gk');
      const q = box.sort((a, c) => hyp(a.x - gx, a.z) - hyp(c.x - gx, c.z))[
        Math.floor(rand(m.rng) * Math.min(3, box.length))
      ];
      if (md.length > 60)
        requestKick(m, p, 'cross', {
          kind: 'lofted',
          tx: gx - dir * (6 + rand(m.rng) * 6),
          tz: (rand(m.rng) - 0.5) * 8,
          apex: 5,
          receiver: q?.i,
          curl: 0.3 * -Math.sign(r.z) * dir,
        });
      else if (q) requestKick(m, p, 'pass', { kind: 'ground', tx: q.x, tz: q.z, arrive: 3, receiver: q.i });
      return;
    }
    if (r.type === 'freeKick' && !r.indirect) {
      const dg = hyp(gx - r.x, r.z);
      if (dg < md.shootRange * 0.95 && dg > md.area.depth * 0.6) {
        const tz = (r.z > 0 ? -1 : 1) * (md.goalW / 2 - 0.5);
        requestKick(m, p, 'finesse', {
          kind: 'shot',
          tx: gx + dir * 0.4,
          tz,
          ty: md.goalH * 0.7,
          speed: md.length > 60 ? 23 : 16,
          curl: 0.7 * Math.sign(r.z || 1) * dir,
          err: 1.1,
        });
        return;
      }
    }
    if (r.type === 'goalKick' && md.length > 60 && chance(m.rng, 0.55)) {
      const tx = r.x + dir * 45,
        tz = (rand(m.rng) - 0.5) * md.width * 0.6;
      requestKick(m, p, 'gkKick', { kind: 'lofted', tx, tz, apex: 14 });
      return;
    }
    const pass = bestPass(m, p, { noKeeper: r.type === 'kickoff' });
    const throwIn = r.type === 'throwIn';
    const type = throwIn
      ? 'throwIn'
      : r.type === 'goalKick'
        ? 'gkKick'
        : r.type === 'kickIn'
          ? 'kickIn'
          : 'pass';
    if (pass) {
      const kind = throwIn || pass.lofted ? 'lofted' : 'ground';
      requestKick(m, p, type, {
        kind,
        tx: pass.tx,
        tz: pass.tz,
        arrive: 3,
        apex: throwIn ? 2.2 : clamp(2 + pass.d * 0.12, 2.5, 12),
        receiver: pass.q.i,
      });
    } else {
      // sin compañero a quien pasar (1 contra 1): toque corto hacia el espacio para seguir conduciendo,
      // nunca un balón regalado al rival
      const [ddx, ddz] = dribbleDir(m, p);
      requestKick(m, p, type, { kind: 'ground', tx: p.x + ddx * 1.6, tz: p.z + ddz * 1.6, arrive: 0.6 });
    }
    return;
  }
  // resto: táctica, y los rivales respetan la distancia
  if (p.role === 'gk' && r.type !== 'penalty') return keeperAI(m, p, ctx);
  if (r.type === 'penalty') {
    p.ai.dvx = p.ai.dvz = 0;
    return;
  }
  if (r.type === 'kickoff') {
    p.ai.dvx = p.ai.dvz = 0;
    p.ai.face = Math.atan2(b.x - p.x, b.z - p.z);
    return;
  }
  let [tx, tz] = tacticalPos(m, p, p.team === r.team);
  if (r.type === 'corner' && p.team === r.team && md.length > 60 && p.slot >= 5) {
    const gx = (dir * md.length) / 2;
    tx = gx - dir * (5 + (p.slot % 4) * 2.5);
    tz = ((p.slot % 3) - 1) * 5;
  }
  if (r.type === 'corner' && p.team !== r.team && md.length > 60) {
    const gx = (-attackDir(m, p.team) * md.length) / 2;
    tx = gx + attackDir(m, p.team) * (3 + (p.slot % 4) * 2.3);
    tz = ((p.slot % 5) - 2) * 3.5;
  }
  const minD = p.team === r.team ? 2 : md.length > 60 ? 9.15 : 5;
  const dx = tx - r.x,
    dz = tz - r.z;
  const d = hyp(dx, dz);
  if (d < minD) {
    tx = r.x + (dx / (d || 1)) * minD;
    tz = r.z + (dz / (d || 1)) * minD;
  }
  // los que ya están dentro del radio se apartan
  const cd = hyp(p.x - r.x, p.z - r.z);
  if (p.team !== r.team && cd < minD) {
    tx = r.x + ((p.x - r.x) / (cd || 1)) * (minD + 0.5);
    tz = r.z + ((p.z - r.z) / (cd || 1)) * (minD + 0.5);
  }
  moveTo(m, p, tx, tz, false, 3);
  p.ai.face = Math.atan2(b.x - p.x, b.z - p.z);
}

export function aiTick(m, dt) {
  const md = m.mode;
  const b = m.ball;
  m.offsideFlagsPreview = null;
  for (const p of m.players) {
    p.ai.face = null;
    if (p.human >= 0) continue;
    p.ai.pdv = [p.ai.dvx || 0, p.ai.dvz || 0, p.ai.sprint || 0];
    p.ai.dvx = p.ai.dvz = 0;
    p.ai.sprint = 0;
  }
  if (m.phase === 'half' || m.phase === 'end') return;
  const S = sampleBall(m);
  const ctx = { dt, S, ic: [], chaser: [-1, -1], firstTeam: -1, loose: S[0] };
  if (m.phase === 'goal') {
    for (const p of m.players) {
      if (p.off || p.human >= 0) continue;
      if (p.act && /celebrate/.test(p.act.type)) {
        const dir = attackDir(m, p.team);
        moveTo(m, p, (dir * md.length) / 3, Math.sign(p.z || 1) * md.width * 0.45, true, 2);
      } else if (m.lastGoal && p.team === m.lastGoal.team && m.lastGoal.p >= 0 && !m.lastGoal.own) {
        const s = m.players[m.lastGoal.p];
        if (hyp(s.x - p.x, s.z - p.z) < 25) moveTo(m, p, s.x, s.z, true, 2);
      }
    }
    return;
  }
  if (m.restart) {
    for (const p of m.players) if (!p.off && p.human < 0) restartAI(m, p, ctx);
    return;
  }
  // interceptación de todos y perseguidor de cada equipo
  let first = 1e9;
  for (const p of m.players) {
    if (p.off) continue;
    const ic = intercept(m, p, S);
    ctx.ic[p.i] = ic;
    const cur = ctx.chaser[p.team];
    const t =
      ic.t + (p.down > 0 ? p.down : 0) + (p.role === 'gk' && !isInOwnArea(m, p.team, ic.x, ic.z) ? 5 : 0);
    ic.score = t;
    if (cur < 0 || t < ctx.ic[cur].score) ctx.chaser[p.team] = p.i;
    if (t < first) {
      first = t;
      ctx.firstTeam = p.team;
    }
  }
  const owner = b.owner >= 0 ? m.players[b.owner] : b.held >= 0 ? m.players[b.held] : null;
  // previsualización del fuera de juego para no pasar a jugadores adelantados
  if (md.offside && owner) {
    const dir = attackDir(m, owner.team);
    const defs = teamPlayers(m, 1 - owner.team)
      .map((o) => o.x * dir)
      .sort((a, c) => c - a);
    const line = Math.max(defs[1] ?? 0, b.x * dir, 0) + 0.2;
    // lista (no Set) para que el estado siga siendo serializable en JSON
    m.offsideFlagsPreview = teamPlayers(m, owner.team)
      .filter((q) => q.x * dir > line)
      .map((q) => q.i);
  }
  for (const team of [0, 1]) {
    const prof = m.diff[team];
    const mates = teamPlayers(m, team);
    const attacking = owner ? owner.team === team : m.lastTouch.team === team;
    // presión: 1 o 2 jugadores sobre el poseedor rival
    const pressers = new Set();
    if (owner && owner.team !== team) {
      const by = mates
        .filter((p) => p.role !== 'gk')
        .sort((a, c) => hyp(a.x - owner.x, a.z - owner.z) - hyp(c.x - owner.x, c.z - owner.z));
      if (by[0]) pressers.add(by[0].i);
      if (by[1] && md.players >= 3 && hyp(by[1].x - owner.x, by[1].z - owner.z) < 9 * prof.aggression + 3)
        pressers.add(by[1].i);
    }
    // marcas: cada defensor no presionante toma al atacante más cercano a su posición táctica
    const marked = new Set();
    for (const p of mates) {
      if (p.human >= 0 || p.off) continue;
      if (p.role === 'gk') {
        if (b.owner === p.i || b.held === p.i) ownerAI(m, p, ctx);
        else keeperAI(m, p, ctx);
        continue;
      }
      if (b.owner === p.i) {
        ownerAI(m, p, ctx);
        continue;
      }
      p.ai.holdT = 0;
      if (p.act && /fall|getUp|celebrate/.test(p.act.type)) continue;
      // balón suelto o pase hacia mí
      const pt = m.passTarget;
      if (!owner && pt && pt.p === p.i) {
        if (firstTime(m, p, ctx)) continue;
        const ic = ctx.ic[p.i];
        moveTo(m, p, ic.x, ic.z, ic.t > 1, 0.8);
        p.ai.face = Math.atan2(b.x - p.x, b.z - p.z);
        continue;
      }
      if (!owner && ctx.chaser[team] === p.i) {
        if (firstTime(m, p, ctx)) continue;
        const ic = ctx.ic[p.i];
        moveTo(m, p, ic.x, ic.z, true, 0.6);
        continue;
      }
      if (owner && owner.team !== team && pressers.has(p.i)) {
        // presión por el lado de la portería
        const gx = ownGoalX(m, team);
        const dx = gx - owner.x,
          dz = -owner.z;
        const d = hyp(dx, dz) || 1;
        const first = [...pressers][0] === p.i;
        const off = first ? 0.9 : 3.5;
        const tx = owner.x + owner.vx * 0.3 + (dx / d) * off,
          tz = owner.z + owner.vz * 0.3 + (dz / d) * off;
        moveTo(m, p, tx, tz, true, 0.6);
        p.ai.face = Math.atan2(owner.x - p.x, owner.z - p.z);
        p.ai.next -= dt;
        const dOwner = hyp(owner.x - p.x, owner.z - p.z);
        if (first && p.ai.next <= 0 && !p.act && p.cool <= 0) {
          p.ai.next = 0.22 + rand(m.rng) * 0.16;
          const dBall = hyp(b.x - p.x, b.z - p.z);
          const dOwnBall = hyp(b.x - owner.x, b.z - owner.z);
          // entrar en el momento bueno: balón separado del pie del conductor (tras un toque)
          // o más cerca de mí que de él; si no, temporizar
          const moment = dBall < 1.3 && (dOwnBall > 0.6 || dBall < dOwnBall - 0.1);
          if (moment && chance(m.rng, 0.3 + prof.aggression * 0.55)) startAction(m, p, 'tackle');
          else if (dBall < 1.0 && dOwnBall > 0.35 && chance(m.rng, prof.aggression * 0.05))
            startAction(m, p, 'tackle');
          else if (
            md.length > 30 &&
            dBall < 3.2 &&
            dBall > 1.8 &&
            owner.speed > 4 &&
            dOwnBall > 0.7 &&
            chance(m.rng, prof.aggression * 0.06)
          ) {
            p.yaw = Math.atan2(b.x + b.vx * 0.3 - p.x, b.z + b.vz * 0.3 - p.z);
            startAction(m, p, 'slide');
          }
        }
        if (dOwner > 30) p.ai.next = 0;
        continue;
      }
      let [tx, tz] = tacticalPos(m, p, attacking);
      if (!attacking && owner) {
        // marca: el atacante rival más cercano a mi zona, por el lado de mi portería
        let best = null,
          bd = 1e9;
        for (const o of teamPlayers(m, 1 - team)) {
          if (o.role === 'gk' || marked.has(o.i) || o.i === owner.i) continue;
          const d = hyp(o.x - tx, o.z - tz);
          if (d < bd) [bd, best] = [d, o];
        }
        if (best && bd < (md.length > 60 ? 11 : 6)) {
          marked.add(best.i);
          const gx = ownGoalX(m, team);
          const dx = gx - best.x,
            dz = -best.z;
          const d = hyp(dx, dz) || 1;
          const mx = best.x + (dx / d) * 1.6,
            mz = best.z + (dz / d) * 1.6;
          tx = tx * 0.35 + mx * 0.65;
          tz = tz * 0.35 + mz * 0.65;
        }
      } else if (attacking && owner && owner.team === team) {
        // desmarque de apoyo: entre varios puntos alrededor de la posición táctica, el que esté libre,
        // con línea de pase limpia desde el poseedor y que gane terreno (se recalcula cada 0,3 s)
        if (!p.ai.sup || m.tick >= p.ai.supT) {
          p.ai.supT = m.tick + 18 + (p.i % 5);
          const R = md.length > 60 ? 6 : md.length > 30 ? 3.5 : 2.2;
          const dir = attackDir(m, team);
          let bx2 = tx,
            bz2 = tz,
            bsc = -1e9;
          for (let k = 0; k < 9; k++) {
            const a = (k / 8) * Math.PI * 2;
            const cx = k === 8 ? tx : tx + Math.cos(a) * R,
              cz = k === 8 ? tz : tz + Math.sin(a) * R;
            if (Math.abs(cz) > md.width / 2 - 1 || Math.abs(cx) > md.length / 2 - 1.5) continue;
            const dd = hyp(cx - owner.x, cz - owner.z);
            if (dd < 4) continue;
            const open = Math.min(8, nearestOpp(m, team, cx, cz).d);
            const risk = laneRiskTimed(m, team, owner.x, owner.z, cx, cz, passArrive(dd));
            const sc = open * 0.25 - risk * 1.4 + ((cx - tx) * dir) / (R * 4) - (k === 8 ? 0 : 0.1);
            if (sc > bsc) [bsc, bx2, bz2] = [sc, cx, cz];
          }
          p.ai.sup = [bx2 - tx, bz2 - tz];
        }
        tx += p.ai.sup[0];
        tz += p.ai.sup[1];
        // separación suave entre compañeros (la dura la impone la física)
        for (const q of mates) {
          if (q.i === p.i) continue;
          const d = hyp(q.x - tx, q.z - tz);
          if (d < md.softSep && d > 0.01) {
            tx += ((tx - q.x) / d) * (md.softSep - d) * 0.5;
            tz += ((tz - q.z) / d) * (md.softSep - d) * 0.5;
          }
        }
      }
      const far = hyp(tx - p.x, tz - p.z) > 8;
      moveTo(m, p, tx, tz, far && p.stamina > 0.4, 2.5);
      if (hyp(p.ai.dvx, p.ai.dvz) < 1) p.ai.face = Math.atan2(b.x - p.x, b.z - p.z);
    }
  }
  // tiempo de reacción: tras cada golpeo, los jugadores de la IA siguen con lo que hacían durante
  // «reaction × 0,45» s antes de responder a la nueva trayectoria (es lo que separa los niveles al leer el juego)
  const lk = m.lastKick;
  if (lk && m.tick - lk.tick >= 0) {
    const since = (m.tick - lk.tick) / 60;
    for (const p of m.players) {
      if (p.off || p.human >= 0 || p.i === lk.p || b.owner === p.i || b.held === p.i || !p.ai.pdv) continue;
      if (since < m.diff[p.team].reaction * 0.45) {
        p.ai.dvx = p.ai.pdv[0];
        p.ai.dvz = p.ai.pdv[1];
        p.ai.sprint = p.ai.pdv[2];
      }
    }
  }
}
