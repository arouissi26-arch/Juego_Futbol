// Cliente de red: sala, predicción local con la misma simulación determinista y reconciliación al llegar
// cada instantánea del servidor (se adopta su estado y se vuelven a simular las entradas aún no confirmadas).
import { step, emptyCmd } from '../sim/match.js';
import { NET, packCmd, unpackCmd } from './protocol.js';

export class NetClient {
  constructor(
    url,
    { WebSocketImpl = globalThis.WebSocket, name = 'Jugador', storage = globalThis.sessionStorage } = {},
  ) {
    this.url = url;
    this.WS = WebSocketImpl;
    this.name = name;
    this.storage = storage;
    this.handlers = {};
    this.sim = null;
    this.you = -1;
    this.seq = 0;
    this.pending = [];
    this.snap = null;
    this.rtt = 0;
    this.chat = [];
    this.lastScore = null;
    this.corrections = 0;
    this.closed = false;
  }
  on(ev, fn) {
    this.handlers[ev] = fn;
    return this;
  }
  emit(ev, x) {
    this.handlers[ev]?.(x);
  }
  connect() {
    return new Promise((res, rej) => {
      const ws = (this.ws = new this.WS(this.url));
      ws.onopen = () => {
        res(this);
        this.pingTimer = setInterval(() => this.send({ t: 'ping', c: Date.now() }), 1000);
      };
      ws.onerror = (e) => rej(e);
      ws.onmessage = (ev) =>
        this.onMessage(JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString()));
      ws.onclose = () => {
        clearInterval(this.pingTimer);
        if (!this.closed && this.code && this.token) this.reconnect();
        this.emit('close');
      };
    });
  }
  async reconnect(tries = 0) {
    this.emit('reconnecting', tries);
    await new Promise((r) => setTimeout(r, 1000));
    try {
      await this.connect();
      this.send({ t: 'rejoin', code: this.code, token: this.token, seq: this.seq });
    } catch {
      if (tries < 30) this.reconnect(tries + 1);
      else this.emit('error', 'No se pudo reconectar.');
    }
  }
  send(m) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }
  create(mode) {
    this.send({ t: 'create', mode, name: this.name });
  }
  join(code) {
    this.send({ t: 'join', code, name: this.name });
  }
  pick(team, slot) {
    this.send({ t: 'pick', team, slot });
  }
  config(c) {
    this.send({ t: 'config', ...c });
  }
  start() {
    this.send({ t: 'start' });
  }
  say(k) {
    this.send({ t: 'chat', k });
  }
  close() {
    this.closed = true;
    clearInterval(this.pingTimer);
    this.ws?.close();
  }
  onMessage(m) {
    switch (m.t) {
      case 'welcome':
        this.id = m.id;
        this.token = m.token;
        this.code = m.code;
        try {
          this.storage?.setItem('rf.net', JSON.stringify({ code: m.code, token: m.token }));
        } catch {
          /* sin almacenamiento */
        }
        break;
      case 'lobby':
        this.lobby = m;
        this.emit('lobby', m);
        break;
      case 'start':
        this.sim = m.state;
        this.sim.events = [];
        this.you = m.you;
        this.team = m.team;
        this.pending = [];
        this.lastScore = m.state.score.slice();
        this.emit('start', m);
        break;
      case 'snap':
        this.snap = m; // se aplica en el siguiente paso local
        break;
      case 'pong':
        this.rtt = Date.now() - m.c;
        this.emit('ping', this.rtt);
        break;
      case 'chat':
        this.emit('chat', m);
        break;
      case 'end':
        this.emit('end', m);
        break;
      case 'error':
        this.emit('error', m.msg);
        break;
    }
  }
  // Paso local a 60 Hz: aplica la última instantánea (reconciliación), predice con mi entrada y la envía.
  step(myCmd = emptyCmd()) {
    if (!this.sim) return null;
    const extraEvents = [];
    if (this.snap) {
      const s = this.snap;
      this.snap = null;
      const before = this.sim.score.slice();
      // adoptar el estado autoritativo
      const sim = s.state;
      sim.events = [];
      this.pending = this.pending.filter((p) => p.seq > s.ack);
      // volver a simular las entradas no confirmadas (los demás humanos repiten su última entrada)
      for (const p of this.pending) step(sim, this.cmdsFor(sim, p.cmd));
      this.corrections++;
      this.sim = sim;
      // si el servidor ha marcado un gol que la predicción no vio, se genera el evento
      for (const t of [0, 1])
        if (sim.score[t] > before[t]) {
          const g = sim.stats.goals[sim.stats.goals.length - 1];
          extraEvents.push({ t: 'goal', team: t, p: g?.p ?? -1, own: !!g?.own });
        }
    }
    // no adelantarse demasiado al servidor
    if (this.pending.length >= NET.maxPending) {
      this.sim.events = extraEvents;
      return this.sim;
    }
    this.seq++;
    const packed = packCmd(myCmd);
    this.pending.push({ seq: this.seq, cmd: myCmd, packed });
    const red = this.pending.slice(-NET.sendRedundancy).map((p) => [p.seq, p.packed]);
    this.send({ t: 'in', cmds: red });
    const scoreBefore = this.sim.score.slice();
    step(this.sim, this.cmdsFor(this.sim, myCmd));
    // un gol ya confirmado por el servidor no se repite
    this.sim.events = this.sim.events
      .filter((e) => e.t !== 'goal' || this.sim.score[e.team] > scoreBefore[e.team])
      .concat(extraEvents);
    return this.sim;
  }
  cmdsFor(sim, mine) {
    return sim.humans.map((h, k) => (k === this.you ? mine : unpackCmd(packCmd(h.prev || emptyCmd()))));
  }
}
