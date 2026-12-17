import { selectGoalTarget } from './finishing-ai.js';
import { selectCross } from './crossing.js';
// Tactical AI for the existing browser game. Coordinates: x = pitch length, z = width.
export const Phase = Object.freeze({
  BUILD: 'ataque construido',
  TRANSITION: 'transición rápida',
  WIDE: 'ataque por bandas',
  SET_PIECE: 'balón parado',
  DEFENSE: 'defensa',
});
export const defaultTacticalConfig = Object.freeze({
  passSpeed: 15,
  supportRadius: 10,
  reactionTime: 0.7,
  errorProbability: 0.08,
  pressDuration: 5,
  pressRadius: 15,
  centralGap: 8,
});
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pos = (p) => p.g.position;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const pitch = (p) => ({ x: clamp(p.x, -50, 50), z: clamp(p.z, -31, 31) });
const closest = (a, where) => [...a].sort((u, v) => dist(pos(u), where) - dist(pos(v), where));
export function pointSegmentDistance(p, a, b) {
  let dx = b.x - a.x,
    dz = b.z - a.z,
    l = dx * dx + dz * dz,
    t = l ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l, 0, 1) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}
export function passLaneClearance(a, b, opponents) {
  return opponents.length ? Math.min(...opponents.map((p) => pointSegmentDistance(pos(p), a, b))) : 20;
}
// Current velocities only; estimates where a defender may be when a ground pass reaches their lane.
export function projectedPassLaneClearance(a, b, opponents, speed = 15) {
  let dx = b.x - a.x,
    dz = b.z - a.z,
    length = Math.hypot(dx, dz);
  if (length < 0.01) return 20;
  let closest = 20;
  for (const p of opponents) {
    let q = pos(p),
      v = p.vel || { x: 0, z: 0 },
      along = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / (length * length), 0, 1),
      time = clamp((along * length) / Math.max(1, speed), 0, 2),
      predicted = { x: q.x + clamp(v.x || 0, -9, 9) * time, z: q.z + clamp(v.z || 0, -9, 9) * time };
    closest = Math.min(closest, pointSegmentDistance(predicted, a, b));
  }
  return closest;
}
export function tacticalMetrics(players, team, ball, attack, pressRadius = 15) {
  const allies = [],
    opponents = [],
    field = [],
    near = [];
  let centre = 0,
    spaceLeft = 0,
    spaceRight = 0,
    firstCentral = null,
    secondCentral = null,
    centralCount = 0;
  for (const p of players) {
    if (p.team === team) {
      allies.push(p);
      if (p.i !== 0) field.push(p);
      continue;
    }
    opponents.push(p);
    const q = pos(p);
    if (dist(q, ball) < pressRadius) near.push(p);
    if (Math.abs(q.z) < 12 && Math.abs(q.x - ball.x) < 15) centre++;
    if (p.i === 2 || p.i === 3) {
      if (centralCount === 0) firstCentral = p;
      else if (centralCount === 1) secondCentral = p;
      centralCount++;
    }
    if (p.g.position.z < -17 && Math.abs(p.g.position.x - ball.x) < 18) spaceLeft++;
    if (p.g.position.z > 17 && Math.abs(p.g.position.x - ball.x) < 18) spaceRight++;
  }
  const gap = centralCount === 2 ? dist(pos(firstCentral), pos(secondCentral)) : 0;
  return {
    allies,
    field,
    opponents,
    near,
    centralDensity: Math.min(1, centre / 6),
    centralGap: gap,
    spaceLeft,
    spaceRight,
    progress: ball.x * attack,
  };
}
export class TacticalPlay {
  constructor(name) {
    this.name = name;
  }
  applicable() {
    return false;
  }
  score() {
    return 0;
  }
  positions() {
    return new Map();
  }
  action() {
    return null;
  }
}
class Triangulation extends TacticalPlay {
  constructor() {
    super('Triangulación corta');
  }
  applicable(c) {
    return !!c.owner && c.metrics.field.length > 2;
  }
  score(c) {
    return c.phase === Phase.BUILD ? 40 : 5;
  }
  positions(c) {
    let p = pos(c.owner),
      peers = closest(
        c.metrics.field.filter((q) => q !== c.owner),
        p,
      ).slice(0, 2),
      m = new Map();
    peers.forEach((q, i) =>
      m.set(
        q,
        pitch({
          x: p.x + c.attack * (i === 0 ? c.cfg.supportRadius * 0.65 : 2),
          z: p.z + (i === 0 ? 1 : -1) * c.cfg.supportRadius * 0.7,
        }),
      ),
    );
    return m;
  }
}
class ThirdMan extends TacticalPlay {
  constructor() {
    super('Tercer hombre');
  }
  applicable(c) {
    return c.metrics.centralDensity > 0.6 && !!c.owner;
  }
  score() {
    return 70;
  }
  positions(c) {
    let m = new Map(),
      r = closest(
        c.metrics.field.filter((p) => p !== c.owner && p.i >= 7),
        pos(c.owner),
      )[0];
    if (r)
      m.set(r, pitch({ x: pos(c.owner).x + c.attack * 13, z: pos(c.owner).z + (pos(r).z >= 0 ? 7 : -7) }));
    return m;
  }
}
class SwitchPlay extends TacticalPlay {
  constructor() {
    super('Cambio de orientación');
  }
  applicable(c) {
    return c.metrics.near.length > 5 && !!c.owner;
  }
  score() {
    return 100;
  }
  action(c) {
    let p = pos(c.owner),
      mates = c.legal.filter((q) => pos(q).z * p.z < 0);
    if (!mates.length) return null;
    let q = mates.sort((a, b) => Math.abs(pos(b).z) - Math.abs(pos(a).z))[0];
    return { type: 'pass', receiver: q, lift: 4.4, power: c.cfg.passSpeed * 1.28 };
  }
}
class BuildOut extends TacticalPlay {
  constructor() {
    super('Salida lavolpiana');
  }
  applicable(c) {
    return c.owner && c.owner.i <= 4 && c.metrics.progress < -22;
  }
  score() {
    return 65;
  }
  positions(c) {
    let m = new Map(),
      backs = c.metrics.field.filter((p) => p.i === 2 || p.i === 3),
      pivot = c.metrics.field.find((p) => p.i === 6);
    if (pivot) m.set(pivot, { x: -c.attack * 36, z: 0 });
    for (const p of backs) m.set(p, { x: -c.attack * 35, z: p.i === 2 ? -15 : 15 });
    for (const p of c.metrics.field.filter((p) => p.i === 1 || p.i === 4))
      m.set(p, { x: -c.attack * 20, z: p.i === 1 ? -25 : 25 });
    return m;
  }
}
class InvertedFullback extends TacticalPlay {
  constructor() {
    super('Laterales interiores');
  }
  applicable(c) {
    return !!c.owner && c.metrics.progress > 0 && c.phase === Phase.BUILD;
  }
  score() {
    return 48;
  }
  positions(c) {
    let m = new Map();
    for (const p of c.metrics.field.filter((p) => p.i === 1 || p.i === 4))
      m.set(p, pitch({ x: pos(c.owner).x - c.attack * 7, z: p.i === 1 ? -9 : 9 }));
    return m;
  }
}
class TransitionRun extends TacticalPlay {
  constructor() {
    super('Transición y desmarques en V');
  }
  applicable(c) {
    return c.phase === Phase.TRANSITION && !!c.owner;
  }
  score() {
    return 75;
  }
  positions(c) {
    let m = new Map();
    for (const p of c.metrics.field.filter((p) => p !== c.owner && p.i >= 8)) {
      let q = pos(p),
        b = pos(c.owner),
        d = dist(q, b) || 1;
      let target =
        c.phaseTime < 0.55
          ? { x: q.x + ((b.x - q.x) / d) * 2, z: q.z + ((b.z - q.z) / d) * 2 }
          : { x: b.x + c.attack * 15, z: (q.z >= 0 ? 1 : -1) * Math.max(11, Math.abs(q.z) + 3) };
      m.set(p, pitch(target));
    }
    return m;
  }
}
class ThroughBall extends TacticalPlay {
  constructor() {
    super('Pase filtrado');
  }
  applicable(c) {
    return (
      !!c.owner && c.metrics.centralGap > c.cfg.centralGap && c.metrics.progress > 0 && c.phase !== Phase.WIDE
    );
  }
  score() {
    return 78;
  }
  action(c) {
    let candidates = c.legal.filter((p) => p.i >= 7);
    if (!candidates.length) return null;
    let p = candidates.sort((a, b) => c.attack * (pos(b).x - pos(a).x))[0];
    if (passLaneClearance(pos(c.owner), pos(p), c.metrics.opponents) < 1) return null;
    return { type: 'pass', receiver: p, power: c.cfg.passSpeed * 1.05, lead: 1.1 };
  }
}
class WingAttack extends TacticalPlay {
  constructor() {
    super('Doblaje y ataque por banda');
  }
  applicable(c) {
    return c.phase === Phase.WIDE && !!c.owner;
  }
  score() {
    return 90;
  }
  positions(c) {
    let m = new Map(),
      wing = Math.sign(pos(c.owner).z) || 1,
      lateral = closest(
        c.metrics.field.filter((p) => (p.i === 1 || p.i === 4) && p !== c.owner),
        pos(c.owner),
      )[0];
    if (lateral) {
      let outside = Math.abs(pos(c.owner).z) < 26 ? wing * 29 : wing * 17;
      m.set(lateral, pitch({ x: pos(c.owner).x + c.attack * 10, z: outside }));
    }
    for (const p of c.metrics.field.filter((p) => p !== c.owner && p.i >= 8))
      m.set(p, pitch({ x: c.attack * 39, z: p.i === 9 ? 0 : p.i === 8 ? wing * 7 : -wing * 9 }));
    return m;
  }
  action(c) {
    if (c.metrics.progress <= 27) return null;
    let choice = selectCross({
      carrier: c.owner,
      teammates: c.legal.filter((p) => p.i >= 7),
      opponents: c.metrics.opponents,
      attack: c.attack,
    });
    if (!choice) return null;
    return {
      type: 'pass',
      receiver: choice.receiver,
      lift: choice.lift,
      power: choice.power,
      lead: 0.35,
      cross: choice,
      utility: 24 + Math.min(choice.room, 8) * 0.35 + Math.min(choice.lane, 3) * 0.5,
    };
  }
}
class DefensiveShape extends TacticalPlay {
  constructor() {
    super('Bloque y presión');
  }
  applicable(c) {
    return c.phase === Phase.DEFENSE;
  }
  score() {
    return 100;
  }
  positions(c) {
    let m = new Map(),
      target = c.opponentOwner ? pos(c.opponentOwner) : c.ball,
      ordered = closest(c.metrics.field, target),
      pressers = c.pressRemaining > 0 ? 3 : 1;
    for (let i = 0; i < pressers && i < ordered.length; i++) {
      let p = ordered[i];
      m.set(
        p,
        pitch({
          x: target.x + (i === 0 ? 0 : -c.attack * 2),
          z: target.z + (i === 0 ? 0 : i === 1 ? 2 : -2),
        }),
      );
    }
    for (const p of c.metrics.field) {
      if (m.has(p)) continue;
      let h = p.home,
        z = clamp(h.z * 0.7 + c.ball.z * 0.3, -27, 27),
        x = h.x + clamp(c.ball.x * 0.25, -12, 12) - c.attack * 3;
      if (c.metrics.progress < -30 && p.i <= 7) x = -c.attack * (p.i <= 4 ? 38 : 31);
      m.set(p, pitch({ x, z }));
    }
    return m;
  }
}
// Slow match-context adaptation: possession estimate is observational, not privileged prediction.
export function tacticalProfile({ team, matchScore, elapsed, durationSeconds, stamina, dominance }) {
  const late = elapsed > durationSeconds * 0.72,
    delta = matchScore[team] - matchScore[1 - team];
  const urgency = late && delta < 0,
    protect = late && delta > 0,
    dominated = dominance < 0.38 && elapsed > 20;
  let block = protect || stamina < 0.3 ? 'bajo' : urgency || (dominated && stamina > 0.48) ? 'alto' : 'medio';
  return { block, urgency, protect, dominated, conserve: protect || stamina < 0.38 };
}
export class TacticalFSM {
  constructor(team = 1, config = {}) {
    this.team = team;
    this.config = { ...defaultTacticalConfig, ...config };
    this.phase = Phase.DEFENSE;
    this.phaseTime = 0;
    this.pressRemaining = 0;
    this.transitionRemaining = 0;
    this.previousTeam = null;
    this.currentPlay = null;
    this.plays = [
      new SwitchPlay(),
      new ThirdMan(),
      new BuildOut(),
      new ThroughBall(),
      new TransitionRun(),
      new WingAttack(),
      new InvertedFullback(),
      new Triangulation(),
      new DefensiveShape(),
    ];
    this.context = null;
    this.positions = new Map();
    this.decisionLog = [];
    this.dominance = 0.5;
    this.profile = null;
  }
  reset() {
    this.phase = Phase.DEFENSE;
    this.phaseTime = 0;
    this.pressRemaining = 0;
    this.transitionRemaining = 0;
    this.previousTeam = null;
    this.context = null;
    this.positions = new Map();
    this.currentPlay = null;
    this.decisionLog = [];
    this.dominance = 0.5;
    this.profile = null;
  }
  update({
    players,
    ball,
    owner,
    lastTouch,
    attack,
    restart,
    dt,
    matchScore = [0, 0],
    elapsed = 0,
    durationSeconds = 180,
    scouting = null,
    competitive = false,
  }) {
    const team = owner?.team ?? lastTouch;
    if (this.previousTeam !== null && team !== this.previousTeam) {
      if (team === this.team) {
        this.transitionRemaining = 4;
        this.pressRemaining = 0;
      } else {
        this.pressRemaining = ball.x * attack > 0 ? this.config.pressDuration : 0;
        this.transitionRemaining = 0;
      }
    }
    this.previousTeam = team;
    this.pressRemaining = Math.max(0, this.pressRemaining - dt);
    this.transitionRemaining = Math.max(0, this.transitionRemaining - dt);
    let metrics = tacticalMetrics(players, this.team, ball, attack, this.config.pressRadius);
    if (owner) {
      let alpha = 1 - Math.exp(-dt / 45);
      this.dominance += (Number(owner.team === this.team) - this.dominance) * alpha;
    }
    let stamina =
      metrics.field.reduce((sum, p) => sum + (p.stamina ?? 1), 0) / Math.max(1, metrics.field.length);
    this.profile = tacticalProfile({
      team: this.team,
      matchScore,
      elapsed,
      durationSeconds,
      stamina,
      dominance: this.dominance,
    });
    let phase = restart
      ? Phase.SET_PIECE
      : team !== this.team
        ? Phase.DEFENSE
        : this.transitionRemaining > 0
          ? Phase.TRANSITION
          : Math.abs(ball.z) > 19 && metrics.progress > 10
            ? Phase.WIDE
            : Phase.BUILD;
    if (phase !== this.phase) {
      this.phase = phase;
      this.phaseTime = 0;
    } else this.phaseTime += dt;
    let opponentOwner = owner && owner.team !== this.team ? owner : null;
    let c = {
      players,
      ball,
      owner: owner?.team === this.team ? owner : null,
      opponentOwner,
      attack,
      metrics,
      phase,
      phaseTime: this.phaseTime,
      pressRemaining: this.pressRemaining,
      cfg: this.config,
      matchScore,
      elapsed,
      durationSeconds,
      profile: this.profile,
      scouting,
      competitive,
      legal: [],
    };
    // Offside is checked again by the game's rules; proactively avoid obvious offside targets.
    if (c.owner) {
      let line = metrics.opponents.map((p) => pos(p).x * attack).sort((a, b) => b - a)[1] ?? 52.5;
      c.legal = metrics.field.filter(
        (p) =>
          p !== owner &&
          (pos(p).x * attack <= 0 || pos(p).x * attack <= Math.max(line, ball.x * attack) + 0.05),
      );
    }
    this.context = c;
    if (phase === Phase.SET_PIECE) {
      this.currentPlay = null;
      this.positions = new Map();
      return;
    }
    let choices = this.plays.filter((p) => p.applicable(c)).sort((a, b) => b.score(c) - a.score(c));
    this.currentPlay = choices[0] || null;
    this.positions = this.currentPlay?.positions(c) || new Map();
  }
  targetFor(player) {
    return this.positions.get(player) || null;
  }
  decide(record = true) {
    let c = this.context;
    if (!c || !c.owner || c.phase === Phase.SET_PIECE) return null;
    let from = pos(c.owner),
      keeper = c.metrics.opponents.find((p) => p.i === 0),
      goal = selectGoalTarget(from, c.attack, c.metrics.opponents).target,
      distance = dist(from, goal),
      space = c.metrics.opponents.length
        ? Math.min(...c.metrics.opponents.map((p) => dist(pos(p), from)))
        : 20,
      clear = passLaneClearance(from, goal, c.metrics.opponents),
      stamina = c.owner.stamina ?? 1;
    let urgent = c.profile.urgency,
      traits = c.owner.personality || { risk: 0.5, passing: 0.5, finishing: 0.5, creativity: 0.5 },
      options = [];
    options.push({
      type: 'dribble',
      utility:
        10 +
        Math.min(space, 12) * 1.03 +
        stamina * 3 +
        (c.competitive && space > 5 ? 6 : 0) +
        (urgent ? 1 : 0) -
        (c.profile.conserve ? 2 : 0) +
        (traits.creativity - 0.5) * 2 +
        (traits.risk - 0.5) * 2 -
        (distance < (c.competitive ? 33 : 25) && Math.abs(from.z) < 20 && clear > 1.1 ? 5 : 0),
    });
    if (distance < (c.competitive ? 33 : 25) && Math.abs(from.z) < 20 && clear > 1.1) {
      let advanced = keeper && Math.abs(pos(keeper).x - c.attack * 52) > 5;
      let chip = advanced && distance > 9 && distance < 22 && space > 3;
      options.push({
        type: 'shot',
        target: goal,
        power: chip ? 15 : distance < 13 ? 18 : c.competitive ? (distance < 20 ? 23 : 26) : 22,
        lift: chip ? 6.4 : distance < 13 ? 1 : 1.4,
        utility:
          36 +
          (c.competitive ? 9 : 0) -
          distance * (c.competitive ? 0.62 : 0.75) +
          Math.min(clear, 5) * 0.6 +
          (urgent ? 3 : 0) -
          (c.profile.conserve ? 2 : 0) +
          (traits.finishing - 0.5) * 3 +
          (traits.risk - 0.5) * 2,
        shotStyle: chip ? 'vaselina' : distance < 13 ? 'colocado' : 'potente',
      });
    }
    let candidates = c.legal
      .map((p) => {
        let q = pos(p),
          d = dist(q, from),
          lane = passLaneClearance(from, q, c.metrics.opponents),
          room = c.metrics.opponents.length
            ? Math.min(...c.metrics.opponents.map((o) => dist(pos(o), q)))
            : 20,
          forward = (q.x - from.x) * c.attack,
          predictedLane = projectedPassLaneClearance(from, q, c.metrics.opponents, c.cfg.passSpeed),
          interceptionRisk = Math.max(0, 2.2 - Math.min(lane, predictedLane));
        return {
          p,
          score:
            forward * (c.competitive ? 0.65 : 0.38) +
            Math.min(room, 12) * 0.7 +
            Math.min(lane, 5) * 0.8 -
            d * 0.12 +
            (c.competitive && d <= 18 ? 2.4 : 0) -
            Math.max(0, -forward) * (c.competitive && space > 4 ? 0.45 : 0.12) -
            interceptionRisk * 2.5,
          d,
          lane,
          predictedLane,
        };
      })
      .filter((x) => x.d > 3 && x.d < 38 && x.lane > 0.55)
      .sort((a, b) => b.score - a.score);
    if (candidates.length) {
      let q = candidates[0];
      options.push({
        type: 'pass',
        receiver: q.p,
        power: c.cfg.passSpeed,
        lead: 0.7,
        lift: 0,
        utility:
          10 +
          q.score +
          (space < 5 ? (c.competitive ? 5 : 3) : 0) +
          (c.profile.conserve ? 3 : 0) +
          (traits.passing - 0.5) * 3 -
          (traits.risk - 0.5),
      });
    }
    let special = this.currentPlay?.action(c);
    if (special && special.receiver) {
      let lane = passLaneClearance(from, pos(special.receiver), c.metrics.opponents);
      if (lane > 0.55 || special.cross?.style === 'bombeado')
        options.push({
          ...special,
          strategy: this.currentPlay?.name,
          utility:
            (special.utility ?? 15 + Math.min(lane, 5) + (urgent ? 1 : 0)) -
            Math.max(
              0,
              2.2 -
                Math.min(
                  lane,
                  projectedPassLaneClearance(
                    from,
                    pos(special.receiver),
                    c.metrics.opponents,
                    special.power || c.cfg.passSpeed,
                  ),
                ),
            ) *
              2.5 +
            (c.scouting?.playBias?.[this.currentPlay?.name] || 0) +
            (traits.creativity - 0.5) * 2,
        });
    }
    options.sort((a, b) => b.utility - a.utility);
    let selected = options[0];
    if (
      record &&
      options.length > 1 &&
      options[0].utility - options[1].utility < 2.2 &&
      Math.random() < 0.03 + (1 - (c.owner.quality ?? 0.75)) * 0.18
    )
      selected = options[1];
    if (record) {
      this.decisionLog.push({
        phase: c.phase,
        play: this.currentPlay?.name || 'Sin jugada',
        player: c.owner.name || String(c.owner.i),
        choice: selected.type,
        options: options.map((o) => ({ type: o.type, score: Math.round(o.utility * 10) / 10 })),
        pressure: Math.round(space * 10) / 10,
        stamina: Math.round(stamina * 100),
      });
      if (this.decisionLog.length > 48) this.decisionLog.shift();
    }
    return selected;
  }
}
// Estimate a lead pass without pretending that the current engine has exact interception or spin physics.
export function passTarget(receiver, origin, power, lead = 0.7) {
  let p = pos(receiver),
    v = receiver.vel || { x: 0, z: 0 },
    time = clamp(dist(p, origin) / Math.max(1, power), 0, 2);
  return pitch({ x: p.x + v.x * time * lead, z: p.z + v.z * time * lead });
}
