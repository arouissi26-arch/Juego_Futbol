// Pantallas online: conexión, crear/unirse a sala con código, vestíbulo con equipos y posiciones (5 contra 5
// personas reales; los huecos los cubre la IA) y arranque del partido.
import { NetClient } from './client.js';
import { MODES } from '../modes/modes.js';
import { DEFAULT_TEAMS } from '../ui/teams.js';
import { NET, QUICK_CHAT } from './protocol.js';

// texto de otros jugadores: siempre escapado antes de ir a innerHTML
const esc = (t) =>
  String(t).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const KEY = 'rf.online.v1';
const POS = {
  sala: ['Portero', 'Cierre izq.', 'Cierre der.', 'Ala', 'Pívot'],
  f11: [
    'Portero',
    'Lateral izq.',
    'Central',
    'Central',
    'Lateral der.',
    'Interior izq.',
    'Medio',
    'Medio',
    'Interior der.',
    'Delantero',
    'Delantero',
  ],
  m3: ['Portero', 'Defensa', 'Delantero'],
  m2: ['Jugador 1', 'Jugador 2'],
  m1: ['Jugador'],
};
const el = (h) => {
  const t = document.createElement('template');
  t.innerHTML = h.trim();
  return t.content.firstElementChild;
};

export class OnlineUI {
  constructor(api) {
    this.api = api;
    try {
      this.cfg = JSON.parse(localStorage.getItem(KEY) || '{}');
    } catch {
      this.cfg = {};
    }
    this.cfg.name ||= 'Jugador' + Math.floor(Math.random() * 90 + 10);
    this.cfg.url ||= `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:${NET.port}`;
  }
  save() {
    localStorage.setItem(KEY, JSON.stringify(this.cfg));
  }
  open(menu) {
    this.menu = menu;
    const s =
      el(`<div class="rf-screen"><h1 class="rf-h">Online 5 contra 5</h1><div class="rf-panel rf-anim" style="max-width:520px">
      <label class="rf-field">Tu nombre<input type="text" class="name" maxlength="16" value=""></label>
      <label class="rf-field">Servidor<input type="text" class="url" value=""></label>
      <label class="rf-field">Modo de la sala nueva<select class="mode">${['sala', 'f11', 'm3', 'm2', 'm1']
        .map(
          (m) =>
            `<option value="${m}">${MODES[m].name}${m === 'f11' ? ' (5 personas por equipo + IA)' : ''}</option>`,
        )
        .join('')}</select></label>
      <div class="rf-row"><button class="rf-btn primary" data-a="create">Crear sala</button></div>
      <label class="rf-field" style="margin-top:12px">Código de sala<input type="text" class="code" maxlength="4" style="text-transform:uppercase;letter-spacing:.2em"></label>
      <button class="rf-btn" data-a="join">Unirse</button>
      <p class="rf-note err"></p>
      <p class="rf-note">Hace falta el servidor en marcha (<code>npm run server</code>). Cada persona juega en su propio ordenador o móvil con teclado, mando o táctil. Las posiciones libres las ocupa la IA. Chat rápido en partido: teclas 1–6.</p>
    </div></div>`);
    s.querySelector('.name').value = this.cfg.name;
    s.querySelector('.url').value = this.cfg.url;
    s.appendChild(menu.back(() => menu.main()));
    const err = s.querySelector('.err');
    const go = async (create) => {
      this.cfg.name = s.querySelector('.name').value.trim() || this.cfg.name;
      this.cfg.url = s.querySelector('.url').value.trim();
      this.save();
      err.textContent = 'Conectando…';
      this.client?.close();
      const c = (this.client = new NetClient(this.cfg.url, { name: this.cfg.name }));
      c.on('error', (m) => (err.textContent = m));
      c.on('lobby', (l) => this.lobby(l));
      c.on('start', (m) => this.start(m));
      try {
        await c.connect();
      } catch {
        err.textContent = 'No se puede conectar con el servidor. ¿Está en marcha?';
        return;
      }
      if (create) c.create(s.querySelector('.mode').value);
      else c.join(s.querySelector('.code').value.trim().toUpperCase());
    };
    s.querySelector('[data-a="create"]').onclick = () => go(true);
    s.querySelector('[data-a="join"]').onclick = () => go(false);
    menu.show(s);
  }
  lobby(l) {
    if (this.inGame) return;
    const c = this.client;
    const host = l.host === c.id;
    const names = POS[l.mode] || [];
    const md = MODES[l.mode];
    const col = (t) => {
      const team = DEFAULT_TEAMS.find((x) => x.id === l.teams[t]) || DEFAULT_TEAMS[t];
      const rows = [...Array(md.players).keys()]
        .map((slot) => {
          const p = l.players.find((q) => q.team === t && q.slot === slot);
          const mine = p && p.id === c.id;
          return `<button class="rf-chip" data-team="${t}" data-slot="${slot}" style="--c:${p ? team.colors.shirt : '#555'};text-align:left;${mine ? 'outline:2px solid var(--acc)' : ''}">${names[slot] || 'Pos. ' + (slot + 1)}: ${p ? esc(p.name) + (p.online ? '' : ' (desconectado)') : '<i style="color:var(--dim)">IA</i>'}</button>`;
        })
        .join('');
      return `<div><h3>${team.name}</h3>${rows}</div>`;
    };
    const s = el(`<div class="rf-screen"><h1 class="rf-h">Sala</h1>
      <div class="rf-room">${l.code}</div><p class="rf-note">Comparte este código. ${l.players.length} / ${Math.min(NET.maxPerTeam, md.players) * 2} personas · ${md.name}. Pulsa una posición para ocuparla.</p>
      <div class="rf-sides" style="grid-template-columns:1fr 1fr">${col(0)}${col(1)}</div>
      ${
        host
          ? `<div class="rf-panel rf-row" style="margin-top:12px">
        <label class="rf-field">Modo<select class="mode">${['sala', 'f11', 'm3', 'm2', 'm1'].map((m) => `<option value="${m}" ${l.mode === m ? 'selected' : ''}>${MODES[m].name}</option>`).join('')}</select></label>
        <label class="rf-field">Local<select class="t0">${DEFAULT_TEAMS.map((t) => `<option value="${t.id}" ${l.teams[0] === t.id ? 'selected' : ''}>${t.name}</option>`).join('')}</select></label>
        <label class="rf-field">Visitante<select class="t1">${DEFAULT_TEAMS.map((t) => `<option value="${t.id}" ${l.teams[1] === t.id ? 'selected' : ''}>${t.name}</option>`).join('')}</select></label>
        <label class="rf-field">Minutos<input type="number" class="min" min="1" max="20" value="${l.minutes}"></label>
        <button class="rf-btn primary" data-a="start">Empezar partido</button></div>`
          : '<p class="rf-note">Esperando a que el anfitrión empiece el partido…</p>'
      }
      <p class="rf-note">Chat rápido: ${QUICK_CHAT.map((q, i) => `${i + 1} «${q}»`).join(' · ')}</p></div>`);
    s.appendChild(this.menu.back(() => (this.client.close(), this.menu.main())));
    s.addEventListener('click', (e) => {
      const b = e.target.closest('[data-slot]');
      if (b) c.pick(+b.dataset.team, +b.dataset.slot);
      if (e.target.dataset.a === 'start') c.start();
    });
    s.addEventListener('change', () => {
      if (!host) return;
      c.config({
        mode: s.querySelector('.mode').value,
        teams: [s.querySelector('.t0').value, s.querySelector('.t1').value],
        minutes: +s.querySelector('.min').value,
      });
    });
    this.menu.root.replaceChildren(s);
  }
  start(m) {
    const c = this.client;
    if (this.inGame && !m.rejoin) return;
    if (this.inGame) return; // reconexión durante el partido: el estado ya se adopta en el cliente
    this.inGame = true;
    const lob = c.lobby;
    const teams = m.teams.map((id) => DEFAULT_TEAMS.find((t) => t.id === id) || DEFAULT_TEAMS[0]);
    const pads = this.api.input.pads();
    const localDevice = pads.length ? 'pad' + pads[0].index : 'ontouchstart' in window ? 'touch' : 'kb1';
    const humans = m.state.humans.map((h, k) => ({
      team: h.team,
      device: k === m.you ? localDevice : null,
      name: lob?.players[k]?.name || 'J' + (k + 1),
    }));
    c.on('end', () => (this.inGame = false));
    this.api.startMatch({
      mode: m.mode,
      teams,
      humans,
      net: c,
      localDevice,
      quality: this.menu.settings.quality,
      time: 'noche',
      intro: false,
      replays: false,
    });
  }
}
