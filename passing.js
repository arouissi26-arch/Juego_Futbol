// Choose a receiving teammate without ever redirecting the pass behind the aim.
// All positions are two-dimensional coordinates in pitch metres.
export function assistedPassDirection(origin, aim, teammates, maxDistance = 35, assistance = 0.38) {
  const length = Math.hypot(aim.x, aim.z);
  const a = length > 1e-6 ? { x: aim.x / length, z: aim.z / length } : { x: 1, z: 0 };
  let best = null,
    bestScore = -Infinity;
  for (const teammate of teammates) {
    const dx = teammate.x - origin.x,
      dz = teammate.z - origin.z,
      dist = Math.hypot(dx, dz);
    if (dist < 2 || dist > maxDistance) continue;
    const ux = dx / dist,
      uz = dz / dist,
      dot = ux * a.x + uz * a.z;
    if (dot < 0.77) continue;
    const score = dot * 2.5 - (dist / maxDistance) * 0.45;
    if (score > bestScore) {
      bestScore = score;
      best = { ux, uz, teammate, distance: dist };
    }
  }
  if (!best) return { x: a.x, z: a.z, assisted: false };
  // Blend instead of snapping: the directional input remains dominant.
  const x = a.x * (1 - assistance) + best.ux * assistance,
    z = a.z * (1 - assistance) + best.uz * assistance,
    n = Math.hypot(x, z);
  return { x: x / n, z: z / n, assisted: true, distance: best.distance, teammate: best.teammate };
}
