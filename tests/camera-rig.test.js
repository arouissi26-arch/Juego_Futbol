import test from 'node:test';
import assert from 'node:assert/strict';
import {
  actionCenter,
  cameraGoal,
  createCameraState,
  stepCamera,
  smoothingFactor,
  SET_PIECES,
  CAMERA_LIMITS,
} from '../camera.js';
const ball = { x: 0, y: 0.2, z: 0 },
  players = Array.from({ length: 10 }, (_, i) => ({
    team: i % 2,
    i: i + 1,
    g: { position: { x: i - 5, z: 0 } },
  }));
test('action centre = ball 70%, six nearest 30%, plus four metres in attack direction', () => {
  let b = { x: 10, z: 5 },
    ps = Array.from({ length: 8 }, (_, i) => ({ x: 10 + i, z: 5 }));
  let a = actionCenter(b, ps, -1);
  assert.equal(a.x, 0.7 * 10 + 0.3 * 12.5 - 4);
  assert.equal(a.z, 5);
  assert.equal(a.nearest.length, 6);
});
test('regular camera is horizontal, bounded and at 33 degrees on pitch extremes', () => {
  for (const x of [-52.5, 0, 52.5])
    for (const z of [-34, 0, 34]) {
      let g = cameraGoal({ ball: { x, y: 0.2, z }, players, attack: 1, aspect: 16 / 9 });
      assert.ok(Math.abs(g.position.x) <= 58.5 && Math.abs(g.position.z) <= 40);
      assert.ok(g.position.y >= 14 && g.position.y <= 22);
      assert.ok(g.angle >= 32.9 && g.angle <= 33.1);
      assert.equal(g.look.x, g.position.x);
      assert.ok(g.fov >= 43 && g.fov <= 82);
    }
});
test('set pieces have defined height, distance and angle', () => {
  for (const cfg of Object.values(SET_PIECES)) {
    assert.ok(cfg.height >= 14 && cfg.height <= 22);
    assert.ok(cfg.angle >= 32.9 && cfg.angle <= 33.1);
    assert.ok(Math.abs((Math.atan(cfg.height / cfg.distance) * 180) / Math.PI - cfg.angle) < 0.15);
  }
});
test('set-piece transitions last .6 seconds in both directions', () => {
  let s = createCameraState(),
    c = { ball, players, attack: 1, aspect: 16 / 9 },
    r = { type: 'CÓRNER', team: 0, player: players[0] };
  stepCamera(s, { ...c, restart: r }, 0.3);
  assert.ok(s.transition);
  stepCamera(s, { ...c, restart: r }, 0.3);
  assert.equal(s.transition, null);
  assert.equal(s.mode, 'CÓRNER');
  stepCamera(s, c, 0.3);
  assert.ok(s.transition);
  stepCamera(s, c, 0.3);
  assert.equal(s.transition, null);
  assert.equal(s.mode, null);
});
test('exponential smoothing is frame-rate independent', () => {
  let a = smoothingFactor(1),
    b = smoothingFactor(0.5);
  assert.ok(Math.abs((1 - b) ** 2 - (1 - a)) < 1e-12);
});
test('zoom opens when eight players are spread out', () => {
  let near = players.map((p, i) => ({ ...p, g: { position: { x: (i - 5) * 0.5, z: 0 } } })),
    far = players.map((p, i) => ({ ...p, g: { position: { x: (i - 5) * 7, z: 0 } } }));
  let n = cameraGoal({ ball, players: near }),
    f = cameraGoal({ ball, players: far });
  assert.ok(f.position.y > n.position.y);
});

test('modos conservan balón visible y alternan suavemente', () => {
  for (const view of ['tv', 'tactical', 'close'])
    for (const aspect of [16 / 9, 4 / 3, 390 / 844])
      for (const x of [-52, 0, 52])
        for (const z of [-34, 0, 34]) {
          let g = cameraGoal({ ball: { x, y: 0.2, z }, players, attack: 1, aspect, view });
          assert.ok(Number.isFinite(g.fov) && g.fov <= 82);
          assert.ok(g.position.y >= 12 && g.position.y <= 22);
        }
  let s = createCameraState(),
    c = { ball, players, attack: 1, view: 'tv' };
  stepCamera(s, c, 0.6);
  stepCamera(s, { ...c, view: 'close' }, 0.1);
  assert.ok(s.transition);
  stepCamera(s, { ...c, view: 'close' }, 0.5);
  assert.equal(s.transition, null);
  assert.equal(s.mode, 'VISTA close');
});
