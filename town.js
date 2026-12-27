'use strict';
// The plan of a town. No drawing here, so node can test it.
// x goes east, z goes south, and (0, 0) is the middle. A block is about 10 wide, a person will be about 2 tall.

// Every block is one thing that you can recognize from above. Landmarks appear at most once in a town.
const LANDMARKS = {
  pond: 'Pond', fountain: 'Fountain', playground: 'Playground', statue: 'Statue',
  donut: 'Donut shop', tower: 'Water tower', church: 'Church', gas: 'Gas station',
};
const PLAIN = { park: 'Park', homes: 'Houses', shops: 'Shops', flats: 'Apartments' };
const nameOf = (kind) => LANDMARKS[kind] || PLAIN[kind];

const SIZES = {
  small: { cells: 5, landmarks: 8, plain: { park: 4, homes: 6, shops: 4, flats: 3 }, paths: [3, 5] },
  medium: { cells: 6, landmarks: 8, plain: { park: 7, homes: 10, shops: 6, flats: 5 }, paths: [5, 7] },
  large: { cells: 7, landmarks: 8, plain: { park: 10, homes: 15, shops: 9, flats: 7 }, paths: [7, 10] },
};
const BLOCK = 10;
const ROAD = 3.4;
const ROOFS = ['red', 'blue', 'green', 'yellow'];

// mulberry32: the same seed always gives the same numbers from 0 up to 1.
function createRandom(seed) {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  random.range = (low, high) => low + random() * (high - low);
  random.integer = (low, high) => Math.floor(random.range(low, high + 1));
  random.pick = (list) => list[Math.floor(random() * list.length)];
  random.shuffle = (list) => {
    const result = list.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = random.integer(0, i);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };
  return random;
}

function createTown(seed, sizeName = 'small') {
  const random = createRandom(seed);
  const size = SIZES[sizeName];
  const { cells } = size;

  // ---- blocks of uneven width, with a road around each
  const cut = () => {
    const widths = Array.from({ length: cells }, () => random.range(0.88, 1.12));
    const total = widths.reduce((sum, width) => sum + width, 0);
    let at = -(cells * BLOCK + (cells + 1) * ROAD) / 2 + ROAD;
    return widths.map((width) => {
      const from = at;
      at += width / total * cells * BLOCK + ROAD;
      return [from, at - ROAD];
    });
  };
  const [columns, rows] = [cut(), cut()];
  const half = (cells * BLOCK + (cells + 1) * ROAD) / 2;

  // ---- what stands where: dealt out, then swapped around until no look-alikes are neighbours
  const deck = [
    ...random.shuffle(Object.keys(LANDMARKS)).slice(0, size.landmarks),
    ...Object.entries(size.plain).flatMap(([kind, count]) => Array(count).fill(kind)),
  ];
  const twins = (deal) => deal.reduce((sum, kind, i) => sum
    + (i % cells < cells - 1 && deal[i + 1] === kind ? 1 : 0) + (deal[i + cells] === kind ? 1 : 0), 0);
  const deal = random.shuffle(deck);
  let count = twins(deal);
  for (let i = 0; i < 600 && count; i++) {
    const [one, other] = [random.integer(0, deal.length - 1), random.integer(0, deal.length - 1)];
    const swap = () => { [deal[one], deal[other]] = [deal[other], deal[one]]; };
    swap();
    const next = twins(deal);
    if (next > count) swap();
    else count = next;
  }
  const blocks = deal.map((kind, id) => {
    const [x0, x1] = columns[id % cells];
    const [z0, z1] = rows[Math.floor(id / cells)];
    const block = { id, kind, x0, x1, z0, z1, x: (x0 + x1) / 2, z: (z0 + z1) / 2, houses: [], corner: null, turn: random.integer(0, 3) };
    if (kind === 'homes') Object.assign(block, placeHouses(block, random));
    return block;
  });
  // The bus stop needs only a corner: the empty one beside some houses.
  const beside = random.pick(blocks.filter(({ kind }) => kind === 'homes'));
  const busStop = { ...beside.corner, block: beside.id };

  // ---- roads: between every two junctions, but a few inner ones are a footpath with trees instead
  const middles = (spans) => [-half + ROAD / 2, ...spans.map(([, to]) => to + ROAD / 2)];
  const [xs, zs] = [middles(columns), middles(rows)];
  const side = cells + 1;
  const nodes = Array.from({ length: side * side }, (_, id) => ({ id, x: xs[id % side], z: zs[Math.floor(id / side)] }));
  let roads = nodes.flatMap(({ id }) => [
    ...(id % side < side - 1 ? [{ a: id, b: id + 1, isInner: id >= side && id < side * (side - 1) }] : []),
    ...(id < side * (side - 1) ? [{ a: id, b: id + side, isInner: id % side > 0 && id % side < side - 1 }] : []),
  ]);
  const paths = [];
  const wanted = random.integer(...size.paths);
  for (const road of random.shuffle(roads.filter(({ isInner }) => isInner))) {
    if (paths.length === wanted) break;
    const rest = roads.filter((other) => other !== road);
    const count = (id) => rest.filter(({ a, b }) => a === id || b === id).length;
    // Leaving three at both ends keeps footpaths apart, and every place easy to reach.
    if (count(road.a) < 3 || count(road.b) < 3) continue;
    roads = rest;
    paths.push(road);
  }
  return { seed, size: sizeName, half, blocks, busStop, nodes, roads, paths };
}

// Three houses in the four corners of a block, all with another roof, so that a caller can name one.
function placeHouses({ x0, x1, z0, z1 }, random) {
  const roofs = random.shuffle(ROOFS);
  const [empty, ...full] = random.shuffle([0, 1, 2, 3]).map((corner) => ({
    x: x0 + (x1 - x0) * (corner % 2 ? 0.74 : 0.26), z: z0 + (z1 - z0) * (corner > 1 ? 0.74 : 0.26), isSouth: corner > 1,
  }));
  return { corner: empty, houses: full.map(({ x, z }, i) => ({ x, z, roof: roofs[i], turn: random.integer(0, 1) })) };
}

if (typeof module !== 'undefined') module.exports = { LANDMARKS, PLAIN, SIZES, ROAD, ROOFS, nameOf, createRandom, createTown };
