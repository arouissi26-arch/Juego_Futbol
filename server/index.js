// Servidor online autoritativo (Node + ws). Salas con código, hasta 5 personas por equipo (5 contra 5 reales),
// simulación a 60 Hz en el servidor, instantáneas a 20 Hz, reconexión con token y chat rápido.
// Uso: npm run server  (puerto 8787 o PORT)
import { WebSocketServer } from 'ws';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createMatch, step } from '../src/sim/match.js';
import { MODES } from '../src/modes/modes.js';
import { DEFAULT_TEAMS, rosterFor } from '../src/ui/teams.js';
import { NET, unpackCmd, roomCode, stateForWire, QUICK_CHAT } from '../src/net/protocol.js';

// Nombres: solo letras, números, espacio y - _ . (se muestran a los demás jugadores)
export function cleanName(n) {
  const c = String(n ?? '')
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .trim()
    .slice(0, 16);
  return c || 'Jugador';
}

export function startServer({ port = +process.env.PORT || NET.port, log = console.log } = {}) {
  const rooms = new Map();
  const http = createServer((req, res) => {
    // comprobación de salud y listado mínimo (sin datos personales)
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
  });
  // maxPayload: los mensajes del juego ocupan bytes; nada legítimo se acerca a 16 KiB
  const wss = new WebSocketServer({
    server: http,
    maxPayload: 16 * 1024,
    perMessageDeflate: { threshold: 512 },
  });
  const send = (ws, msg) => ws && ws.readyState === 1 && ws.send(JSON.stringify(msg));

  function lobby(room) {
    const msg = {
      t: 'lobby',
      code: room.code,
      host: room.host,
      mode: room.mode,
      teams: room.teams,
      minutes: room.minutes,
      started: !!room.match,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        team: p.team,
        slot: p.slot,
        online: !!p.ws,
      })),
    };
    for (const p of room.players) send(p.ws, msg);
  }

  function freeSlot(room, team) {
    const n = MODES[room.mode].players;
    const used = new Set(room.players.filter((p) => p.team === team).map((p) => p.slot));
    // la portería se ocupa la última si hay porteros (salvo que alguien la pida)
    const order = [...Array(n).keys()];
    if (MODES[room.mode].keepers) order.push(order.shift());
    return order.find((s) => !used.has(s)) ?? -1;
  }

  function startMatch(room) {
    const teams = room.teams.map((id) => DEFAULT_TEAMS.find((t) => t.id === id) || DEFAULT_TEAMS[0]);
    const humans = room.players.map((p, k) => {
      p.human = k;
      p.lastSeq = 0;
      p.cmd = null;
      return { slot: k, team: p.team, fixed: p.team * MODES[room.mode].players + p.slot, away: !p.ws };
    });
    room.match = createMatch({
      mode: room.mode,
      options: room.minutes ? { minutes: room.minutes } : {},
      seed: (Math.random() * 1e9) | 0,
      rosters: teams.map((t) => rosterFor(t)),
      humans,
      difficulty: ['normal', 'normal'],
    });
    room.tick = 0;
    const state = stateForWire(room.match);
    for (const p of room.players)
      send(p.ws, {
        t: 'start',
        you: p.human,
        team: p.team,
        teams: room.teams,
        mode: room.mode,
        state,
        tick: room.match.tick,
      });
    room.timer = setInterval(() => roomLoop(room), 1000 / 60);
    room.last = performance.now();
    room.acc = 0;
    log(`[sala ${room.code}] empieza ${room.mode} con ${room.players.length} personas`);
  }

  function roomLoop(room) {
    const now = performance.now();
    room.acc += Math.min(250, now - room.last);
    room.last = now;
    const m = room.match;
    let n = 0;
    while (room.acc >= 1000 / 60 && n < 8) {
      room.acc -= 1000 / 60;
      n++;
      const cmds = room.players.map((p) => {
        // entrada para este tick: la siguiente en cola; si falta, se repite la última conocida
        const q = p.queue || [];
        if (q.length) {
          const [seq, c] = q.shift();
          p.lastSeq = seq;
          p.cmd = c;
        }
        return unpackCmd(p.cmd);
      });
      step(m, cmds);
      if (m.tick % Math.round(60 / NET.snapHz) === 0) {
        const state = stateForWire(m);
        for (const p of room.players)
          if (p.ws) send(p.ws, { t: 'snap', tick: m.tick, ack: p.lastSeq, state });
      }
      if (m.phase === 'end' && !room.ended) {
        room.ended = true;
        for (const p of room.players) send(p.ws, { t: 'end', score: m.score, stats: m.stats });
        setTimeout(() => endRoom(room), 3000);
        break;
      }
    }
  }
  function endRoom(room) {
    clearInterval(room.timer);
    room.timer = null;
    room.match = null;
    room.ended = false;
    lobby(room);
  }

  wss.on('connection', (ws) => {
    let me = null;
    let room = null;
    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (msg.t === 'ping') return send(ws, { t: 'pong', c: msg.c });
      if (msg.t === 'create' || msg.t === 'join') {
        if (msg.t === 'create') {
          let code;
          do code = roomCode();
          while (rooms.has(code));
          room = {
            code,
            host: null,
            mode: MODES[msg.mode] ? msg.mode : 'sala',
            teams: ['aur', 'gal'],
            minutes: 4,
            players: [],
            match: null,
          };
          rooms.set(code, room);
        } else {
          room = rooms.get(String(msg.code || '').toUpperCase());
          if (!room) return send(ws, { t: 'error', msg: 'No existe ninguna sala con ese código.' });
          if (room.match) return send(ws, { t: 'error', msg: 'El partido ya ha empezado.' });
        }
        const per = Math.min(NET.maxPerTeam, MODES[room.mode].players);
        const counts = [0, 1].map((t) => room.players.filter((p) => p.team === t).length);
        if (counts[0] >= per && counts[1] >= per) return send(ws, { t: 'error', msg: 'La sala está llena.' });
        const team = counts[0] <= counts[1] && counts[0] < per ? 0 : 1;
        me = {
          id: randomBytes(4).toString('hex'),
          token: randomBytes(12).toString('hex'),
          name: cleanName(msg.name),
          team,
          slot: -1,
          ws,
          queue: [],
        };
        me.slot = freeSlot(room, team);
        room.players.push(me);
        if (!room.host) room.host = me.id;
        send(ws, { t: 'welcome', id: me.id, token: me.token, code: room.code });
        return lobby(room);
      }
      if (msg.t === 'rejoin') {
        room = rooms.get(msg.code);
        me = room?.players.find((p) => p.token === msg.token);
        if (!me) return send(ws, { t: 'error', msg: 'No se pudo volver a la sala.' });
        me.ws = ws;
        me.queue = [];
        send(ws, { t: 'welcome', id: me.id, token: me.token, code: room.code });
        if (room.match) {
          room.match.humans[me.human].away = false;
          send(ws, {
            t: 'start',
            you: me.human,
            team: me.team,
            teams: room.teams,
            mode: room.mode,
            state: stateForWire(room.match),
            tick: room.match.tick,
            rejoin: true,
          });
          me.lastSeq = msg.seq || 0;
        }
        return lobby(room);
      }
      if (!me || !room) return;
      switch (msg.t) {
        case 'pick': {
          if (room.match) return;
          const team = msg.team === 1 ? 1 : 0;
          const per = Math.min(NET.maxPerTeam, MODES[room.mode].players);
          if (room.players.filter((p) => p.team === team && p !== me).length >= per) return;
          const n = MODES[room.mode].players;
          let slot = Number.isInteger(msg.slot) && msg.slot >= 0 && msg.slot < n ? msg.slot : -1;
          if (slot >= 0 && room.players.some((p) => p !== me && p.team === team && p.slot === slot))
            slot = -1;
          me.team = team;
          me.slot = slot >= 0 ? slot : ((me.slot = -1), freeSlot(room, team));
          return lobby(room);
        }
        case 'config':
          if (me.id !== room.host || room.match) return;
          if (MODES[msg.mode]) {
            room.mode = msg.mode;
            for (const p of room.players) p.slot = -1;
            for (const p of room.players) p.slot = freeSlot(room, p.team);
          }
          if (Array.isArray(msg.teams)) room.teams = msg.teams.slice(0, 2).map(String);
          if (msg.minutes) room.minutes = Math.max(1, Math.min(20, +msg.minutes));
          return lobby(room);
        case 'start':
          if (me.id !== room.host || room.match) return;
          return startMatch(room);
        case 'in': {
          // entradas con número de secuencia; se descartan las ya procesadas o repetidas
          const last = me.queue.length ? me.queue[me.queue.length - 1][0] : me.lastSeq || 0;
          for (const [seq, c] of msg.cmds || []) if (seq > last) me.queue.push([seq, c]);
          // si el cliente va muy por delante, se recorta la cola (evita latencia acumulada)
          if (me.queue.length > 12) me.queue.splice(0, me.queue.length - 12);
          return;
        }
        case 'chat':
          if (QUICK_CHAT[msg.k] === undefined) return;
          for (const p of room.players) send(p.ws, { t: 'chat', from: me.name, team: me.team, k: msg.k });
          return;
      }
    });
    ws.on('close', () => {
      if (!me || !room) return;
      me.ws = null;
      if (room.match)
        room.match.humans[me.human].away = true; // la IA lo lleva mientras vuelve
      else {
        room.players = room.players.filter((p) => p !== me);
        if (room.host === me.id) room.host = room.players[0]?.id || null;
      }
      if (!room.players.some((p) => p.ws)) {
        const r = room;
        setTimeout(() => {
          if (!r.players.some((p) => p.ws)) {
            clearInterval(r.timer);
            rooms.delete(r.code);
          }
        }, 60000);
      }
      lobby(room);
    });
  });
  return new Promise((res) =>
    http.listen(port, () =>
      res({
        port: http.address().port,
        close: () => (wss.close(), http.close(), rooms.forEach((r) => clearInterval(r.timer))),
        rooms,
      }),
    ),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startServer().then(({ port }) => console.log(`Servidor de Real Football escuchando en el puerto ${port}`));
}
