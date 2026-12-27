'use strict';
/* global THREE, PAINT, HEIGHT, Parts, movingMaterial, whereIs, CROWDS */
// Draws cars, people and props. Every kind of part is one draw call, however many there are.

const CLOTHES = {
  bright: { red: 0xe0322a, blue: 0x2b6bea, green: 0x0d9a45, yellow: 0xffd21f, purple: 0x9340d6, white: 0xffffff, none: 0x8d929c },
  dull: [0x8d929c, 0xa59a88, 0x75808c, 0x9c8f80, 0x6f7a72],
};
const LOOKS_OF = {
  skin: [0xf2c7a0, 0xd9a072, 0xa8703f, 0x6d452a], hair: [0x2b211c, 0x5a3a22, 0xb98a3e, 0x9b9b9b, 0x8e3f20],
  trousers: [0x39425a, 0x4d4a46, 0x5f5344], car: [0xdfe2e6, 0x8e98a5, 0x4a5568, 0x6a7f78, 0xa39a8c, 0x59616e],
};
const SUSPECT_SIZE = 1.4;    // larger than the others, so that you can see from afar what they are up to

// ---- the shapes. People are about 2.2 tall and look to the south (z); limbs hang from where they are attached.
const make = (build) => { const parts = new Parts(); build(parts); return parts.build(); };
const WHITE = 0xffffff;
const PINK = 0xff3f9f;
const YELLOW = 0xffd21f;
const MUD = 0x5f3a1a;
const WET = 0x2f8fd8;
const SHAPES = {
  body: () => make((p) => p.tube(WHITE, 0.32, 0.25, 0.75, 0, 0.75, 0, 8)),
  skirt: () => make((p) => p.tube(WHITE, 0.46, 0.3, 0.5, 0, 0.42, 0, 8)),
  head: () => make((p) => p.ball(WHITE, 0.33, 0, 1.8, 0)),
  short: () => make((p) => p.add(new THREE.SphereGeometry(0.37, 8, 4, 0, Math.PI * 2, 0, 1.5), WHITE, 0, 1.84, -0.05)),
  long: () => make((p) => p.add(new THREE.SphereGeometry(0.38, 8, 4, 0, Math.PI * 2, 0, 1.5), WHITE, 0, 1.84, -0.05).box(WHITE, 0.6, 0.75, 0.2, 0, 1.2, -0.28)),
  leg: () => make((p) => p.box(WHITE, 0.22, 0.8, 0.26, 0, -0.8, 0)),
  arm: () => make((p) => p.box(WHITE, 0.17, 0.66, 0.2, 0, -0.66, 0)),
  carBody: () => make((p) => p.box(WHITE, 1.15, 0.5, 2.3, 0, 0.22, 0).box(WHITE, 0.95, 0.08, 1.05, 0, 1.14, -0.1)),
  carTrim: () => make((p) => {
    p.box(PAINT.dark, 0.98, 0.44, 1.2, 0, 0.71, -0.1);
    for (const x of [-0.5, 0.5]) for (const z of [-0.7, 0.7]) p.box(0x20242e, 0.22, 0.44, 0.46, x, 0, z);
    for (const x of [-0.38, 0.38]) p.box(0xfff3c4, 0.24, 0.16, 0.06, x, 0.45, 1.15).box(0xb8382e, 0.24, 0.16, 0.06, x, 0.45, -1.15);
  }),
  // What gives people away. Shoes hang from the hip like legs, and the glove from the shoulder like an arm.
  shoe: () => make((p) => p.box(WHITE, 0.26, 0.2, 0.42, 0, -0.8, 0.07)),
  muddy: () => make((p) => p.box(MUD, 0.34, 0.46, 0.4, 0, -0.8, 0.02).box(MUD, 0.38, 0.24, 0.62, 0, -0.8, 0.1).ball(MUD, 0.13, 0.12, -0.25, 0.1, 0).ball(MUD, 0.1, -0.1, -0.12, 0.12, 0)),
  bareFoot: () => make((p) => {
    p.box(WHITE, 0.24, 0.14, 0.4, 0, -0.8, 0.08);
    for (let i = 0; i < 3; i++) p.ball(WHITE, 0.075, (i - 1) * 0.12, -0.72, 0.32, 0);
  }),
  glove: () => make((p) => {
    p.box(YELLOW, 0.36, 0.3, 0.36, 0, -0.86, 0).box(YELLOW, 0.42, 0.12, 0.42, 0, -0.56, 0).box(YELLOW, 0.12, 0.2, 0.14, 0.2, -0.82, 0.14);
    for (let i = 0; i < 3; i++) p.box(YELLOW, 0.1, 0.24, 0.12, (i - 1) * 0.125, -1.06, 0);
  }),
  splats: () => make((p) => {
    for (const [x, y, z, size] of [[0.1, 1.28, 0.24, 0.16], [-0.14, 0.98, 0.27, 0.15], [0.17, 0.86, 0.24, 0.1], [0.08, 1.24, -0.27, 0.15], [-0.13, 0.95, -0.28, 0.16],
      [0.28, 1.1, 0, 0.13], [-0.28, 1.2, 0.04, 0.13], [0.1, 2.12, 0.08, 0.17], [-0.2, 2.05, -0.12, 0.14], [0.19, 1.74, 0.25, 0.09]]) p.ball(PINK, size, x, y, z);
  }),
  bundle: () => make((p) => {      // something with a pointed hat under a sheet
    p.tube(0xf4efe0, 0.5, 0.34, 0.6, 0, 0, 0, 8).tube(0xf4efe0, 0.36, 0.05, 0.8, 0, 0.6, 0, 8).tube(0xe0322a, 0.4, 0.4, 0.1, 0, 0.55, 0, 8);
  }),
  box: () => make((p) => p.box(0xc99a62, 0.8, 0.6, 0.6).box(0xf0dcb0, 0.16, 0.62, 0.62)),
  puddle: () => make((p) => p.add(new THREE.CylinderGeometry(0.75, 0.75, 0.04, 12).scale(1, 1, 0.8), WET, 0, 0.03, 0).add(new THREE.CylinderGeometry(0.35, 0.35, 0.04, 10), WET, 0.6, 0.03, 0.3)),
  mudPrints: () => make((p) => p.box(MUD, 0.4, 0.05, 0.48, 0, 0, 0.16).box(MUD, 0.34, 0.05, 0.24, 0, 0, -0.28)),
  barePrints: () => make((p) => {
    p.box(WET, 0.34, 0.05, 0.3, 0, 0, 0.12).box(WET, 0.2, 0.05, 0.24, 0.03, 0, -0.1).box(WET, 0.27, 0.05, 0.2, 0, 0, -0.3);
    for (let i = 0; i < 4; i++) p.box(WET, 0.07, 0.05, 0.11, (i - 1.5) * 0.1, 0, 0.35 - Math.abs(i - 1) * 0.02);
  }),
  pinkPrints: () => make((p) => {
    p.add(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 9), PINK, 0, 0.025, 0).add(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 7), PINK, 0.27, 0.025, 0.3).add(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 7), PINK, -0.24, 0.025, -0.28);
  }),
  // Props, as large as a suspect of normal size needs them
  alarm: () => make((p) => p.ball(0xff2f2f, 0.2, 0, 0.2, 0).tube(0xff2f2f, 0.13, 0.27, 0.95, 0, 0.5, 0, 8)),
  plot: () => make((p) => {        // a row of gnomes with a gap
    p.box(MUD, 2.7, 0.06, 1).add(new THREE.TorusGeometry(0.34, 0.05, 5, 14).rotateX(Math.PI / 2), 0xf4efe0, 0, 0.1, 0);
    for (const x of [-0.95, 0.95]) p.tube(0x2b6bea, 0.27, 0.18, 0.45, x, 0.05, 0, 8).ball(0xf2c7a0, 0.18, x, 0.6, 0).tube(0xe0322a, 0.23, 0.02, 0.6, x, 0.68, 0, 8);
  }),
  suds: () => make((p) => {
    for (let i = 0; i < 16; i++) p.ball(i % 4 ? 0xffffff : 0xf7c9e4, 0.42 + (i % 3) * 0.14, Math.cos(i * 2.4) * (1.2 + (i % 5) * 0.32), 0.95, Math.sin(i * 2.4) * (1.2 + (i % 5) * 0.32));
  }),
  oldShoes: () => make((p) => { for (const x of [-0.2, 0.2]) p.box(0xb8382e, 0.28, 0.22, 0.6, x, 0, 0).box(0xb8382e, 0.28, 0.2, 0.28, x, 0.2, -0.16); }),
  patch: () => make((p) => {
    p.box(MUD, 2, 0.08, 1.2).ball(MUD, 0.38, 0.85, 0.12, 0.3);
    for (const x of [-0.7, -0.25, 0.2]) p.ball(0x2f9a45, 0.17, x, 0.24, 0.3, 0).ball(0xe58a3c, 0.1, x, 0.1, 0.3, 0);
  }),
  spade: () => make((p) => p.box(0x8a6244, 0.09, 1.2, 0.09, 0, -0.5, 0).box(0x9aa7b3, 0.34, 0.45, 0.07, 0, -0.95, 0).box(0x8a6244, 0.3, 0.09, 0.09, 0, 0.7, 0)),
  sprinkler: () => make((p) => p.tube(0x3b4150, 0.3, 0.22, 0.14, 0, 0, 0, 8).tube(0x0d9a45, 0.09, 0.09, 0.4, 0, 0.1, 0, 6).box(0x0d9a45, 0.7, 0.1, 0.1, 0, 0.5, 0)),
  easel: () => make((p) => {
    for (const x of [-0.5, 0.5]) p.box(0x8a6244, 0.09, 1.9, 0.09, x, 0, 0);
    p.box(0x8a6244, 0.09, 1.8, 0.09, 0, 0, 0.35, [-0.2, 0, 0]).box(0xffffff, 1.4, 1.05, 0.08, 0, 0.85, -0.08);
    for (const z of [-0.14, -0.02]) p.ball(PINK, 0.2, 0.3, 1.5, z, 0).box(PINK, 0.8, 0.14, 0.05, -0.1, 1.05, z).box(PINK, 0.14, 0.5, 0.05, -0.35, 1.15, z);
  }),
  lounger: () => make((p) => {
    p.box(0x4aa59b, 0.9, 0.12, 1.7, 0, 0.55, 0.4).box(0x4aa59b, 0.9, 1.1, 0.12, 0, 0.6, -0.5, [-0.4, 0, 0]);
    for (const x of [-0.38, 0.38]) for (const z of [-0.3, 1.1]) p.box(0xf4efe0, 0.1, 0.55, 0.1, x, 0, z);
    p.tube(0xf4efe0, 0.05, 0.05, 2.9, 0.9, 0, -0.4, 6).tube(0xe58a3c, 1, 0.05, 0.5, 0.9, 2.7, -0.4, 8);
  }),
  pigeon: () => make((p) => p.ball(0x7f8894, 0.2, 0, 0.2, 0, 0).ball(0x566070, 0.12, 0, 0.42, 0.16, 0).box(0xe58a3c, 0.06, 0.05, 0.12, 0, 0.38, 0.3).box(0x566070, 0.16, 0.05, 0.26, 0, 0.2, -0.24)),
  crumb: () => make((p) => p.box(0xf6dfa0, 0.13, 0.13, 0.13)),
  mower: () => make((p) => {
    p.box(0xe58a3c, 0.8, 0.3, 0.9, 0, 0.15, 0).tube(0x3b4150, 0.2, 0.2, 0.25, 0, 0.45, 0.1, 8);
    for (const x of [-0.45, 0.45]) for (const z of [-0.3, 0.3]) p.box(0x20242e, 0.12, 0.34, 0.34, x, 0, z);
    for (const x of [-0.3, 0.3]) p.box(0x3b4150, 0.07, 1.25, 0.07, x, 0.25, -0.75, [-0.65, 0, 0]);
    p.box(0x3b4150, 0.7, 0.08, 0.08, 0, 1.3, -1.1);
  }),
  fence: () => make((p) => {
    for (let i = 0; i < 7; i++) p.box(i < 4 ? PINK : 0xf6f1e4, 0.3, 1.15, 0.1, (i - 3) * 0.38, 0, 0).add(new THREE.ConeGeometry(0.21, 0.22, 4).rotateY(Math.PI / 4).scale(1, 1, 0.35), i < 4 ? PINK : 0xf6f1e4, (i - 3) * 0.38, 1.26, 0);
    for (const y of [0.3, 0.8]) p.box(0xd8cfb8, 2.6, 0.12, 0.08, 0, y, -0.08);
    p.tube(PINK, 0.2, 0.22, 0.3, 1.0, 0, -0.5, 8).add(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 10), PINK, 0.6, 0.03, -0.7);
    p.box(YELLOW, 0.34, 0.1, 0.34, -0.8, 0, -0.75); // the glove that they lost
    for (let i = 0; i < 4; i++) p.box(YELLOW, 0.06, 0.08, 0.2, -0.93 + i * 0.09, 0, -0.5);
  }),
  brush: () => make((p) => p.box(0x8a6244, 0.07, 0.4, 0.07, 0, -0.4, 0).box(0xff4fa3, 0.26, 0.24, 0.12, 0, -0.62, 0)),
  bins: () => make((p) => {
    for (const x of [-0.42, 0.42]) p.tube(0x59616e, 0.32, 0.36, 0.85, x, 0, 0, 10).tube(0x3b4150, 0.4, 0.34, 0.12, x, 0.85, 0, 10);
    p.ball(0x23262e, 0.34, 1.15, 0.28, 0.1).ball(0x23262e, 0.3, -1.1, 0.25, 0.15).box(0xe0b070, 0.4, 0.4, 0.4, -1.1, 0.5, 0.1);
  }),
  bag: () => make((p) => p.ball(0x23262e, 0.36, 0, 0, 0).tube(0x23262e, 0.08, 0.14, 0.2, 0, 0.3, 0, 6)),
  tuba: () => make((p) => {
    p.add(new THREE.TorusGeometry(0.38, 0.13, 6, 14), 0xe8b22e, 0, 1.1, 0.48).tube(0xe8b22e, 0.12, 0.2, 0.9, 0.3, 1.2, 0.48, 10).tube(0xe8b22e, 0.2, 0.68, 0.5, 0.3, 2.1, 0.48, 12);
    p.disc(0x7a4f10, 0.6, 0.3, 2.55, 0.48, 12);
  }),
  note: () => make((p) => p.ball(WHITE, 0.17, 0, 0, 0).box(WHITE, 0.07, 0.6, 0.07, 0.14, 0, 0).box(WHITE, 0.3, 0.12, 0.07, 0.28, 0.5, 0)),
  drop: () => make((p) => p.ball(PAINT.foam, 0.14, 0, 0, 0, 0)),
  duck: () => make((p) => p.ball(0xffd21f, 0.3, 0, 0.16, 0).ball(0xffd21f, 0.2, 0, 0.5, 0.16).box(0xe58a3c, 0.16, 0.08, 0.18, 0, 0.45, 0.38)),
  goose: () => make((p) => {
    p.add(new THREE.IcosahedronGeometry(0.36, 1).scale(0.85, 0.85, 1.35), 0xffffff, 0, 0.6, 0).box(0xffffff, 0.16, 0.8, 0.16, 0, 0.75, 0.38).ball(0xffffff, 0.17, 0, 1.55, 0.42);
    p.box(0xe58a3c, 0.12, 0.1, 0.26, 0, 1.48, 0.64);
    for (const x of [-0.13, 0.13]) p.box(0xe58a3c, 0.08, 0.36, 0.1, x, 0, 0);
  }),
};

// ---- one instanced mesh for each shape. Put things in every frame; what isn't put in doesn't show.
class Cast {
  constructor() {
    this.group = new THREE.Group();
    this.meshes = {};
    const most = Object.values(CROWDS).reduce((sum, { cars, walkers, suspects }) => Math.max(sum, cars, walkers + suspects), 0);
    for (const [name, shape] of Object.entries(SHAPES)) {
      const room = ['leg', 'arm', 'shoe', 'muddy', 'bareFoot'].includes(name) ? most * 2 : ['pigeon', 'crumb', 'note', 'drop'].includes(name) || name.endsWith('Prints') ? 90 : most;
      const mesh = new THREE.InstancedMesh(shape(), movingMaterial, room);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(WHITE)); // makes room for the colours
      mesh.frustumCulled = false;
      this.meshes[name] = mesh;
      this.group.add(mesh);
    }
    this.colour = new THREE.Color();
    this.local = new THREE.Matrix4();
    this.turned = new THREE.Euler();
  }

  begin() { for (const mesh of Object.values(this.meshes)) mesh.count = 0; }

  // `frame` is where the whole figure stands; the rest places this part within it.
  put(name, frame, colour = WHITE, x = 0, y = 0, z = 0, leanX = 0, turn = 0, leanZ = 0, size = 1) {
    const mesh = this.meshes[name];
    if (mesh.count === mesh.instanceMatrix.count) return;
    this.local.makeRotationFromEuler(this.turned.set(leanX, turn, leanZ, 'YXZ'));
    if (size !== 1) this.local.scale(SCALE.setScalar(size));
    this.local.setPosition(x, y, z).premultiply(frame);
    mesh.setMatrixAt(mesh.count, this.local);
    mesh.setColorAt(mesh.count++, this.colour.set(colour));
  }

  end() {
    for (const mesh of Object.values(this.meshes)) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }

  // Hides every other shape until the next frame.
  only(names) { for (const [name, mesh] of Object.entries(this.meshes)) mesh.visible = mesh.visible && names.includes(name); }

  // stride: how far the legs swing. arms: how far each is raised, left and right; 0 hangs down and 3 points up.
  person(frame, { shirt, isWoman, look, stride = 0, arms = [0, 0], isSitting = false, marks = null, time = 0 }) {
    const has = (mark) => marks !== null && marks.includes(mark);
    const isCarrying = has('bundle') || has('box');
    const pick = (list, by) => list[Math.floor(look / by) % list.length];
    const skin = pick(LOOKS_OF.skin, 1);
    this.put('body', frame, shirt);
    this.put('head', frame, skin);
    this.put(isWoman ? 'long' : 'short', frame, pick(LOOKS_OF.hair, 7));
    if (isWoman && !isSitting) this.put('skirt', frame, shirt);
    [-1, 1].forEach((side, i) => {
      const colour = isWoman || isSitting || has('barefoot') ? skin : pick(LOOKS_OF.trousers, 37);
      this.put('leg', frame, colour, side * 0.15, 0.8, 0, isSitting ? -1.4 : stride * side);
      const hold = isCarrying ? 1.25 : arms[i];
      this.put('arm', frame, shirt, side * 0.38, 1.45, 0, -hold, 0, side * 0.12);
      if (!marks) return;    // only suspects are drawn with that much care
      const foot = has('barefoot') ? 'bareFoot' : has('mud') ? 'muddy' : 'shoe';
      this.put(foot, frame, foot === 'shoe' ? 0x20242e : foot === 'bareFoot' ? skin : WHITE, side * 0.15, 0.8, 0, isSitting ? -1.4 : stride * side);
      if (has('glove') && side < 0) this.put('glove', frame, WHITE, side * 0.38, 1.45, 0, -hold, 0, side * 0.12);
    });
    if (has('bundle')) this.put('bundle', frame, WHITE, 0, 0.85, 0.72);
    if (has('box')) this.put('box', frame, WHITE, 0, 0.95, 0.72);
    if (has('pink')) this.put('splats', frame);
    if (!has('wet')) return;
    this.put('puddle', frame);
    for (let i = 0; i < 7; i++) {
      const fall = (time * 0.9 + i * 0.37) % 1;
      this.put('drop', frame, WET, Math.sin(i * 2.3) * 0.52, 1.75 - i * 0.1 - fall * fall * 1.1, Math.cos(i * 2.3) * 0.52, 0, 0, 0, 1.1);
    }
  }
}
const SCALE = new THREE.Vector3();

// ---- what each suspect looks like in action. `t` is their time; `hop` puts a prop beside them, which doesn't turn with them.
const wave = (t, speed) => Math.sin(t * speed);
const scream = (cast, person, at, t) => { // waves for help, below a red exclamation mark
  person({ arms: [2.6 + wave(t, 9) * 0.4, 2.6 - wave(t, 9) * 0.4], stride: wave(t, 9) * 0.15 });
  cast.put('alarm', at.frame, WHITE, 0, 2.9 + Math.abs(wave(t, 4)) * 0.4, 0, 0, 0, 0, 1.3);
};
const POSES = {
  // Those who call, beside the scene of the crime
  robbed(cast, person, spot, at, t) {
    scream(cast, person, at, t);
    cast.put('plot', spot.frame, WHITE, 0, 0, 0.95);
  },
  bathed(cast, person, spot, at, t) {
    scream(cast, person, at, t);
    cast.put('oldShoes', spot.frame, WHITE, 0.8, 0, 0.4, 0, 0.5);
    cast.put('suds', spot.middle, WHITE, 0, wave(t, 1.5) * 0.05);
    cast.put('duck', spot.middle, WHITE, Math.sin(t * 0.4) * 1.7, 0.95 + wave(t, 3) * 0.05, Math.cos(t * 0.4) * 1.7, 0, t * 0.4 + 1.6, 0, 1.6);
  },
  painted(cast, person, spot, at, t) {
    scream(cast, person, at, t);
    cast.put('fence', spot.frame, WHITE, 0, 0, 1.05);
  },
  // Suspicious or not
  stroll(cast, person, spot, at, t) {
    const swing = at.isWalking ? wave(t, 6) * 0.5 : 0;
    person({ stride: swing, arms: [swing, -swing] });
  },
  digging(cast, person, spot, at, t) {
    const dig = wave(t, 3.2) * 0.3;
    person({ arms: [1 + dig, 1.2 + dig] });
    cast.put('patch', spot.frame, WHITE, 0, 0, 1);
    cast.put('spade', at.frame, WHITE, 0, 1.05 + dig * 0.5, 0.72, -0.15);
  },
  sprinkler(cast, person, spot, at, t) {
    person({ arms: [2.4 + wave(t, 4) * 0.3, 2.4 - wave(t, 4) * 0.3], stride: wave(t, 4) * 0.2 });
    cast.put('sprinkler', spot.frame, WHITE, 0, 0, 1.3, 0, t * 3);
    for (let i = 0; i < 12; i++) {
      const [fly, angle] = [(t * 0.9 + i / 12) % 1, i * 2.1 + t];
      cast.put('drop', spot.frame, WET, Math.sin(angle) * fly * 1.6, 0.6 + fly * (1 - fly) * 5 - fly * 0.5, 1.3 + Math.cos(angle) * fly * 1.6);
    }
  },
  easel(cast, person, spot, at, t) {
    const stroke = 1.4 + wave(t, 3) * 0.3;
    person({ arms: [0.2, stroke] });
    cast.put('easel', spot.frame, WHITE, 0, 0, 1.35);
    cast.put('brush', at.frame, WHITE, 0.4, 1.45 - Math.cos(stroke) * 0.62, Math.sin(stroke) * 0.62, -stroke);
  },
  sunbathing(cast, person, spot) {
    person({ arms: [2.6, 0.3], isSitting: true });
    cast.put('lounger', spot.frame);
  },
  pigeons(cast, person, spot, at, t) { // hurls crumbs at a crowd of pigeons
    const swing = (t * 1.1) % 1;
    person({ arms: [0.4, swing < 0.5 ? 3 - swing * 4 : 1 + (swing - 0.5) * 4] });
    for (let i = 0; i < 3; i++) {
      if (swing > 0.3) cast.put('crumb', at.frame, WHITE, 0.3 + (i - 1) * 0.25, 2.2 - (swing - 0.3) * 2.9, 0.4 + (swing - 0.3) * 1.6);
    }
    for (let i = 0; i < 6; i++) {
      const angle = i * 1.05 + spot.phase;
      const out = 0.95 + (i % 2) * 0.3;
      const hop = Math.abs(wave(t + i * 0.7, 6)) * (wave(t + i * 2, 1.3) > 0 ? 0.35 : 0.05);
      cast.put('pigeon', spot.frame, WHITE, Math.sin(angle) * out, hop, Math.cos(angle) * out, 0, angle + Math.PI + wave(t + i, 1.7) * 0.6);
    }
  },
  mowing(cast, person, spot, at, t) {  // pushes a rattling mower
    person({ stride: at.isWalking ? wave(t, 7) * 0.5 : 0, arms: [1.1, 1.1] });
    cast.put('mower', at.frame, WHITE, 0, Math.abs(wave(t, 23)) * 0.05, 1.45);
    for (let i = 0; i < 3; i++) {
      const fly = (t * 1.6 + i / 3) % 1;
      cast.put('note', at.frame, 0x3f8a3a, 0.5 + fly * 0.7, 0.3 + fly * (1 - fly) * 2.4, 1.4 + (i - 1) * 0.2, i, t * 5, 0, 0.35);
    }
  },
  trash(cast, person, spot, at, t) {   // heaves a bag over the bins, again and again
    const lift = 1.3 + wave(t, 2.4) * 0.8;
    person({ stride: at.isWalking ? wave(t, 6) * 0.2 : 0, arms: [lift, lift] });
    cast.put('bins', spot.frame, WHITE, 0, 0, 1.15);
    cast.put('bag', at.frame, WHITE, 0, 1.45 - Math.cos(lift) * 0.8, Math.sin(lift) * 0.8);
  },
  tuba(cast, person, spot, at, t) {    // sways, with notes rising from the bell
    person({ arms: [1.2, 1.4], stride: wave(t, 3) * 0.12 });
    cast.put('tuba', at.frame, WHITE, 0, Math.abs(wave(t, 3)) * 0.08);
    for (let i = 0; i < 3; i++) {
      const rise = (t * 0.45 + i / 3) % 1;
      cast.put('note', at.frame, 0x20242e, 0.3 + wave(t + i * 2, 2) * 0.35, 2.7 + rise * 1.6, 0.48, 0, 0, wave(t + i, 3) * 0.3, Math.sin(rise * Math.PI) * 1.3 + 0.01);
    }
  },
  goose(cast, person, spot, at, t) {   // marches ahead, with an unleashed goose behind
    person({ stride: wave(t, 6) * 0.5, arms: [wave(t, 6) * 0.4, -wave(t, 6) * 0.4] });
    cast.put('goose', at.behind, WHITE, 0, 0, 0, 0, wave(t, 9) * 0.1, wave(t, 9) * 0.15, 1.15);
  },
};

const FRAME = { stand: new THREE.Matrix4(), spot: new THREE.Matrix4(), behind: new THREE.Matrix4(), middle: new THREE.Matrix4() };
function standAt(frame, x, y, z, heading, size) {
  return frame.makeRotationY(heading).scale(SCALE.setScalar(size)).setPosition(x, y, z);
}

// shows: how large something at (x, z) that reaches so far is drawn. It shrinks away near the edge of the table.
function drawLife(cast, { time, suspects, traffic, walkers, trail }, town, shows, dt) {
  cast.begin();
  if (trail) {
    trail.steps.slice(0, trail.shown).forEach(({ x, z, heading, isRoad }, i) => {
      const size = shows(x, z, 0.5) * Math.min(1.25, 0.4 + (trail.shown - i) * 0.16); // the last ones fade away
      if (size) cast.put(`${trail.kind}Prints`, standAt(FRAME.stand, x, isRoad ? HEIGHT.line + 0.02 : HEIGHT.ground + 0.04, z, heading, size));
    });
  }
  for (const car of traffic.cars) {
    const size = shows(car.x, car.z, 1.3);
    if (!size) continue;
    standAt(FRAME.stand, car.x, HEIGHT.line, car.z, car.heading, size);
    cast.put('carBody', FRAME.stand, LOOKS_OF.car[car.id % LOOKS_OF.car.length]);
    cast.put('carTrim', FRAME.stand);
  }
  for (const walker of walkers) {
    // Keep to the right, and round off turns and kerbs. Only the picture does this; the rules don't need it.
    const ground = walker.isOnRoad ? HEIGHT.line : HEIGHT.ground + 0.03;
    const [x, z] = [walker.x - Math.cos(walker.heading) * 0.13, walker.z + Math.sin(walker.heading) * 0.13];
    const shown = walker.shown || (walker.shown = { x, z, ground, heading: walker.heading });
    const soft = 1 - Math.exp(-dt * 9);
    shown.x += (x - shown.x) * soft;
    shown.z += (z - shown.z) * soft;
    shown.ground += (ground - shown.ground) * soft;
    shown.heading += Math.atan2(Math.sin(walker.heading - shown.heading), Math.cos(walker.heading - shown.heading)) * soft;
    const size = shows(shown.x, shown.z, 1);
    if (!size) continue;
    standAt(FRAME.stand, shown.x, shown.ground, shown.z, shown.heading, size);
    const swing = walker.isWaiting ? 0 : Math.sin(walker.steps * 5.5) * 0.5;
    cast.person(FRAME.stand, { shirt: CLOTHES.dull[walker.look % 5], isWoman: walker.look % 2 === 0, look: walker.look, stride: swing, arms: [swing, -swing] });
  }
  for (const suspect of suspects) {
    const isFountain = suspect.place === 'fountain';
    const block = town.blocks[suspect.block];
    const size = (isFountain ? shows(block.x, block.z, 5.5) : shows(suspect.x, suspect.z, 2.2)) * SUSPECT_SIZE;
    if (!size) continue;
    const now = whereIs(suspect, time);
    const ground = HEIGHT.ground + 0.04;
    // The scene shrinks around its middle.
    const share = size / SUSPECT_SIZE;
    const place = (frame, { x, z, heading }) => standAt(frame, suspect.x + (x - suspect.x) * share, ground, suspect.z + (z - suspect.z) * share, heading, size);
    place(FRAME.stand, now);
    place(FRAME.spot, { x: suspect.x, z: suspect.z, heading: suspect.angle });
    place(FRAME.behind, whereIs(suspect, time - 2.4 * suspect.room));
    if (isFountain) standAt(FRAME.middle, block.x, HEIGHT.ground, block.z, 0, share);
    const who = { marks: suspect.marks, time: time + suspect.phase, shirt: CLOTHES.bright[suspect.shirt], isWoman: suspect.person === 'woman', look: suspect.look };
    POSES[suspect.act](cast, (pose) => cast.person(FRAME.stand, { ...who, ...pose }), { frame: FRAME.spot, middle: FRAME.middle, phase: suspect.phase },
      { frame: FRAME.stand, behind: FRAME.behind, isWalking: now.isWalking }, time + suspect.phase);
  }
  cast.end();
}
