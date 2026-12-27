'use strict';
// The town's plan and its rules. No drawing here, so node can test it.
// Distances are in town units: a road is 7 wide. x goes east, z goes south, and (0, 0) is the middle.

const TOWN = {
  // The usual size. A case may ask for a smaller town.
  blocks: 5,          // along each side
  size: 120,          // between the middles of the two outermost roads
  road: 7,
  pavement: 1.6,
  lotMax: 11,         // a longer side is split in two
  removedRoads: [9, 14],
};

// Places that every town has exactly once, so that a call can name them. They stand on roomy lots, spread out.
const LANDMARKS = ['pond', 'fountain', 'playground', 'statue', 'donut', 'gas', 'church', 'tower'];
const YARD = 2.8;     // how deep the open strip along the road is; people do suspicious things there
const ROOMY = 6.5;    // a lot at least this deep has one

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
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };
  return random;
}

// Can every junction be reached from every other, without the roads in `closed`?
function isConnected(nodes, edges, closed = new Set()) {
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length) {
    const at = queue.pop();
    for (const id of nodes[at].edges) {
      if (closed.has(id)) continue;
      const next = edges[id].a === at ? edges[id].b : edges[id].a;
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return seen.size === nodes.length;
}

// True when no single road is the only way to somewhere. That also rules out dead ends.
function hasDetours(nodes, edges, closed) {
  return edges.every((edge) => closed.has(edge.id) || isConnected(nodes, edges, new Set(closed).add(edge.id)));
}

// Uneven positions for the roads, always `size` from the first to the last.
function createLines(random, { blocks, size }) {
  const widths = Array.from({ length: blocks }, () => random.range(0.8, 1.25));
  const total = widths.reduce((sum, width) => sum + width, 0);
  const lines = [-size / 2];
  for (const width of widths) lines.push(lines[lines.length - 1] + width / total * size);
  return lines;
}

function splitLot(rect, random) {
  const wide = rect.x1 - rect.x0;
  const deep = rect.z1 - rect.z0;
  if (Math.max(wide, deep) <= TOWN.lotMax) return [rect];
  const share = random.range(0.45, 0.55);
  const [first, second] = wide > deep
    ? [{ ...rect, x1: rect.x0 + wide * share }, { ...rect, x0: rect.x0 + wide * share }]
    : [{ ...rect, z1: rect.z0 + deep * share }, { ...rect, z0: rect.z0 + deep * share }];
  return [...splitLot(first, random), ...splitLot(second, random)];
}

// plan: another size than the usual one, as { blocks, size, removedRoads }.
function createTown(seed, plan = TOWN) {
  const random = createRandom(seed);
  const { blocks: side } = plan;
  const count = side + 1;
  const xs = createLines(random, plan);
  const zs = createLines(random, plan);

  // ---- roads. Every junction stays; some of the roads between them go.
  const nodes = [];
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) nodes.push({ id: nodes.length, x: xs[column], z: zs[row], edges: [] });
  }
  const all = [];
  const across = new Map(); // "row,column" of the road that goes east from there
  const down = new Map();   // the same for south
  const connect = (a, b, map, key) => {
    const edge = { id: all.length, a, b };
    all.push(edge);
    nodes[a].edges.push(edge.id);
    nodes[b].edges.push(edge.id);
    map.set(key, edge);
  };
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      const id = row * count + column;
      if (column < count - 1) connect(id, id + 1, across, `${row},${column}`);
      if (row < count - 1) connect(id, id + count, down, `${row},${column}`);
    }
  }
  const closed = new Set();
  const goal = random.integer(...plan.removedRoads);
  for (const edge of random.shuffle(all)) {
    if (closed.size === goal) break;
    closed.add(edge.id);
    if (!hasDetours(nodes, all, closed)) closed.delete(edge.id);
  }
  // From here on, roads are numbered without the ones that went.
  const removed = all.filter((edge) => closed.has(edge.id));
  const edges = all.filter((edge) => !closed.has(edge.id));
  edges.forEach((edge, id) => {
    edge.id = id;
    edge.length = Math.hypot(nodes[edge.a].x - nodes[edge.b].x, nodes[edge.a].z - nodes[edge.b].z);
  });
  for (const node of nodes) node.edges = [];
  for (const edge of edges) { nodes[edge.a].edges.push(edge.id); nodes[edge.b].edges.push(edge.id); }

  // ---- blocks and lots
  const blocks = [];
  const lots = [];
  const half = TOWN.road / 2;
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const block = { x0: xs[column] + half, x1: xs[column + 1] - half, z0: zs[row] + half, z1: zs[row + 1] - half };
      blocks.push(block);
      const inside = {
        x0: block.x0 + TOWN.pavement, x1: block.x1 - TOWN.pavement, z0: block.z0 + TOWN.pavement, z1: block.z1 - TOWN.pavement,
      };
      const sides = [
        { side: 'north', edge: across.get(`${row},${column}`) },
        { side: 'south', edge: across.get(`${row + 1},${column}`) },
        { side: 'west', edge: down.get(`${row},${column}`) },
        { side: 'east', edge: down.get(`${row},${column + 1}`) },
      ];
      for (const rect of splitLot(inside, random)) {
        const touches = {
          north: rect.z0 === inside.z0, south: rect.z1 === inside.z1, west: rect.x0 === inside.x0, east: rect.x1 === inside.x1,
        };
        const open = sides.filter(({ side, edge }) => touches[side] && edges[edge.id] === edge);
        const lot = { id: lots.length, ...rect, x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2, kind: 'park', front: null };
        if (open.length) lot.front = createFront(lot, random.pick(open), nodes);
        lots.push(lot);
      }
    }
  }

  // ---- what stands on each lot
  for (const lot of lots) {
    if (!lot.front) continue;
    const roll = random();
    lot.kind = roll < 0.45 ? 'house' : roll < 0.67 ? 'shop' : roll < 0.85 ? 'flats' : 'park';
    addYard(lot);
  }
  const landmarks = {};
  const wide = (lot) => Math.min(lot.x1 - lot.x0, lot.z1 - lot.z0);
  const roomy = random.shuffle(lots.filter((lot) => lot.yard && wide(lot) >= 5.5));
  for (const kind of LANDMARKS) {
    const taken = Object.values(landmarks).map((id) => lots[id]);
    const distance = (lot) => Math.min(Infinity, ...taken.map((other) => Math.hypot(other.x - lot.x, other.z - lot.z)));
    const free = roomy.filter((lot) => !taken.includes(lot));
    const lot = free.find((one) => distance(one) > plan.size / side) || free.reduce((a, b) => (distance(b) > distance(a) ? b : a));
    lot.kind = kind;
    landmarks[kind] = lot.id;
  }
  return { seed, nodes, edges, removed, blocks, lots, landmarks, side, half: plan.size / 2 };
}

// Splits a deep lot into the yard along its road and the body behind it, where the building stands.
function addYard(lot) {
  const { side } = lot.front;
  const flat = side === 'north' || side === 'south';
  if ((flat ? lot.z1 - lot.z0 : lot.x1 - lot.x0) < ROOMY) return;
  const { x0, x1, z0, z1 } = lot;
  lot.yard = { x0, x1, z0, z1 };
  lot.body = { x0, x1, z0, z1 };
  const cut = { north: ['z1', z0 + YARD, 'z0'], south: ['z0', z1 - YARD, 'z1'], west: ['x1', x0 + YARD, 'x0'], east: ['x0', x1 - YARD, 'x1'] };
  const [inner, at, outer] = cut[side];
  lot.yard[inner] = at;
  lot.body[outer] = at;
}

// Where a lot meets its road: the nearest point on the road's middle line.
function createFront(lot, { side, edge }, nodes) {
  const a = nodes[edge.a];
  const b = nodes[edge.b];
  const flat = side === 'north' || side === 'south';
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const x = flat ? clamp(lot.x, a.x + TOWN.road, b.x - TOWN.road) : a.x;
  const z = flat ? a.z : clamp(lot.z, a.z + TOWN.road, b.z - TOWN.road);
  return { side, edge: edge.id, x, z };
}

if (typeof module !== 'undefined') module.exports = { TOWN, LANDMARKS, createRandom, createTown, isConnected, hasDetours };
