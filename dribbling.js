// Four short, user-triggered approximations from the uploaded dribbling guide.
// No guaranteed success: ordinary movement, contact, fatigue and stealing still apply.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function makeDribble({
  index,
  quality = 0.75,
  direction = { x: 1, z: 0 },
  side = 1,
  random = Math.random(),
}) {
  let choices =
    index === 0
      ? ['recorte', 'amago']
      : index <= 4
        ? ['recorte', 'croqueta', 'amago']
        : ['bicicleta', 'croqueta', 'recorte', 'amago'];
  let type = choices[Math.min(choices.length - 1, Math.floor(clamp(random, 0, 0.99999) * choices.length))],
    n = Math.hypot(direction.x, direction.z) || 1;
  return {
    type,
    side: side < 0 ? -1 : 1,
    direction: { x: direction.x / n, z: direction.z / n },
    duration:
      (type === 'bicicleta' ? 0.62 : type === 'croqueta' ? 0.52 : 0.46) + (1 - clamp(quality, 0, 1)) * 0.12,
  };
}
export function dribbleFrame(move, remaining) {
  let progress = clamp(1 - remaining / move.duration, 0, 1),
    wave = Math.sin(Math.PI * progress),
    side = move.side,
    phase = progress < 0.42 ? -1 : 1,
    lateral;
  if (move.type === 'bicicleta') lateral = side * (progress < 0.42 ? -0.7 : 1.55) * wave;
  else if (move.type === 'croqueta') lateral = side * (progress < 0.48 ? -0.65 : 1.4) * wave;
  else if (move.type === 'recorte') lateral = side * 1.65 * wave;
  else lateral = side * (progress < 0.45 ? -1 : 1.3) * wave;
  return {
    lateral,
    ballOffset:
      side * (move.type === 'croqueta' ? phase * 0.2 : move.type === 'recorte' ? 0.18 : phase * 0.09) * wave,
    lean: side * (progress < 0.45 ? -0.17 : 0.12) * wave,
    leg: Math.sin(progress * Math.PI * (move.type === 'bicicleta' ? 2 : 1)) * 0.55,
  };
}
