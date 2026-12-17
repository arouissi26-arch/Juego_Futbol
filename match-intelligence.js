import { paceFactor } from './movement-model.js';
// Personalities are fictional profiles, not hidden knowledge or guarantees of success.
const styles = [
  'portero',
  'defensivo',
  'conservador',
  'agresivo',
  'veloz',
  'pasador',
  'técnico',
  'creativo',
  'arriesgado',
  'rematador',
  'técnico',
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function personalityProfile(i, team) {
  let style = styles[i] || 'equilibrado',
    v = {
      style,
      aggression: 0.5,
      creativity: 0.5,
      risk: 0.5,
      defending: 0.5,
      passing: 0.5,
      finishing: 0.5,
      pace: paceFactor(i, team),
    };
  if (style === 'agresivo') {
    v.aggression = 0.85;
    v.defending = 0.65;
  }
  if (style === 'defensivo') {
    v.defending = 0.85;
    v.risk = 0.32;
  }
  if (style === 'conservador') {
    v.risk = 0.22;
    v.passing = 0.68;
  }
  if (style === 'veloz') {
    v.risk = 0.62;
  }
  if (style === 'pasador') {
    v.passing = 0.88;
    v.risk = 0.35;
  }
  if (style === 'técnico') {
    v.creativity = 0.75;
    v.passing = 0.65;
  }
  if (style === 'creativo') {
    v.creativity = 0.9;
    v.risk = 0.68;
  }
  if (style === 'arriesgado') {
    v.risk = 0.88;
    v.creativity = 0.65;
  }
  if (style === 'rematador') {
    v.finishing = 0.9;
    v.risk = 0.7;
  }
  return v;
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export class MatchObserver {
  constructor() {
    this.reset();
  }
  reset() {
    this.records = new Map();
    this.zones = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    this.plays = [new Map(), new Map()];
    this.pending = null;
    this.contacts = new Map();
    this.sampleTimer = 0;
  }
  record(p) {
    if (!this.records.has(p))
      this.records.set(p, { time: 0, passes: 0, completed: 0, shots: 0, recoveries: 0, beaten: 0 });
    return this.records.get(p);
  }
  pass(p, play, now) {
    this.record(p).passes++;
    let map = this.plays[p.team],
      name = play || 'pase general',
      r = map.get(name) || { attempts: 0, completed: 0 };
    r.attempts++;
    map.set(name, r);
    this.pending = { from: p, team: p.team, play: name, expires: now + 5 };
  }
  shot(p) {
    this.record(p).shots++;
    this.pending = null;
  }
  recovery(p) {
    this.record(p).recoveries++;
  }
  update({ players, owner, dt, now, attack, restart }) {
    const decay = Math.exp(-dt / 60);
    for (const team of this.zones) for (let i = 0; i < 3; i++) team[i] *= decay;
    if (restart) {
      this.pending = null;
      this.contacts.clear();
      return;
    }
    if (owner) {
      this.record(owner).time += dt;
      let z = owner.g.position.z,
        zone = z < -11 ? 0 : z > 11 ? 2 : 1;
      this.zones[owner.team][zone] += dt;
      if (this.pending && owner !== this.pending.from) {
        if (owner.team === this.pending.team) {
          this.record(this.pending.from).completed++;
          this.plays[this.pending.team].get(this.pending.play).completed++;
        }
        this.pending = null;
      }
    }
    if (this.pending && now > this.pending.expires) this.pending = null;
    this.sampleTimer -= dt;
    if (this.sampleTimer > 0) return;
    this.sampleTimer = 0.4;
    if (!owner || owner.i === 0) {
      this.contacts.clear();
      return;
    }
    let carrier = owner.g.position,
      dir = attack(owner.team);
    for (const d of players) {
      if (d.team === owner.team || d.i === 0) continue;
      let prev = this.contacts.get(d),
        distanceTo = distance(d.g.position, carrier);
      if (
        prev &&
        prev.carrier === owner &&
        now < prev.expires &&
        distanceTo > 2.5 &&
        (carrier.x - d.g.position.x) * dir > 1.8
      ) {
        this.record(d).beaten++;
        this.contacts.delete(d);
        d._observeCooldown = now + 4;
        continue;
      }
      if (distanceTo < 3 && (!prev || prev.carrier !== owner) && now > (d._observeCooldown || 0))
        this.contacts.set(d, { carrier: owner, expires: now + 3 });
      else if (prev && (now > prev.expires || prev.carrier !== owner)) this.contacts.delete(d);
    }
  }
  read(team, players, ball) {
    let own = players.filter((p) => p.team === team && p.i !== 0),
      enemy = players.filter((p) => p.team !== team && p.i !== 0),
      z = this.zones[1 - team],
      total = z.reduce((a, b) => a + b, 0),
      focus = total > 4 && Math.max(z[0], z[2]) > total * 0.52 ? (z[0] > z[2] ? -1 : 1) : 0;
    let ranking = (list) =>
      list
        .map((p) => ({ p, r: this.record(p) }))
        .sort(
          (a, b) =>
            b.r.time * 0.12 +
            b.r.completed * 1.5 +
            b.r.shots * 2 +
            b.r.recoveries -
            (a.r.time * 0.12 + a.r.completed * 1.5 + a.r.shots * 2 + a.r.recoveries),
        );
    let e = ranking(enemy)[0],
      lead = e && (e.r.time >= 3 || e.r.completed >= 2 || e.r.shots >= 1) ? e.p : null;
    let left = enemy.filter((p) => p.g.position.z < -8 && Math.abs(p.g.position.x - ball.x) < 25).length,
      right = enemy.filter((p) => p.g.position.z > 8 && Math.abs(p.g.position.x - ball.x) < 25).length,
      openSide = left + 1 < right ? -1 : right + 1 < left ? 1 : 0;
    let weak = new Map(own.map((p) => [p, this.record(p).beaten]));
    let scores = {};
    for (const [name, r] of this.plays[team])
      if (r.attempts >= 3) scores[name] = clamp((r.completed / r.attempts - 0.5) * 4, -2, 2);
    return {
      focus,
      dominant: lead,
      openSide,
      beaten: weak,
      playBias: scores,
      tired: own.filter((p) => (p.stamina ?? 1) < 0.38).map((p) => p.name || String(p.i)),
      ranking: ranking(own)
        .filter(({ r }) => r.time > 0 || r.completed > 0 || r.shots > 0 || r.recoveries > 0)
        .slice(0, 3)
        .map(({ p, r }) => ({
          name: p.name || String(p.i),
          time: r.time,
          completed: r.completed,
          shots: r.shots,
          recoveries: r.recoveries,
          beaten: r.beaten,
        })),
    };
  }
}
