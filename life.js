'use strict';
/* global ROAD, createRandom */
// Everything that moves in a town: cars, pedestrians and suspects. No drawing here, so node can test it.
if (typeof module !== 'undefined') Object.assign(globalThis, require('./town.js'));

const CROWDS = { small: { cars: 12, walkers: 22, suspects: 10 }, medium: { cars: 17, walkers: 30, suspects: 13 }, large: { cars: 22, walkers: 38, suspects: 16 } };

const CAR = { long: 2.3, wide: 1.15, gap: 0.6, speed: 4.5, push: 5, lane: 0.8 };
const CROSSING = 1.05;       // how far a crossing reaches into a road, from the junction
const WALK = { speed: 1.25, inset: 0.28, patience: 2 };

// The six colours of suspects' clothes. Ordinary pedestrians only wear dull ones.
const SHIRTS = ['red', 'blue', 'green', 'yellow', 'purple', 'white'];

// What suspects are up to, where they may do it, and how they move about their spot.
const CRIMES = {
  gnome: { places: ['homes', 'flats'], motion: 'pace', pace: 0.55 },
  pigeons: { places: ['park', 'statue', 'church', 'shops'], motion: 'stay' },
  mowing: { places: ['homes', 'church', 'flats', 'tower'], motion: 'pace', pace: 0.7 },
  fence: { places: ['homes', 'flats', 'tower'], motion: 'shuffle' },
  trash: { places: ['homes', 'flats', 'shops'], motion: 'shuffle' },
  tuba: { places: ['park', 'statue', 'busStop', 'shops', 'playground'], motion: 'stay' },
  bathing: { places: ['fountain'], motion: 'stay' },
  goose: { places: ['pond', 'park', 'playground', 'tower'], motion: 'circle' },
};
// Where there is room on a block, seen with its front to the south, and how far one can move there.
const SPOTS = {
  park: [[0, 0, 1]], statue: [[0, 3, 0.8]], church: [[1, 3.2, 0.8]], tower: [[0, 3, 0.9]], pond: [[3.1, 3.1, 0.6]],
  fountain: [[0, 2, 0]], playground: [[0, -0.1, 0.8]], shops: [[0, 3.5, 0.6]], flats: [[-2, 2.6, 0.9], [2.2, -2.7, 0.9]],
};

// The suspects of a case, or else some random ones.
function createLife(town, cast = null) {
  const random = createRandom(town.seed + 2);
  const { cars, walkers, suspects } = CROWDS[town.size];
  const life = { time: 0, random, suspects: cast || placeSuspects(town, random, suspects) };
  life.traffic = createTraffic(town, random, cars);
  life.walkers = createWalkers(town, random, walkers, life);
  return life;
}
// Walkers go first: they may step onto a crossing only when no car is about to use it, and cars then wait for them.
function stepLife(life, dt) {
  life.time += dt;
  stepWalkers(life, dt);
  stepTraffic(life, dt);
}

// ---------------------------------------------------------------- cars

// A lane is one direction of a road, from the edge of one junction to the edge of the next. Cars drive on the right.
function createTraffic({ nodes, roads }, random, count) {
  const lanes = roads.flatMap(({ a, b }, road) => [[a, b], [b, a]].map(([from, to]) => {
    const [dx, dz] = [Math.sign(nodes[to].x - nodes[from].x), Math.sign(nodes[to].z - nodes[from].z)];
    const long = Math.hypot(nodes[to].x - nodes[from].x, nodes[to].z - nodes[from].z) - ROAD;
    return { road, from, to, dx, dz, long, x: nodes[from].x + dx * ROAD / 2 - dz * CAR.lane, z: nodes[from].z + dz * ROAD / 2 + dx * CAR.lane, cars: [] };
  }));
  // At every junction there is one car at a time. `held` is that car's; `walkers` counts people on each road's crossing.
  const junctions = nodes.map(() => ({ held: null, crossings: new Map() }));
  for (const { road, to } of lanes) junctions[to].crossings.set(road, { on: 0, waiting: 0 });
  const traffic = { lanes, junctions, exits: nodes.map(({ id }) => lanes.filter(({ from }) => from === id)), cars: [] };
  for (const lane of random.shuffle(lanes).slice(0, count)) {
    const car = { id: traffic.cars.length, lane, at: lane.long / 2, speed: 0, next: null, turn: null, waited: 0, x: 0, z: 0, heading: 0 };
    lane.cars.push(car);
    traffic.cars.push(car);
    chooseExit(traffic, car, random);
    placeCar(car);
  }
  return traffic;
}
function chooseExit({ exits }, car, random) {
  car.next = random.pick(exits[car.lane.to].filter(({ road }) => road !== car.lane.road));
}
const stopLine = (lane) => lane.long - CROSSING - 0.2 - CAR.long / 2;
const clearOfCrossing = CROSSING + 0.05 + CAR.long / 2;

function mayCross({ junctions }, { lane, next }) {
  const { held, crossings } = junctions[lane.to];
  if (held) return false;
  for (const { road } of [lane, next]) {
    const { on, waiting } = crossings.get(road);
    if (on || waiting > WALK.patience) return false;
  }
  // Only with room behind the crossing on the other side, so nobody ever stands on a junction.
  const last = next.cars[next.cars.length - 1];
  return !last || last.at > clearOfCrossing + CAR.long + CAR.gap;
}

function stepTraffic({ traffic, random }, dt) {
  const { junctions, cars } = traffic;
  for (const car of cars.slice().sort((one, other) => other.waited - one.waited || one.id - other.id)) {
    const { lane } = car;
    if (!car.turn && !car.isCleared && car.at > stopLine(lane) - 3 && lane.cars[0] === car && mayCross(traffic, car)) {
      car.isCleared = true;
      junctions[lane.to].held = car;
    }
    // How far it may go now
    let free = Infinity;
    if (!car.turn) {
      const ahead = lane.cars[lane.cars.indexOf(car) - 1];
      if (ahead) free = ahead.at - CAR.long - CAR.gap - car.at;
      else if (!car.isCleared) free = stopLine(lane) - car.at;
    }
    free = Math.max(0, free);
    const wanted = Math.min(car.turn ? CAR.speed * 0.65 : CAR.speed, Math.sqrt(2 * CAR.push * free));
    car.speed = wanted < car.speed ? wanted : Math.min(wanted, car.speed + CAR.push * dt);
    const step = Math.min(free, car.speed * dt);
    car.waited = step < 0.2 * dt ? car.waited + dt : 0;
    car.at += step;
    // From lane to junction to lane
    if (!car.turn && car.at >= lane.long) {
      lane.cars.shift();
      car.turn = createTurn(lane, car.next);
      car.at -= lane.long;
    }
    if (car.turn && car.at >= car.turn.long) {
      car.at -= car.turn.long;
      car.turn = null;
      car.lane = car.next;
      car.lane.cars.push(car);
      car.isCleared = false;
      chooseExit(traffic, car, random);
    }
    const behind = junctions[car.lane.from];
    if (!car.turn && behind.held === car && car.at > clearOfCrossing) behind.held = null;
    placeCar(car);
  }
}
// A curve from the end of one lane to the start of another, bent around the point where they would meet.
function createTurn(from, to) {
  const [x0, z0] = [from.x + from.dx * from.long, from.z + from.dz * from.long];
  const isStraight = from.dx === to.dx && from.dz === to.dz;
  const [cx, cz] = isStraight ? [(x0 + to.x) / 2, (z0 + to.z) / 2] : from.dx ? [to.x, z0] : [x0, to.z];
  const direct = Math.hypot(to.x - x0, to.z - z0);
  return { x0, z0, cx, cz, x1: to.x, z1: to.z, long: isStraight ? direct : direct * 1.15 };
}
function placeCar(car) {
  const { lane, turn, at } = car;
  if (!turn) {
    car.x = lane.x + lane.dx * at;
    car.z = lane.z + lane.dz * at;
    car.heading = Math.atan2(lane.dx, lane.dz);
    return;
  }
  const t = Math.min(1, at / turn.long);
  const bend = (a, c, b) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * c + t * t * b;
  const slope = (a, c, b) => (1 - t) * (c - a) + t * (b - c);
  car.x = bend(turn.x0, turn.cx, turn.x1);
  car.z = bend(turn.z0, turn.cz, turn.z1);
  car.heading = Math.atan2(slope(turn.x0, turn.cx, turn.x1), slope(turn.z0, turn.cz, turn.z1));
}

// ---------------------------------------------------------------- pedestrians

// Sidewalks run around every block, crossings lead from corner to corner, and parks have paths through them.
function createSidewalks({ blocks, nodes, roads, paths }, suspects) {
  const cells = Math.sqrt(blocks.length);
  const points = [];
  const add = (x, z) => points.push({ id: points.length, x, z, links: [] }) - 1;
  const join = (a, b, gate = null) => {
    const link = { a, b, gate };
    points[a].links.push(link);
    points[b].links.push(link);
  };
  const corners = blocks.map(({ x0, x1, z0, z1 }) => [z0 + WALK.inset, z1 - WALK.inset]
    .flatMap((z) => [x0 + WALK.inset, x1 - WALK.inset].map((x) => add(x, z)))); // north-west, north-east, south-west, south-east
  const busy = new Set(suspects.map(({ block }) => block));
  blocks.forEach(({ id, kind, x, z }) => {
    const [nw, ne, sw, se] = corners[id];
    const sides = [[nw, ne], [sw, se], [nw, sw], [ne, se]];
    if (kind !== 'park' || busy.has(id)) return sides.forEach(([a, b]) => join(a, b));
    const middle = add(x, z);
    return sides.forEach(([a, b], i) => {
      const half = i < 2 ? add(x, points[a].z) : add(points[a].x, z);
      join(a, half);
      join(half, b);
      join(half, middle);
    });
  });
  for (const [list, isRoad] of [[roads, true], [paths, false]]) {
    list.forEach(({ a, b }, road) => {
      const [column, row] = [a % (cells + 1), Math.floor(a / (cells + 1))];
      const isAcross = nodes[a].z === nodes[b].z;
      const before = isAcross ? row > 0 && corners[(row - 1) * cells + column] : column > 0 && corners[row * cells + column - 1];
      const after = isAcross ? row < cells && corners[row * cells + column] : column < cells && corners[row * cells + column];
      if (!before || !after) return; // nobody lives outside the town
      const [atA, atB] = isAcross ? [[before[2], after[0]], [before[3], after[1]]] : [[before[1], after[0]], [before[3], after[2]]];
      join(...atA, isRoad ? { junction: a, road } : null);
      join(...atB, isRoad ? { junction: b, road } : null);
    });
  }
  return points;
}

function createWalkers(town, random, count, { suspects }) {
  const points = createSidewalks(town, suspects);
  const starts = random.shuffle([...new Set(points.flatMap(({ links }) => links))].filter(({ gate }) => !gate)).slice(0, count);
  return starts.map((link, id) => {
    const isForward = random() < 0.5;
    const walker = {
      id, points, link, from: isForward ? link.a : link.b, to: isForward ? link.b : link.a, at: 0, speed: WALK.speed * random.range(0.8, 1.2),
      isWaiting: false, waited: 0, isOnRoad: false, x: 0, z: 0, heading: 0, steps: random() * 9, look: random.integer(0, 9999),
    };
    walker.at = random() * lengthOf(walker);
    placeWalker(walker);
    return walker;
  });
}
const lengthOf = ({ points, from, to }) => Math.hypot(points[to].x - points[from].x, points[to].z - points[from].z);

function stepWalkers({ walkers, traffic, random }, dt) {
  const crossing = ({ junction, road }) => traffic.junctions[junction].crossings.get(road);
  for (const { crossings } of traffic.junctions) for (const place of crossings.values()) place.waiting = 0;
  for (const walker of walkers) {
    if (walker.isWaiting) {
      const { held } = traffic.junctions[walker.link.gate.junction];
      const { road } = walker.link.gate;
      if (held && (held.lane.road === road || held.next.road === road)) {
        walker.waited += dt;
        crossing(walker.link.gate).waiting = Math.max(walker.waited, crossing(walker.link.gate).waiting);
        continue;
      }
      walker.isWaiting = false;
      walker.isOnRoad = true;
      crossing(walker.link.gate).on++;
    }
    const step = walker.speed * (walker.isOnRoad ? 1.3 : 1) * dt;
    walker.at += step;
    walker.steps += step;
    if (walker.at >= lengthOf(walker)) {
      if (walker.isOnRoad) crossing(walker.link.gate).on--;
      walker.isOnRoad = false;
      const { links } = walker.points[walker.to];
      const others = links.filter((link) => link !== walker.link);
      walker.link = random.pick(others);
      walker.from = walker.to;
      walker.to = walker.link.a === walker.from ? walker.link.b : walker.link.a;
      walker.at = 0;
      walker.waited = 0;
      walker.isWaiting = Boolean(walker.link.gate);
    }
    placeWalker(walker);
  }
}
function placeWalker(walker) {
  const { points, from, to, at } = walker;
  const share = at / lengthOf(walker);
  walker.x = points[from].x + (points[to].x - points[from].x) * share;
  walker.z = points[from].z + (points[to].z - points[from].z) * share;
  walker.heading = Math.atan2(points[to].x - points[from].x, points[to].z - points[from].z);
}

// ---------------------------------------------------------------- suspects

function findSpots({ blocks, busStop }) {
  return blocks.flatMap(({ id, kind, x, z, turn, corner }) => {
    if (kind === 'homes') {
      if (id !== busStop.block) return [{ block: id, place: kind, x: corner.x, z: corner.z, room: 1 }];
      return [{ block: id, place: 'busStop', x: busStop.x, z: busStop.z + (busStop.isSouth ? 1.7 : -1.7), room: 0.3, facing: 0 }];
    }
    const [sin, cos] = [Math.sin(turn * Math.PI / 2), Math.cos(turn * Math.PI / 2)];
    return (SPOTS[kind] || []).map(([right, front, room]) => ({ block: id, place: kind, x: x + right * cos + front * sin, z: z - right * sin + front * cos, room,
      ...(['park', 'flats'].includes(kind) ? {} : { facing: turn + 1 }), // along the front: there is no room ahead
    }));
  });
}
// One suspect on a block at most. Every crime is committed before any comes again, and then in another colour.
function placeSuspects(town, random, count) {
  const suspects = [];
  const spots = random.shuffle(findSpots(town));
  const crimes = [1, 2, 3].flatMap(() => random.shuffle(Object.keys(CRIMES)));
  const worn = Object.fromEntries(random.shuffle(SHIRTS).map((shirt) => [shirt, 0]));
  for (const crime of crimes) {
    if (suspects.length === count) break;
    const spot = spots.find(({ block, place }) => CRIMES[crime].places.includes(place) && !suspects.some((other) => other.block === block));
    if (!spot) continue;
    const twins = suspects.filter((other) => other.crime === crime);
    const shirt = Object.keys(worn).filter((colour) => !twins.some((other) => other.shirt === colour)).sort((one, other) => worn[one] - worn[other])[0];
    worn[shirt]++;
    suspects.push({
      id: suspects.length, crime, shirt, person: random.pick(['man', 'woman']), look: random.integer(0, 9999), ...spot,
      angle: (spot.facing === undefined ? random.integer(0, 3) : spot.facing + 2 * random.integer(0, 1)) * Math.PI / 2, phase: random() * 20,
    });
  }
  return suspects;
}
// Where a suspect is at a certain time, and which way they face. They never leave their spot.
function whereIs({ crime, x, z, room, angle, phase }, time) {
  const { motion, pace } = CRIMES[crime];
  const t = time + phase;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  if (motion === 'pace') {   // to and fro
    const swing = t * pace / room;
    const along = Math.sin(swing) * room;
    const turn = Math.max(-1, Math.min(1, Math.cos(swing) * 4));
    return { x: x + sin * along, z: z + cos * along, heading: angle + (1 - turn) * Math.PI / 2, isWalking: Math.abs(turn) === 1 };
  }
  if (motion === 'circle') {
    const around = t * 0.8 / room;
    return { x: x + Math.sin(around) * room, z: z + Math.cos(around) * room, heading: around + Math.PI / 2, isWalking: true };
  }
  if (motion === 'shuffle') { // sideways, with rests
    const aside = Math.sin(t * 0.9) * Math.min(0.5, room);
    return { x: x + cos * aside, z: z - sin * aside, heading: angle, isWalking: Math.abs(Math.cos(t * 0.9)) > 0.4 };
  }
  return { x, z, heading: angle + Math.sin(t * 0.7) * 0.5, isWalking: false };
}

if (typeof module !== 'undefined') module.exports = { CROWDS, CAR, CROSSING, CRIMES, SHIRTS, placeSuspects, createLife, stepLife, whereIs };
