// Shared, independently testable mechanics. Pitch coordinates are metres and seconds.
export function rollingVelocity(vx, vz, dt, deceleration = 3.1) {
  const speed = Math.hypot(vx, vz);
  if (speed < 1e-8) return { x: 0, z: 0 };
  const next = Math.max(0, speed - deceleration * dt),
    scale = next / speed;
  return { x: vx * scale, z: vz * scale };
}
// Closest point of a swept ball on its path to a player's centre.
export function sweptContact(start, end, player, radius = 0.62, maxHeight = 1.75) {
  const dx = end.x - start.x,
    dz = end.z - start.z,
    l2 = dx * dx + dz * dz;
  const t =
    l2 > 1e-12 ? Math.max(0, Math.min(1, ((player.x - start.x) * dx + (player.z - start.z) * dz) / l2)) : 0;
  const x = start.x + dx * t,
    z = start.z + dz * t,
    y = start.y + (end.y - start.y) * t;
  return Math.hypot(x - player.x, z - player.z) <= radius && y <= maxHeight ? t : null;
}

// Tunable approximations in SI units. The game's .20 m collision/visual radius is
// intentionally larger than a regulation ball, while the aerodynamic area uses .11 m.
export const BALL_PHYSICS = Object.freeze({
  mass: 0.43,
  radius: 0.2,
  aerodynamicRadius: 0.11,
  gravity: 9.81,
  dynamicFriction: 0.2,
  staticFriction: 0.35,
  rollingResistance: 0.17,
  restitution: 0.28,
  airDensity: 1.225,
  dragCoefficient: 0.25,
  magnusScale: 0.5,
  maxLiftCoefficient: 0.25,
  airAngularDrag: 0.18,
  groundSpinDrag: 0.7,
});
// Integrates drag/Magnus while airborne, or friction/rolling resistance on turf.
// `velocity` is m/s and `spin` is rad/s, both in world axes.
export function ballForces(velocity, spin, dt, grounded, cfg = BALL_PHYSICS) {
  let { x: vx, y: vy, z: vz } = velocity,
    { x: wx, y: wy, z: wz } = spin;
  const m = cfg.mass,
    r = cfg.radius,
    g = cfg.gravity;
  if (grounded) {
    // Contact velocity v + omega cross (-r * up). Static friction holds the roll
    // if possible; otherwise kinetic friction transfers linear to angular momentum.
    const sx = vx + r * wz,
      sz = vz - r * wx,
      slip = Math.hypot(sx, sz),
      inertia = (2 / 3) * m * r * r;
    if (slip > 1e-8) {
      let wanted = slip / (1 / m + (r * r) / inertia),
        staticLimit = cfg.staticFriction * m * g * dt,
        impulse = wanted <= staticLimit ? wanted : Math.min(wanted, cfg.dynamicFriction * m * g * dt),
        jx = (-sx / slip) * impulse,
        jz = (-sz / slip) * impulse;
      vx += jx / m;
      vz += jz / m;
      wx -= (r * jz) / inertia;
      wz += (r * jx) / inertia;
    }
    const speed = Math.hypot(vx, vz),
      next = Math.max(0, speed - cfg.rollingResistance * g * dt),
      scale = speed > 1e-8 ? next / speed : 0;
    vx *= scale;
    vz *= scale;
    if (Math.hypot(vx + r * wz, vz - r * wx) < 0.08) {
      wx = vz / r;
      wz = -vx / r;
    }
    wy *= Math.exp(-cfg.groundSpinDrag * dt);
    vy = 0;
  } else {
    const speed = Math.hypot(vx, vy, vz),
      omega = Math.hypot(wx, wy, wz),
      area = Math.PI * cfg.aerodynamicRadius ** 2;
    if (speed > 1e-6) {
      let drag = ((0.5 * cfg.airDensity * area * cfg.dragCoefficient) / m) * speed,
        decay = Math.max(0, 1 - drag * dt);
      vx *= decay;
      vy *= decay;
      vz *= decay;
      // Magnus acceleration points along omega × v; zero for no spin/parallel axes.
      let cx = wy * vz - wz * vy,
        cy = wz * vx - wx * vz,
        cz = wx * vy - wy * vx,
        n = Math.hypot(cx, cy, cz);
      if (omega > 1e-6 && n > 1e-9) {
        let ratio = (cfg.aerodynamicRadius * omega) / speed,
          cl = Math.min(cfg.maxLiftCoefficient, cfg.magnusScale * ratio),
          a = (0.5 * cfg.airDensity * area * cl * speed * speed) / m;
        vx += (cx / n) * a * dt;
        vy += (cy / n) * a * dt;
        vz += (cz / n) * a * dt;
      }
    }
    const damping = Math.exp(-cfg.airAngularDrag * dt);
    wx *= damping;
    wy *= damping;
    wz *= damping;
  }
  return { velocity: { x: vx, y: vy, z: vz }, spin: { x: wx, y: wy, z: wz } };
}
export function groundBounce(verticalVelocity, restitution = BALL_PHYSICS.restitution) {
  return verticalVelocity < -0.65 ? -verticalVelocity * restitution : 0;
}
