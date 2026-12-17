// Equipos ficticios por defecto y almacenamiento de equipos editados por el usuario.
// Los escudos por defecto se generan por código (team-atlas.js). Si el usuario importa un escudo,
// se guarda como data URL en localStorage: el juego solo lo muestra.
const KEY = 'rf.teams.v1';

export const DEFAULT_TEAMS = [
  {
    id: 'aur',
    name: 'Aurora del Puerto',
    short: 'AUR',
    sponsor: 'Lumen',
    pattern: 'liso',
    colors: {
      shirt: '#c8102e',
      shirt2: '#ffffff',
      shorts: '#ffffff',
      socks: '#c8102e',
      gk: '#1fbf6a',
      trim: '#f2c94c',
    },
  },
  {
    id: 'gal',
    name: 'Galerna Atlética',
    short: 'GAL',
    sponsor: 'Brisa',
    pattern: 'rayas',
    colors: {
      shirt: '#1d4ed8',
      shirt2: '#ffffff',
      shorts: '#0b1f4d',
      socks: '#1d4ed8',
      gk: '#f59e0b',
      trim: '#ffffff',
    },
  },
  {
    id: 'ce',
    name: 'Cerro Esmeralda',
    short: 'CES',
    sponsor: 'Altair',
    pattern: 'aros',
    colors: {
      shirt: '#0f7a3d',
      shirt2: '#f4f1de',
      shorts: '#0f7a3d',
      socks: '#f4f1de',
      gk: '#7c3aed',
      trim: '#f4f1de',
    },
  },
  {
    id: 'vol',
    name: 'Volcán Rojinegro',
    short: 'VOL',
    sponsor: 'Kalma',
    pattern: 'banda',
    colors: {
      shirt: '#111111',
      shirt2: '#e11d48',
      shorts: '#111111',
      socks: '#111111',
      gk: '#22d3ee',
      trim: '#e11d48',
    },
  },
  {
    id: 'sol',
    name: 'Solana Dorada',
    short: 'SOL',
    sponsor: 'Mirlo',
    pattern: 'cuello',
    colors: {
      shirt: '#f5c400',
      shirt2: '#0a2b6b',
      shorts: '#0a2b6b',
      socks: '#f5c400',
      gk: '#ef4444',
      trim: '#0a2b6b',
    },
  },
  {
    id: 'nie',
    name: 'Niebla Celeste',
    short: 'NIE',
    sponsor: 'Nimbo',
    pattern: 'degradado',
    colors: {
      shirt: '#7cc6f2',
      shirt2: '#1e3a8a',
      shorts: '#ffffff',
      socks: '#7cc6f2',
      gk: '#111827',
      trim: '#ffffff',
    },
  },
  {
    id: 'mar',
    name: 'Marea Violeta',
    short: 'MAR',
    sponsor: 'Nexo',
    pattern: 'mangas',
    colors: {
      shirt: '#6d28d9',
      shirt2: '#fde68a',
      shorts: '#4c1d95',
      socks: '#6d28d9',
      gk: '#16a34a',
      trim: '#fde68a',
    },
  },
  {
    id: 'can',
    name: 'Cantera Naranja',
    short: 'CAN',
    sponsor: 'Trébol',
    pattern: 'liso',
    colors: {
      shirt: '#f97316',
      shirt2: '#1f2937',
      shorts: '#1f2937',
      socks: '#f97316',
      gk: '#0ea5e9',
      trim: '#1f2937',
    },
  },
];

const FIRST = [
  'Álex',
  'Bruno',
  'Ciro',
  'Dani',
  'Elio',
  'Fabio',
  'Gael',
  'Hugo',
  'Iker',
  'Joel',
  'Kilian',
  'Leo',
  'Marco',
  'Nil',
  'Óscar',
  'Pau',
  'Quim',
  'Raúl',
  'Saúl',
  'Teo',
  'Unai',
  'Víctor',
  'Yago',
  'Zeno',
];
const LAST = [
  'Arbeloa',
  'Bastida',
  'Cuenca',
  'Daroca',
  'Escrivá',
  'Ferrol',
  'Galindo',
  'Hervás',
  'Iturbe',
  'Jódar',
  'Lastra',
  'Montoro',
  'Nieva',
  'Olmedo',
  'Padrón',
  'Quesada',
  'Riaño',
  'Salcedo',
  'Tejada',
  'Ugarte',
  'Valdés',
  'Zamora',
  'Aranda',
  'Belmonte',
  'Cifuentes',
  'Durán',
  'Echarri',
  'Frías',
  'Goñi',
  'Huete',
  'Illán',
  'Lozano',
];

export function rosterFor(team, n = 16) {
  let s = [...team.id].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381);
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const used = new Set();
  const out = [];
  for (let i = 0; i < n; i++) {
    let last;
    do last = LAST[Math.floor(rnd() * LAST.length)];
    while (used.has(last));
    used.add(last);
    out.push({
      name: FIRST[Math.floor(rnd() * FIRST.length)] + ' ' + last,
      short: last,
      number: i === 0 ? 1 : ([2, 3, 4, 5, 6, 8, 10, 7, 9, 11, 13, 14, 15, 16, 17, 18][i - 1] ?? i + 1),
      skin: Math.floor(rnd() * 6),
      hair: Math.floor(rnd() * 10),
      hairColor: Math.floor(rnd() * 6),
      beard: rnd() < 0.3,
      build: Math.floor(rnd() * 4),
      face: Math.floor(rnd() * 4),
      boots: Math.floor(rnd() * 22),
      foot: rnd() < 0.22 ? 'L' : 'R',
      quality: 0.55 + rnd() * 0.4,
      longSleeves: rnd() < 0.12,
      lowSocks: rnd() < 0.15,
      wristbands: rnd() < 0.2,
      headband: rnd() < 0.08,
    });
  }
  return out;
}

export function loadTeams() {
  try {
    const custom = JSON.parse(localStorage.getItem(KEY) || '[]');
    const map = new Map(DEFAULT_TEAMS.map((t) => [t.id, t]));
    for (const t of custom) map.set(t.id, t);
    return [...map.values()];
  } catch {
    return DEFAULT_TEAMS.slice();
  }
}
export function saveTeam(team) {
  const custom = JSON.parse(localStorage.getItem(KEY) || '[]').filter((t) => t.id !== team.id);
  custom.push(team);
  localStorage.setItem(KEY, JSON.stringify(custom));
}
export function deleteTeam(id) {
  const custom = JSON.parse(localStorage.getItem(KEY) || '[]').filter((t) => t.id !== id);
  localStorage.setItem(KEY, JSON.stringify(custom));
}
