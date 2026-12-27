'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTown } = require('../town.js');
const { CROWDS, ACTS, whereIs } = require('../life.js');
const {
  CRIMES, CLOCK, CALLS, STREET, SCORE, fits, createCase, createRound, stepRound, hearCall, dropPin, confirmPin, distancePoints, bonusAt, waitShare,
} = require('../cases.js');

const SIZES = Object.keys(CROWDS);
const all = Array.from({ length: 450 }, (_, i) => createTown(i + 1, SIZES[i % 3])).map((town) => ({ town, made: createCase(town) }));
const cases = all.filter(({ made }) => made);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('nearly every town gives a case, and every crime gets its turn', (t) => {
  t.diagnostic(`${all.length - cases.length} of ${all.length} towns had none`);
  assert.ok(cases.length > all.length * 0.97);
  for (const crime of Object.keys(CRIMES)) assert.ok(cases.filter(({ made }) => made.crime === crime).length > cases.length * 0.2, crime);
});

test('from the start, exactly one person fits all the evidence', () => {
  for (const { made } of cases) {
    const { suspects, culprit, explained, caller, crime } = made;
    assert.deepEqual(suspects.filter((suspect) => fits(made, suspect)), [culprit]);
    const [first, second] = CRIMES[crime].marks;
    // Neither mark is enough by itself, and someone has an innocent reason.
    for (const mark of [first, second]) assert.ok(suspects.some((suspect) => suspect !== culprit && suspect.marks.includes(mark)), `${crime}: only the culprit has ${mark}`);
    assert.ok(explained.marks.includes(first) && !fits(made, explained));
    assert.equal(caller.act, CRIMES[crime].scene);
  }
});

test('the trail starts at the scene, breaks off, and points the right way', () => {
  for (const { town, made: { trail, culprit, caller } } of cases) {
    const { steps, shown } = trail;
    assert.ok(shown >= 9 && shown < steps.length * 0.6, `${shown} of ${steps.length}`);
    assert.ok(gap(steps[0], caller) < 3);
    assert.ok(gap(steps[steps.length - 1], culprit) < 2);
    assert.ok(gap(steps[shown - 1], culprit) > 6, 'it leads right up to the culprit');
    steps.forEach((step, i) => {
      if (i) assert.ok(gap(step, steps[i - 1]) < 2.2);
      assert.ok(Math.max(Math.abs(step.x), Math.abs(step.z)) < town.half);
    });
  }
});

test('people have a block of their own, at a place that suits what they do, and stay there', () => {
  for (const { town, made: { suspects } } of cases) {
    assert.ok(suspects.length >= CROWDS[town.size].suspects - 1);
    assert.equal(new Set(suspects.map(({ block }) => block)).size, suspects.length);
    for (const suspect of suspects) {
      const { x0, x1, z0, z1, kind } = town.blocks[suspect.block];
      assert.ok(ACTS[suspect.act].places.includes(suspect.place));
      assert.ok(suspect.place === kind || (suspect.place === 'busStop' && town.busStop.block === suspect.block));
      for (let time = 0; time < 30; time += 1.3) {
        const at = whereIs(suspect, time);
        assert.ok(at.x > x0 && at.x < x1 && at.z > z0 && at.z < z1);
        assert.ok(gap(at, suspect) <= suspect.room + 1e-9);
      }
    }
  }
});

test('calls are short, have pictures, never say left, right or north, and rule out the right person', () => {
  for (const { made: { clues, explained, suspects } } of cases) {
    assert.equal(clues.length, CALLS);
    for (const { text, pictures } of clues) {
      assert.doesNotMatch(text, /\b(north|south|east|west)\b|to the (left|right)|undefined|null/i);
      assert.ok(text.length < 95, text);
      assert.ok(pictures.length > 0 && pictures.length <= 2 && pictures.every(Boolean));
    }
    const named = suspects.filter(({ person, shirt }) => clues[3].text.includes(`the ${person} in ${shirt}.`));
    assert.deepEqual(named, [explained]);
  }
});

test('help comes on time or on request, which costs the time until then', () => {
  const { town, made } = cases[0];
  const round = createRound(town, made);
  assert.ok(!dropPin(round, 0, 0)); // nothing to go by yet
  stepRound(round, CLOCK.first);
  assert.equal(round.heard, 1);
  assert.equal(waitShare(round), 1);
  stepRound(round, CLOCK.help[0] - 1);
  assert.equal(round.heard, 1);
  stepRound(round, 1.1);
  assert.equal(round.heard, 2);
  assert.ok(hearCall(round));
  assert.equal(round.time, CLOCK.help[1]);
  assert.ok(hearCall(round));
  assert.ok(!hearCall(round));
  dropPin(round, made.culprit.x, made.culprit.z); // never confirmed
  stepRound(round, CLOCK.end);
  assert.ok(round.result.isLate && !round.result.isCaught);
  assert.equal(round.result.total, 0);
  assert.ok(!confirmPin(round) && !dropPin(round, 0, 0));
});

test('scoring: closer and sooner is better', () => {
  assert.deepEqual([0, SCORE.caught, SCORE.near, SCORE.near + 0.1].map(distancePoints), [1000, 600, 1, 0]);
  for (let d = 0; d < 40; d += 0.1) assert.ok(distancePoints(d) >= distancePoints(d + 0.1));
  assert.deepEqual([0, 45, 90, 140].map(bonusAt), [3, 2, 1, 1]);
  cases.slice(0, 60).forEach(({ town, made }, i) => {
    const play = (away) => {
      const round = createRound(town, made);
      stepRound(round, CLOCK.first);
      round.time = i;
      const { x, z } = made.culprit;
      dropPin(round, x - (Math.sign(x) || 1) * away, z);
      confirmPin(round);
      return round.result;
    };
    assert.equal(play(0).total, Math.round(1000 * bonusAt(i)));
    assert.ok(play(0).isCaught);
    const miss = play(STREET);
    assert.ok(!miss.isCaught && miss.total > 0 && miss.total < 600 && miss.bonus === 1);
    assert.ok(miss.quote);
  });
});
