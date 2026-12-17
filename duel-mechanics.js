const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const SLIDE_DURATION = 1.15;
// Time in seconds since input. Recovery occupies the end of the action.
export function slidePhase(remaining) {
  let elapsed = SLIDE_DURATION - remaining;
  if (remaining <= 0) return 'listo';
  if (elapsed < 0.12) return 'preparación';
  if (elapsed < 0.72) return 'deslizamiento';
  return 'incorporación';
}
export function slideSpeed(remaining, initial) {
  let elapsed = SLIDE_DURATION - remaining;
  if (elapsed < 0.12) return initial * 0.25;
  if (elapsed < 0.72) return initial * Math.max(0.15, 1 - (elapsed - 0.12) * 1.35);
  return 0;
}
export function slideExtension(remaining) {
  let t = SLIDE_DURATION - remaining;
  if (t < 0.12 || t >= 0.72) return 0;
  return clamp((t - 0.12) / 0.16, 0, 1) * clamp((0.72 - t) / 0.18, 0, 1);
}
export function resolveSlide({ ballDistance, bodyDistance, alignment, behind, quality, random }) {
  if (bodyDistance < 0.9 && behind) return 'falta';
  if (ballDistance <= 0.62 && alignment > 0.15)
    return random < clamp(0.38 + (quality - 0.7) * 0.4, 0.25, 0.6) ? 'robo' : 'desvío';
  if (bodyDistance < 0.9 && (alignment < 0.15 || ballDistance > 1.1)) return 'falta';
  return 'sin contacto';
}
export function shieldStealFactor({ quality, behind }) {
  return behind ? clamp(0.72 - (quality - 0.7) * 0.25, 0.58, 0.78) : 0.94;
}
export function feintStealFactor({ remaining, quality }) {
  if (remaining <= 0) return 1;
  return clamp(0.9 - (quality - 0.7) * 0.2, 0.78, 0.96);
}
