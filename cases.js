'use strict';
/* global createRandom */
// The crimes, the calls about them, and the points. No drawing here, so node can play it.
// Distances are in town units, times in seconds.

const CASE = {
  people: 12,          // who behave suspiciously; one of them did it
  every: 15,           // between calls
  first: 1.5,
  last: 20,            // after the last call, before the culprit gets away
  near: 26,            // a landmark this close "can be seen from here"
  dial: 13,            // how far around the pin the dial looks
  wander: 1.7,         // how far people move to each side of their spot
};
// Early cases are in a smaller town.
const TOWN_SIZES = {
  3: { blocks: 3, size: 72, removedRoads: [2, 4], cars: 7, people: 14 },
  4: { blocks: 4, size: 96, removedRoads: [5, 8], cars: 12, people: 26 },
};
const townFor = (number) => TOWN_SIZES[number < 3 ? 3 : 4];

// The first call names a group, the last one the exact kind of place.
const GROUPS = {
  park: ['park', 'pond', 'fountain', 'playground', 'statue'],
  home: ['house', 'flats'],
  business: ['shop', 'donut', 'gas'],
};
const groupOf = (kind) => Object.keys(GROUPS).find((group) => GROUPS[group].includes(kind));
const CLOTHES = ['red', 'yellow', 'green', 'blue', 'pink', 'white'];
const ACTS = ['gnome', 'pigeons', 'mower', 'fence', 'trash', 'tuba', 'bath', 'goose'];

// Several ways to say the same. The callers take it all very seriously.
const WORDS = {
  group: {
    park: ['Someone is up to no good in a park!', "There's trouble on the grass. A park, I think!"],
    home: ['Something is going on outside a home!', "It's right outside where people LIVE!"],
    business: ['Trouble in front of a business!', 'Someone is scaring off the customers!'],
  },
  colour: ["They're wearing {}. Bright {}!", 'Dressed in {}. In THIS neighborhood!', 'All in {}. No shame at all!'],
  act: {
    gnome: ["They've stolen a garden gnome!", 'That gnome is NOT theirs!'],
    pigeons: ["They're feeding the pigeons. Aggressively!", 'So many pigeons. On purpose!'],
    mower: ["They're mowing a lawn that isn't theirs!", 'Unauthorized mowing!'],
    fence: ["They're painting a fence an unapproved color!", 'That fence was beige. BEIGE!'],
    trash: ["They've put the trash out a day early!", "Trash bags! It isn't even Tuesday!"],
    tuba: ["They're playing the tuba. In public!", 'A tuba. Make it stop!'],
    bath: ["They're taking a bath. Outside!", "There's a bathtub on the lawn. It's in use!"],
    goose: ["They're walking a goose without a leash!", 'That goose has no permit!'],
  },
  near: ['I can see the {} from here!', "It's not far from the {}!"],
  kind: {
    park: "It's the plain park, just trees!", pond: "They're right at the pond!", fountain: "They're right at the fountain!",
    playground: "They're right at the playground. The children!", statue: "They're right at the statue!",
    house: "It's a small house with a pointy roof!", flats: "It's in front of the apartments!",
    shop: "It's a shop with an awning!", donut: "They're right at the donut shop!", gas: "They're right at the gas station!",
  },
  landmark: {
    pond: 'pond', fountain: 'fountain', playground: 'playground', statue: 'statue', donut: 'donut shop',
    gas: 'gas station', church: 'church', tower: 'water tower',
  },
};
const CLUES = ['group', 'colour', 'act', 'near', 'kind'];

// Where someone could stand: a yard with something behind it that a call can name.
function findSites(town) {
  const middle = ({ x0, x1, z0, z1 }) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 });
  const landmarks = Object.entries(town.landmarks).map(([kind, id]) => ({ kind, ...town.lots[id] }));
  return town.lots.filter((lot) => lot.yard && groupOf(lot.kind)).map((lot) => {
    const { x, z } = middle(lot.yard);
    const flat = lot.front.side === 'north' || lot.front.side === 'south';
    return {
      lot: lot.id, kind: lot.kind, group: groupOf(lot.kind), x, z, alongX: flat, room: (flat ? lot.x1 - lot.x0 : lot.z1 - lot.z0) / 2 - 1.2,
      near: landmarks.filter((mark) => mark.id !== lot.id && Math.hypot(mark.x - x, mark.z - z) < CASE.near).map(({ kind }) => kind),
    };
  });
}

const matches = ({ type, value }, person) => (type === 'near' ? person.near.includes(value) : person[type] === value);
const countLeft = (people, clues) => people.filter((person) => clues.every((clue) => matches(clue, person))).length;

// One culprit, and look-alikes that each fall away at another call. After the last call only the culprit is left.
// Returns null when this town has no room for such a case.
function createCase(town, seed, { people: count } = CASE) {
  const random = createRandom(seed + 11);
  const sites = findSites(town);
  for (let attempt = 0; attempt < 300; attempt++) {
    const free = random.shuffle(sites);
    const take = (test) => {
      const i = free.findIndex(test);
      return i < 0 ? null : free.splice(i, 1)[0];
    };
    const home = take((site) => site.near.length > 0);
    if (!home) return null;
    const { group, kind } = home;
    const near = random.pick(home.near);
    const colour = random.pick(CLOTHES);
    const act = random.pick(ACTS);
    const other = (list, not) => random.pick(list.filter((one) => one !== not));
    const same = (site) => site.group === group;
    const cast = [
      [home, colour, act],
      [take((site) => same(site) && site.kind !== kind && site.near.includes(near)), colour, act],
      [take((site) => same(site) && !site.near.includes(near)), colour, act],
      [take(same), colour, other(ACTS, act)],
      [take(same), other(CLOTHES, colour), random() < 0.5 ? act : random.pick(ACTS)],
      [take(same), other(CLOTHES, colour), random.pick(ACTS)],
    ];
    // The others are elsewhere, but some of them look right.
    while (cast.length < count) {
      cast.push([take((site) => !same(site)), random() < 0.3 ? colour : random.pick(CLOTHES), random() < 0.25 ? act : random.pick(ACTS)]);
    }
    if (cast.some(([site]) => !site)) continue;
    const people = random.shuffle(cast.map(([site, wears, does], i) => ({
      ...site, colour: wears, act: does, isCulprit: i === 0, home: { x: site.x, z: site.z },
      look: random(), phase: random() * 7, pace: random.range(0.5, 0.8), angle: 0, moving: 0,
    })));
    people.forEach((person, id) => { person.id = id; });
    const culprit = people.find(({ isCulprit }) => isCulprit);
    const clues = CLUES.map((type) => {
      const value = type === 'near' ? near : culprit[type];
      return { type, value, text: say(type, value, random) };
    });
    return { people, culprit, clues };
  }
  return null;
}

function say(type, value, random) {
  if (type === 'colour') return random.pick(WORDS.colour).replaceAll('{}', value);
  if (type === 'near') return random.pick(WORDS.near).replace('{}', WORDS.landmark[value]);
  const words = WORDS[type][value];
  return Array.isArray(words) ? random.pick(words) : words;
}

// ---- playing a case
function createRound(town, seed) {
  const made = createCase(town, seed);
  if (!made) return null;
  const round = { ...made, town, time: 0, heard: 0, wait: CASE.first, pin: null, result: null, events: [] };
  movePeople(round);
  return round;
}

function updateRound(round, dt) {
  if (round.result) return;
  round.time += dt;
  movePeople(round);
  round.wait -= dt;
  if (round.wait > 0) return;
  if (round.heard < round.clues.length) nextCall(round);
  else finish(round, null); // too late
}

// Also when the player asks for it early. False when there is nothing more to tell.
function nextCall(round) {
  if (round.result || round.heard >= round.clues.length) return false;
  round.heard++;
  round.wait = round.heard < round.clues.length ? CASE.every : CASE.last;
  round.events.push({ type: 'call' });
  return true;
}

// Everyone wanders a little around their spot, which is what catches the eye.
function movePeople({ people, time }) {
  for (const person of people) {
    const swing = time * person.pace + person.phase;
    const far = Math.min(CASE.wander, person.room) * Math.sin(swing);
    person.x = person.home.x + (person.alongX ? far : 0);
    person.z = person.home.z + (person.alongX ? 0 : far);
    person.moving = Math.cos(swing);
    // From one way to the other by way of the road, so that they turn around instead of flipping over.
    const turn = Math.max(-1, Math.min(1, person.moving * 4)) * Math.PI / 2;
    person.angle = person.alongX ? turn - Math.PI / 2 : turn;
  }
}

function placePin(round, x, z) {
  if (round.result) return false;
  round.pin = { x, z };
  return true;
}
const confirmPin = (round) => Boolean(round.pin && !round.result && round.heard && finish(round, round.pin));

// ---- how hot the pin is: how well what is around it matches the calls so far. That is not how close it is.
// Each call looks at everyone in the circle by itself, so three people who each match a bit read as hot,
// and neighbours who don't match cool down the right spot.
function readDial({ people, clues, heard, town, pin }) {
  if (!pin || !heard) return 0;
  const around = people.filter((person) => Math.hypot(person.x - pin.x, person.z - pin.z) < CASE.dial);
  const heat = clues.slice(0, heard).map((clue) => {
    if (clue.type === 'near') {
      const lot = town.lots[town.landmarks[clue.value]];
      return Math.hypot(lot.x - pin.x, lot.z - pin.z) < CASE.near ? 1 : 0;
    }
    if (clue.type === 'group' && !around.length) {
      return town.lots.some((lot) => groupOf(lot.kind) === clue.value && Math.hypot(lot.x - pin.x, lot.z - pin.z) < CASE.dial) ? 0.4 : 0;
    }
    const fitting = around.filter((person) => matches(clue, person)).length;
    return fitting ? 0.65 + 0.35 * fitting / around.length : 0;
  });
  return heat.reduce((sum, one) => sum + one, 0) / heat.length;
}

// ---- points
const POINTS = { exact: 4, caught: 12, none: 60, bonus: [3, 2.5, 2, 1.5, 1] };
function pointsFor(distance) {
  const { exact, caught, none } = POINTS;
  if (distance <= exact) return 1000;
  if (distance <= caught) return Math.round(1000 - 400 * (distance - exact) / (caught - exact));
  return Math.max(0, Math.round(599 * (1 - (distance - caught) / (none - caught))));
}

function finish(round, pin) {
  const { culprit, people, heard } = round;
  const distance = pin ? Math.hypot(pin.x - culprit.x, pin.z - culprit.z) : null;
  const base = pin ? pointsFor(distance) : 0;
  const caught = pin !== null && distance <= POINTS.caught;
  const bonus = caught ? POINTS.bonus[heard - 1] : 1; // or a wild guess after one call would beat solving the case
  const near = pin && !caught ? people.filter((one) => !one.isCulprit && Math.hypot(one.x - pin.x, one.z - pin.z) < 8)[0] || null : null;
  round.result = { caught, distance, base, bonus, calls: heard, points: Math.round(base * bonus), innocent: near };
  round.events.push({ type: caught ? 'caught' : 'escaped' });
  return true;
}

if (typeof module !== 'undefined') {
  module.exports = {
    CASE, TOWN_SIZES, townFor, GROUPS, CLOTHES, ACTS, WORDS, CLUES, POINTS, matches, countLeft, createCase, createRound, updateRound, nextCall,
    placePin, confirmPin, readDial, pointsFor,
  };
}
