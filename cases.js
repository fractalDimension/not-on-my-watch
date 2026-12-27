'use strict';
/* global LANDMARKS, CRIMES, SHIRTS, CROWDS, ROAD, createRandom, placeSuspects */
// One case: who did it, what the callers say, how hot a pin is, and what it scores. No drawing here, so node can test it.
if (typeof module !== 'undefined') Object.assign(globalThis, require('./town.js'), require('./life.js'));

const CALLS = 5;
const PACE = { first: 1.5, between: 15, last: 20 }; // seconds; after the last call the culprit gets away
const BONUS = [3, 2.5, 2, 1.5, 1];                  // by how many calls you have heard
const STREET = 10 + ROAD;                           // from one block to the next
const SCORE = { exact: 2, caught: STREET / 2, near: STREET * 2.5 };
const DIAL_REACH = 9;
const LEFT = [[5, 7], 4, 3, 2, 1];                  // how many suspects fit after each call

const NAMES = {
  park: 'a park', homes: 'some houses', shops: 'the shops', flats: 'an apartment building',
  pond: 'the pond', fountain: 'the fountain', playground: 'the playground', statue: 'the statue', donut: 'the donut shop',
  tower: 'the water tower', church: 'the church', gas: 'the gas station', busStop: 'the bus stop',
};
const AT = {
  park: 'in the park', homes: 'in a yard between the houses', shops: 'in front of the shops', flats: 'outside the apartments', pond: 'at the pond',
  fountain: 'in the fountain', playground: 'on the playground', statue: 'at the statue', tower: 'at the water tower', church: 'at the church', busStop: 'at the bus stop',
};
const DOING = {
  gnome: 'stealing a garden gnome', pigeons: 'hurling crumbs at pigeons', mowing: 'mowing a lawn that isn’t theirs', fence: 'painting a fence PINK',
  trash: 'putting the trash out a day early', tuba: 'playing the tuba in public', bathing: 'taking a bath', goose: 'walking a goose without a leash',
};
// What a caller may notice before they can see it properly. The call shows a picture of each.
const GLIMPSES = {
  birds: { crimes: ['pigeons', 'goose'], says: ['There are BIRDS involved. I don’t like their attitude.', 'It’s birds again. Somebody is encouraging them!'] },
  noise: { crimes: ['mowing', 'tuba'], says: ['The NOISE! I had to turn up my show!', 'I can’t hear myself complain over that racket!'] },
  yard: { crimes: ['gnome', 'mowing', 'fence'], says: ['They’re interfering with someone’s YARD!', 'That is not how we treat a yard around here!'] },
  mess: { crimes: ['fence', 'trash', 'bathing'], says: ['What a MESS! Who is going to clean that up? Not me!', 'They’re making a mess, and in broad daylight!'] },
  load: { crimes: ['gnome', 'trash', 'tuba'], says: ['They’re lugging something big about. No permit, I bet.', 'What are they CARRYING? I need my binoculars.'] },
};
const WORDS = {
  place: [(name) => `Trouble! Someone’s by ${name}, or right across the street from it!`, (name) => `I’d like to report a person. By ${name}, or just across the street!`],
  shirt: [(colour) => `They’re wearing ${colour}. ${colour[0].toUpperCase()}${colour.slice(1)}! In this neighborhood!`, (colour) => `All in ${colour}. The bylaws say beige!`],
  crime: [(doing) => `They’re ${doing}! I am SHAKING!`, (doing) => `You won’t believe it: they’re ${doing}!`],
  landmark: [(name) => `It’s within one block of ${name}. My property value!`, (name) => `I walk past ${name} every day, and it’s one block from there at most!`],
};
const QUOTES = {
  caught: ['“I’d have gotten away with it, if it weren’t for this committee!”', '“It’s a free country!” It is not. It’s an HOA.', '“Worth it.”'],
  escaped: ['The culprit got away. An emergency meeting has been called.', 'Gone! Someone will write a very stern letter.', 'They got away, and they waved.'],
  late: ['Too slow! They finished, bowed and left.', 'By the time you decided, they had gone home.'],
  innocent: {
    gnome: '“This is MY gnome. I have receipts.”', pigeons: '“These pigeons and I have an arrangement.”', mowing: '“I’m paid to mow this!”', fence: '“The committee approved this pink. In writing.”',
    trash: '“It IS trash day. Check your calendar.”', tuba: '“I have a permit for this tuba!”', bathing: '“The sign only says no diving.”', goose: '“He’s an emotional support goose.”',
  },
};

// ---------------------------------------------------------------- making a case

// The blocks that touch, counting corners or not.
function neighbours(town, id, withCorners) {
  const cells = Math.sqrt(town.blocks.length);
  const [column, row] = [id % cells, Math.floor(id / cells)];
  return town.blocks.filter((other) => {
    const [across, down] = [Math.abs(other.id % cells - column), Math.abs(Math.floor(other.id / cells) - row)];
    return withCorners ? Math.max(across, down) <= 1 : across + down <= 1;
  });
}
// A clue is plain data. Whether it fits someone is always decided here.
function fits(town, clue, suspect) {
  switch (clue.type) {
    case 'place': return neighbours(town, suspect.block, false).some(({ kind }) => kind === clue.kind);
    case 'shirt': return suspect.shirt === clue.shirt;
    case 'activity': return clue.crimes.includes(suspect.crime);
    case 'landmark': return neighbours(town, suspect.block, true).some(({ id }) => id === clue.block);
    default: return suspect.crime === clue.crime && suspect.place === clue.place && suspect.person === clue.person;
  }
}
const matches = (town, clues, suspects) => suspects.filter((suspect) => clues.every((clue) => fits(town, clue, suspect)));

// Deals out suspects until one of them can be told apart in exactly five steps, planting look-alikes by their clothes.
function createCase(town) {
  const random = createRandom(town.seed + 3);
  const landmarks = [...town.blocks.filter(({ kind }) => LANDMARKS[kind]).map(({ kind, id }) => ({ kind, block: id })), { kind: 'busStop', block: town.busStop.block }];
  const activities = [...Object.values(GLIMPSES), ...Object.keys(CRIMES).map((crime) => ({ crimes: [crime], says: WORDS.crime.map((say) => say(DOING[crime])) }))];
  const count = (clue, list) => list.filter((suspect) => fits(town, clue, suspect)).length;
  for (let i = 0; i < 80; i++) {
    const suspects = placeSuspects(town, random, CROWDS[town.size].suspects);
    for (const culprit of random.shuffle(suspects)) {
      for (const kind of random.shuffle(['park', 'homes', 'shops', 'flats'])) {
        const place = { type: 'place', kind };
        if (!fits(town, place, culprit)) continue;
        const near = suspects.filter((suspect) => suspect !== culprit && fits(town, place, suspect));
        if (near.length + 1 < LEFT[0][0] || near.length + 1 > LEFT[0][1]) continue;
        for (const decoys of random.shuffle(choose(near, LEFT[1] - 1)).slice(0, 12)) {
          const activity = random.shuffle(activities).find((one) => one.crimes.includes(culprit.crime) && count({ type: 'activity', crimes: one.crimes }, decoys) === LEFT[2] - 1);
          if (!activity) continue;
          const third = { type: 'activity', crimes: activity.crimes };
          const left = decoys.filter((suspect) => fits(town, third, suspect));
          const landmark = random.shuffle(landmarks).find((one) => fits(town, { type: 'landmark', ...one }, culprit) && count({ type: 'landmark', ...one }, left) === LEFT[3] - 1);
          if (!landmark) continue;
          dress(suspects, culprit, decoys, near, random);
          const { shirt, crime, person } = culprit;
          const clues = [
            { ...place, text: random.pick(WORDS.place)(NAMES[kind]), pictures: [kind] },
            { type: 'shirt', shirt, text: random.pick(WORDS.shirt)(shirt), pictures: [shirt] },
            { ...third, text: random.pick(activity.says), pictures: activity.crimes },
            { type: 'landmark', ...landmark, text: random.pick(WORDS.landmark)(NAMES[landmark.kind]), pictures: [landmark.kind] },
            { type: 'giveaway', crime, place: culprit.place, person, text: `It’s a ${person}, ${DOING[crime]} ${AT[culprit.place]}! Hurry!`, pictures: [person, crime, culprit.place] },
          ];
          if (matches(town, clues, suspects).length === 1) return { suspects, culprit, clues };
        }
      }
    }
  }
  return null; // hardly ever: take another town
}
function choose(list, count) {
  if (!count) return [[]];
  return list.flatMap((one, i) => choose(list.slice(i + 1), count - 1).map((rest) => [one, ...rest]));
}
// The decoys wear the culprit's colour, and so do one or two people elsewhere. Everyone else nearby wears another.
function dress(suspects, culprit, decoys, near, random) {
  const { shirt } = culprit;
  const others = SHIRTS.filter((colour) => colour !== shirt);
  const bystanders = suspects.filter((suspect) => suspect !== culprit && !decoys.includes(suspect));
  bystanders.forEach((suspect) => { suspect.shirt = random.pick(others); });
  bystanders.filter((suspect) => !near.includes(suspect)).slice(0, random.integer(1, 2)).forEach((suspect) => { suspect.shirt = shirt; });
  decoys.forEach((suspect) => { suspect.shirt = shirt; });
}

// ---------------------------------------------------------------- playing it

function createRound(town, { suspects, culprit, clues }) {
  return { town, suspects, culprit, clues, heard: 0, clock: PACE.first, pin: null, result: null };
}
// Every round starts with silence. Returns whether something happened.
function stepRound(round, dt) {
  if (round.result) return false;
  round.clock -= dt;
  if (round.clock > 0) return false;
  if (round.heard < CALLS) hearCall(round);
  else finish(round, true);
  return true;
}
function hearCall(round) {
  if (round.result || round.heard === CALLS) return false;
  round.heard++;
  round.clock = round.heard < CALLS ? PACE.between : PACE.last;
  return true;
}
function dropPin(round, x, z) {
  if (round.result || !round.heard) return false;
  const { half } = round.town;
  round.pin = { x: Math.max(-half, Math.min(half, x)), z: Math.max(-half, Math.min(half, z)) };
  return true;
}
function confirmPin(round) {
  if (round.result || !round.pin) return false;
  finish(round, false);
  return true;
}

// Full points on the culprit, 600 for half a block away, and none beyond two and a half.
function distancePoints(distance) {
  const { exact, caught, near } = SCORE;
  if (distance <= exact) return 1000;
  if (distance <= caught) return Math.round(999 - 399 * (distance - exact) / (caught - exact));
  if (distance <= near) return Math.round(599 - 598 * (distance - caught) / (near - caught));
  return 0;
}
function finish(round, isLate) {
  const { pin, culprit, suspects, heard } = round;
  const random = createRandom(round.town.seed + 4);
  const distance = pin ? Math.hypot(pin.x - culprit.x, pin.z - culprit.z) : Infinity;
  const isCaught = !isLate && distance <= SCORE.caught;
  const points = isLate ? 0 : distancePoints(distance);
  const bonus = isCaught ? BONUS[heard - 1] : 1;
  // Whoever the pin landed on has something to say about it.
  const accused = !isLate && !isCaught && suspects.find(({ x, z }) => Math.hypot(pin.x - x, pin.z - z) < SCORE.caught);
  const quote = isLate ? random.pick(QUOTES.late) : isCaught ? random.pick(QUOTES.caught) : accused ? QUOTES.innocent[accused.crime] : random.pick(QUOTES.escaped);
  round.result = { isCaught, isLate, distance, blocks: distance / STREET, points, bonus, total: Math.round(points * bonus), quote };
}

// ---- hot or cold, from 0 to 1. It counts what is in a circle around the pin and fits the calls so far, no matter who it
// belongs to, and is cooled by people there who fit few of them. It does not know where the culprit is.
function readDial({ town, suspects, clues, heard, pin }) {
  if (!pin || !heard) return 0;
  const known = clues.slice(0, heard);
  const inside = suspects.filter(({ x, z }) => Math.hypot(pin.x - x, pin.z - z) <= DIAL_REACH);
  const touches = ({ x0, x1, z0, z1 }) => Math.hypot(Math.max(x0 - pin.x, 0, pin.x - x1), Math.max(z0 - pin.z, 0, pin.z - z1)) <= DIAL_REACH;
  const found = known.filter((clue) => {
    if (clue.type === 'place') return town.blocks.some((block) => block.kind === clue.kind && touches(block));
    if (clue.type === 'landmark') return Math.hypot(pin.x - town.blocks[clue.block].x, pin.z - town.blocks[clue.block].z) <= STREET * 1.5;
    if (clue.type === 'giveaway') return inside.some(({ crime, person }) => crime === clue.crime && person === clue.person);
    return inside.some((suspect) => fits(town, clue, suspect));
  }).length;
  const strangers = inside.filter((suspect) => known.filter((clue) => fits(town, clue, suspect)).length * 2 < known.length).length;
  return Math.max(0, Math.min(1, found / known.length - strangers * 0.12 - (inside.length ? 0 : 0.2)));
}

if (typeof module !== 'undefined') {
  module.exports = { CALLS, PACE, BONUS, STREET, SCORE, LEFT, NAMES, fits, matches, createCase, createRound, stepRound, hearCall, dropPin, confirmPin, distancePoints, readDial };
}
