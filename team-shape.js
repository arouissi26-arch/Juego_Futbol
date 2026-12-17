import { anticipateCarrier } from './defensive-ai.js';
// Team-wide spatial planner. Coordinates use the pitch's x/z plane, in metres.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const point = (p) => p.g.position;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const limit = (p) => ({ x: clamp(p.x, -50, 50), z: clamp(p.z, -30.5, 30.5) });
const byDistance = (players, target) =>
  [...players].sort((a, b) => distance(point(a), target) - distance(point(b), target));
function laneClearance(a, b, opponents) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    l2 = dx * dx + dz * dz;
  return opponents.length
    ? Math.min(
        ...opponents.map((p) => {
          let q = point(p),
            t = l2 ? clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / l2, 0, 1) : 0;
          return Math.hypot(q.x - a.x - t * dx, q.z - a.z - t * dz);
        }),
      )
    : 15;
}
function safePosition(p, attack, ball, opponents) {
  const line = opponents.map((q) => point(q).x * attack).sort((a, b) => b - a)[1];
  if (Number.isFinite(line)) {
    let max = Math.max(line, ball.x * attack) - 1.3;
    if (p.x * attack > 0 && p.x * attack > max) p.x = attack * Math.max(0, max);
  }
  return limit(p);
}
function chooseSupport(origin, player, side, attack, opponents, ball, spacing) {
  let options = [
    { x: origin.x + attack * spacing * 0.5, z: origin.z + side * spacing * 0.75 },
    { x: origin.x - attack * spacing * 0.45, z: origin.z + side * spacing * 0.65 },
    { x: origin.x + attack * spacing * 0.9, z: origin.z + side * spacing * 0.35 },
  ];
  let ranked = options
    .map((pos) => {
      pos = safePosition(pos, attack, ball, opponents);
      let room = opponents.length ? Math.min(...opponents.map((q) => distance(point(q), pos))) : 15;
      let lane = laneClearance(origin, pos, opponents);
      return {
        pos,
        score: Math.min(room, 12) + Math.min(lane, 5) * 1.2 - distance(point(player), pos) * 0.16,
      };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0].pos;
}
// Pick among several plausible runs; small match-specific perturbations break ties without random teleports.
export function findRunTarget({ base, player, origin, attack, opponents, ball, time, seed = 0 }) {
  let epoch = Math.floor(time / 4.5),
    i = player.i || 0,
    variants = [
      [0, 0],
      [2, 4],
      [2, -4],
      [-3, 5],
      [-3, -5],
    ];
  let ranked = variants
    .map(([dx, dz], j) => {
      let q = safePosition({ x: base.x + attack * dx, z: base.z + dz }, attack, ball, opponents),
        room = opponents.length ? Math.min(...opponents.map((o) => distance(point(o), q))) : 15,
        lane = laneClearance(origin, q, opponents),
        noise = Math.sin((seed + 1) * 0.013 + i * 2.37 + epoch * 3.41 + j * 7.17) * 0.6;
      return {
        q,
        score:
          Math.min(room, 12) * 0.6 + Math.min(lane, 4) * 0.45 - distance(point(player), q) * 0.12 + noise,
      };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0].q;
}
/** Produces actual movement objectives, not possession or forced outcomes. */
export function planTeamShape({
  players,
  team,
  ball,
  owner,
  lastTouch,
  attack,
  controlled = null,
  pressRemaining = 0,
  time = 0,
  supportRadius = 10,
  profile = { block: 'medio' },
  ballVelocity = { x: 0, z: 0 },
  seed = 0,
  scouting = null,
}) {
  const teammates = players.filter((p) => p.team === team && p.i !== 0),
    opponents = players.filter((p) => p.team !== team),
    auto = teammates.filter((p) => p !== controlled),
    targets = new Map(),
    roles = new Map();
  if (!auto.length) return { targets, roles };
  const possession = owner ? owner.team === team : lastTouch === team;
  for (const p of auto) {
    let h = p.home,
      depth = clamp(ball.x * 0.25, -12, 12),
      side = clamp(ball.z * 0.15, -4, 4),
      jitter = Math.sin(time * 0.65 + p.i * 1.7) * 0.75;
    let target = {
      x: h.x + depth + (possession ? attack * (p.i >= 8 ? 7 : p.i >= 5 ? 3 : 0) : -attack * 2),
      z: h.z + side + jitter,
    };
    if (possession && p.i >= 8) target.z = clamp(h.z * 1.1 + side + (scouting?.openSide || 0) * 2.5, -27, 27);
    if (!possession) {
      target.x += attack * (profile.block === 'alto' ? 8 : profile.block === 'bajo' ? -7 : 0);
      target.z = h.z * 0.74 + ball.z * 0.26 + jitter + (scouting?.focus || 0) * 2.5;
      if (ball.x * attack < -28 && p.i <= 7) target.x = -attack * (p.i <= 4 ? 37 : 30);
    }
    targets.set(p, possession ? safePosition(target, attack, ball, opponents) : limit(target));
    roles.set(p, possession ? (p.i >= 8 ? 'profundidad' : p.i <= 4 ? 'cobertura' : 'apoyo') : 'bloque');
  }
  if (!owner) {
    let chaser = byDistance(auto, ball)[0];
    if (chaser) {
      targets.set(chaser, anticipateCarrier(ball, ballVelocity, chaser.quality));
      roles.set(chaser, 'balón suelto');
    }
    return { targets, roles };
  }
  if (owner && owner.team === team) {
    const origin = point(owner),
      eligible = auto.filter((p) => p !== owner);
    let wideAttack = origin.x * attack > 25 && Math.abs(origin.z) > 16;
    let supportPool =
      wideAttack && eligible.filter((p) => p.i < 8).length >= 2 ? eligible.filter((p) => p.i < 8) : eligible;
    let supports = byDistance(supportPool, origin).slice(0, 2);
    for (let i = 0; i < supports.length; i++) {
      let p = supports[i],
        side = i === 0 ? (point(p).z >= origin.z ? 1 : -1) : point(supports[0]).z >= origin.z ? -1 : 1;
      targets.set(p, chooseSupport(origin, p, side, attack, opponents, ball, clamp(supportRadius, 6, 16)));
      roles.set(p, i === 0 ? 'apoyo cercano' : 'apoyo de seguridad');
    }
    let forwards = byDistance(
      eligible.filter((p) => p.i >= 8 && !supports.includes(p)),
      origin,
    ).slice(0, 3);
    let wide = origin.x * attack > 25 && Math.abs(origin.z) > 16;
    for (let i = 0; i < forwards.length; i++) {
      let p = forwards[i],
        sign = point(p).z >= 0 ? 1 : -1,
        run = wide
          ? {
              x: attack * (i === 2 ? 34 : 42),
              z: i === 0 ? Math.sign(origin.z) * 6 : i === 1 ? -Math.sign(origin.z) * 7 : 0,
            }
          : {
              x: origin.x + attack * (12 + i * 3),
              z: clamp(origin.z * 0.28 + sign * (12 + i * 5) + (scouting?.openSide || 0) * 3, -27, 27),
            };
      targets.set(
        p,
        wide
          ? safePosition(run, attack, ball, opponents)
          : findRunTarget({ base: run, player: p, origin, attack, opponents, ball, time, seed }),
      );
      roles.set(p, wide ? ['primer palo', 'segundo palo', 'rechace'][i] : 'ruptura diagonal');
    }
  } else {
    let carrier = owner && owner.team !== team ? point(owner) : ball,
      ranked = [...auto].sort(
        (a, b) =>
          distance(point(a), carrier) +
          (1 - (a.stamina ?? 1)) * 4 +
          (scouting?.beaten?.get(a) || 0) * 1.3 -
          (a.personality?.defending ?? 0.5) -
          (distance(point(b), carrier) +
            (1 - (b.stamina ?? 1)) * 4 +
            (scouting?.beaten?.get(b) || 0) * 1.3 -
            (b.personality?.defending ?? 0.5)),
      ),
      pressers =
        owner && pressRemaining > 0
          ? Math.min(3, ranked.length)
          : Math.min(profile.block === 'alto' ? 2 : 1, ranked.length);
    for (let i = 0; i < pressers; i++) {
      let p = ranked[i],
        predicted = owner
          ? anticipateCarrier(carrier, owner.vel, p.quality)
          : anticipateCarrier(ball, ballVelocity, p.quality);
      targets.set(
        p,
        limit({
          x: predicted.x - attack * (i === 0 ? 0 : 2),
          z: predicted.z + (i === 0 ? 0 : i === 1 ? 2 : -2),
        }),
      );
      roles.set(p, i === 0 ? (owner ? 'presión al balón' : 'balón suelto') : 'apoyo a presión');
    }
    // One teammate fills the space vacated by a defender who steps out.
    let lead = ranked[0],
      free = auto.filter((p) => !ranked.slice(0, pressers).includes(p)),
      cover =
        lead && lead.i <= 4
          ? byDistance(
              free.filter((p) => p.i <= 7),
              lead.home,
            )[0]
          : null;
    if (cover) {
      targets.set(
        cover,
        limit({
          x: lead.home.x * 0.7 + carrier.x * 0.3 - attack * 2,
          z: lead.home.z * 0.7 + carrier.z * 0.3,
        }),
      );
      roles.set(cover, 'cobertura al defensor');
    }

    // One player covers the passing lane; other players keep their defensive shape.
    if (owner && owner.team !== team && ranked.length > pressers) {
      let candidates = free.filter((p) => p !== cover),
        screen = candidates[0],
        threat =
          (scouting?.dominant &&
          scouting.dominant !== owner &&
          distance(point(scouting.dominant), carrier) < 28
            ? scouting.dominant
            : null) ||
          opponents
            .filter((p) => p !== owner && p.i !== 0 && distance(point(p), carrier) < 32)
            .sort(
              (a, b) =>
                distance(point(a), { x: -attack * 52, z: 0 }) +
                0.2 * distance(point(a), carrier) -
                (distance(point(b), { x: -attack * 52, z: 0 }) + 0.2 * distance(point(b), carrier)),
            )[0];
      if (threat && screen) {
        let q = anticipateCarrier(point(threat), threat.vel, screen.quality);
        targets.set(screen, limit({ x: carrier.x * 0.45 + q.x * 0.55, z: carrier.z * 0.45 + q.z * 0.55 }));
        roles.set(screen, 'cierre de pase');
      }
      if (carrier.x * attack < -24) {
        let blocker = candidates.find((p) => p !== screen && p.i <= 7);
        if (blocker) {
          let ownGoal = { x: -attack * 50, z: 0 };
          targets.set(blocker, limit({ x: carrier.x * 0.55 + ownGoal.x * 0.45, z: carrier.z * 0.55 }));
          roles.set(blocker, Math.abs(carrier.z) > 15 ? 'bloqueo de centro' : 'bloqueo de disparo');
        }
      }
    }
  }
  return { targets, roles };
}
/** Candidate dribbles favour forward progress, room and accessible paths. */
export function openDribbleTarget(carrier, opponents, attack) {
  let p = point(carrier),
    candidates = [];
  for (const angle of [-0.9, -0.45, 0, 0.45, 0.9]) {
    let q = limit({ x: p.x + attack * Math.cos(angle) * 9, z: p.z + Math.sin(angle) * 9 }),
      room = opponents.length ? Math.min(...opponents.map((o) => distance(point(o), q))) : 15,
      clear = laneClearance(p, q, opponents),
      advance = (q.x - p.x) * attack;
    let risk = carrier.personality?.risk ?? 0.5;
    let score =
      advance * (0.55 + risk * 0.3) +
      Math.min(room, 10) * (0.8 - risk * 0.4) +
      Math.min(clear, 4) * 1.1 -
      Math.abs(angle) * (0.55 - (carrier.personality?.creativity ?? 0.5) * 0.3) -
      Math.max(0, Math.abs(q.z) - 23) * 0.55;
    candidates.push({ q, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].q;
}
