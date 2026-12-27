'use strict';
/* global createRandom */
// How cars and pedestrians move. No drawing here, so node can test it. Distances are in town units, times in seconds.
//
// Cars drive on the right. A car waits at the stop line until everything it needs is free at once: the junction,
// the crossings on its way in and out, and room to stop behind the junction. Nobody holds one thing while waiting
// for another, so the town can't lock up.

const TRAFFIC = {
  cars: 24,
  people: 60,
  carLength: 4,
  carWidth: 1.9,
  carGap: 1,           // left between two standing cars
  laneOffset: 1.75,    // from the middle of the road
  stopLine: 6.2,       // from the middle of the junction, just behind the crossing; turns start and end here too
  clearOfCrossing: 7.9, // a car's middle is this far when its tail has left the crossing
  speed: 9,
  turnSpeed: 4.8,
  speedUp: 7,
  slowDown: 11,
  walkSpeed: [1.5, 2.5],
  walkOffset: [3.8, 4.8], // from the middle of the road: on the pavement, and on the crossing's stripes
  patience: 3,         // after this long at the kerb, cars let a pedestrian go first
  newWayAfter: 1.5,    // a car whose road ahead is full tries another way
  aside: 0.85,         // how far cars pull over for an ambulance
  asideRange: 17,
  asideSpeed: 4,
  wreckOffset: 3.75,   // half on the pavement, so that traffic gets past
};

// ---- the network: one lane each way on every road, the turns between them, and the pavements
function createNetwork(town) {
  const { nodes, edges } = town;
  const lanes = [];
  // Crossing edge * 2 is at the road's end a, and edge * 2 + 1 at its end b.
  const crossings = edges.flatMap((edge) => [edge.a, edge.b].map((node) => ({ node, edge: edge.id, people: 0, cars: 0, wait: 0, siren: false })));
  for (const edge of edges) {
    for (const [from, to, first, last] of [[edge.a, edge.b, 0, 1], [edge.b, edge.a, 1, 0]]) {
      lanes.push({
        id: lanes.length, edge: edge.id, from, to, length: edge.length,
        dx: (nodes[to].x - nodes[from].x) / edge.length, dz: (nodes[to].z - nodes[from].z) / edge.length,
        crossingIn: edge.id * 2 + last, crossingOut: edge.id * 2 + first, // the ones it meets when leaving and entering
        turns: [], cars: [], wrecks: [],
      });
    }
  }
  for (const lane of lanes) {
    for (const next of lanes) {
      if (next.from !== lane.to || next.edge === lane.edge) continue;
      lane.turns.push(createTurn(lane, next, nodes));
    }
  }
  const junctions = nodes.map((node) => ({
    busy: null, shared: node.edges.length > 2, waiting: [],
    inside: 0, siren: false, ambulance: null, // cars on their way through; an ambulance is near; the one that has it
  }));
  return { lanes, crossings, junctions, corners: createCorners(town) };
}

function pointOnLane(lane, s, nodes) {
  const from = nodes[lane.from];
  return {
    x: from.x + lane.dx * s - lane.dz * TRAFFIC.laneOffset,
    z: from.z + lane.dz * s + lane.dx * TRAFFIC.laneOffset,
  };
}

function createTurn(lane, next, nodes) {
  const start = pointOnLane(lane, lane.length - TRAFFIC.stopLine, nodes);
  const end = pointOnLane(next, TRAFFIC.stopLine, nodes);
  const straight = lane.dx === next.dx && lane.dz === next.dz;
  // Where the two lanes meet. Straight on, any point between them will do.
  const bend = straight ? { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 }
    : lane.dx ? { x: end.x, z: start.z } : { x: start.x, z: end.z };
  const turn = { to: next.id, straight, start, bend, end, length: 0 };
  let before = start;
  for (let i = 1; i <= 24; i++) {
    const at = pointOnTurn(turn, i / 24);
    turn.length += Math.hypot(at.x - before.x, at.z - before.z);
    before = at;
  }
  return turn;
}

function pointOnTurn({ start, bend, end }, t) {
  const [a, b, c] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
  return {
    x: a * start.x + b * bend.x + c * end.x,
    z: a * start.z + b * bend.z + c * end.z,
    dx: (1 - t) * (bend.x - start.x) + t * (end.x - bend.x),
    dz: (1 - t) * (bend.z - start.z) + t * (end.z - bend.z),
  };
}

// Every junction has four pavement corners. Corner node * 4 + i lies to the east if i has bit 1, to the south if bit 2.
function createCorners({ nodes, edges, side }) {
  const across = side + 1;
  const corners = [];
  for (const node of nodes) {
    const column = node.id % across;
    const row = Math.floor(node.id / across);
    const roadTo = (other) => node.edges.find((id) => edges[id].a === other || edges[id].b === other);
    for (let i = 0; i < 4; i++) {
      const [east, south] = [i & 1 ? 1 : -1, i & 2 ? 1 : -1];
      const besideX = column + east >= 0 && column + east < across ? node.id + east : -1;
      const besideZ = row + south >= 0 && row + south < across ? node.id + south * across : -1;
      const links = [];
      // Across the road on this side of the junction. Where there is none, it is just more pavement.
      const cross = (to, beside) => {
        const edge = beside < 0 ? undefined : roadTo(beside);
        links.push({ to, crossing: edge === undefined ? -1 : edge * 2 + (edges[edge].a === node.id ? 0 : 1) });
      };
      cross(node.id * 4 + (i ^ 1), besideZ);
      cross(node.id * 4 + (i ^ 2), besideX);
      // Along the block to the next junction.
      if (besideX >= 0) links.push({ to: besideX * 4 + (i ^ 1), crossing: -1 });
      if (besideZ >= 0) links.push({ to: besideZ * 4 + (i ^ 2), crossing: -1 });
      corners.push({ x: node.x, z: node.z, east, south, node: node.id, links });
    }
  }
  return corners;
}

// ---- the traffic itself
function createTraffic(town, seed = town.seed, { cars: carCount, people: walkers } = TRAFFIC) {
  const random = createRandom(seed + 3);
  const network = createNetwork(town);
  const { lanes } = network;
  const cars = random.shuffle(lanes).slice(0, carCount).map((lane, id) => {
    const car = {
      id, look: random(), paint: random(), lane, s: random.range(TRAFFIC.clearOfCrossing, lane.length - TRAFFIC.stopLine - TRAFFIC.carLength / 2),
      v: 0, turn: random.pick(lane.turns), going: false, holdsIn: null, holdsOut: null, wait: 0, x: 0, z: 0, angle: 0,
      state: 'driving', size: 1, aside: 0, reckless: null, // reckless: the person it is about to run over
    };
    lane.cars.push(car);
    placeCar(car, town.nodes);
    return car;
  });
  // Everyone on foot, and then one driver for each car, who stays out of sight until thrown out of an ambulance.
  const people = Array.from({ length: walkers + cars.length }, (_, id) => {
    const from = random.integer(0, network.corners.length - 1);
    const person = {
      id, look: random(), paint: random(), from, link: null, at: 0, length: 0, side: random.range(...TRAFFIC.walkOffset),
      speed: random.range(...TRAFFIC.walkSpeed), steps: random() * 10, walking: false, wait: 0, x: 0, z: 0, angle: 0,
      state: 'walking', size: 1, lift: 0, lie: 0, doomed: null,
    };
    if (id >= walkers) {
      cars[id - walkers].driver = person;
      Object.assign(person, { state: 'gone', size: 0, isDriver: true });
    }
    chooseWalk(person, network, random, -1);
    if (person.link.crossing < 0) { person.walking = true; person.at = random() * person.length; }
    placePerson(person, network);
    return person;
  });
  // sirens: where the ambulances are; whoever runs them keeps this up to date.
  return { town, network, cars, people, random, sirens: [], wrecks: [] };
}

function updateTraffic(traffic, dt) {
  const { network, cars, people } = traffic;
  for (const crossing of network.crossings) crossing.wait = 0;
  for (const person of people) {
    if (person.state === 'walking' && !person.walking) {
      const crossing = network.crossings[person.link.crossing];
      crossing.wait = Math.max(crossing.wait, person.wait);
    }
  }
  for (const car of cars) if (car.state === 'driving') askToGo(car, traffic, dt);
  for (const junction of network.junctions) {
    for (const car of junction.waiting) if (canGo(car, network)) letGo(car, network);
    junction.waiting = junction.waiting.filter((car) => !car.going);
  }
  for (const car of cars) if (car.state === 'driving') driveCar(car, traffic, dt);
  for (const person of people) if (person.state === 'walking') walkPerson(person, traffic, dt);
}

// ---- cars
const lineFor = (car) => car.lane.length - TRAFFIC.stopLine; // where the turn starts, for the car's middle
const stopFor = (car) => lineFor(car) - TRAFFIC.carLength / 2 - 0.2;

function askToGo(car, { network, random }, dt) {
  if (car.going || car.holdsOut || car.lane.cars[0] !== car) return; // first leave the crossing behind it
  const braking = car.v * car.v / (2 * TRAFFIC.slowDown);
  if (stopFor(car) - car.s > braking + 1.5) return;
  const { waiting } = network.junctions[car.lane.to];
  if (!waiting.includes(car)) waiting.push(car);
  car.wait += dt;
  if (car.wait > TRAFFIC.newWayAfter && !hasRoom(network.lanes[car.turn.to])) {
    car.turn = random.pick(car.lane.turns);
    car.wait = 0;
  }
}

function hasRoom(lane) {
  const last = lane.cars[lane.cars.length - 1];
  // A little spare, so that the tail really leaves the crossing and frees it.
  return !last || (last.lane === lane && last.s >= TRAFFIC.clearOfCrossing + TRAFFIC.carLength + TRAFFIC.carGap + 0.3);
}

function canGo(car, { lanes, crossings, junctions }) {
  const next = lanes[car.turn.to];
  const isFree = (crossing) => crossing.people === 0 && crossing.wait < TRAFFIC.patience;
  const junction = junctions[car.lane.to];
  if (junction.siren || junction.ambulance) return false;
  if (car.reckless) return car.reckless.doomed.ready && !junction.busy && isFree(crossings[next.crossingOut]) && hasRoom(next);
  return !junction.busy && isFree(crossings[car.lane.crossingIn]) && isFree(crossings[next.crossingOut]) && hasRoom(next);
}

function letGo(car, { lanes, crossings, junctions }) {
  const next = lanes[car.turn.to];
  const junction = junctions[car.lane.to];
  if (junction.shared) junction.busy = car; // at a mere bend, the two lanes never meet
  car.holdsIn = crossings[car.lane.crossingIn];
  car.holdsOut = crossings[next.crossingOut];
  car.holdsIn.cars++;
  car.holdsOut.cars++;
  car.going = true;
  junction.inside++;
  car.wait = 0;
  next.cars.push(car);
}

function driveCar(car, traffic, dt) {
  const { town, network, random } = traffic;
  const { speed, turnSpeed, speedUp, slowDown, stopLine, carLength, carGap } = TRAFFIC;
  const line = lineFor(car);
  let room = Infinity;       // how far it may go
  let limit = speed;
  const mine = car.lane.cars.indexOf(car);
  if (mine > 0) room = car.lane.cars[mine - 1].s - car.s - carLength - carGap;
  if (!car.going) room = Math.min(room, stopFor(car) - car.s);
  else {
    const next = network.lanes[car.turn.to];
    const ahead = next.cars[next.cars.indexOf(car) - 1];
    if (ahead && ahead.lane === next) room = Math.min(room, line - car.s + car.turn.length + ahead.s - stopLine - carLength - carGap);
    if (!car.turn.straight) limit = Math.sqrt(turnSpeed * turnSpeed + 2 * slowDown * Math.max(0, line - car.s));
  }
  // Pull over and slow down for an ambulance, but not into a wreck.
  const near = traffic.sirens.some((siren) => Math.hypot(siren.x - car.x, siren.z - car.z) < TRAFFIC.asideRange);
  const blocked = car.lane.wrecks.some((wreck) => wreck.s - car.s < carLength + 1.6 && wreck.s - car.s > -carLength - 0.3);
  const target = near && !blocked && !car.reckless ? TRAFFIC.aside : 0;
  car.aside += Math.max(-2.5 * dt, Math.min(2.5 * dt, target - car.aside));
  if (near && !car.going) limit = Math.min(limit, TRAFFIC.asideSpeed);
  room = Math.max(0, room);
  const slower = car.v - 2 * slowDown * dt; // nobody stops dead when a limit drops
  car.v = Math.min(car.v + speedUp * dt, speed, Math.max(limit, slower), Math.sqrt(2 * slowDown * room));
  car.s += Math.min(car.v * dt, room);

  if (car.going && car.s >= line + car.turn.length) { // round the corner, onto the next lane
    const junction = network.junctions[car.lane.to];
    if (junction.busy === car) junction.busy = null;
    junction.inside--;
    car.holdsIn.cars--;
    car.holdsIn = null;
    car.s += stopLine - line - car.turn.length;
    car.lane.cars.splice(car.lane.cars.indexOf(car), 1);
    car.lane = network.lanes[car.turn.to];
    car.turn = random.pick(car.lane.turns);
    car.going = false;
  }
  if (!car.going && car.holdsOut && car.s >= TRAFFIC.clearOfCrossing) {
    car.holdsOut.cars--;
    car.holdsOut = null;
  }
  placeCar(car, town.nodes);
}

function placeCar(car, nodes) {
  const past = car.s - lineFor(car);
  let { dx, dz } = car.lane;
  let at;
  if (car.going && past > 0) {
    at = pointOnTurn(car.turn, Math.min(1, past / car.turn.length));
    ({ dx, dz } = at);
  } else at = pointOnLane(car.lane, car.s, nodes);
  const length = Math.hypot(dx, dz);
  car.x = at.x - dz / length * car.aside;
  car.z = at.z + dx / length * car.aside;
  car.angle = Math.atan2(-dz, dx); // a turn about the y axis, for a shape that looks along x
}

// ---- when things go wrong. These only take cars and people out of the traffic and put them back.
const isOnOpenRoad = (car) => car.state === 'driving' && !car.going && !car.holdsOut && !car.reckless
  && car.s >= TRAFFIC.clearOfCrossing && car.s <= stopFor(car) + 0.2;

// The car keeps its place in the lane until it lies at the kerb, so that nobody drives into it meanwhile.
function startCrash(traffic, car) {
  const junction = traffic.network.junctions[car.lane.to];
  junction.waiting = junction.waiting.filter((other) => other !== car);
  Object.assign(car, { state: 'crashing', v: 0 });
}

function endCrash(traffic, car) {
  car.state = 'wrecked';
  car.lane.cars.splice(car.lane.cars.indexOf(car), 1);
  car.lane.wrecks.push(car);
  traffic.wrecks.push(car);
}

function removeWreck(traffic, car) {
  car.state = 'gone';
  car.lane.wrecks = car.lane.wrecks.filter((other) => other !== car);
  traffic.wrecks = traffic.wrecks.filter((other) => other !== car);
}

// Puts a car that is gone on an empty lane. False when there is none right now.
function returnCar({ town, network, random }, car) {
  const free = network.lanes.filter((lane) => !lane.cars.length && !lane.wrecks.length && !network.crossings[lane.crossingOut].cars);
  if (!free.length) return false;
  const lane = random.pick(free);
  Object.assign(car, {
    lane, s: random.range(TRAFFIC.clearOfCrossing, stopFor({ lane })), v: 0, turn: random.pick(lane.turns), wait: 0, aside: 0, state: 'driving',
  });
  lane.cars.push(car);
  placeCar(car, town.nodes);
  return true;
}

function stopWalking({ network }, person) {
  if (person.walking && person.link.crossing >= 0) network.crossings[person.link.crossing].people--;
  Object.assign(person, { state: 'down', walking: false });
}

function returnPerson({ network, random }, person, corner = random.integer(0, network.corners.length - 1)) {
  Object.assign(person, { state: 'walking', from: corner, lift: 0, lie: 0 });
  chooseWalk(person, network, random, -1);
  placePerson(person, network);
}

// ---- pedestrians
function chooseWalk(person, { corners }, random, cameFrom) {
  const ways = corners[person.from].links.filter((link) => link.to !== cameFrom);
  // Walking along a block counts double, or they would circle one junction all day.
  const { node } = corners[person.from];
  person.link = random.pick(ways.flatMap((link) => (corners[link.to].node === node ? [link] : [link, link])));
  const [a, b] = [corners[person.from], corners[person.link.to]];
  person.length = Math.abs(b.x + b.east * person.side - a.x - a.east * person.side)
    + Math.abs(b.z + b.south * person.side - a.z - a.south * person.side); // one of the two is zero
  person.at = 0;
  person.wait = 0;
  person.walking = person.link.crossing < 0;
}

function walkPerson(person, { network, random, wrecks }, dt) {
  if (!person.walking) {
    const crossing = network.crossings[person.link.crossing];
    person.wait += dt;
    if (crossing.cars > 0 || crossing.siren) return;
    crossing.people++;
    person.walking = true;
  }
  if (person.doomed) { // stops in front of the car that won't stop, and stares at it
    person.at = Math.min(person.at + person.speed * dt, person.doomed.at);
    person.doomed.ready = person.at === person.doomed.at;
    if (!person.doomed.ready) person.steps += person.speed * dt;
    placePerson(person, network);
    return;
  }
  person.at += person.speed * dt;
  person.steps += person.speed * dt;
  if (person.at >= person.length) {
    if (person.link.crossing >= 0) network.crossings[person.link.crossing].people--;
    const cameFrom = person.from;
    person.from = person.link.to;
    chooseWalk(person, network, random, cameFrom);
  }
  placePerson(person, network);
  for (const wreck of wrecks) stepAround(person, wreck);
}

// Over the lawn past a car that lies across the pavement.
function stepAround(person, wreck) {
  const { dx, dz } = wreck.lane;
  const [x, z] = [person.x - wreck.x, person.z - wreck.z];
  const along = Math.abs(x * dx + z * dz);
  const outward = -x * dz + z * dx;
  if (along > 4 || Math.abs(outward) > 1.6) return;
  const push = Math.max(0, 1.5 - outward) * Math.min(1, (4 - along) / 1.4);
  person.x -= dz * push;
  person.z += dx * push;
}

function placePerson(person, { corners }) {
  const [a, b] = [corners[person.from], corners[person.link.to]];
  const [ax, az] = [a.x + a.east * person.side, a.z + a.south * person.side];
  const [bx, bz] = [b.x + b.east * person.side, b.z + b.south * person.side];
  const share = person.at / person.length;
  person.x = ax + (bx - ax) * share;
  person.z = az + (bz - az) * share;
  person.angle = Math.atan2(-(bz - az), bx - ax);
}

if (typeof module !== 'undefined') module.exports = {
  TRAFFIC, createNetwork, createTraffic, updateTraffic, pointOnLane, stopFor, lineFor, isOnOpenRoad,
  startCrash, endCrash, removeWreck, returnCar, stopWalking, returnPerson,
};
