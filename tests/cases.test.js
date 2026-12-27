'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../town.js');
Object.assign(globalThis, plan); // the page shares these between scripts
const {
  CASE, TOWN_SIZES, CLOTHES, ACTS, WORDS, POINTS, countLeft, createCase, createRound, updateRound, nextCall, placePin, confirmPin, readDial, pointsFor,
} = require('../cases.js');

const all = Object.values(TOWN_SIZES).flatMap((size) => Array.from({ length: 300 }, (_, seed) => {
  const town = plan.createTown(seed, size);
  return { town, seed, made: createCase(town, seed) };
}));
const start = (seed = 4) => createRound(plan.createTown(seed, TOWN_SIZES[3]), seed);
const run = (round, seconds) => { for (let i = 0; i < seconds * 30; i++) updateRound(round, 1 / 30); };

test('nearly every town has a case, and each call rules someone out until one is left', (t) => {
  const good = all.filter(({ made }) => made);
  t.diagnostic(`${good.length} of ${all.length} towns have a case`);
  assert.ok(good.length > all.length * 0.9);
  const left = [0, 0, 0, 0, 0];
  for (const { made: { people, culprit, clues }, seed } of good) {
    assert.equal(people.length, CASE.people);
    assert.equal(new Set(people.map(({ lot }) => lot)).size, people.length, 'one to a yard');
    let before = people.length;
    clues.forEach((_, i) => {
      const now = countLeft(people, clues.slice(0, i + 1));
      assert.ok(now < before, `seed ${seed}: call ${i + 1} leaves ${now} of ${before}`);
      left[i] += now / good.length;
      before = now;
    });
    assert.equal(before, 1);
    assert.equal(countLeft([culprit], clues), 1, 'every call is true');
  }
  t.diagnostic(`left after each call: ${left.map((n) => n.toFixed(1))}`);
});

test('every call has words, without gaps or directions', () => {
  for (const { made } of all) {
    if (!made) continue;
    for (const { text } of made.clues) {
      assert.ok(text && text.length <= 52 && !/[{}]|undefined/.test(text), text);
      assert.ok(!/\b(left|north|south|east|west)\b/i.test(text), text);
    }
  }
  for (const act of ACTS) assert.ok(WORDS.act[act]);
  assert.equal(new Set(CLOTHES).size, 6);
});

test('people stay in their yards', () => {
  const round = start();
  for (let i = 0; i < 600; i++) {
    updateRound(round, 0.1);
    for (const person of round.people) {
      const { yard } = round.town.lots[person.lot];
      assert.ok(person.x > yard.x0 && person.x < yard.x1 && person.z > yard.z0 && person.z < yard.z1);
    }
  }
});

test('calls come by themselves or when asked, and then the culprit gets away', () => {
  const round = start();
  assert.equal(confirmPin(round), false);
  run(round, 2);
  assert.equal(round.heard, 1);
  run(round, CASE.every);
  assert.equal(round.heard, 2);
  while (nextCall(round));
  assert.equal(round.heard, 5);
  assert.equal(round.result, null);
  run(round, CASE.last + 0.1);
  assert.deepEqual([round.result.caught, round.result.points], [false, 0]);
});

test('points: close is good, early is better', () => {
  assert.equal(pointsFor(0), 1000);
  assert.equal(pointsFor(POINTS.caught), 600);
  assert.equal(pointsFor(POINTS.none + 1), 0);
  for (let d = 0; d < 80; d++) assert.ok(pointsFor(d + 1) <= pointsFor(d));
  const early = start();
  run(early, 2);
  placePin(early, early.culprit.x, early.culprit.z);
  assert.ok(confirmPin(early));
  assert.deepEqual([early.result.caught, early.result.points], [true, 3000]);
  assert.equal(placePin(early, 0, 0), false, 'one pin per case');
  const guess = start();
  run(guess, 2);
  const far = guess.people.find((one) => Math.hypot(one.x - guess.culprit.x, one.z - guess.culprit.z) > 15);
  placePin(guess, far.x, far.z);
  confirmPin(guess);
  assert.ok(!guess.result.caught && guess.result.points < 600, 'no bonus for the wrong place');
  const late = start();
  while (nextCall(late));
  placePin(late, late.culprit.x, late.culprit.z);
  confirmPin(late);
  assert.equal(late.result.points, 1000);
});

test('the dial helps, but it can be fooled both ways', (t) => {
  let [rounds, hot, fooled, sum, elsewhere, spots] = [0, 0, 0, 0, 0, 0];
  for (const { town, seed, made } of all) {
    if (!made) continue;
    const round = createRound(town, seed);
    while (round.heard < 3) nextCall(round);
    placePin(round, round.culprit.x, round.culprit.z);
    const right = readDial(round);
    rounds++;
    sum += right;
    if (right > 0.95) hot++;
    let best = 0;
    for (const person of round.people) {
      if (Math.hypot(person.x - round.culprit.x, person.z - round.culprit.z) < POINTS.caught) continue;
      placePin(round, person.x, person.z);
      const heat = readDial(round);
      best = Math.max(best, heat);
      elsewhere += heat;
      spots++;
    }
    if (best >= right) fooled++;
  }
  t.diagnostic(`after 3 calls: right spot ${(sum / rounds).toFixed(2)}, other people ${(elsewhere / spots).toFixed(2)}; somewhere else at least as hot in ${Math.round(fooled / rounds * 100)}%`);
  assert.ok(sum / rounds > elsewhere / spots + 0.2, 'worth reading');
  assert.ok(hot < rounds * 0.9 && fooled > rounds * 0.15, 'not to be trusted');
  const empty = start();
  run(empty, 2);
  assert.equal(readDial(empty), 0, 'no pin, no reading');
});
