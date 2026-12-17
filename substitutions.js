// A match roster uses one named bench; no return substitutions.
export const SUB_LIMIT = 5,
  WINDOW_LIMIT = 3;
export function createSubState() {
  return { used: [0, 0], windows: [0, 0], lastWindow: [null, null], pending: [], stoppageId: 0, history: [] };
}
export function canQueueSub(state, { team, out, incoming, halfTime = false }) {
  if (!out || !incoming || out.team !== team || incoming.team !== team)
    return 'Selecciona un titular y un suplente disponibles.';
  if (out.sentOff || out.replaced || incoming.status !== 'bench') return 'El jugador no está disponible.';
  if ((out.i === 0) !== (incoming.role === 'keeper'))
    return 'El portero debe cambiarse por el portero suplente.';
  if (state.pending.some((q) => q.team === team && (q.out === out || q.incoming === incoming)))
    return 'El jugador ya está incluido en un cambio pendiente.';
  if (state.used[team] + state.pending.filter((q) => q.team === team).length >= SUB_LIMIT)
    return 'Se han agotado los cinco cambios.';
  if (!halfTime && state.windows[team] >= WINDOW_LIMIT && state.lastWindow[team] !== state.stoppageId)
    return 'Se han agotado las tres ventanas.';
  return null;
}
export function commitSub(state, entry, halfTime = false) {
  let t = entry.team;
  if (!halfTime && state.lastWindow[t] !== state.stoppageId) {
    state.windows[t]++;
    state.lastWindow[t] = state.stoppageId;
  }
  state.used[t]++;
  state.history.push({
    team: t,
    out: entry.out.number,
    incoming: entry.incoming.number,
    halfTime,
    window: state.stoppageId,
  });
}
