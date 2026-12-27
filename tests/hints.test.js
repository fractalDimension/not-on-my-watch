'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
for (const file of ['town', 'levels', 'traffic', 'rescue']) Object.assign(globalThis, require(`../${file}.js`));
const { LESSONS, chooseHint } = require('../hints.js');

const all = (...names) => Object.fromEntries(names.map((name) => [name, true]));
const accident = (left) => ({ state: 'waiting', left });
const ambulance = (state, more) => ({ state, goal: null, patient: null, path: {}, ...more });

test('sending comes first, step by step, and stops once it is done', () => {
  const one = accident(30);
  const rescue = { accidents: [one], ambulances: [ambulance('base')] };
  assert.deepEqual(chooseHint(rescue, null, {}, 1), { lesson: 'send', at: 'base' });
  assert.deepEqual(chooseHint(rescue, 'base', {}, 1), { lesson: 'send', at: one });
  assert.equal(chooseHint(rescue, null, all('send'), 1).lesson, 'spin');
  assert.equal(chooseHint(rescue, null, all('send', 'spin'), 1).lesson, 'zoom');
  assert.equal(chooseHint(rescue, null, all('send', 'spin', 'zoom'), 1), null);
});

test('redirecting is shown when someone waits and an ambulance drives home empty', () => {
  const one = accident(20);
  const home = ambulance('returning');
  const rescue = { accidents: [one], ambulances: [home] };
  const done = all('send', 'spin', 'zoom');
  assert.deepEqual(chooseHint(rescue, null, done, 3), { lesson: 'redirect', at: home });
  assert.deepEqual(chooseHint(rescue, home, done, 3), { lesson: 'redirect', at: one });
  assert.equal(chooseHint(rescue, null, done, 1), null, 'not in the first level');
});

test('the boot is shown only for someone who can wait longer than the one outside', () => {
  const full = ambulance('carrying', { patient: { left: 40 } });
  const done = all('send', 'spin', 'zoom', 'redirect');
  const rescue = { accidents: [accident(15)], ambulances: [full] };
  assert.deepEqual(chooseHint(rescue, null, done, 4), { lesson: 'boot', at: full });
  assert.deepEqual(chooseHint(rescue, full, done, 4), { lesson: 'boot', at: 'boot' });
  full.patient.left = 16;
  assert.equal(chooseHint(rescue, null, done, 4), null);
  full.patient.left = 40;
  assert.equal(chooseHint(rescue, null, all(...LESSONS), 4), null, 'never again');
});
