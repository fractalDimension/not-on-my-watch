'use strict';
/* global SERVICES, SCORE, multiplierFor, TRAFFIC, createRandom, updateTraffic, pointOnLane, stopFor, isOnOpenRoad, startCrash, endCrash,
   removeWreck, returnCar, stopWalking, returnPerson */
// Accidents, and the ambulances that you send to them. No drawing here, so node can play whole games.

const RESCUE = {
  fleet: 3,
  first: 4,                // seconds until the first accident
  every: [8, 16],          // seconds between accidents
  mostOpen: 5,
  limit: [45, 75],         // seconds to reach someone
  spare: 18,               // and at least this much more than an ambulance needs from its base
  hitAndRun: 0.25,         // share of accidents; the rest are people on the pavement and cars
  onFoot: 0.4,
  pairs: true,             // cars that are close crash into each other
  burst: { chance: 0, size: [2, 2] }, // now and then several at once
  burstGap: [0.7, 1.8],
  goal: Infinity,          // people to save
  waitForHit: 8,           // how long to look out for someone to run over
  crashRange: 9,           // two cars this close crash into each other
  loading: 2,
  door: 0.7,               // from the garage to the road, or back
  speed: 13.5,             // cars do 9
  calmSpeed: 10,           // on the way back without a patient
  turnSpeed: 7,
  speedUp: 14,
  slowDown: 20,
  length: 4.4,
  turnStart: 4.5,          // from the middle of the junction
  waitLine: 8.4,
  siren: 24,               // junctions this near are kept free
  kerb: 4.4,               // where people lie, from the middle of the road
};

// ---- routes. A place on the road is an edge and t, the distance from that edge's end a.
function findRoute({ nodes, edges }, from, to) {
  const best = nodes.map(() => Infinity);
  const before = nodes.map(() => -1);
  const start = edges[from.edge];
  best[start.a] = from.t;
  best[start.b] = start.length - from.t;
  const open = new Set(nodes.keys());
  while (open.size) {
    let at = -1;
    for (const id of open) if (at < 0 || best[id] < best[at]) at = id;
    open.delete(at);
    for (const id of nodes[at].edges) {
      const next = edges[id].a === at ? edges[id].b : edges[id].a;
      if (best[at] + edges[id].length < best[next]) { best[next] = best[at] + edges[id].length; before[next] = at; }
    }
  }
  const end = edges[to.edge];
  const [viaA, viaB] = [best[end.a] + to.t, best[end.b] + end.length - to.t];
  const direct = from.edge === to.edge ? Math.abs(from.t - to.t) : Infinity;
  if (direct <= Math.min(viaA, viaB)) return { length: direct, nodes: [] };
  const route = [];
  for (let at = viaA <= viaB ? end.a : end.b; at >= 0; at = before[at]) route.unshift(at);
  return { length: Math.min(viaA, viaB), nodes: route };
}

function pointOnEdge({ nodes, edges }, edge, t) {
  const { a, b, length } = edges[edge];
  return { x: nodes[a].x + (nodes[b].x - nodes[a].x) * t / length, z: nodes[a].z + (nodes[b].z - nodes[a].z) * t / length };
}

// A path is a list of parts, each straight along a road or a curve through a junction.
// first: the rest of a curve that an ambulance is in the middle of.
function createPath(town, from, to, first = null) {
  const { nodes, edges } = town;
  const route = findRoute(town, from, to);
  const parts = first ? [first] : [];
  let { edge, t } = from;
  const straight = (goal) => {
    if (Math.abs(goal - t) > 1e-9) parts.push({ edge, from: t, to: goal, length: Math.abs(goal - t) });
  };
  route.nodes.forEach((node, i) => {
    const last = i === route.nodes.length - 1;
    const next = last ? to.edge : nodes[node].edges.find((id) => edges[id].a === route.nodes[i + 1] || edges[id].b === route.nodes[i + 1]);
    const near = (id) => (edges[id].a === node ? RESCUE.turnStart : edges[id].length - RESCUE.turnStart);
    straight(near(edge));
    const [start, end, bend] = [pointOnEdge(town, edge, near(edge)), pointOnEdge(town, next, near(next)), nodes[node]];
    const crossing = (id) => id * 2 + (edges[id].a === node ? 0 : 1);
    const isStraight = Math.abs(start.x - end.x) < 1e-6 || Math.abs(start.z - end.z) < 1e-6;
    parts.push({
      node, start, end, bend, edge: next, t: near(next), straight: isStraight, crossings: [crossing(edge), crossing(next)],
      length: isStraight ? RESCUE.turnStart * 2 : RESCUE.turnStart * 1.6232, // the length of this curve
    });
    edge = next;
    t = near(next);
  });
  straight(to.t);
  let length = 0;
  for (const part of parts) { part.at = length; length += part.length; }
  return { parts, length, end: to }; // without parts, it is there already
}

function pointOnPath(town, { parts }, distance) {
  const part = parts.find(({ at, length }) => distance <= at + length) || parts[parts.length - 1];
  if (!part) return null;
  const share = Math.min(1, Math.max(0, (distance - part.at) / part.length));
  if (part.node === undefined) {
    const ends = [pointOnEdge(town, part.edge, part.from), pointOnEdge(town, part.edge, part.to)];
    const [dx, dz] = [(ends[1].x - ends[0].x) / part.length, (ends[1].z - ends[0].z) / part.length];
    return { part, x: ends[0].x + dx * share * part.length, z: ends[0].z + dz * share * part.length, dx, dz };
  }
  const { start, bend, end } = part;
  const s = part.skip ? part.skip + (1 - part.skip) * share : share;
  const mix = (a, b, c) => (1 - s) * (1 - s) * a + 2 * s * (1 - s) * b + s * s * c;
  const slope = (a, b, c) => (1 - s) * (b - a) + s * (c - b);
  const [dx, dz] = [slope(start.x, bend.x, end.x), slope(start.z, bend.z, end.z)];
  const size = Math.hypot(dx, dz);
  return { part, x: mix(start.x, bend.x, end.x), z: mix(start.z, bend.z, end.z), dx: dx / size, dz: dz / size };
}

// ---- the game
// level: whatever should differ from RESCUE. score: what you bring along.
function createRescue(town, traffic, seed = town.seed, level = {}, score = 0) {
  const settings = { ...RESCUE, ...level };
  const { base, dropoff } = town.services.ambulance;
  const place = (id) => {
    const lot = town.lots[id];
    const { edge, x, z } = lot.front;
    const a = town.nodes[town.edges[edge].a];
    return { edge, t: Math.abs(x - a.x) + Math.abs(z - a.z), x: lot.x, z: lot.z };
  };
  return {
    town, traffic, settings, random: createRandom(seed + 4), base: place(base), dropoff: place(dropoff),
    ambulances: Array.from({ length: settings.fleet }, (_, id) => ({
      id, state: 'base', goal: null, patient: null, path: null, done: 0, v: 0, wait: 0, side: 0, holds: null,
      x: 0, z: 0, angle: 0, dx: 1, dz: 0,
    })),
    accidents: [], repairs: [], wantsHit: null,
    next: settings.first, burst: 0, clock: 0, nextId: 0, saved: 0, lost: 0,
    health: 1, score, streak: 0, outcome: null, // then 'won' or 'failed'
    events: [],            // what happened since the last look, for pictures and sounds; the reader empties it
  };
}

const isOpen = (accident) => accident.state === 'falling' || accident.state === 'waiting';
const countFree = (rescue) => rescue.ambulances.filter((ambulance) => ambulance.state === 'base').length;

function updateRescue(rescue, dt) {
  rescue.clock += dt;
  scheduleAccidents(rescue, dt);
  soundSirens(rescue);
  updateTraffic(rescue.traffic, dt);
  watchHit(rescue, dt);
  for (const accident of rescue.accidents) updateAccident(rescue, accident, dt);
  for (const ambulance of rescue.ambulances) updateAmbulance(rescue, ambulance, dt);
  rescue.accidents = rescue.accidents.filter(({ state }) => state !== 'saved' && state !== 'lost');
  for (const repair of rescue.repairs) {
    repair.car.size = Math.max(0, repair.car.size - 3 * dt);
    repair.left -= dt;
    if (repair.left <= 0 && returnCar(rescue.traffic, repair.car)) repair.finished = true;
  }
  rescue.repairs = rescue.repairs.filter((repair) => !repair.finished);
  // Whoever comes back grows out of nothing.
  for (const car of rescue.traffic.cars) if (car.state === 'driving') car.size = Math.min(1, car.size + 3 * dt);
  for (const person of rescue.traffic.people) if (person.state === 'walking') person.size = Math.min(1, person.size + 3 * dt);
}

// ---- accidents
function scheduleAccidents(rescue, dt) {
  if (rescue.wantsHit) return;
  const { settings, random } = rescue;
  rescue.next -= dt;
  if (rescue.accidents.filter(isOpen).length >= settings.mostOpen) {
    // Full: the next one doesn't come the moment that there is room.
    rescue.next = Math.max(rescue.next, settings.every[0] / 2);
    rescue.burst = 0;
    return;
  }
  if (rescue.next > 0) return;
  if (rescue.burst > 0) rescue.burst--;
  else if (random() < settings.burst.chance) rescue.burst = random.integer(...settings.burst.size) - 1;
  rescue.next = random.range(...(rescue.burst > 0 ? RESCUE.burstGap : settings.every));
  const roll = rescue.random();
  if (roll < settings.hitAndRun) rescue.wantsHit = { left: RESCUE.waitForHit, car: null, person: null };
  else causeAccident(rescue, roll < settings.hitAndRun + settings.onFoot);
}

function causeAccident(rescue, onFoot) {
  const done = onFoot ? hurtWalker(rescue) || crashCar(rescue) : crashCar(rescue) || hurtWalker(rescue);
  if (!done) rescue.next = 1;
}

function addAccident(rescue, details) {
  const { random, town, settings } = rescue;
  // Fair from the start: an ambulance that leaves at once always gets there in time.
  const route = findRoute(town, rescue.base, details.access);
  const needed = route.length / RESCUE.speed + route.nodes.length * 1.2 + RESCUE.door + settings.spare;
  const limit = Math.max(random.range(...settings.limit), needed);
  const accident = { id: rescue.nextId++, state: 'falling', limit, left: limit, age: 0, ambulance: null, move: null, ...details };
  rescue.accidents.push(accident);
  rescue.events.push({ type: 'accident', accident });
  return accident;
}

// The nearest place on this road where an ambulance can stop without standing on a crossing.
function accessAt(town, edge, t) {
  return { edge, t: Math.min(town.edges[edge].length - RESCUE.waitLine + 0.1, Math.max(RESCUE.waitLine - 0.1, t)) };
}
const isFarFromOthers = (rescue, x, z) => rescue.accidents.every((other) => !isOpen(other) || Math.hypot(other.x - x, other.z - z) > 7);

function hurtWalker(rescue) {
  const { traffic, town, random } = rescue;
  const { corners } = traffic.network;
  const roadOf = (person) => {
    const [a, b] = [corners[person.from].node, corners[person.link.to].node];
    return a === b ? undefined : town.nodes[a].edges.find((id) => town.edges[id].a === b || town.edges[id].b === b);
  };
  const ready = traffic.people.filter((person) => person.state === 'walking' && person.walking && person.size === 1
    && person.at > 2 && person.at < person.length - 2 && roadOf(person) !== undefined && isFarFromOthers(rescue, person.x, person.z));
  if (!ready.length) return false;
  const person = random.pick(ready);
  const edge = roadOf(person);
  const a = town.nodes[town.edges[edge].a];
  const isAcross = a.z === town.nodes[town.edges[edge].b].z;
  const t = isAcross ? person.x - a.x : person.z - a.z;
  stopWalking(traffic, person);
  addAccident(rescue, {
    kind: random() < 0.6 ? 'banana' : 'piano', person, car: null, x: person.x, z: person.z, access: accessAt(town, edge, t), fall: 0.7,
  });
  return true;
}

// One car hits the kerb, or two that are close hit each other.
function crashCar(rescue) {
  const { traffic, random } = rescue;
  const ready = traffic.cars.filter((car) => isOnOpenRoad(car) && car.size === 1 && isFarFromOthers(rescue, car.x, car.z)
    && traffic.wrecks.every((wreck) => wreck.lane.edge !== car.lane.edge));
  if (!ready.length) return false;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const partnersOf = (car) => ready.filter((other) => other !== car && other.lane.edge === car.lane.edge && distance(car, other) < RESCUE.crashRange)
    .sort((a, b) => distance(car, a) - distance(car, b));
  const pairs = ready.filter((car) => partnersOf(car).length);
  const car = pairs.length && random() < 0.4 ? random.pick(pairs) : random.pick(ready);
  const partner = rescue.settings.pairs ? partnersOf(car)[0] : null;
  if (partner) {
    // They meet halfway between them.
    const middle = { x: (car.x + partner.x) / 2, z: (car.z + partner.z) / 2 };
    for (const [one, other] of [[car, partner], [partner, car]]) wreckCar(rescue, one, middle, other);
  } else wreckCar(rescue, car, null, null);
  return true;
}

function wreckCar(rescue, car, middle, partner) {
  const { town, traffic, random } = rescue;
  const { lane } = car;
  const from = { x: car.x, z: car.z, angle: car.angle };
  const rest = pointOnLane(lane, car.s, town.nodes);
  const outward = TRAFFIC.wreckOffset - TRAFFIC.laneOffset;
  const to = { x: rest.x - lane.dz * outward, z: rest.z + lane.dx * outward, angle: car.angle + random.range(-0.12, 0.12) };
  let bump = { x: from.x + lane.dx * 0.8, z: from.z + lane.dz * 0.8 };
  if (middle) { // nose to tail or side by side: as far as the paint
    const length = Math.hypot(middle.x - from.x, middle.z - from.z);
    const reach = Math.max(0, length - (partner.lane === lane ? TRAFFIC.carLength / 2 : TRAFFIC.carWidth / 2));
    bump = { x: from.x + (middle.x - from.x) / length * reach, z: from.z + (middle.z - from.z) / length * reach };
  }
  startCrash(traffic, car);
  const edge = town.edges[lane.edge];
  addAccident(rescue, {
    kind: 'crash', person: car.driver, car, partner: partner && partner.id, x: to.x, z: to.z,
    access: accessAt(town, lane.edge, lane.from === edge.a ? car.s : edge.length - car.s),
    fall: 1.1, crash: { from, bump, to, turns: random.pick([-1, 1]) },
  });
}

// Someone on a crossing and a car that should stop for them. The car won't.
function watchHit(rescue, dt) {
  const hit = rescue.wantsHit;
  if (!hit) return;
  const { traffic, town } = rescue;
  const { crossings, junctions } = traffic.network;
  hit.left -= dt;
  if (!hit.car) {
    for (const car of rescue.random.shuffle(traffic.cars)) {
      const crossing = crossings[car.lane.crossingIn];
      const junction = junctions[car.lane.to];
      if (!isOnOpenRoad(car) || car.size < 1 || car.lane.cars[0] !== car || crossing.people !== 1 || crossing.siren || junction.siren) continue;
      if (stopFor(car) - car.s > 9) continue;
      const person = traffic.people.find((one) => one.state === 'walking' && one.walking && one.link.crossing === car.lane.crossingIn);
      // Where on the crossing the car's lane is, counted from the kerb where this person started.
      const lane = pointOnLane(car.lane, 0, town.nodes);
      const start = traffic.network.corners[person.from];
      const at = car.lane.dx ? Math.abs(lane.z - start.z - start.south * person.side) : Math.abs(lane.x - start.x - start.east * person.side);
      if (person.at > at) continue; // already past
      person.doomed = { at, ready: false };
      car.reckless = person;
      crossing.cars++;     // so that nobody else steps onto it
      Object.assign(hit, { car, person, crossing, left: 5 });
      return;
    }
    if (hit.left <= 0) { rescue.wantsHit = null; causeAccident(rescue, true); }
    return;
  }
  const { car, person, crossing } = hit;
  const calm = () => { person.doomed = null; car.reckless = null; crossing.cars--; rescue.wantsHit = null; };
  if (!car.going) {
    // An ambulance is coming, or the car can't get away: they both have a lucky day.
    if (hit.left <= 0 || crossing.siren || junctions[car.lane.to].siren) { calm(); rescue.next = 1; }
    return;
  }
  const { lane } = car;
  if (car.s + TRAFFIC.carLength / 2 < lane.length - person.side - 0.35) return;
  calm();
  const edge = town.edges[lane.edge];
  const along = pointOnLane(lane, lane.length - RESCUE.kerb, town.nodes);
  const outward = RESCUE.kerb - TRAFFIC.laneOffset;
  stopWalking(traffic, person);
  const to = { x: along.x - lane.dz * outward, z: along.z + lane.dx * outward };
  addAccident(rescue, {
    kind: 'hit', person, car: null, driver: car.id, ...to, fall: 1, access: accessAt(town, lane.edge, lane.from === edge.a ? edge.length : 0),
    move: { from: { x: person.x, z: person.z }, to, height: 6, length: 1, time: 0, turns: 2 },
  });
}

const ease = (share) => share * share * (3 - 2 * share);

function updateAccident(rescue, accident, dt) {
  const { person, car, move, crash } = accident;
  accident.age += dt;
  if (move) {              // through the air
    move.time = Math.min(move.length, move.time + dt);
    const share = move.time / move.length;
    person.x = move.from.x + (move.to.x - move.from.x) * share;
    person.z = move.from.z + (move.to.z - move.from.z) * share;
    person.lift = 4 * move.height * share * (1 - share);
    person.lie = move.upright ? 1 - share : move.turns * 4 * share + share; // quarter turns
    if (share === 1) { accident.move = null; person.lift = 0; if (!move.upright) person.lie = 1; }
  } else if (accident.state === 'falling' && !car) {
    const share = Math.min(1, accident.age / accident.fall);
    person.lie = accident.kind === 'piano' ? Math.max(0, share * 6 - 5) : share; // upright until the piano lands
  }
  if (accident.state === 'falling') {
    if (crash) {
      const share = Math.min(1, accident.age / accident.fall);
      const [a, b, part] = share < 0.25 ? [crash.from, crash.bump, share * 4] : [crash.bump, crash.to, ease((share - 0.25) / 0.75)];
      car.x = a.x + (b.x - a.x) * part;
      car.z = a.z + (b.z - a.z) * part;
      car.angle = share < 0.25 ? crash.from.angle : crash.from.angle + (crash.to.angle - crash.from.angle + crash.turns * Math.PI * 2) * part;
    }
    if (accident.age >= accident.fall) {
      accident.state = 'waiting';
      if (crash) { car.angle = crash.to.angle; endCrash(rescue.traffic, car); }
    }
  }
  if (!isOpen(accident)) return;
  accident.left = Math.max(0, accident.left - dt);
  if (accident.left > 0 || accident.state === 'falling') return;
  accident.state = 'lost';
  rescue.lost++;
  rescue.streak = 0;
  rescue.health = Math.max(0, rescue.health - SCORE.loss);
  if (rescue.health < 1e-6) rescue.outcome = rescue.outcome || 'failed';
  rescue.events.push({ type: 'lost', x: accident.x, z: accident.z });
  clearAway(rescue, accident);
  leaveTown(rescue, person, null);
}

// The wreck shrinks away, and the car comes back somewhere else a little later.
function clearAway(rescue, accident) {
  if (!accident.car) return;
  removeWreck(rescue.traffic, accident.car);
  rescue.repairs.push({ car: accident.car, left: 3 });
  accident.car = null;
}

function leaveTown(rescue, person, corner) {
  person.size = 0;
  if (person.isDriver) person.state = 'gone';
  else returnPerson(rescue.traffic, person, corner === null ? undefined : corner);
}

// ---- ambulances
// Junctions and crossings just ahead of an ambulance let nobody new in.
function soundSirens({ traffic, ambulances }) {
  const { junctions, crossings } = traffic.network;
  for (const junction of junctions) junction.siren = false;
  for (const crossing of crossings) crossing.siren = false;
  traffic.sirens = ambulances.filter(({ state }) => state !== 'base');
  for (const { path, done } of traffic.sirens) {
    if (!path) continue;
    for (const part of path.parts) {
      if (part.node === undefined || part.at - done > RESCUE.siren || done > part.at + part.length + 2.5) continue;
      junctions[part.node].siren = true;
      for (const id of part.crossings) crossings[id].siren = true;
    }
  }
}

const nextFree = (rescue) => rescue.ambulances.find(({ state }) => state === 'base');

// What an ambulance is doing, in the five ways that a player cares about.
function statusOf({ state, goal, patient }) {
  if (state === 'base' || state === 'loading') return state;
  if (patient) return 'carrying';
  return goal ? 'going' : 'home';
}

// Sends an ambulance from the base, any free one unless you name it. False when it isn't there.
function sendAmbulance(rescue, accident, ambulance = nextFree(rescue)) {
  if (!ambulance || ambulance.state !== 'base' || !isOpen(accident)) return false;
  const start = pointOnEdge(rescue.town, rescue.base.edge, rescue.base.t);
  Object.assign(ambulance, { state: 'leaving', goal: accident, wait: 0, door: 0, v: 0, side: 0, x: rescue.base.x, z: rescue.base.z, path: null });
  const size = Math.hypot(start.x - ambulance.x, start.z - ambulance.z);
  Object.assign(ambulance, { dx: (start.x - ambulance.x) / size, dz: (start.z - ambulance.z) / size });
  ambulance.angle = Math.atan2(-ambulance.dz, ambulance.dx);
  rescue.events.push({ type: 'sent', ambulance });
  return true;
}

const canCommand = ({ state }) => ['leaving', 'driving', 'loading', 'carrying', 'returning'].includes(state);

// Sends one that is already out. With a patient on board, the patient has to get out first.
function redirectAmbulance(rescue, ambulance, accident) {
  if (!canCommand(ambulance) || !isOpen(accident)) return false;
  if (ambulance.goal === accident) return true;
  if (ambulance.patient) throwOut(rescue, ambulance);
  stopLoading(ambulance);
  ambulance.goal = accident;
  if (ambulance.state !== 'leaving') { ambulance.state = 'driving'; drive(rescue, ambulance, accident.access); }
  rescue.events.push({ type: 'sent', ambulance });
  return true;
}

function dropPatient(rescue, ambulance) {
  if (ambulance.state !== 'carrying') return false;
  throwOut(rescue, ambulance);
  goHome(rescue, ambulance);
  return true;
}

function throwOut(rescue, ambulance) {
  const { town } = rescue;
  const accident = ambulance.patient;
  const at = whereIs(ambulance, town);
  const access = accessAt(town, at.edge, at.t);
  const spot = pointOnEdge(town, access.edge, access.t);
  const { a, b, length } = town.edges[access.edge];
  const [dx, dz] = [(town.nodes[b].x - town.nodes[a].x) / length, (town.nodes[b].z - town.nodes[a].z) / length];
  const side = ambulance.dx * dx + ambulance.dz * dz < 0 ? -1 : 1; // out of the right-hand door
  const to = { x: spot.x - dz * side * RESCUE.kerb, z: spot.z + dx * side * RESCUE.kerb };
  Object.assign(accident, {
    kind: 'dropped', state: 'falling', age: 0, fall: 0.8, crash: null, ambulance: null, access, ...to,
    move: { from: { x: ambulance.x, z: ambulance.z }, to, height: 4, length: 0.8, time: 0, turns: 1 },
  });
  Object.assign(accident.person, { state: 'down', size: 1 });
  ambulance.patient = null;
  rescue.events.push({ type: 'dropped', accident });
}

function stopLoading(ambulance) {
  if (ambulance.state !== 'loading') return;
  const { goal } = ambulance;
  const { person } = goal;
  Object.assign(goal, { state: 'waiting', ambulance: null, move: null });
  if (!goal.car) Object.assign(person, { x: goal.x, z: goal.z, lift: 0, lie: 1, size: 1 });
  else person.size = 0;
}

function goHome(rescue, ambulance) {
  ambulance.goal = null;
  if (ambulance.state === 'leaving') return; // it turns round at the road
  ambulance.state = 'returning';
  drive(rescue, ambulance, rescue.base);
}

// The place on the road where it is, or where the curve that it is on ends.
function whereIs({ path, done }, town) {
  if (!path.parts.length) return { edge: path.end.edge, t: path.end.t };
  const { part } = pointOnPath(town, path, done);
  if (part.node !== undefined) return { edge: part.edge, t: part.t, part };
  const share = Math.min(1, (done - part.at) / part.length);
  return { edge: part.edge, t: part.from + (part.to - part.from) * share, part };
}

function drive(rescue, ambulance, to) {
  const { town, traffic } = rescue;
  const { junctions } = traffic.network;
  let from = ambulance.path ? whereIs(ambulance, town) : rescue.base;
  let first = null;
  if (from.part && from.part.node !== undefined) { // finish the curve before anything else
    const { part } = from;
    const share = (ambulance.done - part.at) / part.length;
    const skip = (part.skip || 0) + (1 - (part.skip || 0)) * share;
    first = { ...part, skip, length: Math.max(1e-6, part.length * (1 - share)) };
  } else if (ambulance.holds !== null) { junctions[ambulance.holds].ambulance = null; ambulance.holds = null; }
  from = { edge: from.edge, t: from.t };
  ambulance.path = createPath(town, from, to, first);
  ambulance.done = 0;
  ambulance.redrawn = (ambulance.redrawn || 0) + 1; // tells the picture of the route to change
}

function updateAmbulance(rescue, ambulance, dt) {
  const { goal } = ambulance;
  // Someone else was quicker, or nobody was quick enough.
  if (goal && !isOpen(goal) && goal.ambulance !== ambulance) { goHome(rescue, ambulance); }
  switch (ambulance.state) {
    case 'leaving': {
      ambulance.wait += dt;
      const door = pointOnEdge(rescue.town, rescue.base.edge, rescue.base.t);
      const isClear = [...rescue.traffic.cars, ...rescue.ambulances].every((other) => other === ambulance || other.state === 'base'
        || other.state === 'gone' || (other.state === 'leaving' && other.door === 0) || Math.hypot(other.x - door.x, other.z - door.z) > 4.5);
      if (ambulance.door === 0 && !isClear && ambulance.wait < 1.5) break;
      ambulance.door = Math.min(1, ambulance.door + dt / RESCUE.door);
      ambulance.x = rescue.base.x + (door.x - rescue.base.x) * ambulance.door;
      ambulance.z = rescue.base.z + (door.z - rescue.base.z) * ambulance.door;
      if (ambulance.door < 1) break;
      ambulance.state = ambulance.goal ? 'driving' : 'returning';
      drive(rescue, ambulance, ambulance.goal ? ambulance.goal.access : rescue.base);
      break;
    }
    case 'driving':
      if (moveAmbulance(rescue, ambulance, dt)) {
        Object.assign(ambulance, { state: 'loading', wait: 0 });
        Object.assign(ambulance.goal, { ambulance, state: ambulance.goal.state === 'falling' ? 'falling' : 'loading' });
      }
      break;
    case 'loading': {
      if (goal.state === 'falling') break; // still in the air
      goal.state = 'loading';
      ambulance.wait += dt;
      const jump = 0.6;
      if (ambulance.wait > RESCUE.loading - jump && !goal.move) {
        goal.person.size = 1;
        goal.move = { from: { x: goal.x, z: goal.z }, to: { x: ambulance.x, z: ambulance.z }, height: 3, length: jump, time: 0, upright: true };
      }
      if (ambulance.wait < RESCUE.loading) break;
      goal.person.size = 0;
      Object.assign(goal, { state: 'riding', move: null });
      clearAway(rescue, goal);
      Object.assign(ambulance, { patient: goal, goal: null, state: 'carrying' });
      drive(rescue, ambulance, rescue.dropoff);
      rescue.events.push({ type: 'picked', ambulance });
      break;
    }
    case 'carrying':
    case 'returning':
      if (moveAmbulance(rescue, ambulance, dt)) {
        const { x, z } = ambulance;
        Object.assign(ambulance, { state: 'arriving', door: 1, street: { x, z }, place: ambulance.patient ? rescue.dropoff : rescue.base });
      }
      break;
    case 'arriving': {
      const { place, street: door } = ambulance;
      ambulance.door = Math.max(0, ambulance.door - dt / RESCUE.door);
      ambulance.x = place.x + (door.x - place.x) * ambulance.door;
      ambulance.z = place.z + (door.z - place.z) * ambulance.door;
      const size = Math.hypot(place.x - door.x, place.z - door.z);
      Object.assign(ambulance, { dx: (place.x - door.x) / size, dz: (place.z - door.z) / size });
      if (ambulance.door > 0) break;
      if (ambulance.patient) {
        ambulance.patient.state = 'saved';
        rescue.saved++;
        const points = Math.round((SCORE.saved + SCORE.perSecond * Math.round(ambulance.patient.left)) * multiplierFor(rescue.streak));
        rescue.score += points;
        rescue.streak++;
        rescue.health = Math.min(1, rescue.health + SCORE.cure);
        if (rescue.saved >= rescue.settings.goal) rescue.outcome = rescue.outcome || 'won';
        rescue.events.push({ type: 'saved', x: place.x, z: place.z, points });
        leaveTown(rescue, ambulance.patient.person, cornerNear(rescue, place));
        ambulance.patient = null;
      }
      const isHome = SERVICES.ambulance.dropoffAtBase || place === rescue.base;
      ambulance.path = null;
      if (isHome) ambulance.state = 'base';
      else { // back out of the hospital, and home
        ambulance.path = createPath(rescue.town, place, rescue.base);
        Object.assign(ambulance, { state: 'returning', done: 0, v: 0 });
      }
      break;
    }
    default:
  }
  // Turn the picture smoothly, also when it reverses on the spot.
  if (ambulance.state === 'base') return;
  const turn = Math.atan2(-ambulance.dz, ambulance.dx) - ambulance.angle;
  ambulance.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-14 * dt));
}

function cornerNear({ traffic }, { x, z }) {
  const { corners } = traffic.network;
  const distance = (corner) => Math.hypot(corner.x + corner.east * 4 - x, corner.z + corner.south * 4 - z);
  return corners.reduce((best, corner, i) => (distance(corner) < distance(corners[best]) ? i : best), 0);
}

// Is there a car close by on its right? With `aside`, only one that has pulled over less than that: it is beside a wreck.
function hasCarOnRight({ cars }, { x, z, dx, dz }, aside = Infinity) {
  return cars.some((car) => {
    if (car.state !== 'driving' || car.aside > aside) return false;
    const [east, south] = [car.x - x, car.z - z];
    const right = south * dx - east * dz;
    return Math.abs(east * dx + south * dz) < 7 && right > 0.5 && right < 3.5 && car.lane.dx * dx + car.lane.dz * dz > 0.5;
  });
}

// Drives on along its path, in the middle of the road. True when it has arrived.
function moveAmbulance(rescue, ambulance, dt) {
  const { town, traffic, ambulances } = rescue;
  const { junctions, crossings } = traffic.network;
  const { path } = ambulance;
  const brake = (room) => Math.sqrt(2 * RESCUE.slowDown * Math.max(0, room));
  let room = path.length - ambulance.done;
  let limit = ambulance.state === 'returning' ? RESCUE.calmSpeed : RESCUE.speed;
  let side = 0;
  let follow = Infinity;     // room behind another ambulance
  for (const other of ambulances) {
    if (other === ambulance || !other.path || other.state === 'arriving') continue;
    const [x, z] = [other.x - ambulance.x, other.z - ambulance.z];
    const ahead = x * ambulance.dx + z * ambulance.dz;
    const aside = Math.abs(x * ambulance.dz - z * ambulance.dx);
    if (aside > 2.5 || Math.abs(ahead) > 14) continue;
    const same = other.dx * ambulance.dx + other.dz * ambulance.dz;
    // Each keeps to its right, but not into a car that can't pull over. Then the other one gives more room.
    if (same < -0.5) side = hasCarOnRight(traffic, ambulance, 0.6) ? 0.1 : hasCarOnRight(traffic, other, 0.6) && !hasCarOnRight(traffic, ambulance) ? 1.75 : 0.95;
    else if (same > 0.5 && ahead > 0) follow = Math.min(follow, Math.max(0, ahead - RESCUE.length - 0.8));
  }
  room = Math.min(room, follow);
  if (ambulance.holds !== null) {
    const held = path.parts.find((part) => part.node === ambulance.holds && ambulance.done <= part.at + part.length + 2.5);
    // Let go of it once through, and also when another ambulance got in between: that one has to go first.
    if (!held || (held.at > ambulance.done && follow < held.at - ambulance.done)) { junctions[ambulance.holds].ambulance = null; ambulance.holds = null; }
  }
  for (const part of path.parts) {
    if (part.node === undefined || part.at + part.length < ambulance.done) continue;
    if (!part.straight) limit = Math.min(limit, Math.hypot(RESCUE.turnSpeed, brake(part.at - ambulance.done)));
    if (part.at < ambulance.done || part.node === ambulance.holds) continue;
    const line = Math.max(0, part.at - (RESCUE.waitLine - RESCUE.turnStart) - ambulance.done);
    const junction = junctions[part.node];
    const isNear = line < ambulance.v * ambulance.v / (2 * RESCUE.slowDown) + 1;
    if (isNear && follow >= part.at - ambulance.done && ambulance.holds === null && !junction.ambulance && !junction.inside && part.crossings.every((id) => !crossings[id].people)) {
      junction.ambulance = ambulance;
      ambulance.holds = part.node;
      continue;
    }
    room = Math.min(room, line);
    break;
  }
  ambulance.side += Math.max(-4 * dt, Math.min(4 * dt, side - ambulance.side));
  const slower = ambulance.v - 2 * RESCUE.slowDown * dt;
  ambulance.v = Math.min(ambulance.v + RESCUE.speedUp * dt, Math.max(limit, slower), brake(room));
  ambulance.done += Math.min(ambulance.v * dt, room);
  const at = pointOnPath(town, path, ambulance.done);
  if (at) {
    if (at.dx * ambulance.dx + at.dz * ambulance.dz < -0.5) ambulance.side = -ambulance.side; // it reversed: same place, other hand
    Object.assign(ambulance, { dx: at.dx, dz: at.dz });
    ambulance.x = at.x - at.dz * ambulance.side;
    ambulance.z = at.z + at.dx * ambulance.side;
  }
  if (path.length - ambulance.done > 0.05) return false;
  if (ambulance.holds !== null) { junctions[ambulance.holds].ambulance = null; ambulance.holds = null; }
  ambulance.v = 0;
  return true;
}

if (typeof module !== 'undefined') {
  module.exports = {
    RESCUE, findRoute, createPath, pointOnPath, createRescue, updateRescue, isOpen, countFree, canCommand,
    sendAmbulance, redirectAmbulance, dropPatient, nextFree, statusOf,
  };
}
