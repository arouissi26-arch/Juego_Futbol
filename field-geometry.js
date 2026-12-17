// All dimensions are in metres. Lines are placed on their reference centre-lines.
export const PITCH = {
  length: 105,
  width: 68,
  halfLength: 52.5,
  halfWidth: 34,
  lineWidth: 0.12,
  centreRadius: 9.15,
  penaltyDepth: 16.5,
  penaltyHalfWidth: 20.16,
  goalAreaDepth: 5.5,
  goalAreaHalfWidth: 9.16,
  penaltySpotDistance: 11,
  cornerRadius: 1,
};
export function makeFieldMarkings() {
  const {
    halfLength: L,
    halfWidth: W,
    penaltyDepth: D,
    penaltyHalfWidth: PW,
    goalAreaDepth: G,
    goalAreaHalfWidth: GW,
    penaltySpotDistance: S,
    centreRadius: R,
    cornerRadius: C,
  } = PITCH;
  const lines = [
      [-L, -W, L, -W],
      [L, -W, L, W],
      [L, W, -L, W],
      [-L, W, -L, -W],
      [0, -W, 0, W],
    ],
    spots = [[0, 0]],
    arcs = [{ x: 0, z: 0, r: R, start: 0, end: Math.PI * 2 }];
  for (const side of [-1, 1]) {
    const goal = side * L,
      penalty = side * (L - D),
      small = side * (L - G),
      spot = side * (L - S),
      a = Math.acos((D - S) / R);
    lines.push(
      [goal, -PW, penalty, -PW],
      [penalty, -PW, penalty, PW],
      [penalty, PW, goal, PW],
      [goal, -GW, small, -GW],
      [small, -GW, small, GW],
      [small, GW, goal, GW],
    );
    spots.push([spot, 0]);
    arcs.push({ x: spot, z: 0, r: R, start: side > 0 ? Math.PI - a : -a, end: side > 0 ? Math.PI + a : a });
    for (const z of [-W, W]) {
      const start = side > 0 ? (z > 0 ? Math.PI : Math.PI / 2) : z > 0 ? -Math.PI / 2 : 0;
      arcs.push({ x: goal, z, r: C, start, end: start + Math.PI / 2 });
    }
  }
  return { lines, spots, arcs };
}
// Reserve a clear strip for paint so grass blades do not protrude through markings.
export function nearMarking(x, z, markings, margin = 0.16) {
  for (const [x1, z1, x2, z2] of markings.lines) {
    const dx = x2 - x1,
      dz = z2 - z1,
      t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - (x1 + t * dx), z - (z1 + t * dz)) < margin) return true;
  }
  for (const [sx, sz] of markings.spots) if (Math.hypot(x - sx, z - sz) < margin + 0.12) return true;
  for (const a of markings.arcs) {
    const dx = x - a.x,
      dz = z - a.z;
    if (Math.abs(Math.hypot(dx, dz) - a.r) >= margin) continue;
    let angle = Math.atan2(dz, dx),
      start = a.start,
      end = a.end;
    while (angle < start) angle += 2 * Math.PI;
    while (angle > end && angle - 2 * Math.PI >= start) angle -= 2 * Math.PI;
    if (angle >= start && angle <= end) return true;
  }
  return false;
}
