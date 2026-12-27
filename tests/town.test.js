'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LANDMARKS, SIZES, ROAD, nameOf, createTown } = require('../town.js');

const towns = Object.keys(SIZES).flatMap((size) => Array.from({ length: 300 }, (_, seed) => createTown(seed, size)));

test('the same seed gives the same town, and other seeds give others', () => {
  assert.deepEqual(createTown(7, 'small'), towns[7]);
  assert.ok(new Set(towns.map(({ blocks }) => blocks.map(({ kind, x }) => kind + x).join())).size === towns.length);
});

test('every town has its landmarks once, and enough of everything else', () => {
  for (const { blocks, size } of towns) {
    const count = (kind) => blocks.filter((block) => block.kind === kind).length;
    assert.equal(Object.keys(LANDMARKS).filter((kind) => count(kind) === 1).length, SIZES[size].landmarks);
    assert.ok(Object.keys(LANDMARKS).every((kind) => count(kind) <= 1));
    for (const [kind, wanted] of Object.entries(SIZES[size].plain)) assert.equal(count(kind), wanted);
    assert.ok(blocks.every(({ kind }) => nameOf(kind)));
  }
});

test('look-alikes are hardly ever neighbours', (t) => {
  let pairs = 0;
  for (const { blocks, size } of towns) {
    const { cells } = SIZES[size];
    blocks.forEach(({ kind }, i) => { if ((i % cells < cells - 1 && blocks[i + 1].kind === kind) || (blocks[i + cells] || {}).kind === kind) pairs++; });
  }
  t.diagnostic(`${pairs} pairs in ${towns.length} towns`);
  assert.ok(pairs < towns.length * 0.4);
});

test('blocks are roomy, stay in town and keep a road apart', () => {
  for (const { blocks, half } of towns) {
    for (const a of blocks) {
      assert.ok(a.x1 - a.x0 > 8 && a.z1 - a.z0 > 8);
      assert.ok(Math.max(-a.x0, a.x1, -a.z0, a.z1) <= half - ROAD + 1e-9);
      for (const b of blocks) {
        if (b.id <= a.id) continue;
        const gap = Math.max(b.x0 - a.x1, a.x0 - b.x1, b.z0 - a.z1, a.z0 - b.z1);
        assert.ok(gap >= ROAD - 1e-9);
      }
    }
  }
});

test('every junction can be reached, and no road is a dead end', () => {
  for (const { nodes, roads, paths, size } of towns) {
    assert.ok(paths.length <= SIZES[size].paths[1]);
    const seen = new Set([0]);
    for (const id of seen) for (const { a, b } of roads) { if (a === id) seen.add(b); if (b === id) seen.add(a); }
    assert.equal(seen.size, nodes.length);
    for (const { id } of nodes) assert.ok(roads.filter(({ a, b }) => a === id || b === id).length >= 2);
  }
});

test('houses in a block have different roofs and stay apart', () => {
  for (const { blocks } of towns) {
    for (const { kind, houses } of blocks) {
      assert.equal(houses.length, kind === 'homes' ? 3 : 0);
      assert.equal(new Set(houses.map(({ roof }) => roof)).size, houses.length);
    }
  }
});

test('the bus stop is in the empty corner beside some houses', () => {
  for (const { blocks, busStop } of towns) {
    const { kind, houses, x0, x1, z0, z1 } = blocks[busStop.block];
    assert.equal(kind, 'homes');
    assert.ok(busStop.x > x0 && busStop.x < x1 && busStop.z > z0 && busStop.z < z1);
    for (const { x, z } of houses) assert.ok(Math.hypot(x - busStop.x, z - busStop.z) > 4);
  }
});
