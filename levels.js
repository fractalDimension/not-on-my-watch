'use strict';
// What each level is like. No drawing here, so node can play them all.
// The first five are made by hand and each adds something; after that a formula keeps turning the screw.

const LEVELS = [
  { // one ambulance, one accident at a time
    blocks: 3, fleet: 1, goal: 3, first: 7, every: [3, 5], mostOpen: 1, limit: [85, 100], spare: 40, hitAndRun: 0, onFoot: 1, pairs: false,
  },
  { // a second ambulance
    blocks: 3, fleet: 2, goal: 6, every: [6, 10], mostOpen: 2, limit: [65, 85], spare: 30, hitAndRun: 0, onFoot: 0.6, pairs: false,
  },
  { // cars crash into each other
    blocks: 4, fleet: 2, goal: 8, every: [5, 9], mostOpen: 4, limit: [50, 70], spare: 22, hitAndRun: 0, onFoot: 0.4, pairs: true,
  },
  { // drivers who don't stop, and more accidents than ambulances
    blocks: 4, fleet: 2, goal: 10, every: [5, 8], mostOpen: 5, limit: [42, 62], spare: 16, hitAndRun: 0.35, onFoot: 0.3, pairs: true,
    burst: { chance: 0.15, size: [2, 2] },
  },
  { // the whole town
    blocks: 5, fleet: 3, goal: 12, every: [5, 8], mostOpen: 6, limit: [38, 56], spare: 13, hitAndRun: 0.25, onFoot: 0.4, pairs: true,
    burst: { chance: 0.2, size: [2, 2] },
  },
];

function levelAt(number) {
  const base = { first: 4, burst: { chance: 0, size: [2, 2] } };
  if (number <= LEVELS.length) return { ...base, ...LEVELS[number - 1], number };
  const past = number - LEVELS.length;
  const last = LEVELS[LEVELS.length - 1];
  const shrink = (range, by, least) => range.map((value, i) => Math.max(least[i], value * by ** past));
  return {
    ...base, ...last, number,
    goal: Math.min(30, last.goal + past * 2),
    fleet: Math.min(6, 3 + Math.floor(past / 5)), // one more at levels 10, 15 and 20
    every: shrink(last.every, 0.92, [1.3, 2.2]),
    limit: shrink(last.limit, 0.975, [24, 36]),
    spare: Math.max(7, 13 - past * 0.5),
    mostOpen: Math.min(12, 6 + Math.ceil(past / 2)),
    burst: { chance: Math.min(0.5, 0.2 + past * 0.04), size: [2, past < 4 ? 3 : 4] },
  };
}

// Smaller towns have the same roads and houses, only fewer of them.
const TOWN_SIZES = {
  3: { blocks: 3, size: 72, removedRoads: [2, 4], cars: 9, people: 24 },
  4: { blocks: 4, size: 96, removedRoads: [5, 8], cars: 16, people: 42 },
  5: { blocks: 5, size: 120, removedRoads: [9, 14], cars: 24, people: 60 },
};

const SCORE = {
  loss: 0.2,               // of the health bar
  cure: 0.05,
  saved: 100,
  perSecond: 2,            // for each second left at pickup
  streak: 2,               // saves in a row for each half step of the multiplier
  most: 3,
};
const multiplierFor = (streak) => Math.min(SCORE.most, 1 + Math.floor(streak / SCORE.streak) * 0.5);
const starsFor = (lost) => (lost === 0 ? 3 : lost <= 2 ? 2 : 1);

// ---- what is kept between visits: how far you got, the score that you brought into each level, and the hints you no longer need
const freshSave = () => ({ reached: 1, carry: { 1: 0 }, best: 0, stars: {}, done: {} });
function readSave(text) {
  try {
    const save = { ...freshSave(), ...JSON.parse(text) };
    if (!Number.isInteger(save.reached) || save.reached < 1 || typeof save.carry !== 'object' || typeof save.done !== 'object' || typeof save.stars !== 'object') return freshSave();
    return save;
  } catch { return freshSave(); }
}
function finishLevel(save, number, score, lost) {
  save.best = Math.max(save.best, score);
  save.stars[number] = Math.max(save.stars[number] || 0, starsFor(lost));
  save.carry[number + 1] = Math.max(save.carry[number + 1] || 0, score);
  save.reached = Math.max(save.reached, number + 1);
}

if (typeof module !== 'undefined') module.exports = { LEVELS, TOWN_SIZES, SCORE, levelAt, multiplierFor, starsFor, freshSave, readSave, finishLevel };
