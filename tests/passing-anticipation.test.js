import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectedPassLaneClearance, passLaneClearance } from '../tactical-ai.js';
const defender = (x, z, vx, vz) => ({ g: { position: { x, z } }, vel: { x: vx, z: vz } });
test('el pase considera defensores que se acercan al carril con su velocidad actual', () => {
  let a = { x: 0, z: 0 },
    b = { x: 20, z: 0 },
    p = defender(10, 4, 0, -6);
  assert.equal(passLaneClearance(a, b, [p]), 4);
  assert.ok(projectedPassLaneClearance(a, b, [p], 15) < 0.1);
});
test('sin movimiento la estimación coincide con el carril actual', () => {
  let a = { x: 0, z: 0 },
    b = { x: 20, z: 0 },
    p = defender(10, 4, 0, 0);
  assert.equal(projectedPassLaneClearance(a, b, [p], 15), 4);
  assert.equal(projectedPassLaneClearance(a, b, [], 15), 20);
});
import { TacticalFSM } from '../tactical-ai.js';
test('la IA evita un pase cuando una defensa se mueve hacia su trayectoria', () => {
  let rows = [
      [1, 0, -48, 0, 0, 0],
      [1, 6, -5, 0, 0, 0],
      [1, 8, 12, 4, 0, 0],
      [1, 9, 10, -8, 0, 0],
      [0, 0, 49, 0, 0, 0],
      [0, 1, 13.9104, -0.9665, -2.4243, -4.5322],
      [0, 2, 7.4694, 11.1478, -0.7816, -2.3484],
      [0, 3, 13.9014, 9.3031, 3.7662, -5.1444],
      [0, 4, -1.3729, -0.1402, 1.4488, 5.312],
      [0, 5, 13.2653, -6.8985, 2.7919, 3.3198],
    ],
    players = rows.map(([team, i, x, z, vx, vz]) => ({
      team,
      i,
      g: { position: { x, z } },
      home: { x, z },
      vel: { x: vx, z: vz },
      stamina: 0.8,
      quality: 0.8,
    })),
    owner = players[1],
    f = new TacticalFSM(1);
  f.update({ players, ball: owner.g.position, owner, lastTouch: 1, attack: 1, dt: 0.1 });
  let choice = f.decide(false);
  assert.equal(choice.type, 'pass');
  assert.equal(choice.receiver.i, 9);
});
