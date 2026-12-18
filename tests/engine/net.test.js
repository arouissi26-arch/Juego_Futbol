// Online: 5 contra 5 con diez clientes reales contra el servidor autoritativo, con latencia simulada de
// 100 y 200 ms y un 2 % de pérdida de paquetes de entrada; y reconexión con token.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../../server/index.js';
import { NetClient } from '../../src/net/client.js';
import { emptyCmd } from '../../src/sim/match.js';

// WebSocket con retardo en ambos sentidos y pérdida de un % de los paquetes de entrada.
function laggy(delay, loss, seed = 1) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return class LaggyWS {
    constructor(url) {
      this.ws = new WebSocket(url);
      this.ws.on('open', () => this.onopen?.());
      this.ws.on('close', () => this.onclose?.());
      this.ws.on('error', (e) => this.onerror?.(e));
      this.ws.on('message', (d) => setTimeout(() => this.onmessage?.({ data: d.toString() }), delay / 2));
    }
    get readyState() {
      return this.ws.readyState;
    }
    send(d) {
      if (loss && d.includes('"t":"in"') && rnd() < loss) return;
      setTimeout(() => this.ws.readyState === 1 && this.ws.send(d), delay / 2);
    }
    close() {
      this.ws.close();
    }
  };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('tiempo agotado');
    await wait(10);
  }
};

async function playOnline(delay, loss) {
  const srv = await startServer({ port: 0, log: () => {} });
  const url = `ws://127.0.0.1:${srv.port}`;
  const WS = laggy(delay, loss);
  const clients = [];
  try {
    for (let i = 0; i < 10; i++) {
      const c = new NetClient(url, { WebSocketImpl: WS, name: 'J' + (i + 1), storage: null });
      await c.connect();
      clients.push(c);
    }
    clients[0].create('sala');
    await until(() => clients[0].code);
    for (const c of clients.slice(1)) c.join(clients[0].code);
    await until(() => clients[0].lobby?.players.length === 10);
    const lob = clients[0].lobby;
    const per = [0, 1].map((t) => lob.players.filter((p) => p.team === t));
    assert.equal(per[0].length, 5, '5 personas en el equipo local');
    assert.equal(per[1].length, 5, '5 personas en el visitante');
    for (const t of per)
      assert.equal(new Set(t.map((p) => p.slot)).size, 5, 'cada persona tiene una posición distinta');
    clients[0].start();
    await until(() => clients.every((c) => c.sim));
    const room = [...srv.rooms.values()][0];
    const me = clients[3];
    const myPlayer = () => room.match.players[room.match.humans[me.you].fixed];
    const x0 = myPlayer().x;
    const dir = Math.sign(-x0) || 1; // correr hacia el centro
    // 3 s de juego: el cliente 3 corre en una dirección, el resto se queda quieto
    const errs = [];
    for (let k = 0; k < 180; k++) {
      for (const c of clients) {
        const cmd = emptyCmd();
        if (c === me) cmd.mx = dir;
        c.step(cmd);
      }
      if (k % 20 === 19 && me.sim) {
        const local = me.sim.players[me.sim.humans[me.you].fixed];
        const srvP = myPlayer();
        errs.push(Math.hypot(local.x - srvP.x, local.z - srvP.z));
      }
      await wait(1000 / 60);
    }
    await wait(delay + 100);
    const moved = (myPlayer().x - x0) * dir;
    // al dejar de moverse, la predicción debe converger con el servidor (reconciliación correcta)
    for (let k = 0; k < 70; k++) {
      for (const c of clients) c.step(emptyCmd());
      await wait(1000 / 60);
    }
    const local = me.sim.players[me.sim.humans[me.you].fixed];
    const settle = Math.hypot(local.x - myPlayer().x, local.z - myPlayer().z);
    return { moved, errs, clients, room, srv, settle };
  } catch (e) {
    srv.close();
    for (const c of clients) c.close();
    throw e;
  }
}

for (const [delay, loss] of [
  [0, 0],
  [100, 0.02],
  [200, 0.02],
]) {
  test(`online 5 contra 5 con ${delay} ms de latencia y ${loss * 100} % de pérdida`, async () => {
    const { moved, errs, clients, room, srv, settle } = await playOnline(delay, loss);
    try {
      assert.ok(room.match.tick > 100, 'el servidor simula');
      assert.ok(moved > 6, `el servidor aplica las entradas del cliente (avanzó ${moved.toFixed(1)} m)`);
      // la predicción del jugador propio va por delante del servidor como mucho lo que dura el RTT
      const tol = 0.8 + (delay / 1000) * 8.5;
      const late = errs.slice(2);
      console.log(
        `# latencia ${delay} ms: avance ${moved.toFixed(1)} m, error de predicción medio ${(late.reduce((a, b) => a + b, 0) / late.length).toFixed(3)} m, máx ${Math.max(...late).toFixed(3)} m, ticks servidor ${room.match.tick}`,
      );
      const avg = late.reduce((a, b) => a + b, 0) / late.length;
      assert.ok(
        avg < tol,
        `predicción coherente con el servidor (error medio ${avg.toFixed(2)} m, tolerancia ${tol.toFixed(2)})`,
      );
      console.log(`# latencia ${delay} ms: diferencia final cliente-servidor ${settle.toFixed(3)} m`);
      assert.ok(settle < 0.5, `tras parar, cliente y servidor coinciden (${settle.toFixed(3)} m)`);
      assert.ok(
        clients.every((c) => c.corrections > 5),
        'todos reciben instantáneas',
      );
      assert.ok(
        clients.every((c) => c.pending.length < 40),
        'la cola de predicción no crece sin control',
      );
    } finally {
      srv.close();
      for (const c of clients) c.close();
    }
  });
}

test('reconexión: la IA lleva al jugador mientras está fuera y la persona lo recupera', async () => {
  const srv = await startServer({ port: 0, log: () => {} });
  const url = `ws://127.0.0.1:${srv.port}`;
  const a = new NetClient(url, { WebSocketImpl: WebSocket, name: 'A', storage: null });
  const b = new NetClient(url, { WebSocketImpl: WebSocket, name: 'B', storage: null });
  try {
    await a.connect();
    await b.connect();
    a.create('m2');
    await until(() => a.code);
    b.join(a.code);
    await until(() => a.lobby?.players.length === 2);
    a.start();
    await until(() => a.sim && b.sim);
    const room = [...srv.rooms.values()][0];
    b.ws.close(); // corte de red (no cierre voluntario)
    await until(() => room.match.humans[b.you].away === true);
    await until(() => b.sim && room.match.humans[b.you].away === false, 5000);
    for (let i = 0; i < 30; i++) {
      b.step(emptyCmd());
      a.step(emptyCmd());
      await wait(16);
    }
    assert.equal(room.match.humans[b.you].away, false);
  } finally {
    a.close();
    b.close();
    srv.close();
  }
});

test('los nombres de jugador se limpian en el servidor (sin HTML)', async () => {
  const { cleanName } = await import('../../server/index.js');
  assert.equal(cleanName('<svg/onload=x>'), 'svgonloadx');
  assert.equal(cleanName('  José_99 '), 'José_99');
  assert.equal(cleanName(''), 'Jugador');
  assert.ok(cleanName('a'.repeat(40)).length <= 16);
});
