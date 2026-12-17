// Conservative swept AABB in the horizontal plane. Never reject a segment that
// could intersect any object contained in the given horizontal reach.
export function sweptNearXZ(a, b, centre, reach) {
  return (
    Math.max(a.x, b.x) >= centre.x - reach &&
    Math.min(a.x, b.x) <= centre.x + reach &&
    Math.max(a.z, b.z) >= centre.z - reach &&
    Math.min(a.z, b.z) <= centre.z + reach
  );
}
