// Simulación del partido: estado serializable + step() determinista a 60 Hz.
// No depende de Three.js ni del DOM: se ejecuta igual en Node (servidor, pruebas) y en el navegador.
import { seedRng, rand, randNormal, chance } from '../core/rng.js';
import { resolveMode, DIFFICULTY } from '../modes/modes.js';
import { ACTIONS } from './actions.js';
import { ballConsts, stepBall, groundSpeedFor, G } from './physics.js';
import { aiTick } from './ai.js';

export const DT = 1 / 60;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hyp = Math.hypot;
export const BTN = ['pass', 'shoot', 'lob', 'through', 'sprint', 'switch', 'skill', 'tackle'];
export const emptyCmd = () => ({
  mx: 0,
  mz: 0,
  pass: 0,
  shoot: 0,
  lob: 0,
  through: 0,
  sprint: 0,
  switch: 0,
  skill: 0,
  tackle: 0,
});

// Zancada por ciclo (dos pasos) en función de la velocidad; la usan la IA de conducción y la animación.
const STRIDE = [
  [0, 1.1],
  [1.5, 1.59],
  [3.6, 2.66],
  [5.8, 3.83],
  [8, 4.8],
];
export function strideFor(v) {
  for (let i = 1; i < STRIDE.length; i++)
    if (v <= STRIDE[i][0]) {
      const [a, sa] = STRIDE[i - 1],
        [b, sb] = STRIDE[i];
      return sa + ((sb - sa) * (v - a)) / (b - a);
    }
  return STRIDE[STRIDE.length - 1][1];
}

export function attackDir(m, team) {
  const flip = m.half % 2 === 1 ? 1 : -1;
  return (team === 0 ? 1 : -1) * flip;
}
export const ownGoalX = (m, team) => (-attackDir(m, team) * m.mode.length) / 2;

export function createMatch({
  mode = 'f11',
  options = {},
  seed = 1,
  rosters = [[], []],
  humans = [],
  difficulty = ['normal', 'normal'],
} = {}) {
  const md = resolveMode(mode, options);
  const m = {
    v: 1,
    tick: 0,
    time: 0,
    seed,
    rng: seedRng(seed),
    modeId: mode,
    mode: md,
    bc: ballConsts(md),
    phase: 'kickoff',
    phaseT: 0,
    half: 1,
    clock: 0,
    extra: false,
    score: [0, 0],
    fouls: [0, 0],
    stats: {
      shots: [0, 0],
      onTarget: [0, 0],
      passes: [0, 0],
      passOk: [0, 0],
      poss: [0, 0],
      tackles: [0, 0],
      fouls: [0, 0],
      saves: [0, 0],
      shotMap: [],
      goals: [],
    },
    ball: { x: 0, y: md.ball.radius, z: 0, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, owner: -1, held: -1 },
    players: [],
    humans: humans.map((h, k) => ({
      slot: h.slot ?? k,
      team: h.team ?? 0,
      player: -1,
      prev: emptyCmd(),
      charge: null,
      color: h.color ?? k,
      idle: 0,
      fixed: h.fixed ?? null,
      away: !!h.away,
    })),
    restart: null,
    kickoffTeam: 0,
    lastTouch: { team: -1, p: -1, tick: 0 },
    passTarget: null,
    offsideFlags: [],
    diff: difficulty.map((d) => DIFFICULTY[d] || DIFFICULTY.normal),
    diffNames: difficulty,
    events: [],
    log: [],
    winner: -1,
  };
  const n = md.players;
  for (let team = 0; team < 2; team++) {
    for (let i = 0; i < n; i++) {
      const r = rosters[team]?.[i] || {};
      m.players.push({
        i: m.players.length,
        team,
        slot: i,
        role: md.keepers && i === 0 ? 'gk' : 'fp',
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: 0,
        phase: 0,
        speed: 0,
        stamina: 1,
        act: null,
        cool: 0,
        ctl: 0,
        down: 0,
        human: -1,
        foot: r.foot || 'R',
        q: r.quality ?? 0.75,
        card: 0,
        off: false,
        ai: { tx: 0, tz: 0, sprint: 0, next: 0, intent: '', face: null },
        num: r.number ?? i + 1,
        streak: 0,
      });
    }
  }
  setupKickoff(m, 0);
  return m;
}

// ---------------- utilidades ----------------
export function teamPlayers(m, team) {
  return m.players.filter((p) => p.team === team && !p.off);
}
export function formationPos(m, p) {
  const f = m.mode.formation[p.slot] || [0, 0];
  const dir = attackDir(m, p.team);
  return [dir * f[0] * m.mode.length, dir * f[1] * m.mode.width];
}
function inArea(m, team, x, z) {
  // dentro del área propia del equipo `team`
  const gx = ownGoalX(m, team);
  const a = m.mode.area;
  return Math.abs(x - gx) < a.depth && Math.abs(z) < a.width / 2;
}
export function isInOwnArea(m, team, x, z) {
  return inArea(m, team, x, z);
}

// ---------------- reanudaciones ----------------
function placeAll(m, fn) {
  for (const p of m.players) {
    if (p.off) continue;
    const [x, z] = fn(p);
    p.x = x;
    p.z = z;
    p.vx = p.vz = 0;
    p.act = null;
    p.down = 0;
    p.yaw = attackDir(m, p.team) > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
}
export function setupKickoff(m, team, place = true) {
  m.kickoffTeam = team;
  const b = m.ball;
  Object.assign(b, { x: 0, y: m.bc.r, z: 0, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, owner: -1, held: -1 });
  const ps = teamPlayers(m, team).filter((p) => p.role !== 'gk');
  const taker =
    ps.sort(
      (a, b2) =>
        Math.abs(formationPos(m, a)[0]) +
        Math.abs(formationPos(m, a)[1]) * 0.5 -
        (Math.abs(formationPos(m, b2)[0]) + Math.abs(formationPos(m, b2)[1]) * 0.5),
    )[0] || teamPlayers(m, team)[0];
  m.restart = { type: 'kickoff', team, x: 0, z: 0, taker: taker.i, t: 0, ready: false, wait: 0 };
  m.phase = 'kickoff';
  m.phaseT = 0;
  if (place)
    placeAll(m, (p) => {
      const dir = attackDir(m, p.team);
      if (p.i === taker.i) return [-dir * 0.35, 0];
      const [fx, fz] = formationPos(m, p);
      // cada uno en su campo (dir·x ≤ −0,6) y los rivales fuera del círculo central
      let x = dir * Math.min(-0.6, dir * fx);
      let z = fz;
      const d = hyp(x, z);
      const minR = p.team === team ? 1.2 : m.mode.circle + 0.5;
      if (d < minR) {
        const k = minR / (d || 1);
        x *= k;
        z = (z || (p.slot % 2 ? 0.3 : -0.3)) * k;
        x = dir * Math.min(-0.6, dir * x);
      }
      return [x, z];
    });
  m.passTarget = null;
  m.offsideFlags = [];
}

function startRestart(m, type, team, x, z, extra = {}) {
  const b = m.ball;
  const md = m.mode;
  x = clamp(x, -md.length / 2, md.length / 2);
  z = clamp(z, -md.width / 2, md.width / 2);
  Object.assign(b, { x, y: m.bc.r, z, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0, owner: -1, held: -1 });
  // ejecutor: el más cercano del equipo (porteros solo en saque de puerta/meta)
  let best = null,
    bd = 1e9;
  for (const p of teamPlayers(m, team)) {
    if (p.role === 'gk' && type !== 'goalKick' && type !== 'freeKick') continue;
    if (p.role === 'gk' && type === 'freeKick' && !inArea(m, team, x, z)) continue;
    const d = hyp(p.x - x, p.z - z);
    if (d < bd) [bd, best] = [d, p];
  }
  if (type === 'goalKick') best = teamPlayers(m, team).find((p) => p.role === 'gk') || best;
  if (type === 'penalty') best = extra.taker != null ? m.players[extra.taker] : best;
  m.restart = { type, team, x, z, taker: best ? best.i : -1, t: 0, ready: false, wait: 0, ...extra };
  m.phase = 'restart';
  m.phaseT = 0;
  m.passTarget = null;
  m.offsideFlags = [];
  for (const p of m.players) if (p.act && !/fall|getUp|celebrate|disappoint/.test(p.act.type)) p.act = null;
  m.events.push({ t: 'whistle', kind: type });
  if (type === 'penalty' || type === 'doublePenalty') {
    const gk = teamPlayers(m, 1 - team).find((p) => p.role === 'gk');
    placeAll(m, (p) => {
      const gx = ownGoalX(m, 1 - team);
      if (gk && p.i === gk.i) return [gx - Math.sign(gx) * 0.2, 0];
      if (p.i === m.restart.taker) return [x - Math.sign(gx) * 1.6, z];
      const dir = -Math.sign(gx);
      const fz = formationPos(m, p)[1];
      return [
        gx + dir * (md.area.depth + 2 + (p.slot % 3)),
        clamp(fz * 0.6, -md.area.width / 2, md.area.width / 2),
      ];
    });
  }
}

// ---------------- golpeos ----------------
function actionFor(type) {
  return ACTIONS[type] || ACTIONS.pass;
}
export function startAction(m, p, type, data = {}) {
  const a = actionFor(type);
  p.act = { type, t: 0, dur: a.dur, contact: a.contact ?? -1, fired: false, data, side: data.side || p.foot };
  return p.act;
}

// Calcula la velocidad de salida para un golpeo y la aplica (en el fotograma de contacto).
function releaseKick(m, p, act) {
  const b = m.ball;
  const d = act.data;
  const reachFoot = 1.05 + (act.type === 'slide' ? 1 : 0);
  const dxb = b.x - p.x,
    dzb = b.z - p.z;
  const dist = hyp(dxb, dzb);
  const part = ACTIONS[act.type]?.part;
  const maxH =
    part === 'head'
      ? 2.6
      : part === 'hands'
        ? 2.7
        : act.type === 'volley' || act.type === 'bicycle'
          ? 2.2
          : 0.75;
  if (b.held >= 0 && b.held !== p.i) return false;
  const isTaker = m.restart && m.restart.taker === p.i;
  const reach = b.owner === p.i ? 1.7 : reachFoot;
  if (b.held < 0 && !isTaker && (dist > reach || b.y > maxH)) return false; // el balón ya no está: golpeo al aire
  if (b.owner >= 0 && b.owner !== p.i) return false;
  const q = p.q,
    prof = m.diff[p.team];
  const humanPrec = p.human >= 0 ? 0.82 : prof.precision;
  const err = (1 - q * humanPrec) * (d.err ?? 1);
  let tx = d.tx,
    tz = d.tz;
  const fromX = b.x,
    fromZ = b.z;
  const dx = tx - fromX,
    dz = tz - fromZ;
  const dd = Math.max(0.5, hyp(dx, dz));
  let ux = dx / dd,
    uz = dz / dd;
  const angErr = randNormal(m.rng) * err * (d.kind === 'shot' ? 0.15 : 0.09);
  const ca = Math.cos(angErr),
    sa = Math.sin(angErr);
  [ux, uz] = [ux * ca - uz * sa, ux * sa + uz * ca];
  let vh,
    vy = 0;
  const c = m.bc;
  b.held = -1;
  if (d.kind === 'ground') {
    const arrive = d.arrive ?? 3 + dd * 0.05;
    vh = groundSpeedFor(dd, arrive, c) * (1 + randNormal(m.rng) * err * 0.05);
    vh = Math.min(vh, 30);
    if (b.y < 0.5) b.y = c.r;
    else vh *= 0.85; // saque con la mano a ras: cae y rueda
  } else if (d.kind === 'lofted') {
    const apex = d.apex ?? clamp(2.5 + dd * 0.13, 2.5, 15);
    vy = Math.sqrt(2 * G * apex);
    const tFlight = (2 * vy) / G;
    vh = ((dd * (d.landFrac ?? 0.9)) / tFlight) * (1 + 0.0025 * dd) * (1 + randNormal(m.rng) * err * 0.06);
  } else {
    // tiro: velocidad y altura objetivo en la línea de gol
    vh = d.speed * (1 + randNormal(m.rng) * err * 0.04);
    const t = dd / (vh * 0.93);
    const h = (d.ty ?? 0.5) + randNormal(m.rng) * err * 0.6;
    vy = (h - b.y + 0.5 * G * t * t) / t;
    if (act.type === 'header') vy = Math.min(vy, 2.5);
  }
  b.vx = ux * vh;
  b.vz = uz * vh;
  b.vy = vy;
  // efecto: rosca lateral (eje vertical) y retroceso/liftado
  const curl = d.curl || 0;
  b.sy = curl * 14;
  b.sx = -uz * (d.kind === 'lofted' ? 6 : 2);
  b.sz = ux * (d.kind === 'lofted' ? 6 : 2);
  b.owner = -1;
  p.cool = 0.3;
  p.ctl = 0;
  touch(m, p, act.type);
  const power = Math.hypot(b.vx, b.vy, b.vz);
  m.events.push({
    t: 'kick',
    p: p.i,
    kind: act.type,
    power,
    part,
    x: b.x,
    y: b.y,
    z: b.z,
    v: [b.vx, b.vy, b.vz],
  });
  m.lastKick = { kind: d.kind, team: p.team, p: p.i, tick: m.tick };
  if (d.kind === 'shot') {
    m.stats.shots[p.team]++;
    m.stats.shotMap.push({
      team: p.team,
      x: b.x * attackDir(m, p.team),
      z: b.z * attackDir(m, p.team),
      goal: false,
      t: m.clock,
    });
  }
  if (d.receiver != null) {
    m.passTarget = { p: d.receiver, team: p.team, x: tx, z: tz, tick: m.tick, kind: d.kind };
    m.stats.passes[p.team]++;
    if (m.mode.offside && !m.restart) markOffside(m, p.team);
  } else m.passTarget = null;
  if (m.phase === 'restart' || m.phase === 'kickoff') {
    m.phase = 'play';
    m.restart = null;
  }
  return true;
}

function touch(m, p, kind) {
  if (m.lastTouch.team !== p.team && m.lastTouch.team >= 0 && kind !== 'kick') p.streak = 0;
  m.lastTouch = { team: p.team, p: p.i, tick: m.tick, kind };
  // fuera de juego: si el primero en tocarla está marcado
  if (m.offsideFlags.length && m.offsideFlags.includes(p.i) && p.team === m.passTarget?.team) {
    m.offsideFlags = [];
    m.events.push({ t: 'offside', p: p.i });
    m.log.push({ tick: m.tick, ev: 'offside', p: p.i });
    startRestart(m, 'freeKick', 1 - p.team, p.x, p.z, { indirect: true });
    return;
  }
  if (p.team !== m.passTarget?.team || (m.passTarget && p.i !== m.passTarget.p)) m.offsideFlags = [];
}

function markOffside(m, team) {
  const dir = attackDir(m, team);
  const defs = teamPlayers(m, 1 - team)
    .map((p) => p.x * dir)
    .sort((a, b) => b - a);
  const second = defs[1] ?? 0;
  const bx = m.ball.x * dir;
  m.offsideFlags = teamPlayers(m, team)
    .filter((p) => p.x * dir > Math.max(second, bx, 0) + 0.2)
    .map((p) => p.i);
}

// Pide un golpeo: decide el clip según la altura del balón y arranca la acción.
export function requestKick(m, p, kind, data) {
  const b = m.ball;
  let type = kind;
  const high = b.y > 1.25 && b.owner !== p.i;
  if ((kind === 'shot' || kind === 'pass' || kind === 'longPass' || kind === 'cross') && b.owner !== p.i) {
    if (high && b.y < 2.6) type = 'header';
    else if (b.y > 0.55 && b.y <= 1.25) type = 'volley';
  }
  if (p.role === 'gk' && b.held === p.i) type = kind === 'longPass' ? 'gkKick' : 'gkThrow';
  if (type === 'header') data.speed = Math.min(data.speed || 14, 16);
  if (type === 'throwIn' && data.kind === 'ground')
    Object.assign(data, { kind: 'lofted', apex: 2.3, landFrac: 0.8 });
  startAction(m, p, type, data);
}

// ---------------- control del balón ----------------
function tryControl(m) {
  const b = m.ball;
  if (b.owner >= 0 || b.held >= 0) return;
  let best = null,
    bd = 1e9;
  for (const p of m.players) {
    if (p.off || p.down > 0 || p.cool > 0) continue;
    if (
      p.act &&
      p.act.contact >= 0 &&
      !p.act.fired &&
      /pass|shot|longPass|cross|volley|header|finesse|toePoke|slide|tackle/.test(p.act.type)
    )
      continue;
    if (p.act && /fall|getUp|celebrate/.test(p.act.type)) continue;
    const diving = p.act && /gkDive|gkSmother/.test(p.act.type);
    if (diving && p.act.t < p.act.contact * 0.55) continue;
    const d = hyp(b.x - p.x, b.z - p.z);
    const gkHands = p.role === 'gk' && inArea(m, p.team, p.x, p.z) && m.phase === 'play';
    const reach = gkHands ? (diving ? 1.4 : 1.05) : 0.62 + Math.min(0.25, p.speed * 0.03);
    const maxY = gkHands ? (diving ? 2.75 : 2.5) : 1.75;
    if (diving && !gkHands) continue;
    if (d < reach && b.y < maxY && d < bd) [bd, best] = [d, p];
  }
  if (!best) return;
  const p = best;
  const diving = !!(p.act && /gkDive|gkSmother/.test(p.act.type));
  if (Math.abs(b.x) > m.mode.length / 2 + m.bc.r && Math.abs(b.z) < m.mode.goalW / 2 + 0.3) return; // ya ha cruzado la línea de gol
  const rel = hyp(b.vx - p.vx, b.vz - p.vz) + Math.abs(b.vy) * 0.5;
  const gkHands = p.role === 'gk' && inArea(m, p.team, p.x, p.z);
  if (gkHands) {
    // blocaje
    const prof = m.diff[p.team];
    // un tiro fuerte puede superar al portero aunque llegue a tocarlo
    const beat = clamp((rel - 11) * 0.035 * (1.25 - prof.keeper) + (diving ? 0.08 : 0), 0, 0.6);
    if (m.lastTouch.team !== p.team && chance(m.rng, beat)) {
      p.cool = 0.4;
      b.vx *= 0.85;
      b.vz *= 0.85;
      m.events.push({ t: 'fingertip', p: p.i });
      return;
    }
    const pc = clamp(0.98 - rel * 0.018 + (prof.keeper - 0.7) * 0.3, 0.35, 0.98);
    if (
      chance(m.rng, pc) &&
      !(m.lastTouch.team === p.team && m.passTarget?.kind === 'ground' && m.lastTouch.p !== p.i)
    ) {
      b.held = p.i;
      b.owner = -1;
      b.vx = b.vy = b.vz = 0;
      const wasShot =
        m.lastKick &&
        m.lastKick.kind === 'shot' &&
        m.lastKick.team !== p.team &&
        m.lastTouch.p === m.lastKick.p;
      if (wasShot) {
        m.stats.saves[p.team]++;
        m.stats.onTarget[1 - p.team]++;
      }
      m.events.push({ t: 'catch', p: p.i, v: rel });
      touch(m, p, 'catch');
      if (!p.act || p.act.type === 'gkReady') startAction(m, p, 'gkCatch');
      p.ai.holdT = 0;
      return;
    }
    // despeje / parada
    const dir = attackDir(m, p.team);
    b.vx = Math.abs(b.vx) * 0.35 * dir + dir * 2;
    b.vz = (b.z >= p.z ? 1 : -1) * (3 + rel * 0.25);
    b.vy = 2 + rel * 0.12;
    p.cool = 0.5;
    m.events.push({ t: 'save', p: p.i, v: rel });
    if (
      m.lastKick &&
      m.lastKick.kind === 'shot' &&
      m.lastKick.team !== p.team &&
      m.lastTouch.p === m.lastKick.p
    ) {
      m.stats.saves[p.team]++;
      m.stats.onTarget[1 - p.team]++;
    }
    touch(m, p, 'parry');
    return;
  }
  const prof = m.diff[p.team];
  const pc = clamp(
    0.985 -
      Math.max(0, rel - 6) * 0.022 +
      (p.q - 0.7) * 0.2 -
      (b.y > 0.6 ? 0.12 : 0) +
      (p.human >= 0 ? 0 : (prof.precision - 0.72) * 0.35),
    0.3,
    0.99,
  );
  if (chance(m.rng, pc)) {
    b.owner = p.i;
    p.ctl = 0;
    // posesión nueva: decidir de cero (sin rumbo ni temporizador de una posesión anterior)
    p.ai.next = 0;
    p.ai.drib = null;
    p.ai.holdT = 0;
    const c = b.y > 0.95 ? 'chest' : b.y > 0.55 ? 'thigh' : 'trap';
    if (rel > 5 && !p.act) startAction(m, p, c);
    b.vy = Math.min(b.vy, 0);
    // primer toque: amortigua hacia delante
    const fx = Math.sin(p.yaw),
      fz = Math.cos(p.yaw);
    b.vx = p.vx * 0.8 + fx * 1.2;
    b.vz = p.vz * 0.8 + fz * 1.2;
    // junto a la propia línea de gol el primer toque nunca va hacia la portería propia
    const toOwn = -attackDir(m, p.team);
    const gl = (m.mode.length / 2) * toOwn;
    if (Math.abs(gl - b.x) < 3.5 && b.vx * toOwn > 0) {
      b.vx = -toOwn * 0.6;
      b.vz += Math.sign(b.z || 1) * 0.8;
    }
    const wasPass =
      m.passTarget && m.passTarget.team === p.team && m.lastTouch.team === p.team && m.lastTouch.p !== p.i;
    if (wasPass) m.stats.passOk[p.team]++;
    if (m.lastTouch.team !== p.team && m.lastTouch.team >= 0) m.events.push({ t: 'steal', p: p.i });
    touch(m, p, 'control');
    m.passTarget = null;
  } else {
    // mal control: el balón rebota
    const ang = rand(m.rng) * TAU;
    const s = Math.min(6, rel * 0.4 + 1);
    b.vx = b.vx * 0.3 + Math.cos(ang) * s;
    b.vz = b.vz * 0.3 + Math.sin(ang) * s;
    b.vy = Math.abs(b.vy) * 0.3 + 1;
    p.cool = 0.45;
    touch(m, p, 'miscontrol');
    m.events.push({ t: 'touch', p: p.i, v: rel });
  }
}

// posición del jugador dentro de T segundos con el mismo modelo de aceleración (frenar 15, girar 12, acelerar 9)
function predictRun(p, T, k = 1) {
  let x = p.x,
    z = p.z,
    vx = p.vx,
    vz = p.vz;
  const tx = (p.ai.dvx || 0) * k,
    tz = (p.ai.dvz || 0) * k;
  const n = 6,
    h = T / n;
  for (let i = 0; i < n; i++) {
    const ex = tx - vx,
      ez = tz - vz;
    const sp = hyp(vx, vz);
    if (sp > 0.5) {
      const ux = vx / sp,
        uz = vz / sp;
      const al = ex * ux + ez * uz;
      const px = ex - al * ux,
        pz = ez - al * uz;
      const pl = hyp(px, pz);
      const da = clamp(al, -15 * h, 9 * h);
      const kp = pl > 0 ? Math.min(1, (12 * h) / pl) : 0;
      vx += ux * da + px * kp;
      vz += uz * da + pz * kp;
    } else {
      const e = hyp(ex, ez);
      const kk = e > 0 ? Math.min(1, (9 * h) / e) : 0;
      vx += ex * kk;
      vz += ez * kk;
    }
    x += vx * h;
    z += vz * h;
  }
  return { x, z };
}

function dribble(m, dt) {
  const b = m.ball;
  if (b.owner < 0) return;
  const p = m.players[b.owner];
  if (p.off || p.down > 0) {
    b.owner = -1;
    return;
  }
  const fx = Math.sin(p.yaw),
    fz = Math.cos(p.yaw);
  const d = hyp(b.x - p.x, b.z - p.z);
  if (d > 2.6 || b.y > 1.0) {
    b.owner = -1;
    return;
  }
  // durante el armado de un golpeo, el balón se coloca delante del pie de golpeo
  if (p.act && p.act.contact >= 0 && !p.act.fired) {
    const px = p.x + fx * 0.45 + p.vx * 0.1,
      pz = p.z + fz * 0.45 + p.vz * 0.1;
    const k = Math.min(1, dt * 11);
    b.x += (px - b.x) * k;
    b.z += (pz - b.z) * k;
    b.vx = p.vx;
    b.vz = p.vz;
    return;
  }
  // Conducción. Cada toque da al balón la velocidad justa para que, con el rozamiento de rodadura,
  // llegue un poco por delante de donde estará el jugador en el siguiente apoyo.
  //  · control corto (sin sprint): toque en cada apoyo, balón a ~0,5–0,7 m
  //  · sprint: toque largo con el pie bueno en cada zancada, balón a ~1–1,5 m
  //  · cambio brusco de dirección: toque de corte inmediato (o arrastre en la media vuelta) si llega al balón
  const sp = p.speed;
  const dvl = hyp(p.ai.dvx || 0, p.ai.dvz || 0);
  const ux = dvl > 0.6 ? p.ai.dvx / dvl : fx,
    uz = dvl > 0.6 ? p.ai.dvz / dvl : fz;
  const sprinting = !!p.ai.sprint && sp > 5.2;
  const ahead = sprinting ? 0.55 + sp * 0.12 : 0.36 + sp * 0.07;
  if (sp > 1.0 || dvl > 1.0) {
    const prev = p.prevPhase ?? p.phase;
    const crossedAt = (tp) => (prev < tp && p.phase >= tp) || (tp === 0 && p.phase < prev);
    const footfall = sprinting ? crossedAt(p.foot === 'L' ? 0 : 0.5) : crossedAt(0) || crossedAt(0.5);
    const since = m.tick - (p.ai.dribTick ?? -99);
    const ldx = p.ai.dribDx ?? ux,
      ldz = p.ai.dribDz ?? uz;
    const turned = ldx * ux + ldz * uz < 0.82; // > ~35° desde el último toque
    const reach = d < Math.max(1.05, ahead + 0.55);
    const ballAhead = (b.x - p.x) * ux + (b.z - p.z) * uz;
    const due = footfall && reach && ballAhead < ahead + 0.25;
    const cut = turned && since >= 8 && d < 1.3;
    if (due || cut) {
      // tiempo hasta el siguiente toque y posición futura del jugador
      const T = Math.max(0.22, ((sprinting ? 1 : 0.5) * strideFor(Math.max(sp, 2))) / Math.max(sp, 2));
      // al cortar, el jugador frena (no se gira a toda velocidad)
      if (cut && sp > 3) {
        p.vx *= 0.82;
        p.vz *= 0.82;
      }
      const fut = predictRun(p, T, cut ? 0.8 : 1);
      const tx = fut.x + ux * ahead,
        tz = fut.z + uz * ahead;
      const ddx = tx - b.x,
        ddz = tz - b.z;
      const dist = hyp(ddx, ddz);
      const avg = dist / T;
      // velocidad inicial con la que, frenando por rodadura, recorre «dist» en T
      const c = m.bc;
      const v0 = Math.min(14, avg + 0.5 * (c.c0 + c.c1 * avg) * T);
      if (dist > 1e-4) {
        b.vx = (ddx / dist) * v0;
        b.vz = (ddz / dist) * v0;
      }
      b.vy = 0;
      p.ai.dribTick = m.tick;
      p.ai.dribDx = ux;
      p.ai.dribDz = uz;
      m.events.push({ t: 'dribble', p: p.i, v: sp, cut });
    }
  } else {
    // parado: balón pegado al pie
    const kx = p.x + fx * 0.42,
      kz = p.z + fz * 0.42;
    b.vx += ((kx - b.x) * 14 - b.vx * 8) * dt;
    b.vz += ((kz - b.z) * 14 - b.vz * 8) * dt;
  }
}

// ---------------- entradas ----------------
function resolveTackle(m, p, act) {
  const b = m.ball;
  const owner = b.owner >= 0 ? m.players[b.owner] : null;
  const fx = Math.sin(p.yaw),
    fz = Math.cos(p.yaw);
  const reach = act.type === 'slide' ? 2.0 : 1.15;
  const footX = p.x + fx * reach * 0.6,
    footZ = p.z + fz * reach * 0.6;
  const dBall = hyp(b.x - footX, b.z - footZ);
  const prof = m.diff[p.team];
  m.stats.tackles[p.team]++;
  if (owner && owner.team === p.team) return;
  if (dBall < reach * 0.75 && b.y < 0.6) {
    const skill = owner ? owner.q : 0.5;
    const pc = clamp(
      0.55 +
        (p.q - skill) * 0.6 +
        (act.type === 'slide' ? 0.1 : 0) +
        (p.human >= 0 ? 0 : (prof.precision - 0.72) * 0.8),
      0.2,
      0.92,
    );
    if (!owner || chance(m.rng, pc)) {
      b.owner = -1;
      // el defensor despeja hacia fuera de su portería, no hacia ella (al perseguir de espaldas)
      let kx = fx,
        kz = fz;
      const toOwn = -attackDir(m, p.team);
      if (kx * toOwn > 0.2) {
        kx = -kx * 0.5;
        kz = Math.sign(kz || p.z || 1) * Math.max(Math.abs(kz), 0.7);
        const l = hyp(kx, kz) || 1;
        kx /= l;
        kz /= l;
      }
      b.vx = kx * (act.type === 'slide' ? 7 : 4) + (rand(m.rng) - 0.5) * 2;
      b.vz = kz * (act.type === 'slide' ? 7 : 4) + (rand(m.rng) - 0.5) * 2;
      b.vy = 0.5;
      if (owner) {
        owner.cool = 0.5;
        owner.streak = 0;
      }
      touch(m, p, 'tackle');
      m.events.push({ t: 'tackle', p: p.i, ok: true });
      return;
    }
  }
  // falta: contacto con el poseedor sin tocar balón
  if (owner) {
    const dOwner = hyp(owner.x - footX, owner.z - footZ);
    if (dOwner < reach * 0.8) {
      const behind = Math.sin(owner.yaw) * fx + Math.cos(owner.yaw) * fz > 0.3;
      const pf = clamp(
        (act.type === 'slide' ? 0.5 : 0.26) +
          (behind ? 0.3 : 0) -
          (p.human >= 0 ? 0 : (prof.precision - 0.72) * 0.9),
        0.05,
        0.92,
      );
      if (m.mode.fouls && chance(m.rng, pf)) {
        foul(m, p, owner, act.type === 'slide' && behind);
        return;
      }
      if (chance(m.rng, 0.35)) {
        b.owner = -1;
        b.vx = fx * 3;
        b.vz = fz * 3;
        touch(m, p, 'tackle');
      }
    }
  }
  m.events.push({ t: 'tackle', p: p.i, ok: false });
}

function foul(m, offender, victim, reckless) {
  const md = m.mode;
  const team = victim.team;
  m.fouls[offender.team]++;
  m.stats.fouls[offender.team]++;
  victim.act = null;
  startAction(m, victim, 'fall');
  victim.down = ACTIONS.fall.dur + ACTIONS.getUp.dur;
  m.events.push({ t: 'foul', p: offender.i, v: victim.i });
  m.log.push({ tick: m.tick, ev: 'foul', p: offender.i });
  let card = 0;
  if (md.cards && reckless) {
    offender.card++;
    card = offender.card >= 2 ? 2 : 1;
    m.events.push({ t: 'card', p: offender.i, color: card === 2 ? 'red' : 'yellow' });
    m.log.push({ tick: m.tick, ev: card === 2 ? 'red' : 'yellow', p: offender.i });
  }
  if (card === 2) {
    offender.off = true;
    offender.x = 0;
    offender.z = (md.width / 2 + 4) * (offender.team ? 1 : -1);
    if (m.ball.owner === offender.i) m.ball.owner = -1;
  }
  const x = victim.x,
    z = victim.z;
  const acc = md.accumulatedFouls && m.fouls[offender.team] >= md.accumulatedFouls;
  if (inArea(m, offender.team, x, z)) {
    const gx = ownGoalX(m, offender.team);
    startRestart(m, 'penalty', team, gx - Math.sign(gx) * md.penaltySpot, 0, {
      taker: nearestShooter(m, team),
    });
  } else if (acc) {
    const gx = ownGoalX(m, offender.team);
    startRestart(m, 'penalty', team, gx - Math.sign(gx) * md.doublePenalty, 0, {
      taker: nearestShooter(m, team),
      double: true,
    });
  } else startRestart(m, 'freeKick', team, x, z);
}
function nearestShooter(m, team) {
  const ps = teamPlayers(m, team).filter((p) => p.role !== 'gk');
  return ps.sort((a, b) => b.q - a.q)[0]?.i ?? -1;
}

// ---------------- reglas: fuera, gol ----------------
function checkBounds(m) {
  const b = m.ball;
  const md = m.mode;
  const hx = md.length / 2,
    hz = md.width / 2;
  const r = m.bc.r;
  // gol: el balón entero cruza la línea entre postes y bajo el larguero
  if (b.held >= 0) return;
  if (Math.abs(b.x) > hx + r && Math.abs(b.z) < md.goalW / 2 && b.y < md.goalH) {
    const side = Math.sign(b.x);
    // portería en x = side·hx es la de el equipo que defiende ese lado
    const defending = attackDir(m, 0) * side > 0 ? 1 : 0;
    goal(m, 1 - defending);
    return;
  }
  if (md.walls) return;
  if (Math.abs(b.z) > hz + r) {
    const team = 1 - Math.max(0, m.lastTouch.team);
    const type = md.quickRestart ? 'quick' : md.throwIn === 'hands' ? 'throwIn' : 'kickIn';
    m.events.push({ t: 'out', kind: type });
    startRestart(m, type, team, b.x, Math.sign(b.z) * hz);
    return;
  }
  if (Math.abs(b.x) > hx + r) {
    const side = Math.sign(b.x);
    const defending = attackDir(m, 0) * side > 0 ? 1 : 0;
    const lastDef = m.lastTouch.team === defending;
    m.events.push({ t: 'out', kind: lastDef ? 'corner' : 'goalKick' });
    if (lastDef)
      startRestart(
        m,
        md.quickRestart && !md.keepers ? 'quick' : 'corner',
        1 - defending,
        side * hx,
        Math.sign(b.z || 1) * hz,
      );
    else {
      const gx = side * hx;
      const depth = md.smallArea ? md.smallArea.depth : Math.min(2, md.area.depth * 0.5);
      startRestart(
        m,
        md.keepers ? 'goalKick' : 'quick',
        defending,
        gx - side * depth,
        md.keepers ? Math.sign(b.z || 1) * Math.min(md.goalW, md.width / 4) : 0,
      );
    }
  }
}

function goal(m, team) {
  m.score[team]++;
  let scorer = m.lastTouch.p >= 0 ? m.players[m.lastTouch.p] : null;
  // un desvío de un defensor (bloqueo, entrada) no es gol en propia: es del último que golpeó
  const lk = m.lastKick;
  if (
    scorer &&
    scorer.team !== team &&
    /block|tackle|slide/.test(m.lastTouch.kind || '') &&
    lk &&
    lk.team === team &&
    m.tick - lk.tick < 120
  )
    scorer = m.players[lk.p];
  const own = !!scorer && scorer.team !== team;
  m.stats.goals.push({ team, p: scorer ? scorer.i : -1, own, t: m.clock, half: m.half });
  const shot = m.stats.shotMap[m.stats.shotMap.length - 1];
  if (shot && !own && shot.team === team) {
    shot.goal = true;
    m.stats.onTarget[team]++;
  }
  m.events.push({ t: 'goal', team, p: scorer ? scorer.i : -1, own });
  m.log.push({ tick: m.tick, ev: 'goal', team, p: scorer?.i ?? -1 });
  m.phase = 'goal';
  m.phaseT = 0;
  m.lastGoal = { team, p: scorer?.i ?? -1, own, tick: m.tick };
  m.ball.owner = -1;
  m.restart = null;
  for (const p of m.players) {
    if (p.off) continue;
    if (p.team === team) {
      if (scorer && p.i === scorer.i && !own)
        startAction(m, p, 'celebrate', { style: Math.floor(rand(m.rng) * 7) });
    } else if (chance(m.rng, 0.6)) startAction(m, p, rand(m.rng) < 0.5 ? 'disappoint' : 'lament');
  }
  if (m.mode.firstTo && m.score[team] >= m.mode.firstTo) m.winner = team;
  if (m.extra) m.winner = team; // gol de oro
}

// ---------------- humanos ----------------
function nearestToBall(m, team, exclude = new Set()) {
  let best = null,
    bd = 1e9;
  for (const p of teamPlayers(m, team)) {
    if (exclude.has(p.i) || (p.role === 'gk' && teamPlayers(m, team).length > 1)) continue;
    const d = hyp(p.x - m.ball.x, p.z - m.ball.z);
    if (d < bd) [bd, best] = [d, p];
  }
  return best;
}
function assignHumans(m) {
  for (const p of m.players) p.human = -1;
  const taken = new Set();
  // primero los humanos con jugador fijo (online: cada persona lleva siempre al mismo)
  for (const h of m.humans) {
    if (h.away || h.fixed == null) continue;
    const p = m.players[h.fixed];
    h.player = p && !p.off ? p.i : -1;
    if (h.player >= 0) {
      p.human = h.slot;
      taken.add(p.i);
    }
  }
  for (const h of m.humans) {
    if (h.away) {
      h.player = -1;
      continue;
    }
    if (h.fixed != null) continue;
    let p = h.player >= 0 ? m.players[h.player] : null;
    if (!p || p.off || p.team !== h.team || taken.has(p.i)) {
      p = nearestToBall(m, h.team, taken);
      h.player = p ? p.i : -1;
    }
    if (p) {
      p.human = h.slot;
      taken.add(p.i);
    }
  }
}
export function switchHuman(m, h, toIndex) {
  if (h.fixed != null || h.away) return;
  const taken = new Set(m.humans.filter((o) => o !== h).map((o) => o.player));
  let p = toIndex != null ? m.players[toIndex] : null;
  if (!p || taken.has(p.i) || p.team !== h.team) {
    // el compañero más cercano al balón distinto del actual
    const ex = new Set([...taken, h.player]);
    p = nearestToBall(m, h.team, ex) || m.players[h.player];
  }
  if (p) h.player = p.i;
}

function humanKickTarget(m, p, btn, power, cmd) {
  const dir = attackDir(m, p.team);
  let ax = cmd.mx,
    az = cmd.mz;
  const al = hyp(ax, az);
  if (al < 0.25) {
    ax = Math.sin(p.yaw);
    az = Math.cos(p.yaw);
  } else {
    ax /= al;
    az /= al;
  }
  if (btn === 'shoot') {
    const gx = (dir * m.mode.length) / 2;
    const gw = m.mode.goalW / 2 - 0.25;
    // el stick lateral elige palo; sin stick, el palo lejano
    const lateral = Math.abs(az) > 0.3 ? Math.sign(az) : -Math.sign(p.z || 1);
    const tz = lateral * gw * clamp(0.55 + power * 0.4, 0.4, 0.95);
    const over = power > 0.95 ? (power - 0.95) * 20 : 0;
    const finesse = cmd.skill;
    return {
      kind: 'shot',
      tx: gx + dir * 0.3,
      tz,
      ty: clamp(0.25 + power * 1.2 + over * 0.9, 0.2, m.mode.goalH + 0.9),
      speed: (finesse ? 18 : 15) + power * (finesse ? 9 : 18),
      curl: finesse ? -lateral * dir * 0.8 : 0,
      err: 0.8 + over,
      type: finesse ? 'finesse' : 'shot',
    };
  }
  // pase asistido: compañero mejor alineado con la dirección
  let best = null,
    bs = -1e9;
  for (const q of teamPlayers(m, p.team)) {
    if (q.i === p.i) continue;
    const dx = q.x - p.x,
      dz = q.z - p.z;
    const d = hyp(dx, dz);
    if (d < 2 || d > (btn === 'lob' ? 55 : 40)) continue;
    const cos = (dx * ax + dz * az) / d;
    if (cos < 0.55) continue;
    const s = cos * 3 - d * 0.03 - (btn === 'pass' && d > 25 ? 1 : 0);
    if (s > bs) [bs, best] = [s, q];
  }
  if (btn === 'through') {
    const lead = 3 + power * 9;
    if (best) {
      const tx = best.x + (dir * 0.75 + ax * 0.25) * lead,
        tz = best.z + az * lead * 0.4;
      return { kind: 'ground', tx, tz, arrive: 4.5, receiver: best.i, type: 'pass' };
    }
    return {
      kind: 'ground',
      tx: p.x + ax * (8 + power * 14),
      tz: p.z + az * (8 + power * 14),
      arrive: 3,
      type: 'pass',
    };
  }
  if (btn === 'lob') {
    if (best)
      return {
        kind: 'lofted',
        tx: best.x + best.vx * 1.2,
        tz: best.z + best.vz * 1.2,
        receiver: best.i,
        type: hyp(best.x - p.x, best.z - p.z) > 22 ? 'longPass' : 'cross',
      };
    const d = 12 + power * 30;
    return { kind: 'lofted', tx: p.x + ax * d, tz: p.z + az * d, type: 'longPass' };
  }
  if (best) {
    const lead = 0.35;
    return {
      kind: 'ground',
      tx: best.x + best.vx * lead,
      tz: best.z + best.vz * lead,
      arrive: 2.5 + power * 5,
      receiver: best.i,
      type: 'pass',
    };
  }
  const d = 6 + power * 16;
  return { kind: 'ground', tx: p.x + ax * d, tz: p.z + az * d, arrive: 2, type: 'pass' };
}

function humanTick(m, h, cmd, dt) {
  const p = m.players[h.player];
  if (!p) return;
  const prev = h.prev;
  const pressed = (k) => cmd[k] && !prev[k];
  const released = (k) => !cmd[k] && prev[k];
  const b = m.ball;
  const has = b.owner === p.i || b.held === p.i;
  const restartTaker = m.restart && m.restart.taker === p.i;
  const nearBall = hyp(b.x - p.x, b.z - p.z) < 1.6;
  if (hyp(cmd.mx, cmd.mz) > 0.2 || BTN.some((k) => cmd[k])) h.idle = 0;
  else h.idle += dt;
  if (pressed('switch') && !has && !restartTaker) switchHuman(m, h);
  // carga de potencia
  for (const k of ['pass', 'shoot', 'lob', 'through']) {
    if (pressed(k) && !h.charge && (has || restartTaker || (nearBall && b.owner < 0) || p.role === 'gk'))
      h.charge = { btn: k, t: 0 };
  }
  if (h.charge) {
    h.charge.t += dt;
    if (h.charge.btn === 'shoot' && pressed('pass') && has) {
      h.charge = null;
      startAction(m, p, 'fakeShot');
      return;
    }
    if (released(h.charge.btn) || h.charge.t > 1.6) {
      const power = clamp(h.charge.t / 1.0, 0.05, 1.1);
      const btn = h.charge.btn;
      h.charge = null;
      if (!p.act || p.act.type === 'gkReady' || /trap|chest|thigh/.test(p.act.type)) {
        if (m.restart && m.restart.taker === p.i && m.restart.ready === false) return;
        const t = humanKickTarget(m, p, btn, power, cmd);
        const type =
          m.restart?.type === 'throwIn' ? 'throwIn' : m.restart?.type === 'kickIn' ? 'kickIn' : t.type;
        // el jugador se orienta hacia el objetivo
        p.yaw = Math.atan2(t.tx - p.x, t.tz - p.z);
        requestKick(m, p, type, t);
        if (t.receiver != null) h.pendingSwitch = t.receiver;
      }
    }
  }
  // defensa
  if (!has && !h.charge) {
    if (
      pressed('tackle') ||
      (pressed('pass') &&
        b.owner >= 0 &&
        m.players[b.owner].team !== p.team &&
        hyp(b.x - p.x, b.z - p.z) < 2.2)
    ) {
      if (!p.act) startAction(m, p, 'tackle');
    }
    if (
      pressed('shoot') &&
      b.owner >= 0 &&
      m.players[b.owner].team !== p.team &&
      hyp(b.x - p.x, b.z - p.z) < 4.5 &&
      !p.act
    )
      startAction(m, p, 'slide');
  }
  // regates
  if (has && pressed('skill') && !p.act) {
    const fx = Math.sin(p.yaw),
      fz = Math.cos(p.yaw);
    const sl = hyp(cmd.mx, cmd.mz);
    const fwd = sl > 0.3 ? (cmd.mx * fx + cmd.mz * fz) / sl : 0;
    const type =
      sl < 0.3
        ? 'stepover'
        : fwd < -0.5
          ? m.modeId === 'sala'
            ? 'solePull'
            : 'roulette'
          : fwd > 0.5
            ? 'flick'
            : 'croqueta';
    startAction(m, p, type, { dir: sl > 0.3 ? [cmd.mx / sl, cmd.mz / sl] : null });
  }
  // movimiento
  const sl = Math.min(1, hyp(cmd.mx, cmd.mz));
  // con balón, mantener «entrada» = conducción pegada: más lento, balón al pie, giros cerrados
  const close = has && !!cmd.tackle;
  const top = topSpeed(m, p, !!cmd.sprint && !close) * (close ? 0.55 : 1);
  p.ai.dvx = sl > 0.15 ? (cmd.mx / Math.max(sl, 1e-6)) * sl * top : 0;
  p.ai.dvz = sl > 0.15 ? (cmd.mz / Math.max(sl, 1e-6)) * sl * top : 0;
  p.ai.sprint = cmd.sprint && !close ? 1 : 0;
  // pulsar pase sin balón y en defensa: contener (presión controlada)
  if (!has && cmd.pass && !h.charge && b.owner >= 0 && m.players[b.owner].team !== p.team && sl < 0.2) {
    const o = m.players[b.owner];
    const gx = ownGoalX(m, p.team);
    const tx = o.x + (gx - o.x) * 0.08,
      tz = o.z * 0.97;
    const dx = tx - p.x,
      dz = tz - p.z;
    const d = hyp(dx, dz);
    if (d > 0.8) {
      p.ai.dvx = (dx / d) * top * 0.8;
      p.ai.dvz = (dz / d) * top * 0.8;
    }
  }
  h.prev = { ...cmd };
}

export function topSpeed(m, p, sprint) {
  const prof = m.diff[p.team];
  const k = p.human >= 0 ? 1 : prof.speed;
  const base = (sprint ? 7.7 : 5.5) * (0.92 + p.q * 0.1) * k * (0.75 + 0.25 * p.stamina);
  return m.ball.owner === p.i ? base * 0.9 : base;
}

// ---------------- movimiento ----------------
function movePlayers(m, dt) {
  const md = m.mode;
  for (const p of m.players) {
    if (p.off) continue;
    p.prevPhase = p.phase;
    let dvx = p.ai.dvx || 0,
      dvz = p.ai.dvz || 0;
    const a = p.act;
    if (p.down > 0) {
      p.down -= dt;
      dvx = dvz = 0;
      if (p.down <= ACTIONS.getUp.dur && (!a || a.type === 'fall' || a.type === 'slide')) {
        if (!a || a.t >= a.dur - 1e-6 || a.type === 'fall') startAction(m, p, 'getUp');
      }
    }
    let accel = p.ai.sprint ? 7.5 : 9;
    let control = 1;
    if (a) {
      const t = a.type;
      if (
        /^(pass|shot|longPass|cross|finesse|toePoke|volley|kickIn|gkKick|backheel|nutmeg|selfPass)$/.test(t)
      ) {
        control = a.t < a.contact ? 0.15 : 0.35;
      } else if (t === 'slide') {
        // la plancha conserva la inercia y frena por rozamiento
        const sp = hyp(p.vx, p.vz);
        if (a.t < 0.05 && sp < 6) {
          p.vx += Math.sin(p.yaw) * 2;
          p.vz += Math.cos(p.yaw) * 2;
        }
        const ns = Math.max(0, sp - 6.5 * dt);
        if (sp > 0) {
          p.vx *= ns / sp;
          p.vz *= ns / sp;
        }
        control = 0;
        dvx = p.vx;
        dvz = p.vz;
      } else if (/gkDive/.test(t)) {
        control = 0;
        const dd = a.data;
        if (a.t < a.contact + 0.15) {
          dvx = dd.vx;
          dvz = dd.vz;
          accel = 40;
          control = 1;
        } else {
          dvx = dvz = 0;
          accel = 12;
          control = 1;
        }
      } else if (t === 'gkSmother') {
        control = a.t < a.contact ? 1 : 0.2;
        if (a.t < a.contact) {
          dvx = a.data.vx;
          dvz = a.data.vz;
          accel = 30;
        }
      } else if (
        /fall|getUp|throwIn|gkThrow|celebrate|disappoint|lament|gkCatch|gkCross|header|chest|thigh|trap|tackle|charge/.test(
          t,
        )
      ) {
        control = /celebrate|disappoint|lament/.test(t) ? 0.8 : /tackle|header/.test(t) ? 0.4 : 0.25;
        if (/fall|getUp|throwIn|gkThrow|gkCross/.test(t)) control = 0;
      } else if (/stepover|roulette|croqueta|flick|fakeShot|solePull|brake|turn180/.test(t)) control = 0.6;
    }
    // aceleración hacia la velocidad deseada
    // descompuesta en la dirección de la carrera (acelerar / frenar) y lateral (girar):
    // frenar y cambiar de dirección es más rápido que acelerar, como en un jugador real
    const ex = dvx - p.vx,
      ez = dvz - p.vz;
    const sp0 = hyp(p.vx, p.vz);
    if (sp0 > 0.5 && accel < 20) {
      const ux = p.vx / sp0,
        uz = p.vz / sp0;
      const along = ex * ux + ez * uz;
      const px = ex - along * ux,
        pz = ez - along * uz;
      const pl = hyp(px, pz);
      const aAlong = (along < 0 ? 15 : accel) * dt * control;
      const aPerp = (p.human >= 0 ? 12 : 10.5) * dt * control;
      const da = clamp(along, -aAlong, aAlong);
      const kp = pl > 0 ? Math.min(1, aPerp / pl) : 0;
      p.vx += ux * da + px * kp;
      p.vz += uz * da + pz * kp;
    } else {
      const e = hyp(ex, ez);
      const amax = (hyp(dvx, dvz) < sp0 ? 13 : accel) * dt * control;
      if (e > 0) {
        const k = Math.min(1, amax / e);
        p.vx += ex * k;
        p.vz += ez * k;
      }
    }
    if (control === 0 && !a?.type?.startsWith('gkDive') && a?.type !== 'slide') {
      p.vx *= 1 - Math.min(1, 6 * dt);
      p.vz *= 1 - Math.min(1, 6 * dt);
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.speed = hyp(p.vx, p.vz);
    // orientación
    let face = p.ai.face;
    if (a && a.contact >= 0 && !a.fired && a.data && a.data.tx != null && !/gkDive|slide/.test(a.type))
      face = Math.atan2(a.data.tx - p.x, a.data.tz - p.z);
    let target = face;
    if (target == null && p.speed > 0.35) target = Math.atan2(p.vx, p.vz);
    if (target == null && !a) target = Math.atan2(m.ball.x - p.x, m.ball.z - p.z);
    if (target != null && !(a && /gkDive|slide|fall|getUp|roulette/.test(a.type))) {
      let d = target - p.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const rate = (a && a.contact >= 0 && !a.fired ? 14 : 10 - Math.min(5, p.speed * 0.6)) * dt;
      p.yaw += clamp(d, -rate, rate);
    }
    // fase de la zancada
    if (p.speed > 0.2) p.phase = (p.phase + (dt * p.speed) / strideFor(p.speed)) % 1;
    // resistencia
    if (p.ai.sprint && p.speed > 6) p.stamina = Math.max(0, p.stamina - dt * 0.018);
    else p.stamina = Math.min(1, p.stamina + dt * 0.01);
    // dentro del recinto
    const lim = md.walls ? 0.3 : 3;
    p.x = clamp(p.x, -md.length / 2 - lim, md.length / 2 + lim);
    p.z = clamp(p.z, -md.width / 2 - lim, md.width / 2 + lim);
    if (p.cool > 0) p.cool -= dt;
  }
  separate(m);
}

// Separación: cuerpos que no se solapan + separación mínima DURA entre compañeros controlados por la IA.
function separate(m) {
  const ps = m.players;
  const minTm = m.mode.minTeammate;
  const b = m.ball;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    if (a.off) continue;
    for (let j = i + 1; j < ps.length; j++) {
      const c = ps[j];
      if (c.off) continue;
      const dx = c.x - a.x,
        dz = c.z - a.z;
      const d = hyp(dx, dz);
      let min = 0.62;
      if (a.team === c.team && a.human < 0 && c.human < 0) {
        const contest = hyp(a.x - b.x, a.z - b.z) < 2 || hyp(c.x - b.x, c.z - b.z) < 2;
        if (!contest && m.phase !== 'goal') min = minTm;
      }
      if (a.down > 0 || c.down > 0) min = Math.min(min, 0.5);
      if (d < min && d > 1e-6) {
        const push = (min - d) / 2;
        const nx = dx / d,
          nz = dz / d;
        const wa = a.human >= 0 ? 0.3 : 1,
          wc = c.human >= 0 ? 0.3 : 1;
        const s = wa + wc;
        a.x -= nx * push * ((2 * wa) / s);
        a.z -= nz * push * ((2 * wa) / s);
        c.x += nx * push * ((2 * wc) / s);
        c.z += nz * push * ((2 * wc) / s);
      }
    }
  }
}

// rebotes del balón en cuerpos que no lo controlan
function bodyBlocks(m) {
  const b = m.ball;
  if (b.owner >= 0 || b.held >= 0) return;
  const v = hyp(b.vx, b.vz);
  if (v < 6) return;
  for (const p of m.players) {
    if (p.off || p.cool > 0 || m.lastTouch.p === p.i) continue;
    if (b.y > 1.9) continue;
    const dx = b.x - p.x,
      dz = b.z - p.z;
    const d = hyp(dx, dz);
    if (d < 0.32) {
      const nx = dx / (d || 1),
        nz = dz / (d || 1);
      const vn = b.vx * nx + b.vz * nz;
      if (vn < 0) {
        b.vx = (b.vx - 1.5 * vn * nx) * 0.5;
        b.vz = (b.vz - 1.5 * vn * nz) * 0.5;
        b.vy = Math.abs(b.vy) * 0.4 + (b.y > 1 ? 0.5 : 0.8);
        p.cool = 0.25;
        touch(m, p, 'block');
        m.events.push({ t: 'block', p: p.i, v });
      }
    }
  }
}

// ---------------- acciones ----------------
function advanceActions(m, dt) {
  for (const p of m.players) {
    const a = p.act;
    if (!a) continue;
    const before = a.t;
    a.t += dt;
    if (a.contact >= 0 && !a.fired && before < a.contact && a.t >= a.contact - 1e-9) {
      a.fired = true;
      a.contactTick = m.tick;
      if (a.type === 'tackle' || a.type === 'slide') resolveTackle(m, p, a);
      else if (/^gkDive|gkSmother|gkPunch/.test(a.type)) m.events.push({ t: 'diveContact', p: p.i });
      else if (a.data && a.data.tx != null) {
        const ok = releaseKick(m, p, a);
        if (!ok) m.events.push({ t: 'whiff', p: p.i });
      } else if (/roulette|croqueta|flick|solePull|stepover/.test(a.type) && m.ball.owner === p.i)
        skillTouch(m, p, a);
    }
    if (a.t >= a.dur) {
      if (p.down > 0 && (a.type === 'fall' || a.type === 'slide')) a.t = a.dur;
      else p.act = null;
    }
  }
}
function skillTouch(m, p, a) {
  const b = m.ball;
  const fx = Math.sin(p.yaw),
    fz = Math.cos(p.yaw);
  const dir = a.data?.dir;
  if (a.type === 'flick') {
    b.vy = 4.6;
    b.vx = fx * 4.2;
    b.vz = fz * 4.2;
    b.owner = -1;
    p.cool = 0.05;
  } else if (a.type === 'croqueta' || a.type === 'solePull') {
    const sx = dir ? dir[0] : fz,
      sz = dir ? dir[1] : -fx;
    b.vx = sx * 2.6 + p.vx * 0.5;
    b.vz = sz * 2.6 + p.vz * 0.5;
  } else if (a.type === 'roulette') {
    b.vx = (dir ? dir[0] : -fx) * 2.2;
    b.vz = (dir ? dir[1] : -fz) * 2.2;
  }
  p.streak = (p.streak || 0) + 1;
  m.events.push({ t: 'skill', p: p.i, kind: a.type, streak: p.streak });
  touch(m, p, 'skill');
}

// ---------------- portero con balón y fases ----------------
function phaseTick(m, dt) {
  m.phaseT += dt;
  const md = m.mode;
  if (m.phase === 'goal') {
    if (m.phaseT > 4.2) {
      if (m.winner >= 0) return endMatch(m);
      setupKickoff(m, 1 - m.lastGoal.team);
    }
    return;
  }
  if (m.phase === 'half') {
    if (m.phaseT > 2.5) {
      m.half = 2;
      m.clock = 0;
      m.fouls = [0, 0];
      setupKickoff(m, 1);
    }
    return;
  }
  if (m.phase === 'end') return;
  // reloj
  m.clock += dt;
  const periodLen = md.periods === 1 ? md.fullSeconds : md.halfSeconds;
  if (m.clock >= periodLen && (m.phase === 'play' || m.phase === 'restart')) {
    if (md.periods !== 1 && m.half === 1) {
      m.phase = 'half';
      m.phaseT = 0;
      m.events.push({ t: 'whistle', kind: 'half' });
      return;
    }
    if (m.score[0] === m.score[1] && md.goldenGoal && !m.extra) {
      m.extra = true;
      m.clock = periodLen - 120;
      m.events.push({ t: 'whistle', kind: 'golden' });
    } else return endMatch(m);
  }
  if (m.restart) {
    const r = m.restart;
    r.t += dt;
    const taker = m.players[r.taker];
    if (!taker) return;
    const dx = taker.x - r.x,
      dz = taker.z - r.z;
    const dist = hyp(dx, dz);
    if (!r.ready && ((dist < 0.9 && r.t > 0.6) || r.t > 4)) {
      // el ejecutor se coloca junto al balón mirando hacia dentro
      const dir = attackDir(m, r.team);
      if (r.t > 4 || dist > 0.9) {
        taker.x = r.x - dir * 0.5;
        taker.z = r.z - Math.sign(r.z) * (Math.abs(r.z) > md.width / 2 - 0.2 ? 0.4 : 0);
      }
      r.ready = true;
      r.readyT = 0;
      if (r.type === 'throwIn') m.ball.held = taker.i;
      m.events.push({ t: 'ready', kind: r.type });
    }
    if (r.ready) {
      r.readyT += dt;
      if (!(taker.act && taker.act.fired) && taker.human < 0) {
        const dir = attackDir(m, r.team);
        const tx = r.x - dir * 0.5,
          tz = r.z - Math.sign(r.z) * (Math.abs(r.z) > md.width / 2 - 0.2 ? 0.4 : 0);
        taker.x += (tx - taker.x) * 0.3;
        taker.z += (tz - taker.z) * 0.3;
      }
      // regla de los 4 segundos (sala): si no se saca a tiempo, pasa al rival
      if (md.restartLimit && r.readyT > md.restartLimit && r.type !== 'kickoff' && r.type !== 'penalty') {
        m.events.push({ t: 'fourSeconds', team: r.team });
        startRestart(m, r.type === 'throwIn' ? 'throwIn' : r.type, 1 - r.team, r.x, r.z, { indirect: true });
        return;
      }
    }
    // el balón no se mueve hasta el saque
    if (m.ball.held < 0 && !(taker.act && taker.act.fired)) {
      const b = m.ball;
      b.x = r.x;
      b.z = r.z;
      b.y = m.bc.r;
      b.vx = b.vy = b.vz = 0;
    }
  }
}
function endMatch(m) {
  m.phase = 'end';
  m.phaseT = 0;
  if (m.winner < 0) m.winner = m.score[0] > m.score[1] ? 0 : m.score[1] > m.score[0] ? 1 : -1;
  m.events.push({ t: 'whistle', kind: 'end' });
}

function keeperHold(m, dt) {
  const b = m.ball;
  if (b.held < 0) return;
  const p = m.players[b.held];
  // el balón va en las manos (pecho) del portero o del que saca de banda
  const fx = Math.sin(p.yaw),
    fz = Math.cos(p.yaw);
  b.x = p.x + fx * 0.32;
  b.z = p.z + fz * 0.32;
  b.y = p.act?.type === 'throwIn' ? 2.0 : 1.1;
  b.vx = b.vy = b.vz = 0;
  const hx = m.mode.length / 2 - m.bc.r;
  if (Math.abs(b.x) > hx) b.x = Math.sign(b.x) * hx;
}

// ---------------- step ----------------
// cmds: array indexado por ranura de jugador humano (mismo orden que m.humans)
export function step(m, cmds = []) {
  const dt = DT;
  m.events = [];
  m.tick++;
  m.time += dt;
  assignHumans(m);
  for (let k = 0; k < m.humans.length; k++) {
    const h = m.humans[k];
    if (h.pendingSwitch != null && m.ball.owner < 0) {
      // al soltar un pase el control pasa al receptor
      if (m.players[h.pendingSwitch] && !m.players[h.pendingSwitch].off) h.player = h.pendingSwitch;
      h.pendingSwitch = null;
      assignHumans(m);
    }
  }
  // auto-cambio: cuando el equipo recupera el balón, el humano controla al poseedor
  const owner =
    m.ball.owner >= 0 ? m.players[m.ball.owner] : m.ball.held >= 0 ? m.players[m.ball.held] : null;
  if (owner && owner.human < 0) {
    const h = m.humans.find(
      (hh) =>
        hh.team === owner.team &&
        !(m.players[hh.player] && (m.ball.owner === hh.player || m.ball.held === hh.player)),
    );
    if (h && (owner.role !== 'gk' || teamPlayers(m, owner.team).length <= 2 || m.ball.held === owner.i)) {
      h.player = owner.i;
      assignHumans(m);
    }
  }
  // en una reanudación de un equipo humano, el humano controla al ejecutor
  if (m.restart && m.restart.taker >= 0) {
    const h = m.humans.find((hh) => hh.team === m.restart.team && hh.fixed == null && !hh.away);
    if (h && h.player !== m.restart.taker && m.players[m.restart.taker].human < 0) {
      h.player = m.restart.taker;
      assignHumans(m);
    }
  }
  aiTick(m, dt);
  for (let k = 0; k < m.humans.length; k++) {
    if (m.phase === 'goal' || m.phase === 'half' || m.phase === 'end') break;
    const h = m.humans[k];
    if (h.away || h.player < 0) continue;
    humanTick(m, h, cmds[k] || emptyCmd(), dt);
  }
  advanceActions(m, dt);
  movePlayers(m, dt);
  if (m.phase === 'play' || m.phase === 'goal') {
    dribble(m, dt);
    keeperHold(m, dt);
    stepBall(m, dt, m.events);
    bodyBlocks(m);
    if (m.phase === 'play') {
      tryControl(m);
      checkBounds(m);
    }
  } else {
    keeperHold(m, dt);
    if (m.ball.held < 0 && m.restart) {
      const r = m.restart;
      const taker = m.players[r.taker];
      if (taker?.act?.fired) {
        stepBall(m, dt, m.events);
      }
    }
  }
  if (m.ball.owner >= 0) m.stats.poss[m.players[m.ball.owner].team] += dt;
  phaseTick(m, dt);
  return m;
}

// Copia profunda barata (estado serializable)
export function cloneMatch(m) {
  return JSON.parse(JSON.stringify(m));
}
export { clamp };
