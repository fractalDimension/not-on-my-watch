'use strict';
/* global THREE, ROAD, createRandom */
// Turns a town's plan into shapes. Everything that stands still is joined into one, so it takes one draw call.

const PAINT = {
  grass: 0x86b95f, lawn: 0x79ad55, kerb: 0xd3cdbd, road: 0x555a66, line: 0xf0ecdc, path: 0xe0cfa2, wood: 0x8a6244,
  leaf: [0x4e9150, 0x5da35a, 0x438048], water: 0x4db4dc, foam: 0xe6f7fd, sand: 0xecd79d, stone: 0xcac5b8, dark: 0x3b4150,
  wall: 0xf4ead6, brick: 0xc58a6a, glass: 0x6d8ea6, door: 0x7a5238, slate: 0x68707e, metal: 0x9aa7b3, gold: 0xd6a53a,
  icing: 0xf08cba, dough: 0xd39a58, white: 0xfaf8f2, orange: 0xe58a3c, teal: 0x4aa59b,
  roofs: { red: 0xc4513f, blue: 0x4677b8, green: 0x4f8f62, yellow: 0xdfb040 },
};
const HEIGHT = { road: 0.02, line: 0.05, kerb: 0.22, ground: 0.26, shade: 0.29 };

// ---- the edge of the round table. Nothing shows past it, and what stands near it sinks into the ground as a whole.
// It must not be flattened instead: then walls, windows and roof end up at one height and flicker through each other.
// Every shape has an `anchor`: the middle (x, z) of the thing that it is part of, how far that reaches, and its height.
// The height is 0 for the ground itself, which stays, and -1 for a dark spot under a thing, which shrinks.
const edge = { middle: { value: new THREE.Vector3() }, radius: { value: 1 } };
const CUT = HEIGHT.ground - 0.01; // sunken parts are hidden just below the lawn, so that they don't hang out under the table
// Things that move are instanced and shrink away instead (see cast.js), so here they are only cut off.
function cutAtEdge(material, isMoving = false) {
  material.customProgramCacheKey = () => (isMoving ? 'moving' : 'still');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.edgeMiddle = edge.middle;
    shader.uniforms.edgeRadius = edge.radius;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 anchor;\nuniform vec3 edgeMiddle;\nuniform float edgeRadius;\nvarying vec3 vOut;')
      .replace('#include <begin_vertex>', isMoving ? `#include <begin_vertex>
        vOut = vec3((modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz - edgeMiddle.xz, 1.0);` : `#include <begin_vertex>
        float reach = anchor.z * length(modelMatrix[0].xyz);
        float away = length((modelMatrix * vec4(anchor.x, 0.0, anchor.y, 1.0)).xz - edgeMiddle.xz);
        float stand = anchor.w == 0.0 ? 1.0 : 1.0 - smoothstep(edgeRadius - reach, edgeRadius - reach * 0.4, away);
        if (anchor.w < 0.0) transformed.xz = mix(anchor.xy, transformed.xz, stand);
        else transformed.y -= anchor.w * (1.0 - stand);
        vOut.xy = (modelMatrix * vec4(transformed, 1.0)).xz - edgeMiddle.xz;
        vOut.z = anchor.w > 0.0 ? transformed.y : 1.0;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float edgeRadius;\nvarying vec3 vOut;')
      .replace('#include <clipping_planes_fragment>', `if (dot(vOut.xy, vOut.xy) > edgeRadius * edgeRadius || vOut.z < ${CUT.toFixed(3)}) discard;`);
  };
  return material;
}

// ---- collects shapes, each in one colour. Walls get a little darker towards the ground, which passes for soft shade.
class Parts {
  constructor() {
    this.data = { position: [], normal: [], color: [], anchor: [] };
    this.thing = { x: 0, z: 0, reach: 1, height: 0 };
    this.shapes = [];        // how many corners each has, and which thing it is part of
    this.frame = new THREE.Matrix4();
  }

  // What follows is part of one thing at (x, z), turned by quarters.
  at(x, z, reach, quarters = 0) {
    this.thing = { x, z, reach, height: 0 };
    this.frame.makeRotationY(quarters * Math.PI / 2).setPosition(x, 0, z);
    return this;
  }

  add(shape, colour, x = 0, y = 0, z = 0, turn = [0, 0, 0], isShade = false) {
    const geometry = shape.index ? shape.toNonIndexed() : shape;
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(x, y, z)).applyMatrix4(this.frame);
    const { position, normal } = geometry.attributes;
    const paint = new THREE.Color(colour);
    for (let i = 0; i < position.count; i++) {
      const shade = Math.abs(normal.getY(i)) > 0.9 ? 1 : 0.8 + 0.2 * Math.min(1, position.getY(i) / 2.5);
      this.data.position.push(position.getX(i), position.getY(i), position.getZ(i));
      this.data.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.data.color.push(paint.r * shade, paint.g * shade, paint.b * shade);
    }
    geometry.computeBoundingBox();
    const top = geometry.boundingBox.max.y;
    const isGround = top < HEIGHT.ground + 0.06;
    if (!isGround) this.thing.height = Math.max(this.thing.height, top);
    this.shapes.push({ count: position.count, thing: this.thing, isGround, isShade });
    return this;
  }

  // Everything stands on y, except where noted.
  box(colour, wide, high, deep, x = 0, y = 0, z = 0, turn) { return this.add(new THREE.BoxGeometry(wide, high, deep), colour, x, y + high / 2, z, turn); }
  tube(colour, low, top, high, x = 0, y = 0, z = 0, sides = 12) { return this.add(new THREE.CylinderGeometry(top, low, high, sides), colour, x, y + high / 2, z); }
  ball(colour, radius, x, y, z, detail = 1) { return this.add(new THREE.IcosahedronGeometry(radius, detail), colour, x, y, z); }
  disc(colour, radius, x, y, z, sides = 24) { return this.add(new THREE.CircleGeometry(radius, sides).rotateX(-Math.PI / 2), colour, x, y, z); }
  sheet(colour, wide, deep, x, y, z) { return this.add(new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2), colour, x, y, z); }

  // A pointed roof with its ridge along x.
  roof(colour, wide, high, deep, x, y, z) {
    const shape = new THREE.CylinderGeometry(1, 1, wide, 3, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2); // a prism, one edge up
    shape.computeBoundingBox();
    const { min, max } = shape.boundingBox;
    shape.translate(0, -min.y, 0).scale(1, high / (max.y - min.y), deep / (max.z - min.z));
    const flat = shape.toNonIndexed();
    flat.computeVertexNormals();
    return this.add(flat, colour, x, y, z);
  }

  // A dark spot on the lawn passes for a shadow.
  shade(shape, x, z) { return this.add(shape.rotateX(-Math.PI / 2), 0x6a9c4b, x, HEIGHT.shade, z, [0, 0, 0], true); }

  tree(x, z, size, random) {
    this.at(x, z, size);
    this.shade(new THREE.CircleGeometry(size * 0.95, 10), size * 0.2, size * 0.2);
    this.tube(PAINT.wood, size * 0.16, size * 0.12, size, 0, HEIGHT.ground, 0, 6);
    const leaf = random.pick(PAINT.leaf);
    this.ball(leaf, size * 0.8, 0, HEIGHT.ground + size * 1.5, 0);
    this.ball(leaf, size * 0.5, size * 0.4, HEIGHT.ground + size * 1.1, size * 0.25);
  }

  build() {
    for (const { count, thing, isGround, isShade } of this.shapes) {
      const height = isShade ? -1 : isGround ? 0 : thing.height;
      for (let i = 0; i < count; i++) this.data.anchor.push(thing.x, thing.z, thing.reach, height);
    }
    const geometry = new THREE.BufferGeometry();
    for (const [name, values] of Object.entries(this.data)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'anchor' ? 4 : 3));
    return geometry;
  }
}

const G = HEIGHT.ground;
const windows = (parts, count, gap, y, z, size = 0.8, high = 0.9) => {
  for (let i = 0; i < count; i++) parts.box(PAINT.glass, size, high, 0.1, (i - (count - 1) / 2) * gap, y, z);
};

// ---- the landmarks and other blocks. Each is drawn around (0, 0), about 9 wide, with its front to the south.
const LOOKS = {
  pond(parts) {
    parts.disc(PAINT.sand, 3.9, 0, G + 0.02, 0, 20).disc(PAINT.water, 3.4, 0, G + 0.05, 0, 20);
    parts.box(PAINT.wood, 1.1, 0.12, 3, 0, G + 0.3, 2.7);
    for (const x of [-0.45, 0.45]) parts.box(PAINT.wood, 0.14, 0.8, 0.14, x, G, 1.3);
    for (const [x, z] of [[-1.7, 0.4], [-0.7, -1.3], [1.6, -0.7]]) {
      parts.ball(PAINT.white, 0.42, x, G + 0.25, z).ball(PAINT.white, 0.24, x + 0.35, G + 0.7, z).box(PAINT.orange, 0.26, 0.1, 0.16, x + 0.65, G + 0.62, z);
    }
  },
  fountain(parts) {
    parts.disc(PAINT.path, 4.2, 0, G + 0.02, 0, 20);
    parts.tube(PAINT.stone, 3, 3, 0.8, 0, G, 0, 16).disc(PAINT.water, 2.6, 0, G + 0.82, 0, 16);
    parts.tube(PAINT.stone, 0.45, 0.35, 2, 0, G, 0).tube(PAINT.stone, 0.4, 1.5, 0.5, 0, G + 1.9, 0).disc(PAINT.water, 1.3, 0, G + 2.42, 0, 12);
    parts.tube(PAINT.foam, 0.4, 0.15, 1.9, 0, G + 2.4, 0, 8).ball(PAINT.foam, 0.45, 0, G + 4.3, 0);
    for (let i = 0; i < 6; i++) parts.ball(PAINT.foam, 0.28, Math.cos(i * 1.05) * 1.8, G + 1.5, Math.sin(i * 1.05) * 1.8, 0);
  },
  playground(parts) {
    parts.sheet(PAINT.sand, 8, 7.6, 0, G + 0.03, 0);
    parts.box(PAINT.teal, 1.5, 2.6, 1.5, -2.2, G, -2).roof(PAINT.orange, 1.9, 1, 1.9, -2.2, G + 3.8, -2); // a tower with a slide
    for (const [x, z] of [[-2.9, -2.7], [-1.5, -2.7], [-2.9, -1.3], [-1.5, -1.3]]) parts.box(PAINT.white, 0.14, 1.3, 0.14, x, G + 2.6, z);
    parts.box(PAINT.orange, 3.7, 0.16, 1.1, 0, G + 1.15, -2, [0, 0, -0.7]);
    for (const x of [-2.6, 2.6]) for (const z of [1.2, 2.8]) parts.box(PAINT.teal, 0.2, 3.2, 0.2, x, G, z); // swings
    parts.box(PAINT.teal, 5.6, 0.22, 0.22, 0, G + 3.1, 2).box(PAINT.teal, 0.2, 0.2, 1.8, -2.6, G + 3.1, 2).box(PAINT.teal, 0.2, 0.2, 1.8, 2.6, G + 3.1, 2);
    for (const x of [-1.2, 1.2]) {
      parts.box(PAINT.orange, 1, 0.14, 0.6, x, G + 0.9, 2);
      for (const side of [-0.42, 0.42]) parts.box(PAINT.dark, 0.06, 2.2, 0.06, x + side, G + 0.95, 2);
    }
  },
  statue(parts) {
    parts.disc(PAINT.path, 4, 0, G + 0.02, 0, 8);
    parts.box(PAINT.stone, 3.4, 0.5, 3.4, 0, G).box(PAINT.stone, 2.1, 1.7, 2.1, 0, G + 0.5);
    parts.tube(PAINT.gold, 0.85, 0.55, 2.3, 0, G + 2.2, 0, 10).ball(PAINT.gold, 0.62, 0, G + 5, 0); // a proud citizen with a flag
    parts.box(PAINT.gold, 0.35, 1.7, 0.35, 0.85, G + 3.7, 0, [0, 0, -0.5]).box(PAINT.gold, 0.35, 1.4, 0.35, -0.75, G + 2.8, 0, [0, 0, -0.4]);
    parts.box(PAINT.gold, 0.14, 3, 0.14, 1.35, G + 4.2, 0).box(PAINT.gold, 1.5, 0.95, 0.12, 2.1, G + 6.1, 0);
  },
  donut(parts) {
    parts.box(PAINT.white, 7, 2.8, 5.6, 0, G).box(PAINT.icing, 7.4, 0.6, 6, 0, G + 2.8).sheet(PAINT.white, 6.6, 5.2, 0, G + 3.42, 0);
    windows(parts, 3, 2.1, G + 0.6, 2.85, 1.7, 1.6);
    parts.box(PAINT.icing, 7, 0.2, 1.2, 0, G + 2.3, 3.3);
    const lean = 0.55;         // towards the front, so that it shows from above and aside
    const [up, front] = [Math.cos(lean), Math.sin(lean)];
    const ring = (colour, thick, above) => parts.add(new THREE.TorusGeometry(1.95, thick, 10, 22).rotateX(-Math.PI / 2 + lean), colour, 0, G + 5.1 + above * up, above * front);
    ring(PAINT.dough, 0.95, 0);
    ring(PAINT.icing, 0.8, 0.32);
    const sprinkles = [PAINT.white, PAINT.roofs.blue, PAINT.roofs.yellow, PAINT.teal];
    for (let i = 0; i < 14; i++) {
      const [angle, out] = [i * 0.449, 1.95 + (i % 3 - 1) * 0.35];
      const [x, away] = [Math.cos(angle) * out, Math.sin(angle) * out];
      const above = 0.32 + Math.sqrt(0.64 - (out - 1.95) ** 2);
      parts.box(sprinkles[i % 4], 0.42, 0.14, 0.16, x, G + 5.1 + above * up - away * front - 0.05, above * front + away * up, [lean, i * 2.1, 0]);
    }
  },
  tower(parts) {
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) parts.box(PAINT.metal, 0.35, 6, 0.35, x, G, z);
    for (const y of [2, 4]) for (const z of [-1.6, 1.6]) parts.box(PAINT.metal, 3.4, 0.18, 0.18, 0, G + y, z).box(PAINT.metal, 0.18, 0.18, 3.4, z, G + y, 0);
    parts.tube(PAINT.metal, 2.3, 2.9, 0.8, 0, G + 5.6, 0, 16).tube(PAINT.white, 2.9, 2.9, 2.6, 0, G + 6.4, 0, 16);
    parts.tube(PAINT.roofs.red, 2.95, 2.95, 0.7, 0, G + 7.2, 0, 16).tube(PAINT.roofs.red, 3.1, 0.1, 1.5, 0, G + 9, 0, 16);
  },
  church(parts) {
    parts.box(PAINT.white, 6.6, 3.2, 4.4, 0.9, G).roof(PAINT.slate, 7, 2.6, 5, 0.9, G + 3.2, 0);
    parts.box(PAINT.white, 2.3, 6.4, 2.3, -3, G).add(new THREE.ConeGeometry(1.8, 3.4, 4).rotateY(Math.PI / 4), PAINT.slate, -3, G + 8.1, 0);
    parts.box(PAINT.gold, 0.2, 1.5, 0.2, -3, G + 9.7).box(PAINT.gold, 0.9, 0.2, 0.2, -3, G + 10.4);
    parts.box(PAINT.door, 0.1, 2, 1.1, -4.2, G);
    for (const x of [-0.8, 0.9, 2.6]) for (const z of [-2.25, 2.25]) parts.box(PAINT.gold, 0.7, 1.7, 0.1, x, G + 0.9, z);
  },
  gas(parts) {
    parts.sheet(PAINT.road, 8.6, 8.4, 0, G + 0.02, 0);
    for (const x of [-2.8, 2.8]) for (const z of [0.2, 3]) parts.box(PAINT.white, 0.3, 3.6, 0.3, x, G, z);
    parts.box(PAINT.roofs.red, 7.4, 0.8, 4.6, 0, G + 3.6, 1.6).box(PAINT.white, 7.45, 0.25, 4.65, 0, G + 3.85, 1.6);
    parts.sheet(PAINT.white, 6.4, 3.6, 0, G + 4.42, 1.6).box(PAINT.dark, 0.8, 0.04, 1.6, 0.1, G + 4.42, 1.6).box(PAINT.dark, 0.5, 0.04, 0.4, 0.8, G + 4.42, 1.3); // a pump on the roof
    for (const x of [-1.4, 1.4]) parts.box(PAINT.orange, 0.8, 1.7, 0.8, x, G, 1.6).box(PAINT.dark, 0.5, 0.5, 0.86, x, G + 1, 1.6);
    parts.box(PAINT.wall, 6, 2.4, 2, 0, G, -3).box(PAINT.slate, 6.2, 0.25, 2.2, 0, G + 2.4, -3);
    windows(parts, 3, 1.8, G + 0.6, -1.95, 1.3, 1.2);
  },
  shops(parts) {
    [[PAINT.brick, 3.6, 'red'], [PAINT.wall, 3, 'green'], [PAINT.metal, 3.9, 'yellow']].forEach(([wall, high, awning], i) => {
      const x = (i - 1) * 2.75;
      parts.box(wall, 2.7, high, 5.4, x, G, -0.8).box(PAINT.slate, 2.3, 0.1, 5, x, G + high, -0.8);
      parts.box(PAINT.glass, 2, 1.4, 0.1, x, G + 0.4, 1.95);
      parts.box(PAINT.roofs[awning], 2.5, 0.18, 1.5, x, G + 2.05, 2.6, [0.35, 0, 0]);
    });
    parts.sheet(PAINT.kerb, 8.6, 2.2, 0, G + 0.03, 3.4);
  },
  flats(parts) {
    [[-2, -1, 8.2, PAINT.brick], [2.2, 0.8, 6.2, PAINT.wall]].forEach(([x, z, high, wall]) => {
      parts.box(wall, 3.6, high, 4, x, G, z).box(PAINT.slate, 3.8, 0.3, 4.2, x, G + high, z).box(wall, 1.1, 0.9, 1.1, x + 0.6, G + high, z);
      for (let y = 0.7; y < high - 1; y += 1.8) {
        for (const along of [-1.1, 0, 1.1]) {
          for (const side of [-1, 1]) {
            parts.box(PAINT.glass, 0.7, 1, 0.1, x + along, G + y, z + side * 2.02);
            parts.box(PAINT.glass, 0.1, 1, 0.7, x + side * 1.82, G + y, z + along);
          }
        }
      }
    });
  },
};
function drawHouse(parts, { x, z, roof, turn }) {
  parts.at(x, z, 2.4, turn);
  parts.shade(new THREE.PlaneGeometry(3.5, 3.2), 0.3, 0.3);
  parts.box(PAINT.wall, 3.1, 1.9, 2.7, 0, G).roof(PAINT.roofs[roof], 3.6, 1.7, 3.3, 0, G + 1.9, 0);
  parts.box(PAINT.brick, 0.5, 1.2, 0.5, 0.9, G + 2.6, -0.5);
  parts.box(PAINT.door, 0.65, 1.25, 0.1, 0, G, 1.37);
  for (const at of [-1, 1]) parts.box(PAINT.glass, 0.65, 0.7, 0.1, at, G + 0.65, 1.37).box(PAINT.glass, 0.65, 0.7, 0.1, at, G + 0.65, -1.37);
}


function drawBusStop(parts, { x, z, isSouth }) {
  parts.at(x, z, 2.4, isSouth ? 0 : 2);  // open to the road
  parts.sheet(PAINT.kerb, 3.8, 3.4, 0, HEIGHT.shade, 0.4);
  for (const side of [-1.4, 1.4]) parts.box(PAINT.dark, 0.16, 2.2, 0.16, side, G, -0.6).box(PAINT.dark, 0.16, 2.2, 0.16, side, G, 0.7);
  parts.box(PAINT.glass, 2.8, 1.5, 0.1, 0, G + 0.5, -0.6).box(PAINT.wood, 2.2, 0.15, 0.6, 0, G + 0.6, -0.2);
  parts.box(PAINT.orange, 3.3, 0.22, 1.9, 0, G + 2.2, 0);
  parts.box(PAINT.dark, 0.14, 3.4, 0.14, 1.9, G, 1.5).add(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 16).rotateX(Math.PI / 2), PAINT.orange, 1.9, G + 3.5, 1.5);
}

const townMaterial = cutAtEdge(new THREE.MeshLambertMaterial({ vertexColors: true }));
const movingMaterial = cutAtEdge(new THREE.MeshLambertMaterial({ vertexColors: true }), true);

// One of each kind of place, for the pictures on the calls.
function drawSample(kind) {
  const parts = new Parts();
  parts.at(0, 0, 99).box(PAINT.kerb, 9.6, HEIGHT.kerb, 9.6).sheet(PAINT.lawn, 8.8, 8.8, 0, G, 0);
  if (kind === 'homes') ['red', 'blue', 'yellow'].forEach((roof, i) => drawHouse(parts, { x: [-2.3, 2.3, 2.3][i], z: [0.6, -2.3, 2.3][i], roof, turn: 0 }));
  else if (kind === 'busStop') drawBusStop(parts, { x: 0, z: 0, isSouth: true });
  else if (kind === 'park') {
    parts.sheet(PAINT.path, 8.8, 1, 0, G + 0.02, 0).sheet(PAINT.path, 1, 8.8, 0, G + 0.021, 0);
    for (const [x, z] of [[-2.4, -2.2], [2.2, -2.6], [-2.6, 2.4], [2.5, 2.1]]) parts.tree(x, z, 1.4, { pick: (list) => list[0] });
  } else LOOKS[kind](parts);
  return parts.build();
}

function drawTown(town) {
  const random = createRandom(town.seed + 1);
  const parts = new Parts();
  const { half, blocks, busStop, nodes, roads, paths } = town;
  parts.at(0, 0, 99);
  parts.sheet(PAINT.grass, half * 8, half * 8, 0, 0, 0).sheet(PAINT.road, half * 2, half * 2, 0, HEIGHT.road, 0);

  // A strip between two junctions, from one block to the other.
  const strip = ({ a, b }) => {
    const [from, to] = [nodes[a], nodes[b]];
    const isAcross = from.z === to.z;
    return { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2, isAcross, long: Math.hypot(to.x - from.x, to.z - from.z) - ROAD };
  };
  const lay = (colour, { isAcross }, along, aside, x, y, z) => parts.sheet(colour, isAcross ? along : aside, isAcross ? aside : along, x, y, z);
  const cells = Math.sqrt(blocks.length);
  for (const road of roads) {
    const place = strip(road);
    const { x, z, isAcross, long } = place;
    const count = Math.floor((long - 3) / 1.7);
    for (let i = 0; i < count; i++) {
      const at = (i - (count - 1) / 2) * 1.7;
      lay(PAINT.line, place, 0.9, 0.16, x + (isAcross ? at : 0), HEIGHT.line, z + (isAcross ? 0 : at));
    }
    const line = isAcross ? Math.floor(road.a / (cells + 1)) : road.a % (cells + 1);
    if (line === 0 || line === cells) continue; // nobody lives on the other side of the outer roads
    for (const end of [-1, 1]) { // crossings
      for (let i = 0; i < 4; i++) {
        const [along, aside] = [end * (long / 2 - 0.6), (i - 1.5) * 0.8];
        lay(PAINT.line, place, 0.9, 0.42, x + (isAcross ? along : aside), HEIGHT.line, z + (isAcross ? aside : along));
      }
    }
  }
  for (const { kind, x, z, x0, x1, z0, z1, turn, houses } of blocks) {
    const [wide, deep] = [x1 - x0, z1 - z0];
    parts.at(x, z, 99);        // the ground never sinks
    parts.box(PAINT.kerb, wide, HEIGHT.kerb, deep).sheet(PAINT.lawn, wide - 1.1, deep - 1.1, 0, G, 0);
    if (kind === 'homes') houses.forEach((house) => drawHouse(parts, house));
    else if (kind === 'park') {
      parts.sheet(PAINT.path, wide - 1.1, 1, 0, G + 0.02, 0).sheet(PAINT.path, 1, deep - 1.1, 0, G + 0.021, 0);
      for (const [east, south] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        for (const [out, along] of random.shuffle([[1.5, 1.6], [3.4, 1.5], [1.7, 3.5], [3.4, 3.4]]).slice(0, 2)) {
          parts.tree(x + east * out, z + south * along, random.range(0.85, 1.15), random);
        }
      }
    } else {
      parts.at(x, z, 5.5, turn);
      LOOKS[kind](parts);
    }
  }
  drawBusStop(parts, busStop);
  for (const path of paths) {
    const { x, z, isAcross, long } = strip(path);
    parts.at(x, z, 99);
    parts.box(PAINT.kerb, isAcross ? long : ROAD, HEIGHT.kerb, isAcross ? ROAD : long);
    lay(PAINT.lawn, { isAcross }, long - 1, ROAD, 0, G - 0.01, 0);
    lay(PAINT.path, { isAcross }, long, 0.9, 0, G + 0.02, 0);
    for (let along = -long / 2 + 1.4; along < long / 2 - 1; along += 2.6) {
      const aside = random.pick([-1.1, 1.1]);
      parts.tree(x + (isAcross ? along : aside), z + (isAcross ? aside : along), 0.75, random);
    }
  }
  for (const quarter of [0, 1, 2, 3]) { // some woods around the town
    for (let i = 0; i < 6; i++) {
      const [out, along] = [half * random.range(1.09, 1.24), half * (i - 2.5) * 0.17 + random.range(-1, 1)];
      const [x, z] = quarter % 2 ? [out, along] : [along, out];
      parts.tree(quarter > 1 ? -x : x, quarter > 1 ? -z : z, random.range(1, 1.5), random);
    }
  }
  const mesh = new THREE.Mesh(parts.build(), townMaterial);
  mesh.frustumCulled = false;   // the table decides what shows, and three.js can't know that
  return mesh;
}

// The culprit ends up in this, whether they like it or not.
function drawCage() {
  const parts = new Parts().at(0, 0, 0.5);
  const steel = 0x2b3142;
  for (let i = -3; i <= 3; i++) {
    for (const side of [-1.9, 1.9]) parts.box(steel, 0.16, 4.8, 0.16, i * 0.63, 0, side).box(steel, 0.16, 4.8, 0.16, side, 0, i * 0.63);
    parts.box(steel, 0.12, 0.12, 3.9, i * 0.63, 4.75, 0);
  }
  for (const y of [0.1, 4.7]) for (const side of [-1.9, 1.9]) parts.box(PAINT.gold, 4, 0.24, 0.24, 0, y, side).box(PAINT.gold, 0.24, 0.24, 4, side, y, 0);
  return parts.build();
}
