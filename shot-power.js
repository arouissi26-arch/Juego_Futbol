// Charge saturates after 1.2 seconds; a tap still gives a usable minimum.
export function chargeFraction(seconds) {
  return Math.max(0, Math.min(1, seconds / 1.2));
}
export function chargedSpeed(min, max, seconds) {
  return min + (max - min) * chargeFraction(seconds);
}
// Charge after 1.4 s does not add power but may reduce accuracy.
export function overholdError(seconds, quality = 0.75) {
  return Math.max(0, Math.min(1, (seconds - 1.4) / 1.5)) * 0.12 * (1.2 - quality);
}
// Charge increases both speed and lift; high-power and overheld attempts lose accuracy.
export function shotParameters(key, seconds, quality = 0.75) {
  const charge = chargeFraction(seconds),
    power = chargedSpeed(key === 'b' ? 18 : 14, key === 'b' ? 34 : 29, seconds),
    lift = chargedSpeed(0.5, key === 'b' ? 7.2 : 6.2, seconds);
  const angularError = Math.min(
    0.22,
    overholdError(seconds, quality) + charge * charge * 0.035 * (1.25 - quality) + 0.008 * (1 - quality),
  );
  return { power, lift, angularError };
}
// Small aiming uncertainty; quality and tiredness affect execution, not player input ownership.
export function passAngularError(quality, stamina, seconds) {
  return Math.max(
    0.003,
    Math.min(0.055, 0.004 + (1 - quality) * 0.03 + (1 - stamina) * 0.015 + chargeFraction(seconds) * 0.008),
  );
}
