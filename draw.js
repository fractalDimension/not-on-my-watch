'use strict';
/* global THREE, TOWN, createRandom, glowMaterial */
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
  clothes: [0xd98a3d, 0x4f6fb0, 0x8a5a9a, 0x5c8a4f, 0xc9b23f, 0x9a4f5c, 0x566070, 0xd9a3b0],
  people: [{ skin: 0xf0c8a0, hair: 0x5a3a26 }, { skin: 0xb07a50, hair: 0x241a18 }, { skin: 0x7a4f35, hair: 0x15110f }, { skin: 0xe8b890, hair: 0xd0a850 }],
  tyre: 0x23252b, headlight: 0xfff3c4, taillight: 0x8a2f2a,
  // Kept for things that you play with: nothing else in town may look like this.
  ambulance: 0x12b5a6, white: 0xffffff,
  // One for each ambulance. The clocks use green, orange and red, and the base teal.
  fleet: [0xffd23f, 0xff5fc4, 0x4aa3ff, 0xa77bff, 0xf3ead2, 0x9a6a45],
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
      this.positions.push(...corners[i]);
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

  // Rings of six corners stacked up, each [height, radius]. A radius of 0 closes the top.
  stack(rings, colour, x = 0) {
    const corner = ([y, radius], i) => [x + Math.cos(-i * Math.PI / 3) * radius, y, Math.sin(-i * Math.PI / 3) * radius];
    for (let ring = 1; ring < rings.length; ring++) {
      const [low, high] = [rings[ring - 1], rings[ring]];
      for (let i = 0; i < 6; i++) {
        if (high[1] === 0) this.face([corner(low, i), corner(low, i + 1), corner(high, 0)], colour);
        else this.face([corner(low, i), corner(low, i + 1), corner(high, i + 1), corner(high, i)], colour);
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

function drawPark(shapes, lot, random) {
  shapes.flat(lot, LAYER.lot, COLOURS.park);
  const area = (lot.x1 - lot.x0) * (lot.z1 - lot.z0);
  for (let i = Math.round(area / 16); i > 0; i--) {
    shapes.tree(random.range(lot.x0 + 1.3, lot.x1 - 1.3), random.range(lot.z0 + 1.3, lot.z1 - 1.3), random.range(1.1, 1.8), random);
  }
}

function drawBuilding(shapes, lot, random) {
  const y = LAYER.lot;
  const wall = random.pick(COLOURS.walls);
  shapes.flat(lot, y, COLOURS.grass);
  const rect = inset(lot, lot.kind === 'house' ? random.range(1, 1.5) : 0.7);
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

// A white block with a teal roof and a big white cross. Returns how high its lamps go.
function drawBase(shapes, lot) {
  const y = LAYER.lot;
  const top = y + 4.6;
  const rect = inset(lot, 0.9);
  shapes.belongTo(rect);
  shapes.flat(lot, y, COLOURS.pavement);
  shapes.box(rect, y, top, COLOURS.white, COLOURS.ambulance);
  for (const side of SIDES) {
    shapes.onWall(rect, side, 0, wallWidth(rect, side), top - 1.2, top, COLOURS.ambulance);
    if (side !== lot.front.side) drawWindows(shapes, rect, side, y + 1.1, y + 2.4, 1.1, 0.8);
  }
  const wide = wallWidth(rect, lot.front.side);
  for (const at of [-1, 1]) shapes.onWall(rect, lot.front.side, at * wide * 0.23, wide * 0.38, y, y + 2.6, COLOURS.road);
  const arm = Math.min(rect.x1 - rect.x0, rect.z1 - rect.z0) * 0.36;
  const thick = arm * 0.34;
  shapes.box({ x0: lot.x - arm, x1: lot.x + arm, z0: lot.z - thick, z1: lot.z + thick }, top, top + 0.6, COLOURS.white);
  shapes.box({ x0: lot.x - thick, x1: lot.x + thick, z0: lot.z - arm, z1: lot.z + arm }, top, top + 0.601, COLOURS.white);
  return top;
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

// Returns a group in town units, with what the game needs to reach: each base's lamps and outline.
function drawTown(town) {
  const group = new THREE.Group();
  const shapes = new Shapes();
  const random = createRandom(town.seed + 2);
  drawStreets(shapes, town);
  const bases = {};
  for (const lot of town.lots) {
    if (lot.kind === 'park') drawPark(shapes, lot, random);
    else if (lot.kind !== 'service') drawBuilding(shapes, lot, random);
    else {
      const top = drawBase(shapes, lot);
      const lamps = [-1, 1].map((side) => {
        const ball = new THREE.SphereGeometry(0.75, 10, 6)
          .translate(lot.x + side * ((lot.x1 - lot.x0) / 2 - 1.8), top + 0.4, lot.z + side * ((lot.z1 - lot.z0) / 2 - 1.8));
        const { count } = ball.attributes.position;
        ball.setAttribute('anchor', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => shapes.anchor).flat(), 3));
        const lamp = new THREE.Mesh(ball, clipToTable(new THREE.MeshBasicMaterial({ color: 0xffffff })));
        group.add(lamp);
        return lamp;
      });
      const outline = new Shapes();
      const outer = inset(lot, -0.9);
      for (const strip of [{ ...outer, z1: lot.z0 }, { ...outer, z0: lot.z1 }, { ...outer, x1: lot.x0 }, { ...outer, x0: lot.x1 }]) {
        outline.flat(strip, LAYER.glow, 0xffffff);
      }
      const glow = new THREE.Mesh(outline.build(), clipToTable(new THREE.MeshBasicMaterial({ color: 0xffffff })));
      glow.visible = false;
      group.add(glow);
      bases[lot.service] = { lot, lamps, glow, centre: new THREE.Vector3(lot.x, top / 2, lot.z) };
    }
  }
  group.add(new THREE.Mesh(shapes.build(), townMaterial));
  // The edge of the table decides what shows, and three.js can't know that.
  for (const part of group.children) part.frustumCulled = false;
  return { group, bases };
}

function disposeTown({ group }) {
  for (const part of group.children) {
    part.geometry.dispose();
    if (part.isInstancedMesh) part.dispose();
    if (part.material !== townMaterial && part.material !== movingMaterial && part.material !== glowMaterial) part.material.dispose();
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
        const y = car.state === 'driving' ? LAYER.paint : LAYER.lot;
        mesh.setMatrixAt(i, matrix.compose(place.set(car.x, y + 0.01, car.z), turn, size.setScalar(car.size)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { mesh, things } of people) {
      things.forEach((person, i) => {
        // They waddle: a lean to each side and a small hop with every step.
        const step = person.walking ? Math.sin(person.steps * 3) : 0;
        turn.setFromEuler(angles.set(step * 0.16, person.angle, person.lie * Math.PI / 2));
        const onRoad = person.walking && person.link.crossing >= 0;
        const y = (onRoad ? LAYER.paint : LAYER.lot) + 0.01 + Math.abs(step) * 0.18 + person.lift + Math.min(1, person.lie) * 0.45;
        mesh.setMatrixAt(i, matrix.compose(place.set(person.x, y, person.z), turn, size.setScalar(person.size)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
