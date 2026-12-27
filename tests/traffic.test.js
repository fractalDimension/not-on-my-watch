'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../town.js');
Object.assign(globalThis, { TOWN: plan.TOWN, createRandom: plan.createRandom }); // the page shares these between scripts
const { TRAFFIC, createTraffic, updateTraffic } = require('../traffic.js');

const { carLength, carWidth } = TRAFFIC;
const inCar = (car, x, z, grow = 0) => {
  const [dx, dz] = [x - car.x, z - car.z];
  const [c, s] = [Math.cos(car.angle), -Math.sin(car.angle)];
  return Math.abs(dx * c + dz * s) < carLength / 2 + grow && Math.abs(-dx * s + dz * c) < carWidth / 2 + grow;
};
// Points along the outline are enough to notice two cars of the same size touching.
const outline = (car) => {
  const [c, s] = [Math.cos(car.angle), -Math.sin(car.angle)];
  const points = [];
  for (const along of [-1, -0.5, 0, 0.5, 1]) {
    for (const aside of [-1, 1]) {
      const [l, w] = [along * carLength / 2, aside * carWidth / 2];
      points.push([car.x + l * c - w * s, car.z + l * s + w * c]);
    }
  }
  return points;
};

// Runs a town and checks every moment. Returns how long things stood still at worst, and how far they came.
function watch(seed, seconds, dt, change = () => {}) {
  const traffic = createTraffic(plan.createTown(seed));
  change(traffic);
  const { cars, town } = traffic;
  const people = traffic.people.filter(({ state }) => state === 'walking'); // drivers stay in their cars
  const idle = new Map([...cars, ...people].map((one) => [one, 0]));
  const result = { carWait: 0, personWait: 0, driven: 0, slowest: Infinity };
  const driven = new Map(cars.map((car) => [car, 0]));
  for (let time = 0; time < seconds; time += dt) {
    const before = [...cars, ...people].map(({ x, z }) => ({ x, z }));
    updateTraffic(traffic, dt);
    [...cars, ...people].forEach((one, i) => {
      const moved = Math.hypot(one.x - before[i].x, one.z - before[i].z);
      const isCar = i < cars.length;
      assert.ok(moved <= (isCar ? TRAFFIC.speed * 1.4 : TRAFFIC.walkSpeed[1] * 1.5) * dt + 1e-6, `seed ${seed}: jumped ${moved}`);
      idle.set(one, moved > 1e-4 ? 0 : idle.get(one) + dt);
      if (isCar) { driven.set(one, driven.get(one) + moved); result.carWait = Math.max(result.carWait, idle.get(one)); }
      else result.personWait = Math.max(result.personWait, idle.get(one));
    });
    for (const car of cars) {
      for (const other of cars) {
        if (other.id <= car.id || Math.hypot(other.x - car.x, other.z - car.z) > carLength + carWidth) continue;
        assert.ok(!outline(car).some(([x, z]) => inCar(other, x, z)) && !outline(other).some(([x, z]) => inCar(car, x, z)),
          `seed ${seed}, ${time.toFixed(1)} s: cars ${car.id} and ${other.id} touch`);
      }
      for (const person of people) {
        if (Math.abs(person.x - car.x) + Math.abs(person.z - car.z) < 6) {
          assert.ok(!inCar(car, person.x, person.z), `seed ${seed}, ${time.toFixed(1)} s: car ${car.id} hits person ${person.id}`);
        }
      }
      assert.ok(Math.abs(car.x) < town.half + 3.5 && Math.abs(car.z) < town.half + 3.5);
    }
  }
  result.driven = [...driven.values()].reduce((sum, value) => sum + value, 0) / cars.length / seconds;
  result.slowest = Math.min(...driven.values()) / seconds;
  return result;
}

test('nobody touches, jumps or gets stuck in many towns', (t) => {
  let [carWait, personWait, driven] = [0, 0, 0];
  const count = 30;
  for (let seed = 0; seed < count; seed++) {
    const result = watch(seed, 90, 1 / 30);
    carWait = Math.max(carWait, result.carWait);
    personWait = Math.max(personWait, result.personWait);
    driven += result.driven / count;
  }
  t.diagnostic(`longest stand: car ${carWait.toFixed(1)} s, person ${personWait.toFixed(1)} s; average speed ${driven.toFixed(1)}`);
  assert.ok(carWait < 25, `a car stood for ${carWait} s`);
  assert.ok(personWait < 15, `a person stood for ${personWait} s`);
  assert.ok(driven > TRAFFIC.speed * 0.4);
});

test('it still works after ten minutes, and with slow frames', () => {
  for (const [seed, dt] of [[101, 1 / 30], [102, 0.05], [103, 1 / 72]]) {
    const { carWait, slowest } = watch(seed, 600, dt);
    assert.ok(carWait < 25, `a car stood for ${carWait} s`);
    assert.ok(slowest > 1);
  }
});

test('far more traffic slows down but does not lock up', () => {
  const { cars, people } = TRAFFIC;
  Object.assign(TRAFFIC, { cars: 60, people: 150 });
  try {
    for (let seed = 200; seed < 206; seed++) assert.ok(watch(seed, 120, 1 / 30).slowest > 0.3);
  } finally { Object.assign(TRAFFIC, { cars, people }); }
});

test('the same seed gives the same traffic', () => {
  const run = () => {
    const traffic = createTraffic(plan.createTown(5));
    for (let i = 0; i < 600; i++) updateTraffic(traffic, 1 / 60);
    return traffic.cars.map(({ x, z }) => [x, z]);
  };
  assert.deepEqual(run(), run());
});
