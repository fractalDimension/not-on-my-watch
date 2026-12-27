'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { TOWN, LANDMARKS, createTown, isConnected, hasDetours } = require('../town.js');

const towns = Array.from({ length: 400 }, (_, seed) => createTown(seed));

test('the same seed gives the same town, and other seeds give others', () => {
  assert.deepEqual(createTown(7), towns[7]);
  assert.equal(new Set(towns.map((town) => JSON.stringify(town.edges))).size, towns.length);
});

test('every place can be reached, even with any one road shut', () => {
  for (const { nodes, edges } of towns) {
    assert.ok(isConnected(nodes, edges));
    assert.ok(hasDetours(nodes, edges, new Set()));
    for (const node of nodes) assert.ok(node.edges.length >= 2);
  }
});

test('roads are really missing', () => {
  for (const { removed } of towns) {
    assert.ok(removed.length >= TOWN.removedRoads[0] && removed.length <= TOWN.removedRoads[1]);
  }
});

test('lots keep off roads and pavements, and are big enough to build on', () => {
  for (const { nodes, lots } of towns) {
    const gap = TOWN.road / 2 + TOWN.pavement - 1e-9;
    for (const lot of lots) {
      assert.ok(lot.x1 - lot.x0 > 3 && lot.z1 - lot.z0 > 3, `lot ${lot.x1 - lot.x0} by ${lot.z1 - lot.z0}`);
      for (const node of nodes) {
        assert.ok(node.x <= lot.x0 - gap || node.x >= lot.x1 + gap);
        assert.ok(node.z <= lot.z0 - gap || node.z >= lot.z1 + gap);
      }
    }
  }
});

test('every building stands on a road that exists', () => {
  for (const { nodes, edges, lots } of towns) {
    for (const { kind, front } of lots) {
      if (kind === 'park') continue;
      const [a, b] = [nodes[edges[front.edge].a], nodes[edges[front.edge].b]];
      assert.ok(front.x >= a.x && front.x <= b.x && front.z >= a.z && front.z <= b.z);
      assert.ok(front.x === a.x || front.z === a.z);
    }
  }
});

test('every landmark stands once, with a yard at the road', () => {
  const small = Array.from({ length: 200 }, (_, seed) => createTown(seed, { blocks: 3, size: 72, removedRoads: [2, 4] }));
  for (const { lots, landmarks } of [...towns, ...small]) {
    for (const kind of LANDMARKS) {
      assert.equal(lots.filter((lot) => lot.kind === kind).length, 1);
      assert.ok(lots[landmarks[kind]].yard && lots[landmarks[kind]].front);
    }
  }
});
