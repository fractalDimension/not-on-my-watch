'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LANDMARKS, createTown } = require('../town.js');
const { CROWDS } = require('../life.js');
const rules = require('../cases.js');
const { CALLS, PACE, BONUS, STREET, SCORE, LEFT, NAMES, matches, createCase, createRound, stepRound, hearCall, dropPin, confirmPin, distancePoints, readDial } = rules;

const SIZES = Object.keys(CROWDS);
const all = Array.from({ length: 450 }, (_, i) => createTown(i + 1, SIZES[i % 3])).map((town) => ({ town, made: createCase(town) }));
const cases = all.filter(({ made }) => made);

test('nearly every town gives a case', (t) => {
  t.diagnostic(`${all.length - cases.length} of ${all.length} towns had none`);
  assert.ok(cases.length > all.length * 0.97);
});

test('every call is true, rules someone out, and the last leaves only the culprit', () => {
  for (const { town, made: { suspects, culprit, clues } } of cases) {
    assert.equal(clues.length, CALLS);
    const left = clues.map((_, i) => matches(town, clues.slice(0, i + 1), suspects));
    left.forEach((list, i) => {
      assert.ok(list.includes(culprit));
      const [low, high] = [LEFT[i]].flat();
      assert.ok(list.length >= low && list.length <= (high || low), `call ${i + 1} leaves ${list.length}`);
    });
  }
});

test('calls never say left, right, north and so on, and always come with pictures', () => {
  for (const { made: { clues } } of cases) {
    for (const { text, pictures } of clues) {
      assert.doesNotMatch(text, /\b(left|north|south|east|west)\b|to the right|undefined/i);
      assert.ok(text.length < 95, text);
      assert.ok(pictures.length > 0 && pictures.length <= 3);
    }
  }
});

test('all crimes, places and landmarks get their turn', () => {
  const seen = (pick) => new Set(cases.flatMap(({ made }) => pick(made)));
  assert.equal(seen(({ culprit }) => [culprit.crime]).size, 8);
  assert.equal(seen(({ clues }) => [clues[0].kind]).size, 4);
  assert.equal(seen(({ clues }) => [clues[3].kind]).size, Object.keys(LANDMARKS).length + 1);
  assert.ok([...seen(({ clues }) => [clues[3].kind])].every((kind) => NAMES[kind]));
});

test('calls come by themselves or on request, and in the end the culprit gets away', () => {
  const { town, made } = cases[0];
  const round = createRound(town, made);
  assert.ok(!dropPin(round, 0, 0));           // nothing to go by yet
  stepRound(round, PACE.first);
  assert.equal(round.heard, 1);
  assert.ok(hearCall(round));
  stepRound(round, PACE.between - 0.1);
  assert.equal(round.heard, 2);
  stepRound(round, 0.2);
  assert.equal(round.heard, 3);
  hearCall(round);
  hearCall(round);
  assert.ok(!hearCall(round));
  dropPin(round, made.culprit.x, made.culprit.z); // never confirmed
  stepRound(round, PACE.last + 0.1);
  assert.ok(round.result.isLate && !round.result.isCaught);
  assert.equal(round.result.total, 0);
  assert.ok(!confirmPin(round) && !dropPin(round, 0, 0));
});

test('scoring: closer and sooner is better', () => {
  assert.deepEqual([0, SCORE.caught, SCORE.near, SCORE.near + 0.1].map(distancePoints), [1000, 600, 1, 0]);
  for (let d = 0; d < 40; d += 0.1) assert.ok(distancePoints(d) >= distancePoints(d + 0.1));
  for (let calls = 1; calls <= CALLS; calls++) {
    const { town, made } = cases[calls];
    const play = (away) => {
      const round = createRound(town, made);
      for (let i = 0; i < calls; i++) hearCall(round);
      const { x, z } = made.culprit;
      dropPin(round, x - Math.sign(x) * away, z);
      confirmPin(round);
      return round.result;
    };
    assert.equal(play(0).total, 1000 * BONUS[calls - 1]);
    assert.ok(play(0).isCaught);
    const miss = play(STREET);
    assert.ok(!miss.isCaught && miss.total > 0 && miss.total < 600 && miss.bonus === 1);
    assert.ok(miss.quote);
  }
});

test('the dial helps, but it is no compass', (t) => {
  const means = { culprit: 0, other: 0 };
  let misled = 0;
  for (const { town, made } of cases) {
    const round = createRound(town, made);
    round.heard = 3;
    const read = ({ x, z }) => { dropPin(round, x, z); return readDial(round); };
    const own = read(made.culprit);
    const others = made.suspects.filter((suspect) => suspect !== made.culprit).map(read);
    assert.ok([own, ...others].every((heat) => heat >= 0 && heat <= 1));
    means.culprit += own / cases.length;
    means.other += others.reduce((sum, heat) => sum + heat, 0) / others.length / cases.length;
    if (Math.max(...others) >= own) misled++;
  }
  t.diagnostic(`after 3 calls: ${means.culprit.toFixed(2)} on the culprit, ${means.other.toFixed(2)} on others; as hot elsewhere in ${misled} of ${cases.length}`);
  assert.ok(means.culprit > means.other + 0.25);
  assert.ok(misled > cases.length * 0.3);
});
