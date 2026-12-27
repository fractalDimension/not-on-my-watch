'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../town.js');
const levels = require('../levels.js');
Object.assign(globalThis, plan, levels);
const flow = require('../traffic.js');
Object.assign(globalThis, flow);
const { RESCUE, createRescue, updateRescue, isOpen, canCommand, sendAmbulance, redirectAmbulance, dropPatient, statusOf, findRoute, countFree } = require('../rescue.js');

const { levelAt, TOWN_SIZES, SCORE, multiplierFor, readSave, freshSave, finishLevel } = levels;
function startLevel(number, seed) {
  const level = levelAt(number);
  const size = TOWN_SIZES[level.blocks];
  const town = createTown(seed, size);
  return createRescue(town, flow.createTraffic(town, seed, size), seed, level);
}

// Someone who takes `pace` seconds for each order, and helps whoever has the least time left but can still be reached.
function createPlayer(pace) {
  let ready = pace;
  return (rescue, dt) => {
    ready -= dt;
    if (ready > 0) return;
    const waiting = rescue.accidents.filter((one) => isOpen(one) && !rescue.ambulances.some((other) => other.goal === one)).sort((a, b) => a.left - b.left);
    const trip = (from, one) => findRoute(rescue.town, from, one.access).length / 12 + 2;
    for (const one of waiting) {
      if (countFree(rescue) && trip(rescue.base, one) < one.left) { sendAmbulance(rescue, one); ready = pace; return; }
      const home = rescue.ambulances.find((other) => statusOf(other) === 'home' && canCommand(other));
      if (home) { redirectAmbulance(rescue, home, one); ready = pace; return; }
    }
  };
}
function playLevel(number, seed, pace) {
  const rescue = startLevel(number, seed);
  const player = createPlayer(pace);
  while (!rescue.outcome && rescue.clock < 1500) {
    player(rescue, 1 / 30);
    updateRescue(rescue, 1 / 30);
    rescue.events.length = 0;
  }
  return rescue;
}
module.exports = { playLevel };

test('levels never get easier after the fifth, and stay possible to describe', () => {
  for (let number = 6; number < 60; number++) {
    const [a, b] = [levelAt(number), levelAt(number + 1)];
    assert.ok(b.goal >= a.goal && b.every[0] <= a.every[0] && b.limit[0] <= a.limit[0] && b.mostOpen >= a.mostOpen);
    assert.ok(b.every[0] < b.every[1] && b.limit[0] < b.limit[1] && b.fleet <= 6 && b.goal <= 30);
  }
});

test('small towns are sound too', () => {
  for (const size of Object.values(TOWN_SIZES)) {
    for (let seed = 0; seed < 80; seed++) {
      const town = createTown(seed, size);
      assert.ok(plan.hasDetours(town.nodes, town.edges, new Set()));
      assert.ok(town.removed.length >= size.removedRoads[0], `${size.blocks} blocks, seed ${seed}: ${town.removed.length}`);
      assert.ok(town.lots[town.services.ambulance.base].front);
    }
  }
});

test('the first levels are kind, and later ones are not', (t) => {
  const share = (number, pace, games = 10) => {
    let won = 0; let time = 0; let lost = 0;
    for (let seed = 0; seed < games; seed++) {
      const rescue = playLevel(number, seed * 7 + number, pace);
      assert.ok(rescue.outcome, `level ${number} never ends`);
      won += rescue.outcome === 'won' ? 1 / games : 0;
      time += rescue.clock / games;
      lost += rescue.lost / games;
    }
    t.diagnostic(`level ${number}, an order every ${pace} s: won ${Math.round(won * 100)}%, ${Math.round(time)} s, lost ${lost.toFixed(1)}`);
    return won;
  };
  for (const number of [1, 2, 3]) assert.ok(share(number, 5) >= 0.9);
  for (const number of [4, 5]) assert.ok(share(number, 3) >= 0.7);
  for (const number of [6, 7, 8, 9, 10, 11, 12, 14, 16, 20]) share(number, 2.5);
  assert.ok(share(30, 2.5) <= 0.3);
});

test('health, score and the multiplier', () => {
  assert.deepEqual([0, 1, 2, 4, 8, 50].map(multiplierFor), [1, 1, 1.5, 2, 3, 3]);
  const rescue = startLevel(1, 4);
  while (!rescue.accidents.length) updateRescue(rescue, 1 / 30);
  const [accident] = rescue.accidents;
  rescue.health = 0.5;
  sendAmbulance(rescue, accident);
  while (!rescue.saved) updateRescue(rescue, 1 / 30);
  assert.equal(rescue.score, SCORE.saved + SCORE.perSecond * Math.round(accident.left));
  assert.ok(Math.abs(rescue.health - 0.5 - SCORE.cure) < 1e-9);
  assert.equal(rescue.streak, 1);
  // Five losses in a row are the end.
  for (let i = 0; i < 60000 && !rescue.outcome; i++) updateRescue(rescue, 1 / 30);
  assert.equal(rescue.outcome, 'failed');
  assert.equal(rescue.streak, 0);
});

test('what is kept survives, and nonsense starts afresh', () => {
  const save = freshSave();
  finishLevel(save, 1, 700, 0);
  finishLevel(save, 1, 500, 3);
  const again = readSave(JSON.stringify(save));
  assert.deepEqual([again.reached, again.carry[2], again.stars[1], again.best], [2, 700, 3, 700]);
  for (const text of [null, '', '{', '7', '{"reached":"x"}', '{"carry":3}']) assert.equal(readSave(text).reached, 1);
});
