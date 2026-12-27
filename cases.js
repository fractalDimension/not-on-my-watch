'use strict';
/* global LANDMARKS, ACTS, SHIRTS, CROWDS, ROAD, HEIGHT, createRandom, findSpots, createSidewalks */
// One case: a crime, the evidence it left in town, the people who may have done it, the calls, and the score.
// No drawing here, so node can test it.
if (typeof module !== 'undefined') Object.assign(globalThis, require('./town.js'), require('./life.js'));

const CLOCK = { first: 1.5, help: [45, 75, 105], end: 150, bonus: 90 }; // seconds since the first call
const CALLS = 1 + CLOCK.help.length;
const STREET = 10 + ROAD;                           // from one block to the next
const SCORE = { exact: 2, caught: STREET / 2, near: STREET * 2.5 };
const WAY = { least: 24, most: 52 };                // how far culprits walk from the scene
const TRAIL = { share: 0.5, most: 17, step: 0.95 }; // they leave marks on half of the way, and never on much more than a block

const NAMES = {
  park: 'the park', homes: 'the houses', shops: 'the shops', flats: 'the apartments',
  pond: 'the pond', fountain: 'the fountain', playground: 'the playground', statue: 'the statue', donut: 'the donut shop',
  tower: 'the water tower', church: 'the church', gas: 'the gas station', busStop: 'the bus stop',
};

// The culprit has both marks of a crime, and nothing about them explains why. Everyone else falls short:
// `explained` has an innocent reason, `first` and `second` have only one of the marks.
const CRIMES = {
  gnome: {
    scene: 'robbed', marks: ['mud', 'bundle'], trail: 'mud',
    explained: { act: 'digging', marks: ['mud'] }, first: { act: 'stroll', marks: ['mud'] }, second: { act: 'stroll', marks: ['bundle'] },
    calls: [
      (near) => `My gnome is GONE! I’m in the yard by ${near}!`,
      (near) => `Muddy footprints on MY sidewalk! They head for ${near}!`,
      () => 'That’s garden mud, so check their shoes. And a gnome is pointy, even under a sheet!',
      (who) => `It’s not ${who}. Always digging, that one.`,
    ],
  },
  bathing: {
    scene: 'bathed', marks: ['wet', 'barefoot'], trail: 'bare',
    explained: { act: 'sprinkler', marks: ['wet', 'barefoot'] }, first: { act: 'stroll', marks: ['wet'] }, second: { act: 'sunbathing', marks: ['barefoot'] },
    calls: [
      () => 'Somebody took a BATH in the fountain! With SOAP!',
      (near) => `Wet footprints, and not a shoe in sight! They lead toward ${near}!`,
      () => 'They left their shoes behind! Look for someone dripping, with bare feet.',
      (who) => `It’s not ${who}. That’s only the sprinkler.`,
    ],
  },
  fence: {
    scene: 'painted', marks: ['pink', 'glove'], trail: 'pink',
    explained: { act: 'easel', marks: ['pink', 'glove'] }, first: { act: 'stroll', marks: ['pink'] }, second: { act: 'stroll', marks: ['glove'] },
    calls: [
      (near) => `I was gone TEN MINUTES and my fence is PINK! I’m by ${near}!`,
      (near) => `Pink drips, all along the sidewalk! They go toward ${near}!`,
      () => 'They dropped ONE yellow glove. So who’s splattered in pink and wearing the other?',
      (who) => `It’s not ${who}. That’s just an artist. Allegedly.`,
    ],
  },
};
const MARKS = ['mud', 'bundle', 'wet', 'barefoot', 'pink', 'glove', 'box'];
const HARMLESS = ['pigeons', 'mowing', 'trash', 'tuba', 'goose'];

const QUOTES = {
  caught: ['“I’d have gotten away with it, if it weren’t for this committee!”', '“It’s a free country!” It is not. It’s an HOA.', '“Worth it.”'],
  escaped: ['The culprit got away. An emergency meeting has been called.', 'Gone! Someone will write a very stern letter.', 'They got away, and they waved.'],
  late: ['Too slow! They finished, bowed and left.', 'By the time you decided, they had gone home.'],
  innocent: {
    stroll: '“Can’t a person go for a walk anymore?”', digging: '“It’s a vegetable patch. What did you think?”', sprinkler: '“It’s hot. This is MY sprinkler.”',
    easel: '“It’s called art. Look it up.”', sunbathing: '“You’re in my sun.”', pigeons: '“These pigeons and I have an arrangement.”', mowing: '“I’m paid to mow this!”',
    trash: '“It IS trash day. Check your calendar.”', tuba: '“I have a permit for this tuba!”', goose: '“He’s an emotional support goose.”',
    robbed: '“I CALLED you! I’m the VICTIM!”', bathed: '“I CALLED you! Do I look clean to you?”', painted: '“I CALLED you! Why would I paint it PINK?”',
  },
};

// ---------------------------------------------------------------- making a case

function neighbours(town, id) {
  const cells = Math.sqrt(town.blocks.length);
  return town.blocks.filter((other) => other.id !== id
    && Math.max(Math.abs(other.id % cells - id % cells), Math.abs(Math.floor(other.id / cells) - Math.floor(id / cells))) <= 1);
}
// Whether someone could have done it, going by everything there is to see.
const fits = ({ crime }, { marks, act }) => CRIMES[crime].marks.every((mark) => marks.includes(mark)) && act !== CRIMES[crime].explained.act && act !== CRIMES[crime].scene;

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// The shortest ways on foot from one corner to all others.
function walkFrom(points, start) {
  const ways = points.map(() => ({ far: Infinity, from: null }));
  ways[start].far = 0;
  const open = new Set([start]);
  while (open.size) {
    const id = [...open].reduce((best, one) => (ways[one].far < ways[best].far ? one : best));
    open.delete(id);
    for (const { a, b } of points[id].links) {
      const next = a === id ? b : a;
      const far = ways[id].far + gap(points[a], points[b]);
      if (far < ways[next].far) { ways[next] = { far, from: id }; open.add(next); }
    }
  }
  return ways;
}
const nearestPoint = (points, spot) => points.reduce((best, one) => (gap(one, spot) < gap(best, spot) ? one : best)).id;

function createCase(town) {
  const random = createRandom(town.seed + 3);
  const spots = findSpots(town);
  for (let i = 0; i < 40; i++) {
    const crime = random.pick(Object.keys(CRIMES));
    const rules = CRIMES[crime];
    const scene = random.pick(spots.filter(({ place }) => ACTS[rules.scene].places.includes(place)));
    // Nobody has a spot in a park whose paths the culprit used, so the paths can stay open for the search.
    const points = createSidewalks(town, []);
    const ways = walkFrom(points, nearestPoint(points, scene));
    const reach = (spot) => ways[nearestPoint(points, spot)].far;
    const free = random.shuffle(spots.filter(({ block }) => block !== scene.block));
    const hideout = free.find((spot) => ACTS.stroll.places.includes(spot.place) && reach(spot) >= WAY.least && reach(spot) <= WAY.most);
    if (!hideout) continue;

    // The way there, and how much of it shows
    const way = [hideout];
    for (let id = nearestPoint(points, hideout); id !== null; id = ways[id].from) way.unshift(points[id]);
    way.unshift(scene);
    const steps = layPrints(town, way);
    const shown = Math.floor(Math.min(steps.length * TRAIL.share, TRAIL.most / TRAIL.step));
    const end = steps[shown - 1];
    if (shown < 9 || gap(end, hideout) < 9) continue; // the trail must not give them away

    // Look-alikes stand near the end of the trail, everyone else anywhere
    const suspects = [];
    const taken = new Set([scene.block, hideout.block]);
    const add = (spot, act, marks) => {
      taken.add(spot.block);
      const angle = spot.facing === undefined ? random.integer(0, 3) : spot.facing + 2 * random.integer(0, 1);
      suspects.push({
        id: suspects.length, ...spot, act, marks, shirt: null, person: random.pick(['man', 'woman']), look: random.integer(0, 9999), angle: angle * Math.PI / 2, phase: random() * 20,
      });
      return suspects[suspects.length - 1];
    };
    const place = (act, marks, isNear) => {
      const fitting = free.filter(({ block, place: kind }) => !taken.has(block) && ACTS[act].places.includes(kind));
      if (!fitting.length) return null;
      if (isNear) fitting.sort((one, other) => gap(one, end) - gap(other, end));
      return add(fitting[isNear ? random.integer(0, Math.min(2, fitting.length - 1)) : 0], act, marks);
    };
    const caller = add(scene, rules.scene, []);
    const culprit = add(hideout, 'stroll', [...rules.marks]);
    const decoys = [rules.explained, rules.first, rules.second].map(({ act, marks }) => place(act, [...marks], true));
    if (decoys.includes(null)) continue;
    const others = MARKS.filter((mark) => !rules.marks.includes(mark));
    for (let k = 0; suspects.length < CROWDS[town.size].suspects; k++) {
      // Now and then another look-alike, or someone with a mark that has nothing to do with this crime
      const [act, marks] = k % 4 === 0 ? [random.pick([rules.first, rules.second])].map((one) => [one.act, [...one.marks]])[0]
        : k % 4 === 2 ? ['stroll', [random.pick(others)]] : [random.pick(HARMLESS), []];
      if (!place(act, marks, false) && !place('stroll', [], false)) break;
    }
    if (suspects.filter((suspect) => fits({ crime }, suspect)).length !== 1) continue;
    const colours = Array.from({ length: 3 }, () => random.shuffle(SHIRTS)).flat();
    suspects.forEach((suspect, k) => {
      suspect.shirt = suspect.marks.includes('glove') && colours[k] === 'yellow' ? 'green' : colours[k]; // a yellow glove must stand out
    });

    // The last call rules somebody out by clothes, so nobody else may look like that.
    const [explained] = decoys;
    for (const other of suspects) {
      if (other !== explained && other.shirt === explained.shirt && other.person === explained.person) other.person = other.person === 'man' ? 'woman' : 'man';
    }
    const toward = town.blocks.filter(({ id }) => id !== scene.block).reduce((best, one) => (gap(one, end) < gap(best, end) ? one : best)).kind;
    const near = random.shuffle(neighbours(town, scene.block)).filter(({ kind }) => kind !== toward)
      .sort((one, other) => Boolean(LANDMARKS[other.kind]) - Boolean(LANDMARKS[one.kind]))[0].kind;
    const clues = [
      { text: rules.calls[0](NAMES[near]), pictures: crime === 'bathing' ? [rules.scene] : [rules.scene, near] },
      { text: rules.calls[1](NAMES[toward]), pictures: [`${rules.trail}Prints`, toward] },
      { text: rules.calls[2](), pictures: rules.marks },
      { text: rules.calls[3](`the ${explained.person} in ${explained.shirt}`), pictures: [explained.shirt, explained.act] },
    ];
    return { crime, suspects, culprit, caller, explained, clues, trail: { kind: rules.trail, steps, shown } };
  }
  return null; // hardly ever: take another town
}

// Footprints along a way, one foot after the other. `isRoad` tells how high the ground is there.
function layPrints({ blocks, paths, nodes }, way) {
  const isRoad = ({ x, z }) => !blocks.some(({ x0, x1, z0, z1 }) => x >= x0 && x <= x1 && z >= z0 && z <= z1)
    && !paths.some(({ a, b }) => Math.hypot(x - (nodes[a].x + nodes[b].x) / 2, z - (nodes[a].z + nodes[b].z) / 2) < STREET / 2);
  const steps = [];
  let left = 1.6;            // the first print is a little away from the scene
  for (let i = 1; i < way.length; i++) {
    const [from, to] = [way[i - 1], way[i]];
    const long = gap(from, to);
    const [dx, dz] = [(to.x - from.x) / (long || 1), (to.z - from.z) / (long || 1)];
    for (; left < long; left += TRAIL.step) {
      const side = steps.length % 2 ? 0.2 : -0.2;
      const at = { x: from.x + dx * left - dz * side, z: from.z + dz * left + dx * side };
      steps.push({ ...at, heading: Math.atan2(dx, dz), isRoad: isRoad(at) });
    }
    left -= long;
  }
  return steps;
}

// ---------------------------------------------------------------- playing it

function createRound(town, found) {
  return { town, ...found, heard: 0, time: -CLOCK.first, pin: null, result: null };
}
const callAt = (index) => (index === 0 ? 0 : index < CALLS ? CLOCK.help[index - 1] : CLOCK.end);
// How far it is to the next call, from 1 down to 0
function waitShare({ heard, time }) {
  const [from, to] = [heard ? callAt(heard - 1) : -CLOCK.first, callAt(heard)];
  return Math.max(0, Math.min(1, (to - time) / (to - from)));
}
// Slides from 3 to 1, in tenths, so that what you see is what counts
const bonusAt = (time) => Math.round((3 - 2 * Math.max(0, Math.min(1, time / CLOCK.bonus))) * 10) / 10;

function stepRound(round, dt) {
  if (round.result) return;
  round.time += dt;
  if (round.time < callAt(round.heard)) return;
  if (round.heard < CALLS) round.heard++;
  else finish(round, true);
}
// Calling early costs the time until that call.
function hearCall(round) {
  if (round.result || round.heard === CALLS) return false;
  round.time = Math.max(round.time, callAt(round.heard));
  round.heard++;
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
  const { pin, culprit, suspects, time } = round;
  const random = createRandom(round.town.seed + 4);
  const distance = pin ? gap(pin, culprit) : Infinity;
  const isCaught = !isLate && distance <= SCORE.caught;
  const points = isLate ? 0 : distancePoints(distance);
  const bonus = isCaught ? bonusAt(time) : 1;
  // Whoever the pin landed on has something to say about it.
  const accused = !isLate && !isCaught && suspects.find((suspect) => gap(pin, suspect) < SCORE.caught);
  const quote = isLate ? random.pick(QUOTES.late) : isCaught ? random.pick(QUOTES.caught) : accused ? QUOTES.innocent[accused.act] : random.pick(QUOTES.escaped);
  round.result = { isCaught, isLate, distance, blocks: distance / STREET, points, bonus, total: Math.round(points * bonus), quote };
}

if (typeof module !== 'undefined') {
  module.exports = { CRIMES, CLOCK, CALLS, STREET, SCORE, WAY, NAMES, MARKS, fits, createCase, createRound, stepRound, hearCall, dropPin, confirmPin, distancePoints, bonusAt, waitShare };
}
