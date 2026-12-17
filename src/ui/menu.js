// Menús (en español): principal, partido rápido, elección de lado para multijugador local, editor de
// equipos con importador de escudos, vestuario 3D, opciones (calidad, audio, controles), online y final.
import gsap from 'gsap';
import { MODES, MODE_ORDER, DIFFICULTY } from '../modes/modes.js';
import { loadTeams, saveTeam, deleteTeam } from './teams.js';
import { drawCrest } from '../actors/team-atlas.js';
import { PATTERNS } from '../actors/kit-material.js';
import { QUALITY } from '../fx/post.js';
import { BALL_DESIGNS } from '../ball/ball-view.js';
import { CAMERA_VIEWS } from '../fx/cameras.js';
import { ACTIONS_UI } from '../input/input.js';
import { HUMAN_COLORS } from '../client/game.js';

const SETTINGS_KEY = 'rf.settings.v1';
export function loadSettings() {
  const def = {
    quality: 'balanced',
    time: 'noche',
    ballDesign: 'auto',
    camera: 'auto',
    ballOutline: false,
    minBallPx: 5,
    replays: true,
    intro: true,
  };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return def;
  }
}
export function saveSettings(s) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

const MODE_TEXT = {
  f11: 'Estadio · 11 contra 11 · fuera de juego, tarjetas',
  sala: 'Pabellón · balón de sala (talla 4, bota menos) · faltas acumuladas y 4 segundos',
  m3: 'Jaula nocturna · con porteros · saque rápido',
  m2: 'Azotea al atardecer · sin porteros · porterías pequeñas',
  m1: 'Jaula con paredes · el primero a 5',
};

function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
function crestCanvas(team, size = 56) {
  const c = document.createElement('canvas');
  c.width = c.height = size * 2;
  const g = c.getContext('2d');
  if (team.crest) {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(c.width / im.width, c.height / im.height) * 0.92;
      g.drawImage(
        im,
        (c.width - im.width * k) / 2,
        (c.height - im.height * k) / 2,
        im.width * k,
        im.height * k,
      );
    };
    im.src = team.crest;
  } else drawCrest(g, team, 0, 0, size * 2);
  return c;
}

export class Menu {
  constructor(root, app) {
    this.root = root;
    this.app = app; // { startMatch(cfg), input, audio, preview, online }
    this.settings = loadSettings();
    this.match = { mode: 'f11', teams: [0, 1], difficulty: 'normal', options: {}, minutes: 0 };
  }
  show(screen) {
    this.root.innerHTML = '';
    this.root.appendChild(screen);
    gsap.from(screen.querySelectorAll('.rf-anim > *, .rf-btn, .rf-card'), {
      y: 18,
      opacity: 0,
      duration: 0.35,
      stagger: 0.025,
      ease: 'power2.out',
    });
    const first = screen.querySelector('.rf-btn, .rf-card');
    first?.focus?.();
    // navegación con teclado/mando por la lista de botones
    this.app.audio?.ui();
  }
  hide() {
    this.root.innerHTML = '';
  }
  back(fn) {
    const b = el('<button class="rf-back">← Volver</button>');
    b.onclick = fn;
    return b;
  }

  main() {
    const s = el(`<div class="rf-screen">
      <div class="rf-logo">Real <span>Football</span><br>Matchday</div>
      <div class="rf-sub">Fútbol 3D en el navegador</div>
      <div class="rf-menu">
        <button class="rf-btn primary" data-a="quick">Partido rápido<small>Tú contra la IA</small></button>
        <button class="rf-btn" data-a="local">Multijugador local<small>Hasta 4 jugadores en este equipo (teclados y mandos)</small></button>
        <button class="rf-btn" data-a="online">Online 5 contra 5<small>Diez personas reales, salas con código</small></button>
        <button class="rf-btn" data-a="teams">Equipos y escudos<small>Editor de equipaciones, importa tu escudo</small></button>
        <button class="rf-btn" data-a="locker">Vestuario<small>Mira a los jugadores y sus animaciones</small></button>
        <button class="rf-btn" data-a="options">Opciones<small>Calidad gráfica, sonido y controles</small></button>
        <a class="rf-btn" href="/legacy.html" style="text-decoration:none">Modo compatibilidad<small>Versión anterior del juego (jugadores simples)</small></a>
      </div></div>`);
    s.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      this.app.audio?.start();
      if (!this.app.audio?.musicOn) this.app.audio?.music(true);
      if (a === 'quick') this.setup(false);
      if (a === 'local') this.setup(true);
      if (a === 'online') this.app.online?.open(this);
      if (a === 'teams') this.teamsScreen();
      if (a === 'locker') this.locker();
      if (a === 'options') this.options();
    });
    this.app.preview?.mode('menu');
    this.show(s);
  }

  setup(local) {
    const teams = loadTeams();
    const M = this.match;
    const s =
      el(`<div class="rf-screen"><h1 class="rf-h">${local ? 'Multijugador local' : 'Partido rápido'}</h1>
      <div class="rf-cards rf-modes"></div>
      <div class="rf-row" style="margin-top:16px">
        <div class="rf-panel rf-anim" style="min-width:300px">
          <div class="rf-team" data-i="0"><button class="rf-arrow" data-d="-1">‹</button><span class="c"></span><b class="n"></b><button class="rf-arrow" data-d="1">›</button></div>
          <div style="text-align:center;margin:8px 0;color:var(--dim)">contra</div>
          <div class="rf-team" data-i="1"><button class="rf-arrow" data-d="-1">‹</button><span class="c"></span><b class="n"></b><button class="rf-arrow" data-d="1">›</button></div>
        </div>
        <div class="rf-panel rf-anim rf-opts" style="min-width:300px"></div>
      </div>
      <div class="rf-menu" style="margin-top:16px"><button class="rf-btn primary" data-a="go">${local ? 'Elegir lados' : '¡A jugar!'}</button></div></div>`);
    s.appendChild(this.back(() => this.main()));
    const modes = s.querySelector('.rf-modes');
    const renderModes = () => {
      modes.innerHTML = '';
      for (const id of MODE_ORDER) {
        const c = el(
          `<button class="rf-card ${M.mode === id ? 'sel' : ''}"><b>${MODES[id].name}</b><small>${MODE_TEXT[id]}</small></button>`,
        );
        c.onclick = () => {
          M.mode = id;
          M.options = {};
          renderModes();
          renderOpts();
          this.app.preview?.mode(id);
        };
        modes.appendChild(c);
      }
    };
    const renderTeams = () => {
      for (const i of [0, 1]) {
        const box = s.querySelector(`.rf-team[data-i="${i}"]`);
        const t = teams[M.teams[i] % teams.length];
        box.querySelector('.c').replaceChildren(crestCanvas(t, 28));
        box.querySelector('.n').textContent = t.name;
      }
    };
    s.querySelectorAll('.rf-team').forEach((box) =>
      box.addEventListener('click', (e) => {
        const d = +e.target.dataset.d;
        if (!d) return;
        const i = +box.dataset.i;
        M.teams[i] = (M.teams[i] + d + teams.length) % teams.length;
        if (M.teams[0] === M.teams[1]) M.teams[i] = (M.teams[i] + d + teams.length) % teams.length;
        renderTeams();
        this.app.audio?.ui();
      }),
    );
    const renderOpts = () => {
      const md = MODES[M.mode];
      const o = s.querySelector('.rf-opts');
      const st = this.settings;
      o.innerHTML = `
        <label class="rf-field">Dificultad de la IA<select data-k="difficulty">${Object.entries(DIFFICULTY)
          .map(([k, v]) => `<option value="${k}" ${M.difficulty === k ? 'selected' : ''}>${v.name}</option>`)
          .join('')}</select></label>
        <label class="rf-field">Duración (minutos reales)<select data-k="minutes">${[0, 2, 4, 6, 10]
          .map(
            (m) =>
              `<option value="${m}" ${M.minutes === m ? 'selected' : ''}>${m ? m + ' min' : 'Por defecto'}</option>`,
          )
          .join('')}</select></label>
        ${md.venue === 'stadium' ? `<label class="rf-field">Momento del día<select data-k="time">${['noche', 'dia', 'atardecer', 'lluvia'].map((t) => `<option value="${t}" ${st.time === t ? 'selected' : ''}>${{ noche: 'Noche', dia: 'Día', atardecer: 'Atardecer', lluvia: 'Lluvia' }[t]}</option>`).join('')}</select></label>` : ''}
        <label class="rf-check"><input type="checkbox" data-o="walls" ${(M.options.walls ?? md.walls) ? 'checked' : ''}> Paredes (el balón no sale)</label>
        <label class="rf-check"><input type="checkbox" data-o="goldenGoal" ${M.options.goldenGoal ? 'checked' : ''}> Gol de oro si hay empate</label>
        <label class="rf-check"><input type="checkbox" data-o="keepers" ${(M.options.keepers ?? md.keepers) ? 'checked' : ''}> Con porteros</label>
        <label class="rf-check"><input type="checkbox" data-o="fouls" ${(M.options.fouls ?? md.fouls) ? 'checked' : ''}> Faltas y tarjetas</label>
        <label class="rf-field">El primero a… (0 = por tiempo)<input type="number" min="0" max="20" data-o="firstTo" value="${M.options.firstTo ?? md.firstTo ?? 0}"></label>`;
      o.onchange = (e) => {
        const t = e.target;
        if (t.dataset.k === 'difficulty') M.difficulty = t.value;
        if (t.dataset.k === 'minutes') M.minutes = +t.value;
        if (t.dataset.k === 'time') {
          st.time = t.value;
          saveSettings(st);
        }
        if (t.dataset.o) {
          const v = t.type === 'checkbox' ? t.checked : +t.value;
          M.options[t.dataset.o] = v;
          if (t.dataset.o === 'fouls') M.options.cards = v;
        }
      };
    };
    renderModes();
    renderTeams();
    renderOpts();
    s.querySelector('[data-a="go"]').onclick = () => {
      const cfgTeams = M.teams.map((i) => teams[i % teams.length]);
      if (local) this.sides(cfgTeams);
      else this.launch(cfgTeams, [{ device: 'auto', team: 0, name: 'J1' }]);
    };
    this.app.preview?.mode(M.mode);
    this.show(s);
  }

  // Elección de lado: cada dispositivo se mueve a izquierda (local), centro (no juega) o derecha (visitante).
  sides(teams) {
    const input = this.app.input;
    const s = el(`<div class="rf-screen"><h1 class="rf-h">Elige lado</h1>
      <p class="rf-note">Mueve tu teclado o mando a izquierda o derecha (A/D, flechas o stick) y pulsa pase para confirmar. Máximo 4 jugadores locales. Los mandos se detectan al pulsar un botón.</p>
      <div class="rf-sides"><div data-s="0"><h3></h3></div><div data-s="-1"><h3>Sin jugar</h3></div><div data-s="1"><h3></h3></div></div>
      <div class="rf-menu" style="margin-top:16px"><button class="rf-btn primary" data-a="go">Empezar partido</button></div></div>`);
    s.appendChild(this.back(() => this.setup(true)));
    s.querySelector('[data-s="0"] h3').textContent = teams[0].name;
    s.querySelector('[data-s="1"] h3').textContent = teams[1].name;
    const pos = {};
    const ready = {};
    const prev = {};
    const draw = () => {
      const devs = input.devices().filter((d) => d.id !== 'touch' || 'ontouchstart' in window);
      for (const col of s.querySelectorAll('.rf-sides > div'))
        col.querySelectorAll('.rf-chip').forEach((c) => c.remove());
      let k = 0;
      for (const d of devs) {
        if (pos[d.id] === undefined) pos[d.id] = d.id === 'kb1' ? 0 : -1;
        const col = s.querySelector(`[data-s="${pos[d.id]}"]`);
        const color = pos[d.id] === -1 ? '#777' : HUMAN_COLORS[k++ % HUMAN_COLORS.length];
        const chip = el(
          `<div class="rf-chip" style="--c:${color}">${d.name}${ready[d.id] ? ' ✓' : ''}</div>`,
        );
        col.appendChild(chip);
      }
    };
    let raf;
    const poll = () => {
      for (const d of input.devices()) {
        const c = input.read(d.id);
        const p = prev[d.id] || {};
        const h = Math.abs(c.mx) > 0.6 ? Math.sign(c.mx) : 0;
        if (h && h !== p.h) {
          const n = Math.max(-1, Math.min(1, (pos[d.id] === -1 ? 0 : pos[d.id] === 0 ? -1 : 1) + h));
          pos[d.id] = n === -1 ? 0 : n === 0 ? -1 : 1;
          const playing = Object.values(pos).filter((v) => v !== -1).length;
          if (playing > 4) pos[d.id] = -1;
          ready[d.id] = false;
          this.app.audio?.ui();
          draw();
        }
        if (c.pass && !p.pass && pos[d.id] !== -1) {
          ready[d.id] = true;
          draw();
        }
        prev[d.id] = { h, pass: c.pass };
      }
      raf = requestAnimationFrame(poll);
    };
    input.onPadChange = draw;
    draw();
    poll();
    s.querySelector('[data-a="go"]').onclick = () => {
      cancelAnimationFrame(raf);
      const humans = [];
      for (const [id, v] of Object.entries(pos))
        if (v !== -1) humans.push({ device: id, team: v, name: 'J' + (humans.length + 1) });
      if (!humans.length) humans.push({ device: 'kb1', team: 0, name: 'J1' });
      this.launch(teams, humans);
    };
    this.show(s);
  }

  launch(teams, humans) {
    const M = this.match;
    const st = this.settings;
    // «auto»: el primer dispositivo que se use (teclado o mando)
    humans = humans.map((h) =>
      h.device === 'auto'
        ? { ...h, device: this.app.input.pads().length ? 'pad' + this.app.input.pads()[0].index : 'kb1' }
        : h,
    );
    const opts = { ...M.options };
    if (M.minutes) opts.minutes = M.minutes;
    this.app.startMatch({
      mode: M.mode,
      options: opts,
      teams,
      humans,
      difficulty: [M.difficulty, M.difficulty],
      quality: st.quality,
      time: MODES[M.mode].venue === 'stadium' ? st.time : undefined,
      ballDesign: st.ballDesign === 'auto' ? undefined : st.ballDesign,
      camera: st.camera === 'auto' ? undefined : st.camera,
      ballOutline: st.ballOutline,
      replays: st.replays,
      intro: st.intro,
      seed: Math.floor(Math.random() * 1e6),
    });
  }

  options() {
    const st = this.settings;
    const a = this.app.audio;
    const input = this.app.input;
    const s = el(`<div class="rf-screen"><h1 class="rf-h">Opciones</h1><div class="rf-row rf-anim">
      <div class="rf-panel" style="min-width:280px">
        <label class="rf-field">Calidad gráfica<select data-k="quality">${Object.entries(QUALITY)
          .map(([k, v]) => `<option value="${k}" ${st.quality === k ? 'selected' : ''}>${v.name}</option>`)
          .join('')}</select></label>
        <label class="rf-field">Cámara por defecto<select data-k="camera"><option value="auto">Según el modo</option>${CAMERA_VIEWS.map(
          (c) => `<option value="${c.id}" ${st.camera === c.id ? 'selected' : ''}>${c.name}</option>`,
        ).join('')}</select></label>
        <label class="rf-field">Balón<select data-k="ballDesign"><option value="auto">Según el modo</option>${Object.entries(
          BALL_DESIGNS,
        )
          .map(([k, v]) => `<option value="${k}" ${st.ballDesign === k ? 'selected' : ''}>${v.name}</option>`)
          .join('')}</select></label>
        <label class="rf-check"><input type="checkbox" data-k="ballOutline" ${st.ballOutline ? 'checked' : ''}> Contorno del balón (también con la tecla O)</label>
        <label class="rf-check"><input type="checkbox" data-k="replays" ${st.replays ? 'checked' : ''}> Repeticiones automáticas de los goles</label>
        <label class="rf-check"><input type="checkbox" data-k="intro" ${st.intro ? 'checked' : ''}> Salida del túnel (estadio)</label>
      </div>
      <div class="rf-panel" style="min-width:280px">
        ${['master', 'crowd', 'sfx', 'music']
          .map(
            (k) =>
              `<label class="rf-field">${{ master: 'Volumen general', crowd: 'Público', sfx: 'Efectos', music: 'Música' }[k]}<input type="range" min="0" max="1" step="0.05" data-v="${k}" value="${a?.vol[k] ?? 0.7}"></label>`,
          )
          .join('')}
      </div>
      <div class="rf-panel rf-keys"><b>Controles (pulsa un botón y luego la tecla nueva)</b>
        <table>${Object.entries(ACTIONS_UI)
          .map(
            ([k, v]) =>
              `<tr><td>${v}</td><td><button data-s="kb1" data-b="${k}">${input.bind.kb1[k].join(', ')}</button></td><td><button data-s="kb2" data-b="${k}">${input.bind.kb2[k].join(', ')}</button></td></tr>`,
          )
          .join('')}</table>
        <p class="rf-note">Mando: A pase · B tiro · X hueco · Y pase alto · LB cambio · RB/RT sprint · LT efecto/regate · stick derecho regate. Cámara: C · Pausa: Esc · Foto: P.</p>
        <button class="rf-btn" data-a="reset">Restablecer controles</button>
      </div></div></div>`);
    s.appendChild(this.back(() => this.main()));
    s.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.k) {
        st[t.dataset.k] = t.type === 'checkbox' ? t.checked : t.value;
        saveSettings(st);
      }
    });
    s.addEventListener('input', (e) => {
      if (e.target.dataset.v) a?.setVolume(e.target.dataset.v, +e.target.value);
    });
    s.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-b]');
      if (b) {
        b.textContent = '…pulsa una tecla';
        input.rebind(b.dataset.s, b.dataset.b, (code) => (b.textContent = code));
      }
      if (e.target.dataset.a === 'reset') {
        input.reset();
        this.options();
      }
    });
    this.show(s);
  }

  teamsScreen(sel = 0) {
    const teams = loadTeams();
    const t = JSON.parse(JSON.stringify(teams[sel % teams.length]));
    const s = el(`<div class="rf-screen"><h1 class="rf-h">Equipos y escudos</h1><div class="rf-row rf-anim">
      <div class="rf-panel rf-teamlist" style="max-height:62vh;overflow:auto;min-width:220px">${teams
        .map(
          (x, i) =>
            `<button class="rf-btn" data-t="${i}" style="width:100%;margin-bottom:4px">${x.short} · ${x.name}</button>`,
        )
        .join('')}<button class="rf-btn" data-a="new">+ Nuevo equipo</button></div>
      <div class="rf-panel" style="min-width:300px">
        <div class="rf-team"><span class="crest"></span><b>${t.name}</b></div>
        <label class="rf-field">Nombre<input type="text" data-f="name" value="${t.name}" maxlength="28"></label>
        <label class="rf-field">Abreviatura<input type="text" data-f="short" value="${t.short}" maxlength="3"></label>
        <label class="rf-field">Patrocinador (ficticio)<input type="text" data-f="sponsor" value="${t.sponsor || ''}" maxlength="12"></label>
        <label class="rf-field">Diseño<select data-f="pattern">${PATTERNS.map((p) => `<option ${t.pattern === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        <div class="rf-row">${['shirt', 'shirt2', 'shorts', 'socks', 'gk', 'trim']
          .map(
            (k) =>
              `<label class="rf-field">${{ shirt: 'Camiseta', shirt2: 'Secundario', shorts: 'Pantalón', socks: 'Medias', gk: 'Portero', trim: 'Detalles' }[k]}<input type="color" data-c="${k}" value="${t.colors[k] || '#ffffff'}"></label>`,
          )
          .join('')}</div>
        <label class="rf-field">Forma del escudo generado<select data-f="crestShape">${[
          'Clásico',
          'Círculo',
          'Rombo',
          'Hexágono',
        ]
          .map((n, i) => `<option value="${i}" ${(t.crestShape ?? -1) === i ? 'selected' : ''}>${n}</option>`)
          .join('')}</select></label>
        <label class="rf-field">Importar escudo propio (PNG o SVG; se guarda solo en este navegador)<input type="file" accept="image/png,image/svg+xml" data-a="crest"></label>
        <p class="rf-note">No incluimos escudos de clubes reales. Si importas uno, es tu responsabilidad tener derecho a usarlo.</p>
        <div class="rf-row"><button class="rf-btn primary" data-a="save">Guardar</button><button class="rf-btn" data-a="clearcrest">Quitar escudo importado</button><button class="rf-btn" data-a="del">Borrar</button></div>
      </div></div></div>`);
    s.appendChild(this.back(() => this.main()));
    const refresh = () => {
      s.querySelector('.crest').replaceChildren(crestCanvas(t, 32));
      this.app.preview?.team(t);
    };
    refresh();
    s.addEventListener('click', (e) => {
      const i = e.target.dataset.t;
      if (i !== undefined) return this.teamsScreen(+i);
      const a = e.target.dataset.a;
      if (a === 'new') {
        const nt = {
          id: 'u' + Date.now().toString(36),
          name: 'Mi equipo',
          short: 'MIE',
          sponsor: 'Nexo',
          pattern: 'liso',
          colors: {
            shirt: '#7c3aed',
            shirt2: '#ffffff',
            shorts: '#1f1147',
            socks: '#7c3aed',
            gk: '#f59e0b',
            trim: '#ffffff',
          },
        };
        saveTeam(nt);
        return this.teamsScreen(loadTeams().length - 1);
      }
      if (a === 'save') {
        saveTeam(t);
        this.app.audio?.ui();
        return this.teamsScreen(sel);
      }
      if (a === 'del') {
        deleteTeam(t.id);
        return this.teamsScreen(0);
      }
      if (a === 'clearcrest') {
        delete t.crest;
        refresh();
      }
    });
    s.addEventListener('change', (e) => {
      const x = e.target;
      if (x.dataset.f) t[x.dataset.f] = x.dataset.f === 'crestShape' ? +x.value : x.value;
      if (x.dataset.c) t.colors[x.dataset.c] = x.value;
      if (x.dataset.a === 'crest' && x.files[0]) {
        const f = x.files[0];
        if (f.size > 400 * 1024) {
          alert('El escudo debe ocupar menos de 400 KB.');
          return;
        }
        const rd = new FileReader();
        rd.onload = () => {
          t.crest = rd.result;
          refresh();
        };
        rd.readAsDataURL(f);
      }
      refresh();
    });
    this.show(s);
  }

  locker() {
    const teams = loadTeams();
    let ti = 0,
      pi = 1;
    const clips = [
      'idle',
      'jog',
      'sprint',
      'dribble',
      'shot_R',
      'finesse_R',
      'header_R',
      'volley_R',
      'slide_R',
      'gkDiveHigh_R',
      'stepover_R',
      'roulette_R',
      'cel_avion_R',
      'cel_rodillas_R',
      'cel_salto_R',
    ];
    const s =
      el(`<div class="rf-screen"><h1 class="rf-h">Vestuario</h1><div class="rf-panel rf-anim" style="max-width:360px">
      <div class="rf-team"><button class="rf-arrow" data-d="t-1">‹</button><b class="tn"></b><button class="rf-arrow" data-d="t1">›</button></div>
      <div class="rf-team" style="margin-top:8px"><button class="rf-arrow" data-d="p-1">‹</button><b class="pn"></b><button class="rf-arrow" data-d="p1">›</button></div>
      <label class="rf-field" style="margin-top:12px">Animación<select class="clip">${clips.map((c) => `<option>${c}</option>`).join('')}</select></label>
      <label class="rf-check"><input type="checkbox" class="gk"> Equipación de portero</label>
      <p class="rf-note">Arrastra sobre el jugador para girarlo.</p></div></div>`);
    s.appendChild(this.back(() => this.main()));
    const upd = () => {
      s.querySelector('.tn').textContent = teams[ti].name;
      this.app.preview
        ?.player(teams[ti], pi, s.querySelector('.clip').value, s.querySelector('.gk').checked)
        .then((name) => (s.querySelector('.pn').textContent = name));
    };
    s.addEventListener('click', (e) => {
      const d = e.target.dataset.d;
      if (!d) return;
      if (d[0] === 't') ti = (ti + +d.slice(1) + teams.length) % teams.length;
      else pi = (pi + +d.slice(1) + 16) % 16;
      upd();
    });
    s.addEventListener('change', upd);
    upd();
    this.show(s);
  }

  end(res, again) {
    const [a, b] = res.teams;
    const st = res.stats;
    const tot = st.poss[0] + st.poss[1] || 1;
    const row = (label, x, y) => `<tr><td>${x}</td><td>${label}</td><td>${y}</td></tr>`;
    const pct = (ok, n) => (n ? Math.round((ok / n) * 100) + '%' : '—');
    const goals = st.goals
      .map((g) => `${res.players[g.p]?.name || '—'}${g.own ? ' (p.p.)' : ''} · ${res.teams[g.team].short}`)
      .join('<br>');
    const s = el(`<div class="rf-screen rf-stats"><h1 class="rf-h">Final del partido</h1>
      <div class="rf-bigscore"><span class="c0"></span>${res.score[0]} – ${res.score[1]}<span class="c1"></span></div>
      <div class="rf-row rf-anim"><table class="rf-panel">
        ${row('Posesión', Math.round((st.poss[0] / tot) * 100) + '%', Math.round((st.poss[1] / tot) * 100) + '%')}
        ${row('Tiros', st.shots[0], st.shots[1])}
        ${row('A puerta', st.onTarget[0], st.onTarget[1])}
        ${row('Pases completados', pct(st.passOk[0], st.passes[0]), pct(st.passOk[1], st.passes[1]))}
        ${row('Paradas', st.saves[0], st.saves[1])}
        ${row('Faltas', st.fouls[0], st.fouls[1])}
      </table><div class="rf-panel" style="min-width:220px"><b>Goles</b><p class="rf-note">${goals || 'Sin goles'}</p></div></div>
      <div class="rf-menu" style="margin-top:16px"><button class="rf-btn primary" data-a="again">Revancha</button><button class="rf-btn" data-a="menu">Menú principal</button></div></div>`);
    s.querySelector('.c0').appendChild(crestCanvas(a, 40));
    s.querySelector('.c1').appendChild(crestCanvas(b, 40));
    s.querySelector('[data-a="again"]').onclick = again;
    s.querySelector('[data-a="menu"]').onclick = () => this.main();
    this.show(s);
  }
}
