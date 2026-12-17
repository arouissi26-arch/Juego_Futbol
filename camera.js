// Broadcast camera, in metres. Pitch axes: x = long axis, z = touchline axis.
// Vertical angles are measured down from the horizon; distance is horizontal.
const rad = Math.PI / 180,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const CAMERA_LIMITS = Object.freeze({ x: 58.5, z: 40, minHeight: 14, maxHeight: 22, transition: 0.6 });
export const SET_PIECES = Object.freeze({
  'SAQUE DE BANDA': { height: 16, distance: 24.64, angle: 33 },
  CÓRNER: { height: 19, distance: 29.26, angle: 33 },
  'SAQUE DE PUERTA': { height: 19, distance: 29.26, angle: 33 },
  PENALTI: { height: 16, distance: 24.64, angle: 33 },
  'TIRO LIBRE DIRECTO': { height: 18, distance: 27.72, angle: 33 },
  'TIRO LIBRE INDIRECTO': { height: 18, distance: 27.72, angle: 33 },
  'FUERA DE JUEGO': { height: 18, distance: 27.72, angle: 33 },
  FALTA: { height: 18, distance: 27.72, angle: 33 },
});
export const smoothingFactor = (dt, speed = 2.8) => 1 - Math.exp(-Math.max(0, dt) * speed);
const point = (p) => p?.g?.position || p?.position || p;
export function actionCenter(ball, players, attack = 1) {
  let nearest = players
    .map(point)
    .filter(Boolean)
    .map((p, i) => ({ p, i, d: (p.x - ball.x) ** 2 + (p.z - ball.z) ** 2 }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, 6);
  let x = ball.x,
    z = ball.z;
  if (nearest.length) {
    let cx = 0,
      cz = 0;
    for (const n of nearest) {
      cx += n.p.x;
      cz += n.p.z;
    }
    x = 0.7 * ball.x + (0.3 * cx) / nearest.length;
    z = 0.7 * ball.z + (0.3 * cz) / nearest.length;
  }
  return { x: x + 4 * Math.sign(attack || 1), z, nearest: nearest.map((a) => a.p) };
}
function requiredFov(point, position, angle, aspect) {
  let a = angle * rad,
    forward = (position.y - point.y) * Math.sin(a) + (position.z - point.z) * Math.cos(a);
  if (forward <= 0.5) return 179;
  let vertical = (point.y - position.y) * Math.cos(a) + (position.z - point.z) * Math.sin(a);
  return (
    (2 *
      Math.atan(Math.max(Math.abs(vertical) / forward, Math.abs(point.x - position.x) / (forward * aspect))) *
      180) /
    Math.PI
  );
}
// A special corner view fits the corner taker and the entire penalty-area
// rectangle, including standing player height. It does not move the players.
function cornerPose(ball, restart, aspect, action, radius) {
  const side = Math.sign(ball.x) || 1,
    areaX = side * 36,
    goalX = side * 52.5,
    taker = point(restart.player) || ball;
  let points = [
    { x: ball.x, y: 0.2, z: ball.z },
    { x: taker.x, y: 0, z: taker.z },
    { x: taker.x, y: 2.2, z: taker.z },
  ];
  for (const x of [areaX, goalX])
    for (const z of [-20.16, 20.16]) for (const y of [0, 2.2]) points.push({ x, y, z });
  let xmin = Math.min(...points.map((p) => p.x)),
    xmax = Math.max(...points.map((p) => p.x)),
    zmin = Math.min(...points.map((p) => p.z)),
    zmax = Math.max(...points.map((p) => p.z));
  const look = { x: (xmin + xmax) / 2, y: 0.6, z: (zmin + zmax) / 2 },
    height = 22;
  function needed(position) {
    let fx = look.x - position.x,
      fy = look.y - position.y,
      fz = look.z - position.z,
      fl = Math.hypot(fx, fy, fz);
    fx /= fl;
    fy /= fl;
    fz /= fl;
    let rl = Math.hypot(fx, fz) || 1,
      rx = -fz / rl,
      rz = fx / rl,
      ux = -fy * rz,
      uy = rz * fx - rx * fz,
      uz = fy * rx;
    let max = 0;
    for (const p of points) {
      let dx = p.x - position.x,
        dy = p.y - position.y,
        dz = p.z - position.z,
        depth = dx * fx + dy * fy + dz * fz;
      if (depth <= 0.2) return 179;
      let h = dx * rx + dz * rz,
        v = dx * ux + dy * uy + dz * uz;
      max = Math.max(max, Math.abs(h) / (depth * Math.max(0.2, aspect)), Math.abs(v) / depth);
    }
    return (2 * Math.atan(max * 1.13) * 180) / Math.PI;
  }
  let best = null;
  for (let x of [look.x - 20, look.x - 10, look.x, look.x + 10, look.x + 20])
    for (let z of [-40, -30, -20, -10, 0, 10, 20, 30, 40]) {
      let position = { x: clamp(x, -CAMERA_LIMITS.x, CAMERA_LIMITS.x), y: height, z },
        fov = needed(position),
        angle = Math.atan2(height - look.y, Math.hypot(position.x - look.x, position.z - look.z)) / rad,
        score = fov + Math.max(0, 34 - angle) * 2;
      if (!best || score < best.score) best = { position, fov, score };
    }
  let fov = clamp(best.fov, 43, 135),
    horizontal = Math.hypot(best.position.x - look.x, best.position.z - look.z),
    angle = Math.atan2(best.position.y - look.y, horizontal) / rad;
  return {
    position: best.position,
    look,
    fov,
    angle,
    action,
    radius,
    desiredVisible: best.fov <= 135,
    setPiece: 'CÓRNER',
  };
}
function poseGoal({
  ball,
  players,
  attack = 1,
  velocity = { x: 0, z: 0 },
  restart = null,
  aspect = 16 / 9,
  view = 'tv',
}) {
  const action = actionCenter(ball, players, attack),
    ordered = players
      .map(point)
      .filter(Boolean)
      .map((p) => ({ p, d: Math.hypot(p.x - ball.x, p.z - ball.z) }))
      .sort((a, b) => a.d - b.d),
    radius = ordered[Math.min(7, ordered.length - 1)]?.d || 0;
  if (restart?.type === 'PENALTI') {
    let side = Math.sign(restart.x) || 1;
    return {
      position: { x: restart.x - side * 8, y: 3.3, z: 0 },
      look: { x: side * 52.5, y: 1, z: 0 },
      fov: aspect < 1 ? 78 : 52,
      angle: 8,
      action,
      radius,
      desiredVisible: true,
      setPiece: 'PENALTI CINEMÁTICO',
    };
  }
  if (restart?.manualFree) {
    let side = Math.sign(attack) || 1,
      dx = side * 52.5 - ball.x,
      dz = -ball.z,
      dist = Math.hypot(dx, dz) || 1,
      fx = dx / dist,
      fz = dz / dist;
    let position = { x: ball.x - fx * 8 - fz * 2.1, y: 3.3, z: ball.z - fz * 8 + fx * 2.1 },
      look = { x: ball.x + fx * Math.min(18, dist), y: 1.2, z: ball.z + fz * Math.min(18, dist) };
    return {
      position,
      look,
      fov: aspect < 1 ? 78 : 58,
      angle: 8,
      action,
      radius,
      desiredVisible: true,
      setPiece: 'FALTA MANUAL',
    };
  }
  if (restart?.type === 'CÓRNER' && restart.manualCorner) {
    let sx = Math.sign(ball.x) || 1,
      sz = Math.sign(ball.z) || 1;
    let position = { x: ball.x + sx * 4.8, y: 3.6, z: ball.z + sz * 7.8 },
      look = { x: ball.x - sx * 5, y: 1.0, z: ball.z - sz * 14 };
    return {
      position,
      look,
      fov: aspect < 1 ? 78 : 62,
      angle: 10,
      action,
      radius,
      desiredVisible: true,
      setPiece: 'CÓRNER MANUAL',
    };
  }
  if (restart?.type === 'CÓRNER') return cornerPose(ball, restart, aspect, action, radius);
  let spread = clamp((radius - 12) / 25, 0, 1),
    speed = clamp((Math.hypot(velocity.x || 0, velocity.z || 0) - 7) / 18, 0, 1);
  let height =
      view === 'tactical'
        ? 21 + Math.max(spread, speed * 0.65)
        : view === 'close'
          ? 12 + 5 * Math.max(spread, speed * 0.65)
          : 14 + 8 * Math.max(spread, speed * 0.65),
    angle = view === 'tactical' ? 47 : view === 'close' ? 29 : 33,
    lookX = action.x,
    lookZ = action.z,
    config = restart && SET_PIECES[restart.type],
    fitPoints = [];
  if (config) {
    height = config.height;
    angle = config.angle;
    let taker = point(restart.player) || ball,
      team = restart.team,
      receivers = players
        .filter((p) => p.team === team && p !== restart.player && p.i !== 0)
        .map(point)
        .sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z))
        .slice(0, 3);
    let cx = receivers.length ? receivers.reduce((n, p) => n + p.x, 0) / receivers.length : ball.x,
      cz = receivers.length ? receivers.reduce((n, p) => n + p.z, 0) / receivers.length : ball.z;
    lookX = 0.65 * ball.x + 0.35 * cx;
    lookZ = 0.65 * ball.z + 0.35 * cz;
    fitPoints = [taker, ...receivers];
  }
  // Near the touchline the camera has only six metres of legal room. Lower it
  // conservatively so the ball remains in the view without changing the horizon.
  height = Math.min(
    height,
    Math.max(
      view === 'close' ? 12 : CAMERA_LIMITS.minHeight,
      0.2 + (CAMERA_LIMITS.z - ball.z) * Math.tan(66 * rad),
    ),
  );
  let distance =
    config && Math.abs(height - config.height) < 1e-6 ? config.distance : height / Math.tan(angle * rad);
  let z = clamp(lookZ + distance, -CAMERA_LIMITS.z, CAMERA_LIMITS.z),
    depth = (height - (ball.y || 0.2)) * Math.sin(angle * rad) + (z - ball.z) * Math.cos(angle * rad),
    ballMargin = Math.max(0, depth * Math.tan(31 * rad) * aspect),
    x = clamp(clamp(lookX, ball.x - ballMargin, ball.x + ballMargin), -CAMERA_LIMITS.x, CAMERA_LIMITS.x),
    look = { x, y: 0, z: z - distance },
    position = { x, y: height, z };
  let fovs = ordered
      .map(({ p }) =>
        Math.max(
          requiredFov({ x: p.x, y: 0.1, z: p.z }, position, angle, aspect),
          requiredFov({ x: p.x, y: 2.15, z: p.z }, position, angle, aspect),
        ),
      )
      .sort((a, b) => a - b),
    need = fovs[Math.min(7, fovs.length - 1)] || 45;
  let required = Math.max(
    need,
    requiredFov({ x: ball.x, y: ball.y || 0.2, z: ball.z }, position, angle, aspect),
    ...fitPoints.map((p) => requiredFov({ x: p.x, y: 1, z: p.z }, position, angle, aspect)),
  );
  let fov = clamp(required + 5, view === 'close' ? 39 : 43, 82);
  return {
    position,
    look,
    fov,
    angle,
    action,
    radius,
    desiredVisible: need <= 67,
    setPiece: config ? restart.type : null,
  };
}
const clonePose = (p) => ({ position: { ...p.position }, look: { ...p.look }, fov: p.fov });
export function createCameraState() {
  return {
    pose: { position: { x: 0, y: 16, z: 19.42 }, look: { x: 0, y: 0, z: 0 }, fov: 52 },
    mode: null,
    transition: null,
    goal: null,
  };
}
export function stepCamera(state, context, dt) {
  let goal = poseGoal(context),
    mode = goal.setPiece || (context.view && context.view !== 'tv' ? 'VISTA ' + context.view : null);
  if (mode !== state.mode) {
    state.transition = { from: clonePose(state.pose), elapsed: 0 };
    state.mode = mode;
  }
  state.goal = goal;
  let blend = smoothingFactor(dt, 3.3);
  if (state.transition) {
    state.transition.elapsed = Math.min(CAMERA_LIMITS.transition, state.transition.elapsed + Math.max(0, dt));
    let t = state.transition.elapsed / CAMERA_LIMITS.transition;
    blend = t * t * (3 - 2 * t);
    let a = state.transition.from;
    for (const k of ['position', 'look'])
      for (const axis of ['x', 'y', 'z'])
        state.pose[k][axis] = a[k][axis] + (goal[k][axis] - a[k][axis]) * blend;
    state.pose.fov = a.fov + (goal.fov - a.fov) * blend;
    if (t >= 1) state.transition = null;
  } else {
    for (const k of ['position', 'look'])
      for (const axis of ['x', 'y', 'z'])
        state.pose[k][axis] += (goal[k][axis] - state.pose[k][axis]) * blend;
    state.pose.fov += (goal.fov - state.pose.fov) * blend;
  }
  return state.pose;
}
export function cameraGoal(context) {
  return poseGoal(context);
}
