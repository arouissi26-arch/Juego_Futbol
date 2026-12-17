import { containTarget } from './defensive-ai.js';
import { interceptionTarget } from './pass-mechanics.js';
// Collective team shape in metres. The human and ball-carrier retain direct control.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  point = (p) => p.g.position,
  dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function createTeamState() {
  return { phase: 'defensa', observed: null, candidate: null, reaction: 0, transition: 0 };
}
export function updateTeamState(s, owner, lastTouch, team, dt) {
  let has = owner ? owner.team === team : lastTouch === team;
  if (s.observed === null) {
    s.observed = has;
    s.phase = has ? 'ataque' : 'defensa';
    return s.phase;
  }
  if (has === s.observed) {
    s.candidate = null;
    s.reaction = 0;
  } else {
    if (s.candidate !== has) {
      s.candidate = has;
      s.reaction = 0;
    }
    s.reaction += dt;
    if (s.reaction >= 0.4 - 1e-9) {
      s.observed = has;
      s.candidate = null;
      s.reaction = 0;
      s.phase = 'transición';
      s.transition = 1.5;
    }
  }
  if (s.phase === 'transición') {
    s.transition -= dt;
    if (s.transition <= 0) s.phase = s.observed ? 'ataque' : 'defensa';
  }
  return s.phase;
}
function bounded(p, t) {
  return {
    x: clamp(clamp(t.x, p.home.x - 18, p.home.x + 18), -50, 50),
    z: clamp(clamp(t.z, p.home.z - 12, p.home.z + 12), -31.5, 31.5),
  };
}
const closest = (a, target) =>
  [...a].sort((p, q) => dist(point(p), target) - dist(point(q), target) || p.i - q.i);
export function softSeparation(p, players, min = 6) {
  let x = 0,
    z = 0;
  for (const q of players) {
    if (q === p || q.team !== p.team) continue;
    let dx = point(p).x - point(q).x,
      dz = point(p).z - point(q).z,
      d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    let d = Math.sqrt(d2);
    if (d < 0.001) {
      let a = (p.i - q.i) * 2.399;
      dx = Math.cos(a);
      dz = Math.sin(a);
      d = 1;
    }
    let strength = Math.min(1, (min - d) / min);
    x += (dx / d) * strength;
    z += (dz / d) * strength;
  }
  let n = Math.hypot(x, z);
  return n > 1 ? { x: x / n, z: z / n } : { x, z };
}
// Preserve room around off-ball opponents too, while the presser remains free to tackle.
export function opponentSpacing(p, players, owner, min = 5.5) {
  let x = 0,
    z = 0;
  for (const q of players) {
    if (q.team === p.team || q === owner) continue;
    let dx = point(p).x - point(q).x,
      dz = point(p).z - point(q).z,
      d2 = dx * dx + dz * dz;
    if (d2 >= min * min) continue;
    let d = Math.sqrt(d2);
    if (d < 0.001) {
      let a = (p.i - q.i + 1) * 2.399;
      dx = Math.cos(a);
      dz = Math.sin(a);
      d = 1;
    }
    let f = (min - d) / min;
    x += (dx / d) * f;
    z += (dz / d) * f;
  }
  let n = Math.hypot(x, z);
  return n > 1 ? { x: x / n, z: z / n } : { x, z };
}
export function planTeamShape({
  players,
  team,
  ball,
  owner,
  lastTouch,
  attack,
  controlled = null,
  phase = null,
  incoming = null,
  ballVelocity = { x: 0, z: 0 },
  extreme = false,
  scouting = null,
  profile = null,
}) {
  const teamPlayers = players.filter((p) => p.team === team && p.i !== 0),
    auto = teamPlayers.filter((p) => p !== controlled && p !== owner),
    opps = players.filter((p) => p.team !== team && p.i !== 0),
    targets = new Map(),
    roles = new Map();
  let attacking = phase
    ? phase === 'ataque' || (phase === 'transición' && (owner ? owner.team === team : lastTouch === team))
    : owner
      ? owner.team === team
      : lastTouch === team;
  let hx = teamPlayers.map((p) => p.home.x * attack),
    min = Math.min(...hx),
    max = Math.max(...hx),
    mid = (min + max) / 2,
    scale = Math.min(1, 30 / Math.max(1, max - min));
  let shiftX = clamp(ball.x * 0.6, -18, 18),
    shiftZ = clamp(ball.z * 0.35, -12, 12);
  for (const p of auto) {
    let h = p.home,
      x = attack * (mid + (h.x * attack - mid) * scale) + shiftX + attack * (attacking ? 8 : 4),
      z = h.z * 0.65 + shiftZ;
    if (attacking && (p.i === 8 || p.i === 10))
      z = h.z + Math.sign(h.z || (p.i === 8 ? -1 : 1)) * Math.min(8, Math.abs(shiftZ) + 5);
    if (extreme && !attacking) {
      if (scouting?.focus) z += scouting.focus * 2.5;
      if (profile?.urgency) x += attack * 2;
      if (profile?.protect) x -= attack * 2;
    }
    let t = bounded(p, { x, z });
    targets.set(p, t);
    roles.set(p, attacking ? (p.i >= 8 ? 'profundidad' : p.i <= 4 ? 'cobertura' : 'apoyo') : 'bloque');
  }
  const carrier = owner && owner.team !== team ? point(owner) : ball;
  if (!owner || owner.team !== team) {
    let press = closest(auto, carrier).slice(0, 2);
    if (extreme && !owner && Math.hypot(ballVelocity.x, ballVelocity.z) > 2) {
      press = [...auto]
        .sort((a, b) => {
          let pa = interceptionTarget(ball, ballVelocity, point(a)),
            pb = interceptionTarget(ball, ballVelocity, point(b));
          return dist(point(a), pa) - dist(point(b), pb);
        })
        .slice(0, 2);
    }
    let receiver =
      !owner && incoming?.team === team && auto.includes(incoming.receiver) ? incoming.receiver : null;
    if (receiver && dist(point(receiver), ball) < 28) {
      press = [
        receiver,
        ...closest(
          auto.filter((p) => p !== receiver),
          carrier,
        ).slice(0, 1),
      ];
    }
    if (press[0]) {
      let aim = owner
        ? containTarget(point(press[0]), carrier, owner.vel, attack, press[0].quality)
        : interceptionTarget(ball, ballVelocity, point(press[0]));
      targets.set(press[0], aim);
      roles.set(
        press[0],
        owner ? 'presión al balón' : press[0] === receiver ? 'recepción de pase' : 'balón suelto',
      );
    }
    if (press[1]) {
      let side = point(press[1]).z >= carrier.z ? 1 : -1;
      let close = extreme && (press[1].stamina ?? 1) > 0.35 ? 5 : 6;
      targets.set(
        press[1],
        bounded(press[1], { x: carrier.x - attack * close, z: carrier.z + side * close }),
      );
      roles.set(press[1], 'apoyo a presión');
    }
    let free = auto.filter((p) => !press.includes(p)),
      used = new Set();
    for (const p of free) {
      let base = targets.get(p),
        enemy = closest(
          opps.filter((q) => !used.has(q)),
          base,
        )[0];
      if (!enemy) continue;
      let e = point(enemy);
      if (dist(e, base) < 15) {
        used.add(enemy);
        let weight = extreme ? 0.48 : 0.28,
          goalSide = e.x - attack * (extreme ? 1.3 : 2),
          t = bounded(p, {
            x: base.x * (1 - weight) + goalSide * weight,
            z: base.z * (1 - weight) + e.z * weight,
          });
        targets.set(p, t);
        roles.set(p, extreme ? 'marcaje individual' : 'marcaje zonal');
      }
    }
    if (owner && opps.length) {
      let threat = closest(
        opps.filter((q) => q !== owner),
        carrier,
      )[0];
      if (threat) {
        let focus =
          extreme && scouting?.dominant && scouting.dominant !== owner && opps.includes(scouting.dominant)
            ? scouting.dominant
            : threat;
        let lane = { x: carrier.x * 0.4 + point(focus).x * 0.6, z: carrier.z * 0.4 + point(focus).z * 0.6 },
          screen = closest(free, lane)[0];
        if (screen) {
          let b = targets.get(screen);
          targets.set(
            screen,
            bounded(screen, {
              x: b.x * (extreme ? 0.3 : 0.55) + lane.x * (extreme ? 0.7 : 0.45),
              z: b.z * (extreme ? 0.3 : 0.55) + lane.z * (extreme ? 0.7 : 0.45),
            }),
          );
          roles.set(screen, 'cierre de pase');
        }
      }
    }
  } else {
    let origin = point(owner),
      eligible = auto,
      forwards = eligible.filter((p) => p.i >= 8),
      runs = closest(forwards, origin).slice(0, 2),
      supportPool = eligible.filter((p) => !runs.includes(p)),
      supports = closest(supportPool, origin).slice(0, 2);
    for (let i = 0; i < supports.length; i++) {
      let p = supports[i],
        side = i === 0 ? (point(p).z >= origin.z ? 1 : -1) : point(supports[0]).z >= origin.z ? -1 : 1,
        support = bounded(p, { x: origin.x - attack * (i ? 7 : 5), z: origin.z + side * (i ? 6 : 8) });
      targets.set(p, support);
      roles.set(p, i ? 'apoyo de seguridad' : 'apoyo cercano');
    }
    let line = players
      .filter((q) => q.team !== team)
      .map((q) => point(q).x * attack)
      .sort((a, b) => b - a)[1];
    for (let i = 0; i < runs.length; i++) {
      let p = runs[i],
        base = targets.get(p),
        depth = Math.min((line ?? origin.x * attack + 16) - 0.8, origin.x * attack + (extreme ? 20 : 16));
      targets.set(
        p,
        bounded(p, { x: attack * Math.max(base.x * attack, depth), z: base.z + (i === 0 ? -3 : 3) }),
      );
      roles.set(p, 'ruptura diagonal');
    }
  }
  if (!attacking) {
    let centre = mid + shiftX * attack + 4,
      shape = [...targets].filter(
        ([p]) =>
          !['presión al balón', 'balón suelto', 'recepción de pase', 'apoyo a presión'].includes(
            roles.get(p),
          ),
      );
    if (shape.length) {
      let lower = Math.max(...shape.map(([p]) => Math.max(-50, p.home.x * attack - 18) - 30)),
        upper = Math.min(...shape.map(([p]) => Math.min(50, p.home.x * attack + 18))),
        start = clamp(centre - 15, lower, upper);
      for (const [p, t] of shape) {
        let v = clamp(t.x * attack, start, start + 30);
        targets.set(p, bounded(p, { x: v * attack, z: t.z }));
      }
    }
  }
  return {
    targets,
    roles,
    phase: phase || (attacking ? 'ataque' : 'defensa'),
    block: { x: shiftX, z: shiftZ },
  };
}
