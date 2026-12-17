// Arranque: renderer compartido, entrada, audio, menús y partido.
import * as THREE from 'three';
import './ui/style.css';
import { Menu } from './ui/menu.js';
import { MenuPreview } from './ui/preview.js';
import { Game } from './client/game.js';
import { InputHub } from './input/input.js';
import { AudioEngine } from './audio/audio.js';
import { OnlineUI } from './net/online-ui.js';

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
});
renderer.domElement.className = 'rf-canvas';
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);
const ui = document.createElement('div');
ui.className = 'rf-ui';
app.appendChild(ui);
const loading = document.createElement('div');
loading.className = 'rf-loading';
loading.innerHTML =
  '<div class="rf-logo">Real <span>Football</span></div><div class="bar"><i></i></div><div class="txt rf-note">Cargando…</div>';
app.appendChild(loading);
const setLoad = (p, txt) => {
  loading.style.display = 'flex';
  loading.querySelector('i').style.width = Math.round(p * 100) + '%';
  if (txt) loading.querySelector('.txt').textContent = txt;
};
addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));

const input = new InputHub();
const audio = new AudioEngine();
const preview = new MenuPreview(renderer);
let game = null;
let lastCfg = null;

const api = {
  input,
  audio,
  preview,
  async startMatch(cfg) {
    lastCfg = cfg;
    preview.stop();
    menu.hide();
    audio.start();
    audio.music(false);
    setLoad(0, 'Preparando el partido…');
    if ('ontouchstart' in window && cfg.humans.some((h) => h.device === 'touch' || h.device === 'kb1')) {
      input.enableTouch(ui);
      cfg.humans = cfg.humans.map((h, i) =>
        i === 0 && !input.pads().length ? { ...h, device: 'touch' } : h,
      );
    }
    game = new Game({
      renderer,
      container: app,
      config: cfg,
      input,
      audio,
      hooks: {
        onEnd: (res) => {
          const g = game;
          game = null;
          g.dispose();
          input.touch?.dispose();
          input.touch = null;
          preview.mode('menu');
          audio.music(true);
          menu.end(res, () => api.startMatch({ ...lastCfg, seed: Math.floor(Math.random() * 1e6) }));
        },
        onQuit: () => api.quit(),
      },
    });
    window.__rfGame = game; // para pruebas de navegador y medidas
    try {
      await game.init(setLoad);
    } catch (e) {
      console.error(e);
      setLoad(1, 'Error al cargar: ' + e.message);
      return;
    }
    loading.style.display = 'none';
    game.start();
  },
  quit() {
    if (game) {
      game.dispose();
      game = null;
    }
    input.touch?.dispose();
    input.touch = null;
    audio.music(true);
    menu.main();
  },
};
api.online = new OnlineUI(api);
const menu = new Menu(ui, api);
api.menu = menu;

(async () => {
  setLoad(0.05, 'Cargando futbolistas…');
  try {
    await preview.load((p) => setLoad(0.05 + p * 0.9, 'Cargando futbolistas…'));
  } catch (e) {
    setLoad(1, 'No se pudo cargar el modelo: ' + e.message);
    return;
  }
  loading.style.display = 'none';
  menu.main();
  // inicio directo para pruebas: ?play=f11&seed=1&ai=1
  const q = new URLSearchParams(location.search);
  if (q.get('play')) {
    const { loadTeams } = await import('./ui/teams.js');
    const t = loadTeams();
    api.startMatch({
      mode: q.get('play'),
      teams: [t[0], t[1]],
      humans: q.get('ai') ? [] : [{ device: 'kb1', team: 0, name: 'J1' }],
      difficulty: ['normal', 'normal'],
      quality: q.get('quality') || 'balanced',
      time: q.get('time') || 'noche',
      seed: +(q.get('seed') || 1),
      camera: q.get('cam') || undefined,
      intro: q.get('intro') === '1',
      replays: q.get('replays') !== '0',
    });
  }
})();
