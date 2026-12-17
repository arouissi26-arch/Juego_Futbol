// Pruebas de la simulación nueva (src/sim): determinismo, partidos IA contra IA por modo y semilla,
// fotograma de contacto exacto, separación mínima entre compañeros y efecto de la dificultad.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, cloneMatch, DT } from '../../src/sim/match.js';
import { ACTIONS } from '../../src/sim/actions.js';
import { MODE_ORDER, MODES } from '../../src/modes/modes.js';

const snapshot = (m) =>
  JSON.stringify({
    t: m.tick,
    b: m.ball,
    s: m.score,
    p: m.players.map((p) => [p.x, p.z, p.vx, p.vz, p.yaw, p.act?.type]),
  });

test('misma semilla ⇒ mismo partido; otra semilla ⇒ otro partido', () => {
  const a = createMatch({ mode: 'f11', seed: 7 });
  const b = createMatch({ mode: 'f11', seed: 7 });
  const c = createMatch({ mode: 'f11', seed: 8 });
  for (let i = 0; i < 4000; i++) {
    step(a);
    step(b);
    step(c);
  }
  assert.equal(snapshot(a), snapshot(b));
  assert.notEqual(snapshot(a), snapshot(c));
});

test('el estado es serializable: clonar a mitad y seguir da lo mismo', () => {
  const a = createMatch({ mode: 'sala', seed: 3 });
  for (let i = 0; i < 2500; i++) step(a);
  const b = cloneMatch(a);
  for (let i = 0; i < 2500; i++) {
    step(a);
    step(b);
  }
  assert.equal(snapshot(a), snapshot(b));
});

function playFull(mode, seed) {
  const m = createMatch({ mode, seed });
  const md = m.mode;
  const st = {
    kicks: 0,
    goals: 0,
    outside: 0,
    maxRestart: 0,
    nan: false,
    walls: 0,
    sepViol: 0,
    sepChecks: 0,
    contactErr: 0,
    contacts: 0,
    fouls: 0,
    idle: 0,
    maxIdle: 0,
  };
  const limit = 60 * 60 * 15;
  while (m.phase !== 'end' && m.tick < limit) {
    const acts = m.players.map((p) => p.act && { type: p.act.type, t: p.act.t, fired: p.act.fired });
    const bv = [m.ball.vx, m.ball.vy, m.ball.vz];
    step(m);
    for (const e of m.events) {
      if (e.t === 'kick') {
        st.kicks++;
        // la acción del pateador cruzó su instante de contacto en ESTE tick
        const prev = acts[e.p];
        const now = m.players[e.p].act;
        const c = ACTIONS[now?.type]?.contact;
        st.contacts++;
        if (!prev || prev.fired || !(prev.t < c && now.t >= c - 1e-9 && now.t - c < DT + 1e-9))
          st.contactErr++;
        // y la velocidad del balón cambió en ese mismo tick
        if (Math.hypot(m.ball.vx - bv[0], m.ball.vy - bv[1], m.ball.vz - bv[2]) < 0.5) st.contactErr++;
      }
      if (e.t === 'goal') st.goals++;
      if (e.t === 'wall') st.walls++;
      if (e.t === 'foul') st.fouls++;
    }
    const b = m.ball;
    if (![b.x, b.y, b.z, b.vx, b.vy, b.vz].every(Number.isFinite)) st.nan = true;
    const loose = m.phase === 'play' && b.owner < 0 && b.held < 0 && Math.hypot(b.vx, b.vz) < 0.2;
    st.idle = loose ? st.idle + 1 : 0;
    st.maxIdle = Math.max(st.maxIdle, st.idle);
    if (m.phase === 'restart') st.maxRestart = Math.max(st.maxRestart, m.phaseT);
    for (const p of m.players) {
      if (p.off) continue;
      if (Math.abs(p.x) > md.length / 2 + 3.5 || Math.abs(p.z) > md.width / 2 + 3.5) st.outside++;
    }
    // separación dura entre compañeros de IA que no disputan el balón
    if (m.phase === 'play' && m.tick % 10 === 0) {
      for (const p of m.players)
        for (const q of m.players) {
          if (q.i <= p.i || p.team !== q.team || p.off || q.off) continue;
          if (Math.hypot(p.x - b.x, p.z - b.z) < 2 || Math.hypot(q.x - b.x, q.z - b.z) < 2) continue;
          st.sepChecks++;
          if (Math.hypot(p.x - q.x, p.z - q.z) < md.minTeammate - 0.15) st.sepViol++;
        }
    }
  }
  return { m, st };
}

for (const mode of MODE_ORDER) {
  for (const seed of [1, 2, 3]) {
    test(`IA contra IA: ${MODES[mode].name}, semilla ${seed}`, () => {
      const { m, st } = playFull(mode, seed);
      assert.equal(m.phase, 'end', 'el partido termina');
      assert.ok(!st.nan, 'el balón nunca es NaN');
      assert.equal(st.outside, 0, 'nadie sale del recinto');
      assert.ok(st.maxRestart < 10, `ninguna reanudación se atasca (máx ${st.maxRestart.toFixed(1)} s)`);
      assert.ok(st.maxIdle < 60 * 6, `el balón no se queda muerto (${(st.maxIdle / 60).toFixed(1)} s)`);
      assert.ok(st.kicks > (mode === 'm1' ? 10 : 30), `hay juego (${st.kicks} golpeos)`);
      assert.equal(
        st.contactErr,
        0,
        `el balón sale exactamente en el fotograma de contacto (${st.contactErr}/${st.contacts})`,
      );
      assert.ok(
        st.sepViol / Math.max(1, st.sepChecks) < 0.01,
        `separación entre compañeros (${st.sepViol}/${st.sepChecks})`,
      );
      if (mode === 'm1') assert.ok(st.walls > 0, '1v1 con paredes');
      if (!MODES[mode].fouls) assert.equal(st.fouls, 0, 'sin faltas en este modo');
      if (MODES[mode].firstTo)
        assert.ok(m.score[0] <= MODES[mode].firstTo && m.score[1] <= MODES[mode].firstTo);
    });
  }
}

test('el balón tiene el radio reglamentario de cada modo', () => {
  assert.equal(createMatch({ mode: 'f11' }).bc.r, 0.11);
  assert.equal(createMatch({ mode: 'sala' }).bc.r, 0.1);
  assert.ok(
    createMatch({ mode: 'sala' }).bc.rest < createMatch({ mode: 'f11' }).bc.rest,
    'el de sala bota menos',
  );
});

test('la dificultad es solo un perfil: leyenda gana a fácil en media', () => {
  let diff = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const m = createMatch({ mode: 'm2', seed, difficulty: ['leyenda', 'facil'] });
    while (m.phase !== 'end' && m.tick < 60 * 60 * 10) step(m);
    diff += m.score[0] - m.score[1];
  }
  assert.ok(diff > 0, `diferencia de goles acumulada ${diff}`);
});
