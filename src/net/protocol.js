// Protocolo compartido cliente/servidor. Los comandos viajan empaquetados: [mx·100, mz·100, bits].
import { BTN, emptyCmd } from '../sim/match.js';

export const NET = {
  port: 8787,
  snapHz: 20, // instantáneas del servidor
  sendRedundancy: 6, // cada paquete repite las últimas N entradas (tolera pérdidas)
  maxPerTeam: 5,
  maxPending: 40, // ticks de predicción como máximo (≈0,67 s)
};
export const QUICK_CHAT = ['¡Pásala!', '¡Tira!', '¡Atrás, defended!', '¡Bien jugado!', '¡Uy!', '¡Vamos!'];

export function packCmd(c) {
  let bits = 0;
  BTN.forEach((k, i) => {
    if (c[k]) bits |= 1 << i;
  });
  return [Math.round((c.mx || 0) * 100), Math.round((c.mz || 0) * 100), bits];
}
export function unpackCmd(a) {
  const c = emptyCmd();
  if (!a) return c;
  c.mx = a[0] / 100;
  c.mz = a[1] / 100;
  BTN.forEach((k, i) => (c[k] = a[2] & (1 << i) ? 1 : 0));
  return c;
}
export function roomCode(rnd = Math.random) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += A[Math.floor(rnd() * A.length)];
  return s;
}
// Estado para enviar: el partido completo (serializable) sin la caché interna de la IA.
export function stateForWire(m) {
  const { _samples, events, ...rest } = m;
  void _samples;
  void events;
  return rest;
}
