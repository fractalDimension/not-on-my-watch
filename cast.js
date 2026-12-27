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
  // Props, as large as a suspect of normal size needs them
  gnome: () => make((p) => {
    p.tube(0x2b6bea, 0.3, 0.2, 0.5, 0, 0, 0, 8).ball(0xf2c7a0, 0.2, 0, 0.6, 0).tube(0xffffff, 0.05, 0.2, 0.35, 0, 0.25, 0.14, 6);
    p.tube(0xe0322a, 0.26, 0.02, 0.65, 0, 0.68, 0, 8);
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
    for (let i = 0; i < 7; i++) p.box(i < 4 ? 0xff4fa3 : 0xf6f1e4, 0.3, 1.15, 0.1, (i - 3) * 0.38, 0, 0).add(new THREE.ConeGeometry(0.21, 0.22, 4).rotateY(Math.PI / 4).scale(1, 1, 0.35), i < 4 ? 0xff4fa3 : 0xf6f1e4, (i - 3) * 0.38, 1.26, 0);
    for (const y of [0.3, 0.8]) p.box(0xd8cfb8, 2.6, 0.12, 0.08, 0, y, -0.08);
    p.tube(0xff4fa3, 0.2, 0.22, 0.3, 1.0, 0, -0.5, 8);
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
      const room = ['leg', 'arm'].includes(name) ? most * 2 : ['pigeon', 'crumb', 'note', 'drop'].includes(name) ? 40 : most;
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
  person(frame, { shirt, isWoman, look, stride = 0, arms = [0, 0], isSitting = false }) {
    const pick = (list, by) => list[Math.floor(look / by) % list.length];
    const skin = pick(LOOKS_OF.skin, 1);
    this.put('body', frame, shirt);
    this.put('head', frame, skin);
    this.put(isWoman ? 'long' : 'short', frame, pick(LOOKS_OF.hair, 7));
    if (isWoman && !isSitting) this.put('skirt', frame, shirt);
    [-1, 1].forEach((side, i) => {
      const colour = isWoman || isSitting ? skin : pick(LOOKS_OF.trousers, 37);
      this.put('leg', frame, colour, side * 0.15, 0.8, 0, isSitting ? -1.4 : stride * side);
      this.put('arm', frame, shirt, side * 0.38, 1.45, 0, -arms[i], 0, side * 0.12);
    });
  }
}
const SCALE = new THREE.Vector3();

// ---- what each suspect looks like in action. `t` is their time; `hop` puts a prop beside them, which doesn't turn with them.
const wave = (t, speed) => Math.sin(t * speed);
const ACTS = {
  gnome(cast, person, spot, at, t) {   // tiptoes about with a gnome held high
    person({ stride: at.isWalking ? wave(t, 7) * 0.6 : 0, arms: [2.9, 2.9] });
    cast.put('gnome', at.frame, WHITE, 0, 2.15, 0, 0, 0, wave(t, 7) * 0.12, 1.15);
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
  fence(cast, person, spot, at, t) {   // paints a fence bright pink
    const stroke = 1.5 + wave(t, 4) * 0.55;
    person({ stride: at.isWalking ? wave(t, 6) * 0.2 : 0, arms: [0.2, stroke] });
    cast.put('fence', spot.frame, WHITE, 0, 0, 0.95);
    cast.put('brush', at.frame, WHITE, 0.4, 1.45 - Math.cos(stroke) * 0.62, Math.sin(stroke) * 0.62, -stroke);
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
  bathing(cast, person, spot, at, t) { // splashes in the fountain, with a rubber duck
    person({ arms: [1.6 + wave(t, 5) * 1.1, 1.6 - wave(t, 5) * 1.1], isSitting: true });
    cast.put('duck', spot.frame, WHITE, wave(t, 0.8) * 0.8, 0.55 + wave(t, 3) * 0.04, 0.5, 0, t * 0.8);
    for (let i = 0; i < 6; i++) {
      const fly = (t * 1.3 + i / 6) % 1;
      cast.put('drop', at.frame, WHITE, (i % 2 ? 1 : -1) * (0.5 + fly * 0.5), 0.7 + fly * (1 - fly) * 3.2, 0.4 + (i - 2.5) * 0.12);
    }
  },
  goose(cast, person, spot, at, t) {   // marches ahead, with an unleashed goose behind
    person({ stride: wave(t, 6) * 0.5, arms: [wave(t, 6) * 0.4, -wave(t, 6) * 0.4] });
    cast.put('goose', at.behind, WHITE, 0, 0, 0, 0, wave(t, 9) * 0.1, wave(t, 9) * 0.15, 1.15);
  },
};

const FRAME = { stand: new THREE.Matrix4(), spot: new THREE.Matrix4(), behind: new THREE.Matrix4() };
function standAt(frame, x, y, z, heading, size) {
  return frame.makeRotationY(heading).scale(SCALE.setScalar(size)).setPosition(x, y, z);
}

// shows: how large something at (x, z) that reaches so far is drawn. It shrinks away near the edge of the table.
function drawLife(cast, { time, suspects, traffic, walkers }, town, shows, dt) {
  cast.begin();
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
    const isBath = suspect.place === 'fountain';
    const block = town.blocks[suspect.block];
    const size = (isBath ? shows(block.x, block.z, 5.5) : shows(suspect.x, suspect.z, 2.2)) * SUSPECT_SIZE;
    if (!size) continue;
    const now = whereIs(suspect, time);
    const ground = HEIGHT.ground + (isBath ? 0.1 : 0.04);
    // The scene shrinks around its middle.
    const share = size / SUSPECT_SIZE;
    const place = (frame, { x, z, heading }) => standAt(frame, suspect.x + (x - suspect.x) * share, ground, suspect.z + (z - suspect.z) * share, heading, size);
    place(FRAME.stand, now);
    place(FRAME.spot, { x: suspect.x, z: suspect.z, heading: suspect.angle });
    place(FRAME.behind, whereIs(suspect, time - 2.4 * suspect.room));
    const who = { shirt: CLOTHES.bright[suspect.shirt], isWoman: suspect.person === 'woman', look: suspect.look };
    ACTS[suspect.crime](cast, (pose) => cast.person(FRAME.stand, { ...who, ...pose }), { frame: FRAME.spot, phase: suspect.phase },
      { frame: FRAME.stand, behind: FRAME.behind, isWalking: now.isWalking }, time + suspect.phase);
  }
  cast.end();
}
