'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../town.js');
Object.assign(globalThis, plan); // the page shares these between scripts
Object.assign(globalThis, require('../levels.js'));
const flow = require('../traffic.js');
Object.assign(globalThis, flow);
const rules = require('../rescue.js');
const { RESCUE, createRescue, updateRescue, isOpen, countFree, canCommand, sendAmbulance, redirectAmbulance, dropPatient, findRoute, statusOf } = rules;
const { TRAFFIC } = flow;

const start = (seed) => {
  const town = createTown(seed);
  return createRescue(town, flow.createTraffic(town));
};

// How deep two boxes overlap, along the best way out. Below zero they are apart.
function overlap(a, b, [al, aw], [bl, bw]) {
  let least = Infinity;
  for (const angle of [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2]) {
    const [x, z] = [Math.cos(angle), -Math.sin(angle)];
    const reach = (one, l, w) => l / 2 * Math.abs(Math.cos(one.angle - angle)) + w / 2 * Math.abs(Math.sin(one.angle - angle));
    least = Math.min(least, reach(a, al, aw) + reach(b, bl, bw) - Math.abs((b.x - a.x) * x + (b.z - a.z) * z));
  }
  return least;
}

function play(rescue, seconds, dt, player, look = () => {}) {
  const idle = new Map();
  let longest = 0;
  for (let time = 0; time < seconds; time += dt) {
    player(rescue, time);
    const before = rescue.ambulances.map(({ x, z }) => [x, z]);
    updateRescue(rescue, dt);
    rescue.ambulances.forEach((ambulance, i) => {
      const moved = Math.hypot(ambulance.x - before[i][0], ambulance.z - before[i][1]);
      assert.ok(Number.isFinite(moved) && moved < RESCUE.speed * dt * 1.6 + 0.02 || ambulance.state === 'leaving', `jumped ${moved} while ${ambulance.state}`);
      const waits = ['driving', 'carrying', 'returning', 'leaving'].includes(ambulance.state) && moved < 1e-4;
      idle.set(ambulance, waits ? (idle.get(ambulance) || 0) + dt : 0);
      longest = Math.max(longest, idle.get(ambulance));
    });
    look(rescue);
  }
  return longest;
}

// Everything that was held must be let go once all is quiet.
function checkTidy(rescue) {
  const { network, cars, people } = rescue.traffic;
  for (const junction of network.junctions) {
    if (junction.ambulance) assert.ok(rescue.ambulances.some((one) => one.holds !== null && one === junction.ambulance));
    assert.equal(junction.inside, cars.filter((car) => car.going && network.junctions[car.lane.to] === junction).length);
  }
  network.crossings.forEach((crossing, id) => {
    assert.equal(crossing.people, people.filter((one) => one.state === 'walking' && one.walking && one.link.crossing === id).length);
    const held = cars.filter((car) => car.holdsIn === crossing).length + cars.filter((car) => car.holdsOut === crossing).length;
    assert.equal(crossing.cars, held + (rescue.wantsHit && rescue.wantsHit.crossing === crossing ? 1 : 0));
  });
  for (const lane of network.lanes) {
    for (const car of lane.cars) assert.ok(car.state === 'driving' || car.state === 'crashing');
    for (const car of lane.wrecks) assert.equal(car.state, 'wrecked');
  }
}

const quick = (rescue) => {
  for (const accident of rescue.accidents) {
    if (isOpen(accident) && !rescue.ambulances.some((one) => one.goal === accident)) sendAmbulance(rescue, accident);
  }
};

test('routes are the shortest, whichever way they are measured', () => {
  for (let seed = 0; seed < 40; seed++) {
    const town = createTown(seed);
    const random = createRandom(seed);
    const place = () => { const edge = random.pick(town.edges); return { edge: edge.id, t: random.range(8, edge.length - 8) }; };
    // Floyd-Warshall as the second opinion.
    const far = town.nodes.map((_, i) => town.nodes.map((__, j) => (i === j ? 0 : Infinity)));
    for (const { a, b, length } of town.edges) far[a][b] = far[b][a] = length;
    for (const k of town.nodes.keys()) for (const i of town.nodes.keys()) for (const j of town.nodes.keys()) far[i][j] = Math.min(far[i][j], far[i][k] + far[k][j]);
    for (let i = 0; i < 20; i++) {
      const [from, to] = [place(), place()];
      const ends = ({ edge, t }) => [[town.edges[edge].a, t], [town.edges[edge].b, town.edges[edge].length - t]];
      let best = from.edge === to.edge ? Math.abs(from.t - to.t) : Infinity;
      for (const [a, s] of ends(from)) for (const [b, t] of ends(to)) best = Math.min(best, s + far[a][b] + t);
      assert.ok(Math.abs(findRoute(town, from, to).length - best) < 1e-6);
    }
  }
});

test('an ambulance sent at once is always in time', (t) => {
  const { fleet } = RESCUE;
  RESCUE.fleet = 8;
  const kinds = {};
  let [saved, pairs, longest, tightest] = [0, 0, 0, Infinity];
  try {
    for (let seed = 0; seed < 40; seed++) {
      const rescue = start(seed);
      longest = Math.max(longest, play(rescue, 200, 1 / 30, quick, () => {
        for (const event of rescue.events.splice(0)) {
          if (event.type === 'accident') {
            kinds[event.accident.kind] = (kinds[event.accident.kind] || 0) + 1;
            if (event.accident.partner !== null && event.accident.partner !== undefined) pairs += 0.5;
          }
          if (event.type === 'picked') tightest = Math.min(tightest, event.ambulance.patient.left);
        }
      }));
      checkTidy(rescue);
      assert.equal(rescue.lost, 0, `seed ${seed} lost ${rescue.lost}`);
      saved += rescue.saved;
    }
  } finally { RESCUE.fleet = fleet; }
  t.diagnostic(`saved ${saved}; ${JSON.stringify(kinds)}; two-car crashes ${pairs}; tightest ${tightest.toFixed(1)} s left; longest wait ${longest.toFixed(1)} s`);
  assert.ok(longest < 15);
  for (const kind of ['banana', 'piano', 'crash', 'hit']) assert.ok(kinds[kind] >= 5, kind);
  assert.ok(pairs >= 5);
});

test('any mess of orders keeps the town working', (t) => {
  let [longest, deepest, dropped] = [0, 0, 0];
  for (let seed = 50; seed < 90; seed++) {
    const rescue = start(seed);
    const random = createRandom(seed);
    const meddle = (_, time) => {
      if (random() > 0.03 || time > 220) return;
      const open = rescue.accidents.filter(isOpen);
      const out = rescue.ambulances.filter(canCommand);
      const roll = random();
      if (roll < 0.4 && open.length) sendAmbulance(rescue, random.pick(open));
      else if (roll < 0.85 && open.length && out.length) redirectAmbulance(rescue, random.pick(out), random.pick(open));
      else if (out.length) dropPatient(rescue, random.pick(out));
    };
    longest = Math.max(longest, play(rescue, 220, 1 / 30, meddle, () => {
      for (const event of rescue.events.splice(0)) if (event.type === 'dropped') dropped++;
      for (const ambulance of rescue.ambulances) {
        if (!['driving', 'carrying', 'returning', 'loading'].includes(ambulance.state)) continue;
        for (const car of rescue.traffic.cars) {
          if (car.state !== 'driving' && car.state !== 'wrecked') continue;
          if (Math.hypot(car.x - ambulance.x, car.z - ambulance.z) < 5) {
            const deep = overlap(ambulance, car, [RESCUE.length, 1.7], [TRAFFIC.carLength, TRAFFIC.carWidth]);
            if (deep > 0.3) rescue.touching = (rescue.touching || 0) + 1 / 30;
            deepest = Math.max(deepest, deep);
          }
        }
      }
    }));
    // Then leave it alone: everyone must get home.
    play(rescue, 100, 1 / 30, () => { rescue.next = 99; rescue.wantsHit = rescue.wantsHit && rescue.wantsHit.car ? rescue.wantsHit : null; });
    checkTidy(rescue);
    assert.equal(countFree(rescue), RESCUE.fleet, `seed ${seed}: ${rescue.ambulances.map((one) => one.state)}`);
    assert.equal(rescue.accidents.length, 0);
    assert.deepEqual(rescue.traffic.cars.filter((car) => car.state !== 'driving').map((car) => `${seed}: ${car.id} ${car.state}, repairs ${rescue.repairs.length}`), []);
    assert.equal(rescue.traffic.people.filter((one) => one.state === 'walking').length, TRAFFIC.people);
    assert.ok((rescue.touching || 0) < 5, `seed ${seed}: drove through cars for ${rescue.touching} s`);
  }
  t.diagnostic(`longest wait ${longest.toFixed(1)} s, deepest ${deepest.toFixed(2)}, dropped ${dropped}`);
  assert.ok(longest < 15 && dropped > 20);
});

test('the clock stops at pickup and goes on after a drop', () => {
  const again = start(3);
  let accident = null;
  for (let i = 0; i < 6000 && !(accident && accident.state === 'riding'); i++) {
    accident = accident || again.accidents[0] || null;
    if (accident) { again.next = 99; if (countFree(again) === RESCUE.fleet) sendAmbulance(again, accident); }
    updateRescue(again, 1 / 30);
  }
  const { left } = accident;
  const ambulance = again.ambulances.find((one) => one.patient === accident);
  for (let i = 0; i < 15; i++) updateRescue(again, 1 / 30);
  assert.equal(accident.left, left);
  assert.ok(dropPatient(again, ambulance));
  assert.equal(ambulance.state, 'returning');
  for (let i = 0; i < 60; i++) updateRescue(again, 1 / 30);
  assert.ok(Math.abs(accident.left - (left - 2)) < 0.05);
  assert.equal(accident.person.state, 'down');
  // The same one can come back for them.
  assert.ok(redirectAmbulance(again, ambulance, accident));
  for (let i = 0; i < 3000 && accident.state !== 'saved'; i++) updateRescue(again, 1 / 30);
  assert.equal(again.saved, 1);
});

test('too late means lost, and the ambulance on its way can be sent elsewhere', () => {
  const rescue = start(9);
  while (!rescue.accidents.length) updateRescue(rescue, 1 / 30);
  const [first] = rescue.accidents;
  first.left = 3;
  assert.ok(sendAmbulance(rescue, first));
  for (let i = 0; i < 120; i++) updateRescue(rescue, 1 / 30);
  assert.equal(rescue.lost, 1);
  const [ambulance] = rescue.ambulances;
  assert.ok(ambulance.state === 'returning' || ambulance.state === 'arriving' || ambulance.state === 'base');
});

test('with every ambulance out, the base refuses', () => {
  const rescue = start(11);
  while (rescue.accidents.length < 1) updateRescue(rescue, 1 / 30);
  for (let i = 0; i < RESCUE.fleet; i++) assert.ok(sendAmbulance(rescue, rescue.accidents[0]));
  assert.equal(sendAmbulance(rescue, rescue.accidents[0]), false);
});

test('you can send one ambulance in particular, and its status follows the trip', () => {
  const rescue = start(3);
  while (!rescue.accidents.length) updateRescue(rescue, 1 / 30);
  const [accident] = rescue.accidents;
  const ambulance = rescue.ambulances[2];
  const seen = [statusOf(ambulance)];
  assert.ok(sendAmbulance(rescue, accident, ambulance));
  assert.equal(sendAmbulance(rescue, accident, ambulance), false); // it has left
  assert.deepEqual(rescue.ambulances.map(({ state }) => state), ['base', 'base', 'leaving']);
  for (let i = 0; i < 4000 && !(seen.length > 1 && seen.at(-1) === 'base'); i++) {
    updateRescue(rescue, 1 / 30);
    if (statusOf(ambulance) !== seen.at(-1)) seen.push(statusOf(ambulance));
  }
  assert.deepEqual(seen, ['base', 'going', 'loading', 'carrying', 'base']);
});
