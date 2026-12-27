'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ROAD, createTown } = require('../town.js');
const { CROWDS, CAR, CROSSING, CRIMES, createLife, stepLife, whereIs } = require('../life.js');

const SIZES = Object.keys(CROWDS);
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('two minutes of traffic: no crash, no jam, and nobody is run over', (t) => {
  let longest = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const town = createTown(seed, SIZES[seed % 3]);
    const life = createLife(town);
    const { cars } = life.traffic;
    assert.equal(cars.length, CROWDS[town.size].cars);
    const patience = life.walkers.map(() => 0);
    for (let i = 0; i < 120 * 30; i++) {
      stepLife(life, 1 / 30);
      for (const car of cars) {
        longest = Math.max(longest, car.waited);
        for (const other of cars) if (other.id > car.id) assert.ok(far(car, other) > CAR.wide, `cars ${car.id} and ${other.id} touch, seed ${seed}`);
        // Two people stand clear of a car when they are outside its length and width.
        for (const walker of life.walkers) {
          if (far(car, walker) > 2) continue;
          const [dx, dz] = [walker.x - car.x, walker.z - car.z];
          const along = Math.abs(dx * Math.sin(car.heading) + dz * Math.cos(car.heading));
          const aside = Math.abs(dx * Math.cos(car.heading) - dz * Math.sin(car.heading));
          assert.ok(along > CAR.long / 2 || aside > CAR.wide / 2, `car ${car.id} hits walker ${walker.id}, seed ${seed}`);
        }
      }
      life.walkers.forEach(({ waited, isWaiting }, k) => { patience[k] = Math.max(patience[k], isWaiting ? waited : 0); });
    }
    assert.ok(Math.max(...patience) < 12, `someone waits ${Math.max(...patience)} s to cross, seed ${seed}`);
  }
  t.diagnostic(`longest wait of a car: ${longest.toFixed(1)} s`);
  assert.ok(longest < 20);
});

test('cars keep to the roads, and pedestrians to sidewalks, paths and crossings', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const town = createTown(seed, SIZES[seed % 3]);
    const life = createLife(town);
    const inside = ({ x, z }, more) => town.blocks.some(({ x0, x1, z0, z1 }) => x > x0 - more && x < x1 + more && z > z0 - more && z < z1 + more);
    const onPath = ({ x, z }) => town.paths.some(({ a, b }) => {
      const [from, to] = [town.nodes[a], town.nodes[b]];
      return x > from.x - ROAD / 2 && x < to.x + ROAD / 2 && z > from.z - ROAD / 2 && z < to.z + ROAD / 2;
    });
    for (let i = 0; i < 60 * 30; i++) {
      stepLife(life, 1 / 30);
      for (const car of life.traffic.cars) {
        assert.ok(!inside(car, 0.2) && Math.max(Math.abs(car.x), Math.abs(car.z)) < town.half);
      }
      for (const walker of life.walkers) {
        if (inside(walker, 0) || onPath(walker)) continue;
        assert.ok(walker.isOnRoad);
        assert.ok(town.blocks.some((block) => [block.x0, block.x1].some((x) => Math.abs(x - walker.x) < CROSSING)
          || [block.z0, block.z1].some((z) => Math.abs(z - walker.z) < CROSSING)));
      }
    }
  }
});

test('suspects: enough of them, each on a block of their own, at a place that suits the crime', () => {
  for (let seed = 1; seed <= 600; seed++) {
    const town = createTown(seed, SIZES[seed % 3]);
    const { suspects } = createLife(town);
    assert.equal(suspects.length, CROWDS[town.size].suspects, `seed ${seed}, ${town.size}`);
    assert.equal(new Set(suspects.map(({ block }) => block)).size, suspects.length);
    assert.equal(new Set(suspects.map(({ crime, shirt }) => crime + shirt)).size, suspects.length);
    for (const suspect of suspects) {
      const { x0, x1, z0, z1, kind } = town.blocks[suspect.block];
      assert.ok(CRIMES[suspect.crime].places.includes(suspect.place));
      assert.ok(suspect.place === kind || (suspect.place === 'busStop' && town.busStop.block === suspect.block));
      for (let time = 0; time < 30; time += 0.7) {
        const { x, z } = whereIs(suspect, time);
        assert.ok(x > x0 && x < x1 && z > z0 && z < z1);
        assert.ok(far({ x, z }, suspect) <= suspect.room + 1e-9);
      }
    }
  }
});

test('the same town always has the same life', () => {
  const run = () => {
    const life = createLife(createTown(9));
    for (let i = 0; i < 900; i++) stepLife(life, 1 / 30);
    return [...life.traffic.cars, ...life.walkers].map(({ x, z }) => [x, z]);
  };
  assert.deepEqual(run(), run());
});
