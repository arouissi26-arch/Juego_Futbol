// Partido en el navegador: une la simulación determinista con el render (personajes animados, balón,
// escenario, cámaras), la entrada local, el HUD, el audio, las repeticiones y el modo foto.
import * as THREE from 'three';
import { createMatch, step, attackDir, DT } from '../sim/match.js';
import { predictBall } from '../sim/physics.js';
import { ACTIONS, KICKS } from '../sim/actions.js';
import { createFixedLoop } from '../core/loop.js';
import { loadCharacterAsset, createCharacter } from '../actors/character.js';
import { getClipLibrary } from '../actors/clips.js';
import { PlayerAnimator, footWorld, handsWorld } from '../actors/animator.js';
import { createTeamAtlas, paintTeamAtlas, drawCrest } from '../actors/team-atlas.js';
import { rosterFor } from '../ui/teams.js';
import { createVenue } from '../fx/venue.js';
import { createBallView } from '../ball/ball-view.js';
import { CameraRig } from '../fx/cameras.js';
import { createPost, QUALITY } from '../fx/post.js';
import { Particles } from '../fx/particles.js';
import { QUICK_CHAT } from '../net/protocol.js';

export const HUMAN_COLORS = [
  '#ffd23f',
  '#3fd1ff',
  '#ff5fa2',
  '#7dff6b',
  '#ff9f3f',
  '#c58bff',
  '#ffffff',
  '#ff4b4b',
  '#4bffd2',
  '#b0b0ff',
];
const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const hexDist = (a, b) => {
  const c1 = new THREE.Color(a),
    c2 = new THREE.Color(b);
  return Math.abs(c1.r - c2.r) + Math.abs(c1.g - c2.g) + Math.abs(c1.b - c2.b);
};
// Segunda equipación: se invierten colores si las camisetas chocan.
export function awayKit(team) {
  const c = team.colors;
  return { ...team, colors: { ...c, shirt: c.shirt2, shirt2: c.shirt, shorts: c.shirt, socks: c.shirt2 } };
}

export class Game {
  // config: { mode, options, seed, teams: [a, b], humans: [{ device, team, name }], difficulty, quality, time,
  //           ballDesign, camera, remote (online: el estado llega de fuera) }
  constructor({ renderer, container, config, input, audio, hooks = {} }) {
    this.r = renderer;
    this.container = container;
    this.cfg = config;
    this.input = input;
    this.audio = audio;
    this.hooks = hooks;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 2000);
    this.views = [];
    this.disposed = false;
    this.paused = false;
    this.state = 'loading';
    this.replay = { buf: [], playing: null };
    this.ballOffset = new THREE.Vector3();
    this.stats = { frames: 0, ms: 0 };
  }

  async init(onProgress = () => {}) {
    const cfg = this.cfg;
    const q = QUALITY[cfg.quality] || QUALITY.balanced;
    this.q = q;
    onProgress(0.05, 'Cargando futbolistas…');
    await loadCharacterAsset('/assets/footballer.glb', (p) =>
      onProgress(0.05 + p * 0.45, 'Cargando futbolistas…'),
    );
    onProgress(0.55, 'Generando animaciones…');
    await new Promise((r) => setTimeout(r, 0));
    this.lib = getClipLibrary();
    // equipos: si las camisetas chocan, el visitante usa la segunda equipación
    let [ta, tb] = cfg.teams;
    if (hexDist(ta.colors.shirt, tb.colors.shirt) < 0.55) tb = awayKit(tb);
    this.teams = [ta, tb];
    const rosters = this.teams.map((t) => rosterFor(t));
    this.rosters = rosters;
    onProgress(0.62, 'Pintando equipaciones…');
    this.atlases = await Promise.all(
      this.teams.map((t, i) =>
        paintTeamAtlas(
          createTeamAtlas(),
          t,
          rosters[i].map((p) => p.short),
        ),
      ),
    );
    // simulación
    const humans = cfg.humans.map((h, k) => ({ slot: k, team: h.team, color: k }));
    this.net = cfg.net || null;
    this.sim =
      (this.net && this.net.sim) ||
      createMatch({
        mode: cfg.mode,
        options: cfg.options,
        seed: cfg.seed ?? Date.now() % 100000,
        rosters,
        humans,
        difficulty: cfg.difficulty || ['normal', 'normal'],
      });
    const md = this.sim.mode;
    onProgress(0.7, 'Montando el escenario…');
    this.venue = createVenue(this.scene, md, {
      quality: cfg.quality,
      time: cfg.time,
      colors: this.teams.map((t) => t.colors.shirt),
    });
    this.particles = new Particles(this.scene);
    // jugadores
    onProgress(0.78, 'Vistiendo a los jugadores…');
    const kitMode = cfg.mode === 'sala' ? 'sala' : 'field';
    for (const p of this.sim.players) {
      const team = this.teams[p.team];
      const player = { ...rosters[p.team][p.slot], row: p.slot, captain: p.slot === (md.keepers ? 1 : 0) };
      const ch = createCharacter({
        team,
        player,
        atlas: this.atlases[p.team],
        kit: p.role === 'gk' ? 'gk' : 'home',
        quality: q.character,
        mode: kitMode,
      });
      ch.root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = q.shadows;
          o.frustumCulled = false;
        }
      });
      this.scene.add(ch.root);
      const anim = new PlayerAnimator(ch, this.lib);
      const idx = p.i;
      const view = { ch, anim, lod: 0, name: player.short, num: player.number };
      // el jugador se busca siempre en el estado actual (online se sustituye el estado entero)
      Object.defineProperty(view, 'p', { get: () => this.sim.players[idx] });
      this.views.push(view);
    }
    // árbitros (solo visuales)
    this.refs = [];
    if (md.cards) {
      const mk = (role) => {
        const ch = createCharacter({
          team: null,
          player: { skin: 3, hair: 0, hairColor: 5, build: 1, number: 0 },
          kit: 'ref',
          quality: q.character,
          mode: kitMode,
        });
        ch.root.traverse((o) => o.isMesh && ((o.castShadow = q.shadows), (o.frustumCulled = false)));
        this.scene.add(ch.root);
        const v = {
          role,
          ch,
          anim: new PlayerAnimator(ch, this.lib),
          x: 0,
          z: 0,
          vx: 0,
          vz: 0,
          yaw: 0,
          phase: 0,
          act: null,
        };
        this.refs.push(v);
        return v;
      };
      mk('main');
      if (md.length > 60) {
        mk('lineA');
        mk('lineB');
      }
    }
    // balón
    const design = cfg.ballDesign || (cfg.mode === 'sala' ? 'sala' : 'moderno');
    this.ball = createBallView(this.scene, {
      radius: md.ball.radius,
      design,
      quality: cfg.quality === 'low' ? 'low' : 'high',
    });
    this.ball.opts.outline = !!cfg.ballOutline;
    // indicadores de jugadores humanos
    this.rings = this.sim.humans.map((h, k) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.56, 32),
        new THREE.MeshBasicMaterial({
          color: HUMAN_COLORS[k % HUMAN_COLORS.length],
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 4;
      this.scene.add(m);
      return m;
    });
    this.rig = new CameraRig(this.camera, md);
    if (cfg.camera) this.rig.setView(cfg.camera);
    this.post = createPost(this.r, this.scene, this.camera, cfg.quality);
    this.buildHUD();
    this.resize();
    this._onResize = () => this.resize();
    addEventListener('resize', this._onResize);
    this._onKey = (e) => this.onKey(e);
    addEventListener('keydown', this._onKey);
    this.prev = this.snapshot();
    this.loop = createFixedLoop({
      step: () => this.tick(),
      render: (alpha, dt) => this.render(alpha, dt),
    });
    onProgress(1, 'Listo');
    this.state = md.length > 60 && cfg.intro !== false && !this.net ? 'intro' : 'play';
    if (this.net) this.cfg.replays = false; // online el partido no se detiene para repeticiones
    if (this.net) this.buildNetHUD();
    this.introT = 0;
    return this;
  }

  start() {
    this.audio?.music(false);
    this.audio?.setCrowd(0.25, this.crowdSize());
    this.loop.start();
  }
  crowdSize() {
    const v = this.sim.mode.venue;
    return v === 'stadium' ? 1 : v === 'pavilion' ? 0.5 : 0.15;
  }

  snapshot() {
    const s = this.sim;
    return {
      p: s.players.map((p) => ({ x: p.x, z: p.z, yaw: p.yaw, phase: p.phase, t: p.act?.t ?? 0 })),
      b: { x: s.ball.x, y: s.ball.y, z: s.ball.z },
    };
  }

  // Un tick de simulación (60 Hz): leer entrada, avanzar, procesar eventos.
  tick() {
    if (this.paused || this.state === 'intro' || this.replay.playing || this.state === 'end') return;
    this.prev = this.snapshot();
    const basis = this.rig.inputBasis();
    const cmds = this.cfg.humans.map((h) => (h.device ? this.input.read(h.device, basis) : null));
    if (this.net) {
      // online: solo hay un humano local; los demás llegan del servidor
      const mine = cmds[this.net.you] || this.input.read(this.cfg.localDevice || 'kb1', basis);
      this.net.step(mine);
      this.sim = this.net.sim;
    } else step(this.sim, cmds);
    this.handleEvents(this.sim.events);
    this.recordReplay();
    if (this.sim.phase === 'end' && this.state !== 'end') {
      this.state = 'end';
      setTimeout(() => this.hooks.onEnd?.(this.result()), 2200);
    }
  }

  result() {
    const s = this.sim;
    return {
      score: s.score.slice(),
      stats: s.stats,
      teams: this.teams,
      mode: s.mode,
      players: s.players.map((p, i) => ({ team: p.team, name: this.views[i].name })),
    };
  }

  handleEvents(evs) {
    const a = this.audio;
    for (const e of evs) {
      switch (e.t) {
        case 'kick':
          a?.kick(e.power, e.part);
          this.vibrateFor(e.p, 0.35 + Math.min(0.5, e.power / 50), 90);
          // al soltar: guardar el desfase visual para que el balón salga del pie
          break;
        case 'bounce':
          this.ball.bounce(e.v);
          a?.bounce(e.v);
          if (e.v > 3) this.dust(e.x, e.z, e.v);
          break;
        case 'post':
        case 'bar': {
          a?.post(e.v);
          const g = this.venue.goals[e.x > 0 ? 1 : 0];
          g.hitPost(e.v);
          this.rig.addShake(0.25);
          this.particles.emit(e.x, e.y, e.z, {
            count: 14,
            speed: 3,
            up: 2,
            color: [1, 1, 0.85],
            life: 0.35,
            size: 0.04,
            gravity: 3,
          });
          this.banner(e.t === 'post' ? '¡AL POSTE!' : '¡AL LARGUERO!', 1.2);
          break;
        }
        case 'net': {
          a?.net(e.v);
          this.venue.goals[e.x > 0 ? 1 : 0].hit(e.y, e.z, e.v);
          break;
        }
        case 'goal':
          this.onGoal(e);
          break;
        case 'whistle':
          a?.whistle(e.kind === 'end' ? 'end' : e.kind === 'half' ? 'half' : 'short');
          if (e.kind === 'half') this.banner('DESCANSO', 2.2);
          if (e.kind === 'golden') this.banner('GOL DE ORO', 2.2);
          this.refGesture('whistle');
          break;
        case 'foul':
          this.banner('FALTA', 1.2);
          this.refGesture('point');
          this.vibrateFor(e.v, 0.8, 200);
          break;
        case 'card':
          this.banner(
            e.color === 'red' ? 'TARJETA ROJA' : 'TARJETA AMARILLA',
            1.8,
            e.color === 'red' ? '#e33' : '#ffd400',
          );
          this.refGesture('card');
          break;
        case 'offside':
          this.banner('FUERA DE JUEGO', 1.4);
          this.refGesture('flag', true);
          a?.whistle('short');
          break;
        case 'save':
        case 'catch':
          if ((e.v || 0) > 12) {
            a?.ooh();
            this.banner('¡PARADÓN!', 1);
          }
          break;
        case 'fourSeconds':
          this.banner('4 SEGUNDOS', 1.4);
          break;
        case 'skill':
          if (e.streak >= 2) this.banner('¡REGATE!', 0.7);
          break;
      }
    }
    // emoción del público según peligro
    const s = this.sim;
    if (s.phase === 'play') {
      const b = s.ball;
      const nearGoal = 1 - Math.min(1, (s.mode.length / 2 - Math.abs(b.x)) / (s.mode.length * 0.3));
      const ex = 0.2 + nearGoal * 0.5;
      this.excite = (this.excite ?? 0.2) + (ex - (this.excite ?? 0.2)) * 0.02;
      if (s.tick % 20 === 0) a?.setCrowd(this.excite, this.crowdSize());
      this.venue.setExcitement(this.excite * 0.6);
    }
  }

  vibrateFor(pi, strong, ms) {
    const p = this.sim.players[pi];
    if (!p || p.human < 0) return;
    const h = this.cfg.humans[p.human];
    if (h) this.input.rumble(h.device, strong, ms);
  }

  dust(x, z, v) {
    const surf = this.sim.mode.venue;
    const col =
      surf === 'stadium' ? [0.25, 0.45, 0.18] : surf === 'pavilion' ? [0.8, 0.75, 0.65] : [0.3, 0.35, 0.3];
    if (this.cfg.time === 'lluvia')
      this.particles.emit(x, 0.05, z, {
        count: 12,
        speed: 1.5,
        up: 1.8,
        color: [0.75, 0.82, 0.95],
        life: 0.4,
        size: 0.03,
      });
    else
      this.particles.emit(x, 0.04, z, {
        count: Math.min(10, v * 1.5),
        speed: 0.9,
        up: 0.9,
        color: col,
        life: 0.5,
        size: 0.035,
        gravity: 4,
      });
  }

  onGoal(e) {
    const s = this.sim;
    const t = this.teams[e.team];
    this.audio?.cheer(this.crowdSize());
    this.audio?.whistle('short');
    this.venue.setExcitement(1);
    this.excite = 1;
    this.rig.addShake(0.6);
    this.post.flash(0.25);
    setTimeout(() => this.post.flash(0), 120);
    const scorer = e.p >= 0 ? this.views[e.p] : null;
    this.banner(
      e.own ? 'GOL EN PROPIA' : '¡GOOOOL!',
      2.6,
      t.colors.shirt,
      scorer && !e.own ? scorer.name : '',
    );
    // confeti en la grada/escena
    const gx = Math.sign(s.ball.x) * (s.mode.length / 2);
    for (let i = 0; i < 4; i++)
      this.particles.emit(gx - Math.sign(gx) * 2, 4, (i - 1.5) * 4, {
        count: 60,
        speed: 3,
        up: 4,
        color: [
          new THREE.Color(t.colors.shirt).toArray(),
          new THREE.Color(t.colors.shirt2).toArray(),
          [1, 1, 1],
        ],
        life: 3,
        size: 0.06,
        gravity: 1.2,
        drag: 0.8,
      });
    for (const h of this.cfg.humans) if (h.team === e.team) this.input.rumble(h.device, 1, 400);
    // cámara de celebración y después repetición
    const target = scorer ? scorer.p : s.players[0];
    this.rig.override = { kind: 'celebration', t: 0, target };
    this.goalReplayAt = performance.now() + 2600;
    this.goalInfo = { gx, tick: s.tick };
  }

  // ------------- repeticiones -------------
  recordReplay() {
    const s = this.sim;
    if (s.tick % 2) return; // 30 Hz
    const buf = this.replay.buf;
    buf.push({
      tick: s.tick,
      p: s.players.map((p) => [
        p.x,
        p.z,
        p.yaw,
        p.phase,
        p.speed,
        p.vx,
        p.vz,
        p.act ? p.act.type : null,
        p.act ? p.act.t : 0,
        p.act ? p.act.side : null,
        p.act ? p.act.data?.style : 0,
        p.act?.dur || 0,
      ]),
      b: [s.ball.x, s.ball.y, s.ball.z, s.ball.vx, s.ball.vy, s.ball.vz, s.ball.sx, s.ball.sy, s.ball.sz],
    });
    if (buf.length > 30 * 12) buf.shift();
  }
  startReplay() {
    const buf = this.replay.buf;
    if (buf.length < 40 || this.cfg.replays === false) return;
    const end = buf.length - 1;
    const goalIdx = buf.findIndex((f) => f.tick >= this.goalInfo.tick);
    const gi = goalIdx < 0 ? end : goalIdx;
    const from = Math.max(0, gi - 30 * 5);
    const to = Math.min(end, gi + 20);
    const angles = ['replayHigh', 'replayLow', 'replayNet'];
    this.replay.playing = { from, to, i: from, seg: 0, angles, speed: 1, acc: 0 };
    this.rig.override = { kind: angles[0], t: 0, gx: this.goalInfo.gx };
    this.hud.replay.style.display = 'block';
    this.ball.opts.trail = true;
  }
  stepReplay(dt) {
    const R = this.replay.playing;
    R.acc += dt * 30 * (R.seg === 1 ? 0.5 : 1); // segundo ángulo a cámara lenta
    while (R.acc >= 1) {
      R.acc -= 1;
      R.i++;
      if (R.i > R.to) {
        R.seg++;
        if (R.seg >= R.angles.length) return this.endReplay();
        R.i = R.from + (R.seg === 2 ? Math.floor((R.to - R.from) * 0.55) : 0);
        this.rig.override = { kind: R.angles[R.seg], t: 0, gx: this.goalInfo.gx };
        this.rig.first = true;
      }
    }
    return this.replay.buf[R.i];
  }
  endReplay() {
    this.replay.playing = null;
    this.rig.override = null;
    this.rig.first = true;
    this.hud.replay.style.display = 'none';
    return null;
  }

  // ------------- render -------------
  render(alpha, dt) {
    if (this.disposed) return;
    const t0 = performance.now();
    const s = this.sim;
    if (this.goalReplayAt && performance.now() > this.goalReplayAt) {
      this.goalReplayAt = null;
      this.rig.override = null;
      this.startReplay();
    }
    let frame = null;
    if (this.replay.playing) {
      frame = this.stepReplay(dt);
      if (this.anyButton()) this.endReplay();
    }
    if (this.state === 'intro') this.updateIntro(dt);
    else if (frame) this.applyFrame(frame, dt);
    else this.applyLive(alpha, dt);
    this.updateRefs(dt);
    this.venue.update(dt);
    this.particles.update(dt);
    // cámara
    const h0 = this.cfg.humans[0];
    const hp = h0 && s.humans[0] ? s.players[s.humans[0].player] : null;
    const dir = h0 ? attackDir(s, h0.team) : 1;
    const focus = this._focus || (this._focus = new THREE.Vector3());
    if (this.state !== 'intro') {
      // anticipación: la cámara mira hacia donde va el balón (hasta 7 m por delante)
      const bp = this.ball.group.position;
      const ahead = this._ahead || (this._ahead = new THREE.Vector3());
      const lk = s.ball.owner >= 0 ? 0.25 : 0.4;
      ahead.set(s.ball.vx * lk, 0, s.ball.vz * lk);
      if (ahead.length() > 7) ahead.setLength(7);
      ahead.add(bp);
      focus.lerp(ahead, 1 - Math.exp(-dt * 5));
      this.rig.update(dt, focus, hp ? this.views[hp.i].ch.root.position : null, dir, this.aspect);
    }
    this.updateHUD(dt);
    this.r.info.autoReset = false;
    this.r.info.reset();
    this.post.render();
    this.lastInfo = { calls: this.r.info.render.calls, tris: this.r.info.render.triangles };
    const ms = performance.now() - t0;
    this.stats.frames++;
    this.stats.ms += ms;
    if (this.hooks.onFrame) this.hooks.onFrame(ms);
  }

  anyButton() {
    for (const h of this.cfg.humans) {
      const c = this.input.read(h.device);
      if (c.pass || c.shoot) return true;
    }
    return false;
  }

  applyLive(alpha, dt) {
    const s = this.sim;
    const prev = this.prev;
    const cam = this.camera.position;
    for (let i = 0; i < this.views.length; i++) {
      const v = this.views[i];
      const p = v.p;
      const a = prev.p[i];
      const x = a.x + (p.x - a.x) * alpha,
        z = a.z + (p.z - a.z) * alpha;
      const yaw = lerpAng(a.yaw, p.yaw, alpha);
      let ph = p.phase;
      if (ph < a.phase) ph += 1;
      ph = (a.phase + (ph - a.phase) * alpha) % 1;
      const act = p.act ? { ...p.act, t: p.act.t - (1 - alpha) * DT } : null;
      if (act && act.t < 0) act.t = 0;
      this.drawPlayer(v, x, z, yaw, ph, p.speed, p.vx, p.vz, act, s.ball.owner === p.i, dt, cam, p.off);
    }
    // balón: interpolado + desfase visual hacia el pie/manos
    const b = s.ball,
      pb = prev.b;
    const pos = this._bp || (this._bp = new THREE.Vector3());
    pos.set(pb.x + (b.x - pb.x) * alpha, pb.y + (b.y - pb.y) * alpha, pb.z + (b.z - pb.z) * alpha);
    this.attachBall(pos, dt);
    const vel = this._bv || (this._bv = new THREE.Vector3());
    vel.set(b.vx, b.vy, b.vz);
    const land = b.y > 1.6 ? this.landing() : null;
    this.ball.update(dt, pos, vel, { x: b.sx, y: b.sy, z: b.sz }, this.camera, land, this.h);
  }

  landing() {
    const s = this.sim;
    // tiempo hasta caer: resolver y(t) = r con gravedad (aprox.)
    const b = s.ball;
    const tFall = (b.vy + Math.sqrt(b.vy * b.vy + 2 * 9.81 * Math.max(0, b.y - s.bc.r))) / 9.81;
    return predictBall(s, Math.min(4, tFall));
  }

  // El balón visual se acerca al pie que golpea en la ventana previa al contacto, y a las manos del portero.
  attachBall(pos, dt) {
    const s = this.sim;
    const b = s.ball;
    const off = this.ballOffset;
    let target = null;
    if (b.held >= 0) {
      const v = this.views[b.held];
      target = handsWorld(v.ch, this._hw || (this._hw = new THREE.Vector3()));
      if (target) {
        const fwd = new THREE.Vector3(Math.sin(v.ch.root.rotation.y), 0, Math.cos(v.ch.root.rotation.y));
        target.addScaledVector(fwd, s.mode.ball.radius * 0.9);
        off.subVectors(target, pos);
        pos.add(off);
        return;
      }
    }
    for (const v of this.views) {
      const a = v.p.act;
      if (!a || a.fired || a.contact < 0 || !KICKS.has(a.type) || ACTIONS[a.type]?.part !== 'foot') continue;
      const lead = a.contact - a.t;
      if (lead > 0.16 || lead < 0) continue;
      if (Math.hypot(b.x - v.p.x, b.z - v.p.z) > 1.8) continue;
      const fw = footWorld(v.ch, a.side, this._fw || (this._fw = new THREE.Vector3()));
      if (!fw) continue;
      const w = 1 - lead / 0.16;
      target = fw.clone();
      target.y = Math.max(s.bc.r, target.y);
      const want = target.sub(pos);
      off.lerp(want, w * w);
      pos.add(off);
      return;
    }
    off.multiplyScalar(Math.exp(-dt * 18));
    pos.add(off);
    if (pos.y < s.bc.r) pos.y = s.bc.r;
  }

  drawPlayer(v, x, z, yaw, phase, speed, vx, vz, act, owner, dt, cam, off) {
    const root = v.ch.root;
    root.visible = !off;
    if (off) return;
    root.position.set(x, 0, z);
    root.rotation.y = yaw;
    // LOD con histéresis
    const d = cam.distanceTo(root.position);
    const bias = this.q.lodBias;
    const t1 = 22 / bias,
      t2 = 55 / bias;
    let lod = v.lod;
    if (lod === 0 && d > t1 * 1.1) lod = 1;
    else if (lod === 1 && d < t1 * 0.9) lod = 0;
    else if (lod === 1 && d > t2 * 1.1) lod = 2;
    else if (lod === 2 && d < t2 * 0.9) lod = 1;
    if (lod !== v.lod) {
      v.lod = lod;
      v.ch.setLOD(lod);
    }
    const rate = d < 28 ? 60 : d < 60 ? 30 : 15;
    const b = this.ball.group.position;
    v.anim.update(
      { x, z, yaw, phase, speed, vx, vz, act, role: v.p.role, owner, lookX: b.x, lookY: b.y, lookZ: b.z },
      dt,
      rate,
    );
  }

  applyFrame(f, dt) {
    const cam = this.camera.position;
    for (let i = 0; i < this.views.length; i++) {
      const [x, z, yaw, phase, speed, vx, vz, type, t, side, style, dur] = f.p[i];
      const act = type
        ? { type, t, side, data: { style }, dur, contact: ACTIONS[type]?.contact ?? -1 }
        : null;
      this.drawPlayer(
        this.views[i],
        x,
        z,
        yaw,
        phase,
        speed,
        vx,
        vz,
        act,
        false,
        dt,
        cam,
        this.views[i].p.off,
      );
    }
    const [bx, by, bz, vx, vy, vz, sx, sy, sz] = f.b;
    const pos = new THREE.Vector3(bx, by, bz);
    this.ball.update(
      dt,
      pos,
      new THREE.Vector3(vx, vy, vz),
      { x: sx, y: sy, z: sz },
      this.camera,
      null,
      this.h,
    );
  }

  // Salida del túnel (solo estadio): dos filas caminan desde la banda hasta el centro.
  updateIntro(dt) {
    this.introT += dt;
    const s = this.sim;
    const md = s.mode;
    const T = this.introT;
    const cam = this.camera.position;
    for (const v of this.views) {
      const p = v.p;
      const k = p.slot;
      const side = p.team === 0 ? -1 : 1;
      const startZ = md.width / 2 + 8 + k * 1.3;
      const lineZ = 3 + k * 0;
      const walk = Math.min(1, Math.max(0, (T - 0.3) / 7));
      const z = startZ + (lineZ - startZ) * walk;
      const x = side * 1.2 + (walk >= 1 ? side * (k - 5) * 0.9 : 0);
      const moving = walk < 1;
      const yaw = moving ? Math.PI : 0;
      this.drawPlayer(
        v,
        moving ? x : side * (1 + k * 0.85),
        moving ? z : 2.5,
        yaw,
        ((T * 1.5) / 1.06 + k * 0.13) % 1,
        moving ? 1.5 : 0,
        0,
        moving ? -1.5 : 0,
        null,
        false,
        dt,
        cam,
        p.off,
      );
    }
    this.ball.setVisible(false);
    this.rig.override = null;
    const a = Math.min(1, T / 9);
    this.camera.position.set(-18 + a * 22, 3.2 + a * 3, md.width / 2 + 14 - a * 4);
    this.camera.lookAt(0, 1.4, md.width / 2 + 4 - a * 6);
    this.camera.fov = 38;
    this.camera.updateProjectionMatrix();
    if (T > 9.5 || (T > 1 && this.anyButton())) {
      this.state = 'play';
      this.ball.setVisible(true);
      this.rig.first = true;
      this.audio?.whistle('long');
    }
  }

  updateRefs(dt) {
    if (!this.refs.length) return;
    const s = this.sim;
    const md = s.mode;
    const b = s.ball;
    const cam = this.camera.position;
    for (const r of this.refs) {
      let tx, tz;
      if (r.role === 'main') {
        tx = b.x - Math.sign(b.x || 1) * 6;
        tz = THREE.MathUtils.clamp(b.z - 9, -md.width / 2 + 3, md.width / 2 - 3);
      } else {
        // asistentes: banda opuesta, a la altura del penúltimo defensor en su mitad
        const sideX = r.role === 'lineA' ? -1 : 1;
        const team = attackDir(s, 0) * sideX > 0 ? 1 : 0;
        const defs = s.players
          .filter((p) => p.team === team && !p.off)
          .map((p) => p.x * sideX)
          .sort((a, c) => c - a);
        tx = sideX * Math.max(0, Math.max(defs[1] ?? 0, b.x * sideX));
        tz = (r.role === 'lineA' ? 1 : -1) * (md.width / 2 + 1.2);
      }
      const dx = tx - r.x,
        dz = tz - r.z;
      const d = Math.hypot(dx, dz);
      const top = d > 6 ? 6.5 : d > 1 ? d * 1.2 : 0;
      const wantX = d > 0.01 ? (dx / d) * top : 0,
        wantZ = d > 0.01 ? (dz / d) * top : 0;
      const k = Math.min(1, dt * 3);
      r.vx += (wantX - r.vx) * k;
      r.vz += (wantZ - r.vz) * k;
      r.x += r.vx * dt;
      r.z += r.vz * dt;
      const sp = Math.hypot(r.vx, r.vz);
      // de cara al juego; los asistentes corren de lado
      const face = Math.atan2(b.x - r.x, b.z - r.z);
      r.yaw = lerpAng(
        r.yaw,
        sp > 0.5 && r.role === 'main' && d > 8 ? Math.atan2(r.vx, r.vz) : face,
        Math.min(1, dt * 6),
      );
      if (sp > 0.2) r.phase = (r.phase + (dt * sp) / (sp < 2 ? 1.6 : sp < 4 ? 2.66 : 3.8)) % 1;
      if (r.act) {
        r.act.t += dt;
        if (r.act.t > r.act.dur) r.act = null;
      }
      r.ch.root.position.set(r.x, 0, r.z);
      r.ch.root.rotation.y = r.yaw;
      const dist = cam.distanceTo(r.ch.root.position);
      r.ch.setLOD(dist > 55 ? 2 : dist > 22 ? 1 : 0);
      r.anim.update(
        {
          x: r.x,
          z: r.z,
          yaw: r.yaw,
          phase: r.phase,
          speed: sp,
          vx: r.vx,
          vz: r.vz,
          act: r.act,
          role: 'ref',
          owner: false,
          lookX: b.x,
          lookY: b.y,
          lookZ: b.z,
        },
        dt,
        dist < 30 ? 60 : 30,
      );
    }
  }
  refGesture(type, assistant = false) {
    const r = this.refs.find((x) => (assistant ? x.role !== 'main' : x.role === 'main'));
    if (r) r.act = { type, t: 0, dur: ACTIONS[type]?.dur || 1.2, side: 'R', contact: -1 };
  }

  // ------------- HUD -------------
  buildHUD() {
    const el = document.createElement('div');
    el.className = 'rf-hud';
    const s = this.sim;
    const crest = (i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      drawCrest(c.getContext('2d'), this.teams[i], 0, 0, 64);
      return c;
    };
    el.innerHTML = `
      <div class="rf-score"><span class="rf-c0"></span><b class="rf-n0"></b><span class="rf-sc">0 - 0</span><b class="rf-n1"></b><span class="rf-c1"></span><span class="rf-clock">00:00</span><span class="rf-extra"></span></div>
      <div class="rf-banner"></div>
      <div class="rf-replay">REPETICIÓN <small>(pulsa pase o tiro para saltar)</small></div>
      <div class="rf-tags"></div>
      <div class="rf-camname"></div>
      <div class="rf-pausemenu"><h2>Pausa</h2><button data-a="resume">Continuar</button><button data-a="camera">Cambiar cámara (C)</button><button data-a="photo">Modo foto (P)</button><button data-a="quit">Salir al menú</button></div>`;
    el.querySelector('.rf-c0').appendChild(crest(0));
    el.querySelector('.rf-c1').appendChild(crest(1));
    el.querySelector('.rf-n0').textContent = this.teams[0].short;
    el.querySelector('.rf-n1').textContent = this.teams[1].short;
    this.container.appendChild(el);
    const tags = el.querySelector('.rf-tags');
    this.tags = s.humans.map((h, k) => {
      const t = document.createElement('div');
      t.className = 'rf-tag';
      t.innerHTML = `<span></span><i><em></em></i>`;
      t.querySelector('span').textContent = this.cfg.humans[k].name || 'J' + (k + 1); // nombres de otros jugadores: nunca como HTML
      t.style.setProperty('--c', HUMAN_COLORS[k % HUMAN_COLORS.length]);
      tags.appendChild(t);
      return t;
    });
    el.querySelector('.rf-pausemenu').addEventListener('click', (e) => {
      const a = e.target.dataset?.a;
      if (a === 'resume') this.togglePause(false);
      if (a === 'camera') this.showCam(this.rig.cycle());
      if (a === 'photo') this.togglePhoto();
      if (a === 'quit') this.hooks.onQuit?.();
    });
    this.hud = {
      el,
      score: el.querySelector('.rf-sc'),
      clock: el.querySelector('.rf-clock'),
      extra: el.querySelector('.rf-extra'),
      banner: el.querySelector('.rf-banner'),
      replay: el.querySelector('.rf-replay'),
      cam: el.querySelector('.rf-camname'),
      pause: el.querySelector('.rf-pausemenu'),
    };
  }
  banner(text, sec = 1.5, color = '#fff', sub = '') {
    const b = this.hud.banner;
    b.innerHTML = `<div style="color:${color}">${text}</div>${sub ? `<small>${sub}</small>` : ''}`;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('show'), sec * 1000);
  }
  showCam(name) {
    this.hud.cam.textContent = 'Cámara: ' + name;
    this.hud.cam.classList.add('show');
    clearTimeout(this._ct);
    this._ct = setTimeout(() => this.hud.cam.classList.remove('show'), 1500);
  }
  updateHUD() {
    const s = this.sim;
    const md = s.mode;
    this.hud.score.textContent = `${s.score[0]} - ${s.score[1]}`;
    const period = md.periods === 1 ? md.fullSeconds : md.halfSeconds;
    const realMin = md.clockMinutes;
    const frac = Math.min(1, s.clock / period);
    const base = md.periods === 1 ? 0 : (s.half - 1) * realMin;
    const m = base + frac * realMin;
    const mm = Math.floor(m),
      ss = Math.floor((m - mm) * 60);
    this.hud.clock.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    let extra = '';
    if (md.accumulatedFouls) extra = `Faltas ${s.fouls[0]} · ${s.fouls[1]}`;
    if (md.firstTo) extra = `A ${md.firstTo} goles`;
    if (s.extra) extra = 'Gol de oro';
    this.hud.extra.textContent = extra;
    // indicadores de jugador humano, barra de potencia
    const w = this.w,
      h = this.h;
    const v3 = this._v3 || (this._v3 = new THREE.Vector3());
    s.humans.forEach((hm, k) => {
      const tag = this.tags[k];
      const ring = this.rings[k];
      const p = s.players[hm.player];
      if (!p || p.off || this.state === 'intro' || this.replay.playing) {
        tag.style.display = 'none';
        ring.visible = false;
        return;
      }
      const root = this.views[p.i].ch.root;
      ring.visible = true;
      ring.position.set(root.position.x, 0.02, root.position.z);
      v3.set(root.position.x, 2.15, root.position.z).project(this.camera);
      if (v3.z > 1) {
        tag.style.display = 'none';
        return;
      }
      tag.style.display = 'block';
      tag.style.transform = `translate(${((v3.x + 1) / 2) * w}px, ${((1 - v3.y) / 2) * h}px) translate(-50%, -100%)`;
      const bar = tag.querySelector('em');
      const ch = hm.charge;
      tag.classList.toggle('charging', !!ch);
      bar.style.width = ch ? Math.min(100, (ch.t / 1.0) * 100) + '%' : '0%';
      bar.style.background = ch && ch.t > 0.95 ? '#ff4b4b' : 'var(--c)';
    });
  }

  buildNetHUD() {
    const ping = document.createElement('div');
    ping.className = 'rf-ping';
    const chat = document.createElement('div');
    chat.className = 'rf-chat';
    this.hud.el.append(ping, chat);
    this.net.on('ping', (ms) => (ping.textContent = `Ping ${ms} ms · Sala ${this.net.code}`));
    this.net.on('chat', (m) => {
      const d = document.createElement('div');
      d.textContent = `${m.from}: ${QUICK_CHAT[m.k]}`;
      d.style.borderLeft = `4px solid ${this.teams[m.team].colors.shirt}`;
      chat.appendChild(d);
      setTimeout(() => d.remove(), 4500);
    });
    this.net.on('reconnecting', () => (ping.textContent = 'Reconectando…'));
  }

  onKey(e) {
    if (this.net && /^Digit[1-6]$/.test(e.code)) this.net.say(+e.code.slice(5) - 1);
    if (e.code === 'Escape') this.togglePause();
    if (e.code === 'KeyC' && !e.repeat) this.showCam(this.rig.cycle());
    if (e.code === 'KeyP' && !e.repeat) this.togglePhoto();
    if (e.code === 'KeyO' && !e.repeat) this.ball.opts.outline = !this.ball.opts.outline;
  }
  togglePause(v = !this.paused) {
    this.paused = v;
    this.hud.pause.classList.toggle('show', v && !this.photo);
  }
  // Modo foto: pausa, cámara libre con órbita, sin HUD y captura PNG.
  async togglePhoto() {
    if (this.photo) {
      this.photo.controls.dispose();
      this.photo.ui.remove();
      this.photo = null;
      this.hud.el.style.display = '';
      this.rig.first = true;
      this.togglePause(false);
      this.loop.renderHook = null;
      return;
    }
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    this.togglePause(true);
    this.hud.el.style.display = 'none';
    const controls = new OrbitControls(this.camera, this.r.domElement);
    controls.target.copy(this.ball.group.position);
    controls.enableDamping = true;
    const ui = document.createElement('div');
    ui.className = 'rf-photo';
    ui.innerHTML =
      '<span>MODO FOTO · arrastra para girar, rueda para acercar</span><button data-a="shot">Guardar imagen</button><button data-a="exit">Salir (P)</button>';
    ui.addEventListener('click', (e) => {
      if (e.target.dataset.a === 'shot') {
        this.post.render();
        const a = document.createElement('a');
        a.download = 'real-football-foto.png';
        a.href = this.r.domElement.toDataURL('image/png');
        a.click();
      }
      if (e.target.dataset.a === 'exit') this.togglePhoto();
    });
    this.container.appendChild(ui);
    this.photo = { controls, ui };
    // durante la foto solo se renderiza
    const loop = () => {
      if (!this.photo) return;
      controls.update();
      this.post.render();
      requestAnimationFrame(loop);
    };
    this.rig.override = null;
    loop();
  }

  resize() {
    const w = this.container.clientWidth || innerWidth,
      h = this.container.clientHeight || innerHeight;
    this.w = w;
    this.h = h;
    this.aspect = w / h;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.pixelRatio));
    this.r.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h);
  }

  dispose() {
    this.disposed = true;
    this.loop?.stop();
    removeEventListener('resize', this._onResize);
    removeEventListener('keydown', this._onKey);
    if (this.photo) this.togglePhoto();
    for (const v of this.views) {
      v.anim.dispose();
      v.ch.dispose();
      this.scene.remove(v.ch.root);
    }
    for (const r of this.refs) {
      r.anim.dispose();
      r.ch.dispose();
    }
    this.venue.dispose();
    this.ball.dispose();
    this.post.dispose();
    this.hud.el.remove();
    for (const a of this.atlases) a.tex?.dispose?.();
    this.r.renderLists.dispose();
  }
}
