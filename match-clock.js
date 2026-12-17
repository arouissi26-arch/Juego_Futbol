// This game's effective-play policy: the displayed match clock only runs while
// the ball is in play. A separate simulation clock continues to animate restarts.
export function matchClockRuns({ restart = null, halfBreak = 0, subStage = null, paused = false }) {
  return !paused && !restart && !(halfBreak > 0) && !subStage;
}
export function clockStopReason({ restart = null, halfBreak = 0, subStage = null, paused = false }) {
  if (paused) return 'PAUSA';
  if (halfBreak > 0) return 'DESCANSO';
  if (subStage) return 'SUSTITUCIÓN';
  if (!restart) return '';
  if (restart.type === 'SAQUE INICIAL') return 'COLOCACIÓN · SAQUE INICIAL';
  if (['TIRO LIBRE DIRECTO', 'TIRO LIBRE INDIRECTO', 'FUERA DE JUEGO', 'PENALTI'].includes(restart.type))
    return 'FALTA O REANUDACIÓN';
  return 'BALÓN FUERA DE JUEGO';
}
