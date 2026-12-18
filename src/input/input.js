// Entrada: dos esquemas de teclado, mandos (Gamepad API, conexión en caliente, vibración), táctil y
// reasignación guardada en localStorage. Cada dispositivo produce un comando abstracto por tick.
import { emptyCmd } from '../sim/match.js';

const KEY = 'rf.input.v1';
export const ACTIONS_UI = {
  pass: 'Pase / entrada',
  shoot: 'Tiro / plancha',
  lob: 'Pase alto / centro',
  through: 'Pase al hueco',
  sprint: 'Sprint',
  switch: 'Cambiar jugador',
  skill: 'Regate / tiro con efecto',
  tackle: 'Entrada · con balón: conducción pegada',
};
export const DEFAULT_KEYS = {
  kb1: {
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    pass: ['KeyJ'],
    shoot: ['KeyK'],
    lob: ['KeyL'],
    through: ['KeyI'],
    sprint: ['ShiftLeft'],
    switch: ['KeyQ'],
    skill: ['KeyE'],
    tackle: ['KeyU'],
  },
  kb2: {
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    pass: ['Numpad1', 'KeyM'],
    shoot: ['Numpad2', 'Comma'],
    lob: ['Numpad3', 'Period'],
    through: ['Numpad5', 'Slash', 'Minus'],
    sprint: ['Numpad0', 'ShiftRight'],
    switch: ['Numpad4', 'KeyN'],
    skill: ['Numpad6', 'KeyB'],
    tackle: ['Numpad8', 'KeyH'],
  },
};
// Mando estándar: A pase, B tiro, X hueco, Y alto, LB cambio, RB/RT sprint, LT efecto/regate, R3 entrada
export const DEFAULT_PAD = {
  pass: [0],
  shoot: [1],
  through: [2],
  lob: [3],
  switch: [4],
  sprint: [5, 7],
  skill: [6],
  tackle: [11],
};

export function loadBindings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s)
      return {
        kb1: { ...DEFAULT_KEYS.kb1, ...s.kb1 },
        kb2: { ...DEFAULT_KEYS.kb2, ...s.kb2 },
        pad: { ...DEFAULT_PAD, ...s.pad },
      };
  } catch {
    /* configuración corrupta: se usan los valores por defecto */
  }
  return { kb1: { ...DEFAULT_KEYS.kb1 }, kb2: { ...DEFAULT_KEYS.kb2 }, pad: { ...DEFAULT_PAD } };
}
export function saveBindings(b) {
  localStorage.setItem(KEY, JSON.stringify(b));
}

export class InputHub {
  constructor() {
    this.down = new Set();
    this.bind = loadBindings();
    this.touch = null;
    this.listeners = [];
    this.onPadChange = null;
    this.capture = null; // reasignación en curso
    const kd = (e) => {
      if (this.capture) {
        e.preventDefault();
        const c = this.capture;
        this.capture = null;
        c(e.code);
        return;
      }
      if (/^(Arrow|Space|Numpad)/.test(e.code) || e.code === 'Slash') e.preventDefault();
      this.down.add(e.code);
    };
    const ku = (e) => this.down.delete(e.code);
    const blur = () => this.down.clear();
    const gp = () => this.onPadChange?.(this.pads());
    addEventListener('keydown', kd);
    addEventListener('keyup', ku);
    addEventListener('blur', blur);
    addEventListener('gamepadconnected', gp);
    addEventListener('gamepaddisconnected', gp);
    this.listeners.push(
      ['keydown', kd],
      ['keyup', ku],
      ['blur', blur],
      ['gamepadconnected', gp],
      ['gamepaddisconnected', gp],
    );
  }
  dispose() {
    for (const [e, f] of this.listeners) removeEventListener(e, f);
    this.touch?.dispose();
  }
  pads() {
    const out = [];
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const g of list) if (g && g.connected) out.push({ index: g.index, id: g.id });
    return out;
  }
  // Dispositivos disponibles para la pantalla de elección de lado.
  devices() {
    const d = [
      { id: 'kb1', name: 'Teclado (WASD)' },
      { id: 'kb2', name: 'Teclado (flechas)' },
    ];
    for (const p of this.pads()) d.push({ id: 'pad' + p.index, name: 'Mando ' + (p.index + 1) });
    if (this.touch || 'ontouchstart' in window) d.push({ id: 'touch', name: 'Táctil' });
    return d;
  }
  // Comando de un dispositivo; basis: ejes de pantalla proyectados al suelo
  read(dev, basis) {
    const c = emptyCmd();
    let sx = 0,
      sy = 0;
    if (dev === 'kb1' || dev === 'kb2') {
      const b = this.bind[dev];
      const on = (k) => b[k].some((code) => this.down.has(code));
      sx = (on('right') ? 1 : 0) - (on('left') ? 1 : 0);
      sy = (on('up') ? 1 : 0) - (on('down') ? 1 : 0);
      const l = Math.hypot(sx, sy);
      if (l > 1) {
        sx /= l;
        sy /= l;
      }
      for (const k of Object.keys(ACTIONS_UI)) c[k] = on(k) ? 1 : 0;
    } else if (dev.startsWith('pad')) {
      const g = navigator.getGamepads?.()[+dev.slice(3)];
      if (g) {
        sx = g.axes[0] || 0;
        sy = -(g.axes[1] || 0);
        // zona muerta radial
        const l = Math.hypot(sx, sy);
        if (l < 0.18) sx = sy = 0;
        else {
          const k = Math.min(1, (l - 0.18) / 0.82) / l;
          sx *= k;
          sy *= k;
        }
        if (g.buttons[14]?.pressed) sx = -1;
        if (g.buttons[15]?.pressed) sx = 1;
        if (g.buttons[12]?.pressed) sy = 1;
        if (g.buttons[13]?.pressed) sy = -1;
        const b = this.bind.pad;
        for (const k of Object.keys(ACTIONS_UI))
          c[k] = (b[k] || []).some((i) => g.buttons[i]?.pressed || (g.buttons[i]?.value || 0) > 0.5) ? 1 : 0;
        // regate con el stick derecho
        const rx = g.axes[2] || 0,
          ry = g.axes[3] || 0;
        if (Math.hypot(rx, ry) > 0.75) c.skill = 1;
      }
    } else if (dev === 'touch' && this.touch) {
      sx = this.touch.stick.x;
      sy = this.touch.stick.y;
      for (const k of Object.keys(ACTIONS_UI)) c[k] = this.touch.btn[k] ? 1 : 0;
    }
    // pantalla → mundo
    if (basis) {
      c.mx = sx * basis.rx + sy * basis.ux;
      c.mz = sx * basis.rz + sy * basis.uz;
    } else {
      c.mx = sx;
      c.mz = -sy;
    }
    return c;
  }
  rumble(dev, strong = 0.6, ms = 120) {
    if (!dev?.startsWith('pad')) return;
    const g = navigator.getGamepads?.()[+dev.slice(3)];
    g?.vibrationActuator
      ?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 })
      .catch?.(() => {});
  }
  // Reasignar: la siguiente tecla pulsada se asigna a (esquema, acción)
  rebind(scheme, action, done) {
    this.capture = (code) => {
      this.bind[scheme][action] = [code];
      saveBindings(this.bind);
      done?.(code);
    };
  }
  reset() {
    this.bind = loadBindings();
    localStorage.removeItem(KEY);
    this.bind = { kb1: { ...DEFAULT_KEYS.kb1 }, kb2: { ...DEFAULT_KEYS.kb2 }, pad: { ...DEFAULT_PAD } };
  }
  // Controles táctiles: joystick a la izquierda y botones a la derecha.
  enableTouch(container) {
    if (this.touch) return this.touch;
    const el = document.createElement('div');
    el.className = 'rf-touch';
    el.innerHTML = `<div class="rf-stick"><div class="rf-knob"></div></div>
      <div class="rf-btns">
        <button data-k="sprint">Sprint</button><button data-k="lob">Alto</button><button data-k="through">Hueco</button>
        <button data-k="switch">Cambio</button><button data-k="pass">Pase</button><button data-k="shoot">Tiro</button>
      </div>`;
    container.appendChild(el);
    const stick = { x: 0, y: 0 };
    const btn = {};
    const base = el.querySelector('.rf-stick'),
      knob = el.querySelector('.rf-knob');
    let sid = null,
      cx = 0,
      cy = 0;
    const R = 50;
    base.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      sid = t.identifier;
      const r = base.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      e.preventDefault();
    });
    const move = (e) => {
      for (const t of e.changedTouches)
        if (t.identifier === sid) {
          let dx = t.clientX - cx,
            dy = t.clientY - cy;
          const l = Math.hypot(dx, dy);
          if (l > R) {
            dx *= R / l;
            dy *= R / l;
          }
          stick.x = dx / R;
          stick.y = -dy / R;
          knob.style.transform = `translate(${dx}px,${dy}px)`;
        }
    };
    const end = (e) => {
      for (const t of e.changedTouches)
        if (t.identifier === sid) {
          sid = null;
          stick.x = stick.y = 0;
          knob.style.transform = '';
        }
    };
    addEventListener('touchmove', move, { passive: false });
    addEventListener('touchend', end);
    for (const b of el.querySelectorAll('button')) {
      const k = b.dataset.k;
      b.addEventListener('touchstart', (e) => {
        btn[k] = 1;
        e.preventDefault();
      });
      b.addEventListener('touchend', () => (btn[k] = 0));
    }
    this.touch = {
      stick,
      btn,
      el,
      dispose() {
        el.remove();
        removeEventListener('touchmove', move);
        removeEventListener('touchend', end);
      },
    };
    return this.touch;
  }
}
