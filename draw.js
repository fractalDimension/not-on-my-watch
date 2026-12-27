'use strict';
/* global THREE, TOWN, LANDMARKS, createRandom */
// Turns a town's plan into shapes. Everything that stands still becomes one mesh, so it costs one draw call.

const COLOURS = {
  grass: 0x7fae5c, park: 0x6da14f, path: 0xd8c9a0, pavement: 0xb9b6ac, road: 0x4a4d57, paint: 0xe9e6da,
  shade: 0x5d7d47, glass: 0x4f6577, door: 0x6b4a3a, trunk: 0x7a5a40,
  leaves: [0x4f8a45, 0x5f9a4b, 0x3f7a48],
  walls: [0xe8dcc2, 0xd9b99b, 0xc9d0d2, 0xe3c9b8, 0xbfcab0, 0xd8d3c4],
  roofs: [0xa8604a, 0x8a5548, 0x6f6a72, 0x94705a],
  flatRoof: 0x9a958c,
  awnings: [0xc98a5a, 0x7f9a8a, 0xb08aa0],
  cars: [0xd9a441, 0x5878a8, 0x8a8f98, 0x6f8f5a, 0xb56a4a, 0x7d6a94, 0x3f4a5c, 0xcdbf9f],
  // Passers-by are dull on purpose: bright clothes are for the suspects.
  clothes: [0x8a8378, 0x6d7480, 0x7a6a5c, 0x5e6a66, 0x9a9188, 0x4f5560],
  people: [{ skin: 0xf0c8a0, hair: 0x5a3a26 }, { skin: 0xb07a50, hair: 0x241a18 }, { skin: 0x7a4f35, hair: 0x15110f }, { skin: 0xe8b890, hair: 0xd0a850 }],
  tyre: 0x23252b, headlight: 0xfff3c4, taillight: 0x8a2f2a,
  // Only for suspects and what they are up to. Nothing else in town may look like this.
  suspects: { red: 0xe5342b, yellow: 0xffd400, green: 0x1fbf3f, blue: 0x1f6bff, pink: 0xff5fc4, white: 0xffffff },
  // Landmarks
  water: 0x4fa8cf, stone: 0xcfcabd, sand: 0xe3cf98, gold: 0xc99a2e, dough: 0xc98f4e, icing: 0xe88fb5, tank: 0x9fb8c4, steel: 0x7d8790,
};

// Heights of the flat layers, in town units. They need gaps, or they flicker.
const LAYER = { grass: 0, road: 0.06, paint: 0.12, pavement: 0.3, lot: 0.38, shade: 0.45, glow: 0.55 };

// ---- the round table edge. Nothing is drawn past it, and what stands near it sinks into the table in one piece.
// Every material in the town has to go through this, and every shape needs an `anchor`: the middle (x, z) of the
// thing it belongs to and how far that reaches, in town units. Copies that move (cars, people) sink around their
// own middle instead, and a `tint` of 1 takes the copy's own colour.
const tableEdge = { centre: { value: new THREE.Vector3() }, radius: { value: 1 } };
function clipToTable(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tableCentre = tableEdge.centre;
    shader.uniforms.tableRadius = tableEdge.radius;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform vec3 tableCentre;\nuniform float tableRadius;
        #ifdef USE_INSTANCING
          attribute float tint;
        #else
          attribute vec3 anchor;
        #endif
        varying vec2 vFromCentre;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        #ifdef USE_INSTANCING
          vColor.rgb = mix(color.rgb, vColor.rgb, tint);
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          mat4 place = modelMatrix * instanceMatrix;
          vec3 middle = vec3(0.0, 0.0, 2.2);
          float ground = 0.0;
        #else
          mat4 place = modelMatrix;
          vec3 middle = anchor;
          float ground = 0.6;
        #endif
        vFromCentre = (place * vec4(transformed, 1.0)).xz - tableCentre.xz;
        float reach = middle.z * length(modelMatrix[0].xyz);
        float away = length((place * vec4(middle.x, 0.0, middle.y, 1.0)).xz - tableCentre.xz);
        float stand = 1.0 - smoothstep(tableRadius - 1.1 * reach, tableRadius - 0.3 * reach, away);
        transformed.y = min(transformed.y, ground) + max(transformed.y - ground, 0.0) * stand;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float tableRadius;\nvarying vec2 vFromCentre;')
      .replace('#include <clipping_planes_fragment>', 'if (dot(vFromCentre, vFromCentre) > tableRadius * tableRadius) discard;');
  };
  return material;
}

const OWN = 'own';

// ---- collects flat faces with one colour each
class Shapes {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colours = [];
    this.anchors = [];
    this.anchor = [0, 0, 1];
    this.tints = [];
    this.raise = 0;          // added to every height
  }

  // What follows belongs to one thing, as big as this rectangle.
  belongTo({ x0, x1, z0, z1 }) {
    this.anchor = [(x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2];
  }

  // Corners go anticlockwise, seen from the side that shows. Three or four of them. The colour OWN is the copy's own.
  face(corners, colour) {
    const [a, b, c] = corners.map((corner) => new THREE.Vector3(...corner));
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const own = colour === OWN;
    const paint = new THREE.Color(own ? 0xffffff : colour);
    for (const i of corners.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      this.positions.push(corners[i][0], corners[i][1] + this.raise, corners[i][2]);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colours.push(paint.r, paint.g, paint.b);
      this.anchors.push(...this.anchor);
      this.tints.push(own ? 1 : 0);
    }
  }

  flat({ x0, x1, z0, z1 }, y, colour) {
    this.face([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], colour);
  }

  // A box without its underside, which nobody sees.
  box({ x0, x1, z0, z1 }, y0, y1, colour, top = colour) {
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], colour);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], colour);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], colour);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], colour);
    this.flat({ x0, x1, z0, z1 }, y1, top);
  }

  // A roof with its ridge along the longer side.
  gable({ x0, x1, z0, z1 }, y, height, colour, wall) {
    const top = y + height;
    if (x1 - x0 >= z1 - z0) {
      const m = (z0 + z1) / 2;
      this.face([[x0, y, z1], [x1, y, z1], [x1, top, m], [x0, top, m]], colour);
      this.face([[x1, y, z0], [x0, y, z0], [x0, top, m], [x1, top, m]], colour);
      this.face([[x1, y, z1], [x1, y, z0], [x1, top, m]], wall);
      this.face([[x0, y, z0], [x0, y, z1], [x0, top, m]], wall);
    } else {
      const m = (x0 + x1) / 2;
      this.face([[x1, y, z1], [x1, y, z0], [m, top, z0], [m, top, z1]], colour);
      this.face([[x0, y, z0], [x0, y, z1], [m, top, z1], [m, top, z0]], colour);
      this.face([[x0, y, z1], [x1, y, z1], [m, top, z1]], wall);
      this.face([[x1, y, z0], [x0, y, z0], [m, top, z0]], wall);
    }
  }

  // Something flat on a wall: `along` from the wall's middle, `side` is the way the wall looks.
  onWall(rect, side, along, wide, y0, y1, colour) {
    const out = 0.06;
    const x = (rect.x0 + rect.x1) / 2;
    const z = (rect.z0 + rect.z1) / 2;
    const [l, r] = [along - wide / 2, along + wide / 2];
    if (side === 'south') this.face([[x + l, y0, rect.z1 + out], [x + r, y0, rect.z1 + out], [x + r, y1, rect.z1 + out], [x + l, y1, rect.z1 + out]], colour);
    if (side === 'north') this.face([[x + r, y0, rect.z0 - out], [x + l, y0, rect.z0 - out], [x + l, y1, rect.z0 - out], [x + r, y1, rect.z0 - out]], colour);
    if (side === 'east') this.face([[rect.x1 + out, y0, z + r], [rect.x1 + out, y0, z + l], [rect.x1 + out, y1, z + l], [rect.x1 + out, y1, z + r]], colour);
    if (side === 'west') this.face([[rect.x0 - out, y0, z + l], [rect.x0 - out, y0, z + r], [rect.x0 - out, y1, z + r], [rect.x0 - out, y1, z + l]], colour);
  }

  // Rings of corners stacked up, each [height, radius]. A radius of 0 closes the top.
  stack(rings, colour, x = 0, z = 0, sides = 6) {
    const corner = ([y, radius], i) => [x + Math.cos(-i * 2 * Math.PI / sides) * radius, y, z + Math.sin(-i * 2 * Math.PI / sides) * radius];
    for (let ring = 1; ring < rings.length; ring++) {
      const [low, high] = [rings[ring - 1], rings[ring]];
      for (let i = 0; i < sides; i++) {
        if (high[1] === 0) this.face([corner(low, i), corner(low, i + 1), corner(high, 0)], colour);
        else if (low[1] === 0) this.face([corner(low, 0), corner(high, i + 1), corner(high, i)], colour);
        else this.face([corner(low, i), corner(low, i + 1), corner(high, i + 1), corner(high, i)], colour);
      }
    }
  }

  // A ring lying flat: its middle at height y, `radius` to the middle of the dough, which is `thick` in radius.
  donut(x, y, z, radius, thick, top, bottom) {
    const [round, tube] = [12, 6];
    const corner = (i, k) => {
      const [a, b] = [-i * 2 * Math.PI / round, k * 2 * Math.PI / tube];
      const out = radius + Math.cos(b) * thick;
      return [x + Math.cos(a) * out, y + Math.sin(b) * thick, z + Math.sin(a) * out];
    };
    for (let i = 0; i < round; i++) {
      for (let k = 0; k < tube; k++) {
        this.face([corner(i, k), corner(i + 1, k), corner(i + 1, k + 1), corner(i, k + 1)], k < tube / 2 ? top : bottom);
      }
    }
  }

  tree(x, z, size, random) {
    const base = LAYER.lot;
    this.belongTo({ x0: x - size, x1: x + size, z0: z - size, z1: z + size });
    const leaf = random.pick(COLOURS.leaves);
    const turn = random() * Math.PI;
    const ring = (radius, y) => Array.from({ length: 6 }, (_, i) => {
      const angle = turn - i * Math.PI / 3;
      return [x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius];
    });
    this.flat({ x0: x - size * 0.7, x1: x + size * 0.7, z0: z - size * 0.7, z1: z + size * 0.7 }, LAYER.shade, COLOURS.shade);
    this.box({ x0: x - 0.2, x1: x + 0.2, z0: z - 0.2, z1: z + 0.2 }, base, base + size, COLOURS.trunk);
    const [low, middle] = [ring(size * 0.6, base + size * 0.7), ring(size * 0.85, base + size * 1.4)];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      this.face([low[i], low[j], middle[j], middle[i]], leaf);
      this.face([middle[i], middle[j], [x, base + size * 2.5, z]], leaf);
    }
  }

  // For something that is drawn many times and moves.
  buildCopies(material, count) {
    const geometry = this.build();
    geometry.deleteAttribute('anchor');
    geometry.setAttribute('tint', new THREE.Float32BufferAttribute(this.tints, 1));
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    return mesh;
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setAttribute('anchor', new THREE.Float32BufferAttribute(this.anchors, 3));
    return geometry;
  }
}

const inset = (rect, by) => ({ x0: rect.x0 + by, x1: rect.x1 - by, z0: rect.z0 + by, z1: rect.z1 - by });
const SIDES = ['north', 'south', 'west', 'east'];
const wallWidth = (rect, side) => (side === 'north' || side === 'south' ? rect.x1 - rect.x0 : rect.z1 - rect.z0);

function drawWindows(shapes, rect, side, y0, y1, wide, gap) {
  const count = Math.max(1, Math.floor((wallWidth(rect, side) - 0.6) / (wide + gap)));
  for (let i = 0; i < count; i++) shapes.onWall(rect, side, (i - (count - 1) / 2) * (wide + gap), wide, y0, y1, COLOURS.glass);
}

// The yard along the road stays open: people do things there.
function drawPark(shapes, lot, random) {
  shapes.flat(lot, LAYER.lot, COLOURS.park);
  const { x0, x1, z0, z1 } = lot.body || lot;
  for (let i = Math.round((x1 - x0) * (z1 - z0) / 11); i > 0; i--) {
    shapes.tree(random.range(x0 + 1.3, x1 - 1.3), random.range(z0 + 1.3, z1 - 1.3), random.range(1.1, 1.8), random);
  }
}

// ---- landmarks, each in a rectangle of its own. They have to be easy to tell apart from above.
const LANDMARK_LOOKS = {
  pond(shapes, { x, z, size }) {
    shapes.stack([[0, size * 1.02], [0.12, size * 0.98], [0.121, 0]], COLOURS.stone, x, z, 12);
    shapes.stack([[0.13, size * 0.86], [0.2, 0]], COLOURS.water, x, z, 12);
    for (const [dx, dz] of [[-0.35, 0.2], [0.3, -0.25], [0.25, 0.4]]) {
      shapes.stack([[0.15, 0.35], [0.5, 0.42], [0.65, 0]], 0xf6f1e2, x + dx * size, z + dz * size);
      shapes.box({ x0: x + dx * size + 0.2, x1: x + dx * size + 0.5, z0: z + dz * size - 0.12, z1: z + dz * size + 0.12 }, 0.5, 1, 0x3f7a48);
    }
  },
  fountain(shapes, { x, z, size }) {
    shapes.stack([[0, size * 0.95], [0.8, size * 0.95], [0.8, size * 0.78], [0.5, size * 0.78]], COLOURS.stone, x, z, 8);
    shapes.stack([[0.6, size * 0.8], [0.61, 0]], COLOURS.water, x, z, 8);
    shapes.stack([[0.5, 0.4], [2, 0.3], [2.2, 1.3], [2.5, 1.4], [2.5, 0]], COLOURS.stone, x, z, 8);
    shapes.stack([[2.5, 0.5], [4.4, 0.25], [4.9, 0.6], [5.3, 0]], 0xcfeefa, x, z);
  },
  playground(shapes, { x, z, size }) {
    const s = size / 2.4;
    shapes.flat({ x0: x - size, x1: x + size, z0: z - size * 0.9, z1: z + size * 0.9 }, 0.05, COLOURS.sand);
    // A slide with its tower
    shapes.box({ x0: x - 2 * s, x1: x - 1 * s, z0: z - 1.4 * s, z1: z - 0.4 * s }, 0, 2.6, 0x5878a8, 0xd9a441);
    shapes.face([[x - 1 * s, 2.5, z - 0.5 * s], [x + 1.5 * s, 0.2, z - 0.5 * s], [x + 1.5 * s, 0.2, z - 1.3 * s], [x - 1 * s, 2.5, z - 1.3 * s]], 0xd9a441);
    // Swings
    for (const at of [-1.6, 1.6]) shapes.box({ x0: x + at * s - 0.12, x1: x + at * s + 0.12, z0: z + 0.8 * s, z1: z + 1.1 * s }, 0, 2.6, 0x5878a8);
    shapes.box({ x0: x - 1.7 * s, x1: x + 1.7 * s, z0: z + 0.85 * s, z1: z + 1.05 * s }, 2.5, 2.7, 0x5878a8);
    for (const at of [-0.7, 0.7]) shapes.box({ x0: x + at * s - 0.35, x1: x + at * s + 0.35, z0: z + 0.7 * s, z1: z + 1.2 * s }, 0.8, 1, 0xd9a441);
  },
  statue(shapes, { x, z, size }) {
    shapes.box({ x0: x - size * 0.7, x1: x + size * 0.7, z0: z - size * 0.7, z1: z + size * 0.7 }, 0, 0.5, COLOURS.stone);
    shapes.box({ x0: x - 0.9, x1: x + 0.9, z0: z - 0.9, z1: z + 0.9 }, 0.5, 2.4, COLOURS.stone);
    shapes.stack([[2.4, 0.7], [3.7, 0.85], [4.8, 0.45]], COLOURS.gold, x, z);
    shapes.stack([[4.7, 0.3], [5.1, 0.6], [5.6, 0.6], [6, 0]], COLOURS.gold, x, z);
    shapes.box({ x0: x + 0.4, x1: x + 0.8, z0: z - 0.2, z1: z + 0.2 }, 4.2, 6.8, COLOURS.gold); // one arm up
  },
  donut(shapes, { x, z, size }, rect, side) {
    shapes.box(rect, 0, 3, 0xf3e3d0, COLOURS.flatRoof);
    shapes.onWall(rect, side, 0, wallWidth(rect, side) * 0.8, 0.4, 1.8, COLOURS.glass);
    shapes.onWall(rect, side, 0, wallWidth(rect, side), 2.1, 3, COLOURS.icing);
    shapes.donut(x, 3.9, z, size * 0.62, size * 0.36, COLOURS.icing, COLOURS.dough);
  },
  gas(shapes, { x, z, size }, rect) {
    shapes.flat(rect, 0.04, COLOURS.road);
    const roof = { x0: x - size, x1: x + size, z0: z - size * 0.7, z1: z + size * 0.7 };
    for (const [px, pz] of [[-0.8, -0.5], [0.8, -0.5], [-0.8, 0.5], [0.8, 0.5]]) {
      shapes.box({ x0: x + px * size - 0.15, x1: x + px * size + 0.15, z0: z + pz * size - 0.15, z1: z + pz * size + 0.15 }, 0, 3.2, COLOURS.steel);
    }
    for (const at of [-0.35, 0.35]) shapes.box({ x0: x + at * size - 0.3, x1: x + at * size + 0.3, z0: z - 0.4, z1: z + 0.4 }, 0, 1.6, 0xd9a441);
    shapes.box(roof, 3.2, 3.9, 0xb5503c, 0xe9e2d0);
    shapes.box({ x0: x - size * 0.5, x1: x + size * 0.5, z0: z - size * 0.16, z1: z + size * 0.16 }, 3.9, 4, 0xb5503c);
  },
  church(shapes, { x, z, size }, rect) {
    const walls = 0xeeeae0;
    const flat = rect.x1 - rect.x0 >= rect.z1 - rect.z0;
    const hall = flat ? { x0: x - size, x1: x + size * 1.1, z0: z - size * 0.62, z1: z + size * 0.62 } : { x0: x - size * 0.62, x1: x + size * 0.62, z0: z - size, z1: z + size * 1.1 };
    shapes.box(hall, 0, 3, walls, COLOURS.roofs[2]);
    shapes.gable(inset(hall, -0.25), 3, 2, COLOURS.roofs[2], walls);
    const [tx, tz] = flat ? [hall.x0 + 0.9, z] : [x, hall.z0 + 0.9];
    const spire = { x0: tx - 0.9, x1: tx + 0.9, z0: tz - 0.9, z1: tz + 0.9 };
    shapes.box(spire, 0, 6, walls);
    shapes.stack([[6, 1.35], [9, 0]], COLOURS.roofs[2], tx, tz, 4);
    shapes.box({ x0: tx - 0.12, x1: tx + 0.12, z0: tz - 0.12, z1: tz + 0.12 }, 8.8, 10.4, COLOURS.gold);
    shapes.box({ x0: tx - 0.5, x1: tx + 0.5, z0: tz - 0.12, z1: tz + 0.12 }, 9.5, 9.75, COLOURS.gold);
  },
  tower(shapes, { x, z, size }) {
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      shapes.box({ x0: x + px * 1.2 - 0.15, x1: x + px * 1.2 + 0.15, z0: z + pz * 1.2 - 0.15, z1: z + pz * 1.2 + 0.15 }, 0, 6, COLOURS.steel);
    }
    const wide = Math.min(2.3, size);
    shapes.stack([[5.6, wide * 0.8], [6.2, wide], [8.6, wide], [10, 0]], COLOURS.tank, x, z, 10);
    shapes.stack([[7.1, wide + 0.04], [7.7, wide + 0.04]], 0xb5503c, x, z, 10);
  },
};
function drawLandmark(shapes, lot) {
  shapes.flat(lot, LAYER.lot, COLOURS.grass);
  const rect = inset(lot.body, 0.5);
  shapes.belongTo(rect);
  const place = { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2, size: Math.min(rect.x1 - rect.x0, rect.z1 - rect.z0) / 2 };
  shapes.raise = LAYER.lot;
  LANDMARK_LOOKS[lot.kind](shapes, place, rect, lot.front.side);
  shapes.raise = 0;
}

function drawBuilding(shapes, lot, random) {
  const y = LAYER.lot;
  const wall = random.pick(COLOURS.walls);
  shapes.flat(lot, y, COLOURS.grass);
  const rect = inset(lot.body || lot, lot.kind === 'house' && !lot.body ? random.range(1, 1.5) : 0.7);
  shapes.belongTo(rect);
  // The sun stands in the north-west, so the painted shade lies to the south-east.
  shapes.flat({ x0: rect.x0 + 0.3, x1: rect.x1 + 0.65, z0: rect.z0 + 0.3, z1: rect.z1 + 0.65 }, LAYER.shade, COLOURS.shade);
  if (lot.kind === 'house') {
    const top = y + random.range(2.6, 3.4);
    const roof = random.pick(COLOURS.roofs);
    shapes.box(rect, y, top, wall, roof); // the top shows only when the house has sunk flat
    shapes.gable(inset(rect, -0.35), top, random.range(1.6, 2.4), roof, wall);
    for (const side of SIDES) if (side !== lot.front.side) drawWindows(shapes, rect, side, y + 1, y + 2.1, 1, 1);
    shapes.onWall(rect, lot.front.side, 0, 1, y, y + 1.9, COLOURS.door);
    for (const at of [-1, 1]) shapes.onWall(rect, lot.front.side, at * wallWidth(rect, lot.front.side) * 0.32, 0.9, y + 1, y + 2.1, COLOURS.glass);
  } else if (lot.kind === 'shop') {
    const top = y + random.range(3.4, 4.4);
    shapes.box(rect, y, top, wall, COLOURS.flatRoof);
    const wide = wallWidth(rect, lot.front.side);
    shapes.onWall(rect, lot.front.side, 0, wide * 0.86, y + 0.4, y + 1.9, COLOURS.glass);
    const awning = { ...rect };
    if (lot.front.side === 'north') Object.assign(awning, { z1: rect.z0, z0: rect.z0 - 0.7 });
    if (lot.front.side === 'south') Object.assign(awning, { z0: rect.z1, z1: rect.z1 + 0.7 });
    if (lot.front.side === 'west') Object.assign(awning, { x1: rect.x0, x0: rect.x0 - 0.7 });
    if (lot.front.side === 'east') Object.assign(awning, { x0: rect.x1, x1: rect.x1 + 0.7 });
    shapes.box(awning, y + 2, y + 2.4, random.pick(COLOURS.awnings));
  } else {
    const floors = random.integer(3, 4);
    const top = y + floors * 2 + 0.4;
    shapes.box(rect, y, top, wall, COLOURS.flatRoof);
    for (const side of SIDES) {
      for (let floor = 0; floor < floors; floor++) drawWindows(shapes, rect, side, y + floor * 2 + 0.7, y + floor * 2 + 1.7, 0.9, 0.7);
    }
    const x = random.range(rect.x0 + 1, rect.x1 - 2);
    const z = random.range(rect.z0 + 1, rect.z1 - 2);
    shapes.box({ x0: x, x1: x + 1.2, z0: z, z1: z + 1.2 }, top, top + 0.8, wall);
  }
}

function drawStreets(shapes, town) {
  const { nodes, edges, removed, blocks } = town;
  const half = TOWN.road / 2;
  const { pavement } = TOWN;
  const outside = town.half + half + pavement;
  shapes.flat({ x0: -outside - 1.5, x1: outside + 1.5, z0: -outside - 1.5, z1: outside + 1.5 }, LAYER.grass, COLOURS.grass);
  // Roads cover everything between the outermost kerbs, then blocks and missing roads go on top.
  shapes.flat({ x0: -town.half - half, x1: town.half + half, z0: -town.half - half, z1: town.half + half }, LAYER.road, COLOURS.road);
  const inner = town.half + half;
  shapes.box({ x0: -outside, x1: outside, z0: -outside, z1: -inner }, 0, LAYER.pavement, COLOURS.pavement);
  shapes.box({ x0: -outside, x1: outside, z0: inner, z1: outside }, 0, LAYER.pavement, COLOURS.pavement);
  shapes.box({ x0: -outside, x1: -inner, z0: -inner, z1: inner }, 0, LAYER.pavement, COLOURS.pavement);
  shapes.box({ x0: inner, x1: outside, z0: -inner, z1: inner }, 0, LAYER.pavement, COLOURS.pavement);
  for (const block of blocks) shapes.box(block, 0, LAYER.pavement, COLOURS.pavement);

  // A rectangle along a road: from and to are distances from its two junctions.
  const along = (edge, from, to, left, right) => {
    const [a, b] = [nodes[edge.a], nodes[edge.b]];
    return a.z === b.z
      ? { x0: a.x + from, x1: b.x - to, z0: a.z + left, z1: a.z + right }
      : { x0: a.x + left, x1: a.x + right, z0: a.z + from, z1: b.z - to };
  };
  for (const edge of edges) {
    const length = edge.length;
    const start = half + 3.2;
    const dashes = Math.floor((length - start * 2 + 1.4) / 3);
    const gap = (length - start * 2 - dashes * 1.6) / Math.max(1, dashes - 1);
    for (let i = 0; i < dashes; i++) {
      const at = start + i * (1.6 + gap);
      shapes.flat(along(edge, at, length - at - 1.6, -0.14, 0.14), LAYER.paint, COLOURS.paint);
    }
    for (let i = 0; i < 5; i++) { // a zebra crossing at each end
      const left = -half + 0.55 + i * 1.3;
      shapes.flat(along(edge, half + 0.5, length - half - 2.3, left, left + 0.7), LAYER.paint, COLOURS.paint);
      shapes.flat(along(edge, length - half - 2.3, half + 0.5, left, left + 0.7), LAYER.paint, COLOURS.paint);
    }
  }
  // Where a road is missing there is a green strip with a path and trees.
  const random = createRandom(town.seed + 1);
  for (const edge of removed) {
    shapes.box(along(edge, half, half, -half, half), 0, LAYER.pavement + 0.02, COLOURS.pavement);
    shapes.flat(along(edge, half + pavement, half + pavement, -half, half), LAYER.lot, COLOURS.park);
    shapes.flat(along(edge, half + pavement, half + pavement, -0.6, 0.6), LAYER.shade, COLOURS.path);
    const [a, b] = [nodes[edge.a], nodes[edge.b]];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    for (let at = half + pavement + 1.5; at < length - half - pavement - 1; at += random.range(2.6, 4)) {
      const spot = along(edge, at, length - at, random.pick([-2.2, 2.2]), 0);
      shapes.tree(spot.x0, spot.z0, random.range(1, 1.5), random);
    }
  }
}

const townMaterial = clipToTable(new THREE.MeshLambertMaterial({ vertexColors: true }));

const glowMaterial = clipToTable(new THREE.MeshBasicMaterial({ vertexColors: true })); // for things painted on the ground

// Returns a group in town units.
function drawTown(town) {
  const group = new THREE.Group();
  const shapes = new Shapes();
  const random = createRandom(town.seed + 2);
  drawStreets(shapes, town);
  for (const lot of town.lots) {
    if (LANDMARKS.includes(lot.kind)) drawLandmark(shapes, lot);
    else if (lot.kind === 'park') drawPark(shapes, lot, random);
    else drawBuilding(shapes, lot, random);
  }
  const mesh = new THREE.Mesh(shapes.build(), townMaterial);
  mesh.frustumCulled = false; // the edge of the table decides what shows, and three.js can't know that
  group.add(mesh);
  return group;
}

// Every material here is shared, so only the shapes go.
function disposeTown(group) {
  for (const part of group.children) {
    part.geometry.dispose();
    if (part.isInstancedMesh) part.dispose();
  }
  group.removeFromParent();
}

// ---- cars and people. Each look is one mesh with many copies, so it costs one draw call.
const CAR_LOOKS = [
  (shapes) => { // hatchback
    shapes.box({ x0: -2, x1: 2, z0: -0.95, z1: 0.95 }, 0.35, 1.15, OWN);
    shapes.box({ x0: -1.7, x1: 0.8, z0: -0.82, z1: 0.82 }, 1.15, 1.8, COLOURS.glass);
    shapes.box({ x0: -1.75, x1: 0.6, z0: -0.86, z1: 0.86 }, 1.8, 1.95, OWN);
  },
  (shapes) => { // van
    shapes.box({ x0: -2, x1: 2, z0: -0.95, z1: 0.95 }, 0.35, 1.3, OWN);
    shapes.box({ x0: -2, x1: 0.7, z0: -0.95, z1: 0.95 }, 1.3, 2.5, OWN);
    shapes.box({ x0: 0.7, x1: 1.4, z0: -0.85, z1: 0.85 }, 1.3, 2.2, COLOURS.glass);
  },
  (shapes) => { // pickup
    shapes.box({ x0: -2, x1: 2, z0: -0.95, z1: 0.95 }, 0.4, 1.2, OWN, OWN);
    shapes.flat({ x0: -1.8, x1: -0.3, z0: -0.72, z1: 0.72 }, 1.23, COLOURS.tyre);
    shapes.box({ x0: -0.2, x1: 1.05, z0: -0.82, z1: 0.82 }, 1.2, 1.9, COLOURS.glass);
    shapes.box({ x0: -0.25, x1: 0.9, z0: -0.86, z1: 0.86 }, 1.9, 2.05, OWN);
  },
];

function drawCar(shapes, look) {
  const body = { x0: -2, x1: 2, z0: -0.95, z1: 0.95 };
  shapes.flat(inset(body, -0.2), 0.05, 0x33353d); // passes for its shadow
  for (const x of [-1.2, 1.2]) shapes.box({ x0: x - 0.42, x1: x + 0.42, z0: -1.02, z1: 1.02 }, 0.06, 0.8, COLOURS.tyre);
  CAR_LOOKS[look](shapes);
  for (const z of [-0.6, 0.6]) {
    shapes.onWall(body, 'east', z, 0.42, 0.7, 1, COLOURS.headlight);
    shapes.onWall(body, 'west', z, 0.42, 0.7, 1, COLOURS.taillight);
  }
}

function drawPerson(shapes, { skin, hair }) {
  shapes.flat({ x0: -0.45, x1: 0.45, z0: -0.45, z1: 0.45 }, 0.04, 0x77756e);
  shapes.stack([[0.05, 0.42], [0.9, 0.5], [1.65, 0.24]], OWN);
  shapes.stack([[1.55, 0.2], [1.85, 0.42], [2.2, 0.42]], skin);
  shapes.stack([[2.15, 0.46], [2.45, 0.36], [2.6, 0]], hair, -0.05);
}

const movingMaterial = clipToTable(new THREE.MeshLambertMaterial({ vertexColors: true }));

// Adds the traffic to a drawn town. Call the function that it returns whenever things have moved.
function drawTraffic(traffic, group) {
  const add = (things, looks, colours, draw) => looks.flatMap((look, index) => {
    const mine = things.filter((thing) => Math.floor(thing.look * looks.length) === index);
    if (!mine.length) return [];
    const shapes = new Shapes();
    draw(shapes, look);
    const mesh = shapes.buildCopies(movingMaterial, mine.length);
    mine.forEach((thing, i) => mesh.setColorAt(i, new THREE.Color(colours[Math.floor(thing.paint * colours.length)])));
    group.add(mesh);
    return [{ mesh, things: mine }];
  });
  const cars = add(traffic.cars, [...CAR_LOOKS.keys()], COLOURS.cars, drawCar);
  const people = add(traffic.people, COLOURS.people, COLOURS.clothes, drawPerson);
  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const angles = new THREE.Euler(0, 0, 0, 'YXZ');
  const size = new THREE.Vector3(1, 1, 1);
  return () => {
    for (const { mesh, things } of cars) {
      things.forEach((car, i) => {
        turn.setFromEuler(angles.set(0, car.angle, 0));
        mesh.setMatrixAt(i, matrix.compose(place.set(car.x, LAYER.paint + 0.01, car.z), turn, size));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { mesh, things } of people) {
      things.forEach((person, i) => {
        // They waddle: a lean to each side and a small hop with every step.
        const step = person.walking ? Math.sin(person.steps * 3) : 0;
        turn.setFromEuler(angles.set(step * 0.16, person.angle, 0));
        const onRoad = person.walking && person.link.crossing >= 0;
        const y = (onRoad ? LAYER.paint : LAYER.lot) + 0.01 + Math.abs(step) * 0.18;
        mesh.setMatrixAt(i, matrix.compose(place.set(person.x, y, person.z), turn, size));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
