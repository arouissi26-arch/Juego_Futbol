import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLIDE_DURATION,
  slidePhase,
  slideSpeed,
  slideExtension,
  resolveSlide,
  shieldStealFactor,
  feintStealFactor,
} from '../duel-mechanics.js';
test('slide has preparation, glide and recovery phases, not an instant tackle', () => {
  assert.equal(slidePhase(SLIDE_DURATION), 'preparación');
  assert.equal(slidePhase(0.8), 'deslizamiento');
  assert.equal(slidePhase(0.3), 'incorporación');
  assert.equal(slidePhase(0), 'listo');
  assert.equal(slideExtension(SLIDE_DURATION), 0);
  assert.ok(slideExtension(0.8) > 0.8);
});
test('friction slows glide and then recovery prevents acceleration', () => {
  assert.ok(slideSpeed(0.95, 13) > slideSpeed(0.5, 13));
  assert.equal(slideSpeed(0.3, 13), 0);
});
test('ball contact can become clean recovery or a deflection, not guaranteed possession', () => {
  let c = { ballDistance: 0.3, bodyDistance: 1.4, alignment: 0.9, behind: false, quality: 0.75 };
  assert.equal(resolveSlide({ ...c, random: 0 }), 'robo');
  assert.equal(resolveSlide({ ...c, random: 0.99 }), 'desvío');
  assert.equal(resolveSlide({ ...c, ballDistance: 2, bodyDistance: 2, random: 0 }), 'sin contacto');
});
test('dangerous contact from behind can be a foul without requiring ball contact', () => {
  let c = { ballDistance: 1.3, bodyDistance: 0.6, alignment: 0.8, behind: true, quality: 0.8, random: 0 };
  assert.equal(resolveSlide(c), 'falta');
});
test('shield and feint reduce but never eliminate chance of theft', () => {
  assert.ok(
    shieldStealFactor({ quality: 0.9, behind: true }) < shieldStealFactor({ quality: 0.9, behind: false }),
  );
  assert.ok(shieldStealFactor({ quality: 0.9, behind: true }) > 0);
  assert.ok(feintStealFactor({ quality: 0.9, remaining: 0.3 }) < 1);
  assert.equal(feintStealFactor({ quality: 0.9, remaining: 0 }), 1);
});
