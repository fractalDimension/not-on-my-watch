'use strict';
/* global THREE, COLOURS, LAYER, OWN, Shapes, clipToTable, movingMaterial, inset, RESCUE, isOpen, countFree, createPath, pointOnPath, whereIs */
// Accidents, ambulances and everything that points at them.

const glowMaterial = clipToTable(new THREE.MeshBasicMaterial({ vertexColors: true })); // for lamps and things painted on the road

// Many copies of one shape, placed anew for every picture: start, add as many as there are, end.
function createPool(group, most, draw, material = movingMaterial) {
  const shapes = new Shapes();
  draw(shapes);
  const mesh = shapes.buildCopies(material, most);
  const paint = new THREE.Color();
  mesh.setColorAt(0, paint);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);
  const [matrix, place, turn, size] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
  const angles = new THREE.Euler(0, 0, 0, 'YXZ');
  let count = 0;
  return {
    start() { count = 0; },
    // angle turns it about the vertical, tilt leans it back and roll leans it sideways.
    add(x, y, z, { angle = 0, tilt = 0, roll = 0, scale = 1, tall = scale, colour = 0xffffff } = {}) {
      if (count >= most) return;
      turn.setFromEuler(angles.set(roll, angle, tilt));
      mesh.setMatrixAt(count, matrix.compose(place.set(x, y, z), turn, size.set(scale, tall, scale)));
      mesh.setColorAt(count, paint.set(colour));
      count++;
    },
    end() {
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };
}

// ---- shapes
function drawAmbulance(shapes) {
  const body = { x0: -2.2, x1: 2.2, z0: -0.85, z1: 0.85 };
  const back = { x0: -2.2, x1: 1, z0: -0.85, z1: 0.85 };
  shapes.flat(inset(body, -0.2), 0.05, 0x33353d);
  for (const x of [-1.3, 1.3]) shapes.box({ x0: x - 0.45, x1: x + 0.45, z0: -0.92, z1: 0.92 }, 0.06, 0.85, COLOURS.tyre);
  shapes.box(body, 0.35, 1.4, COLOURS.white);
  shapes.box({ x0: 1, x1: 1.8, z0: -0.78, z1: 0.78 }, 1.4, 2.1, COLOURS.glass);
  shapes.box(back, 1.4, 2.7, COLOURS.white);
  for (const side of ['north', 'south']) shapes.onWall(back, side, 0, 3.2, 1.2, 1.7, COLOURS.ambulance);
  shapes.box({ x0: -1.5, x1: 0.3, z0: -0.25, z1: 0.25 }, 2.7, 2.8, COLOURS.ambulance);
  shapes.box({ x0: -0.85, x1: -0.35, z0: -0.7, z1: 0.7 }, 2.7, 2.801, COLOURS.ambulance);
}
const drawLamp = (shapes) => shapes.box({ x0: -0.25, x1: 0.25, z0: -0.3, z1: 0.3 }, 0, 0.4, OWN);
const drawLeg = (shapes) => {
  shapes.box({ x0: -0.13, x1: 0.13, z0: -0.13, z1: 0.13 }, 0, 0.95, OWN);
  shapes.box({ x0: -0.13, x1: 0.36, z0: -0.14, z1: 0.14 }, 0.95, 1.2, COLOURS.tyre);
};
function drawPeel(shapes) {
  for (let i = 0; i < 4; i++) {
    const [x, z] = [Math.cos(i * Math.PI / 2 + 0.4), Math.sin(i * Math.PI / 2 + 0.4)];
    shapes.face([[-z * 0.22, 0.3, x * 0.22], [x * 0.85 - z * 0.12, 0.03, z * 0.85 + x * 0.12], [x * 0.85 + z * 0.12, 0.03, z * 0.85 - x * 0.12], [z * 0.22, 0.3, -x * 0.22]], 0xffe14d);
  }
  shapes.box({ x0: -0.13, x1: 0.13, z0: -0.13, z1: 0.13 }, 0.2, 0.6, 0xe0b92e);
}
function drawPiano(shapes) {
  shapes.box({ x0: -0.8, x1: 0.8, z0: -1.4, z1: 1.4 }, 0, 0.9, 0x1d1b22);
  shapes.box({ x0: -0.8, x1: 0.1, z0: -1.4, z1: 1.4 }, 0.9, 1.9, 0x1d1b22, 0x35323d);
  shapes.flat({ x0: 0.2, x1: 0.75, z0: -1.25, z1: 1.25 }, 0.93, 0xf5f1e6);
  for (let i = 0; i < 7; i++) shapes.flat({ x0: 0.2, x1: 0.5, z0: -1.1 + i * 0.33, z1: -0.95 + i * 0.33 }, 0.96, 0x1d1b22);
}
function drawGhost(shapes) {
  shapes.stack([[0, 0.75], [0.5, 0.6], [1.5, 0.65], [2.1, 0.4], [2.3, 0]], 0xdfe9ff);
  for (const z of [-0.24, 0.24]) shapes.box({ x0: 0.4, x1: 0.7, z0: z - 0.1, z1: z + 0.1 }, 1.45, 1.75, 0x1d2333);
  shapes.box({ x0: 0.5, x1: 1.05, z0: -0.14, z1: 0.14 }, 1.08, 1.2, 0xff5d7a); // it sticks its tongue out
}
const drawPuff = (shapes) => shapes.stack([[-0.6, 0], [-0.3, 0.55], [0.3, 0.55], [0.6, 0]].map(([y, r]) => [y, Math.max(r, y < 0 ? 0.01 : 0)]), OWN);
const drawPlus = (shapes) => {
  shapes.box({ x0: -0.2, x1: 0.2, z0: -0.7, z1: 0.7 }, -0.2, 0.2, OWN);
  shapes.box({ x0: -0.2, x1: 0.2, z0: -0.2, z1: 0.2 }, -0.7, 0.7, OWN);
};
const drawDash = (shapes) => { // an arrowhead along the road
  shapes.face([[-0.7, 0, 0.7], [0.1, 0, 0.7], [0.8, 0, 0], [0, 0, 0]], OWN);
  shapes.face([[0, 0, 0], [0.8, 0, 0], [0.1, 0, -0.7], [-0.7, 0, -0.7]], OWN);
};
function drawRing(shapes) {
  for (let i = 0; i < 20; i++) {
    const [a, b] = [i, i + 1].map((k) => -k * Math.PI / 10);
    const at = (angle, r) => [Math.cos(angle) * r, 0, Math.sin(angle) * r];
    shapes.face([at(a, 2.7), at(a, 3.3), at(b, 3.3), at(b, 2.7)], OWN);
  }
}

// ---- in the town, in town units
// marks: what is selected and what is pointed at, and the way that would be taken.
function drawRescue(rescue, group, base) {
  const { town } = rescue;
  const pools = {
    ambulance: createPool(group, 12, drawAmbulance),
    lamp: createPool(group, 24, drawLamp, glowMaterial),
    leg: createPool(group, 40, drawLeg),
    peel: createPool(group, 12, drawPeel),
    piano: createPool(group, 12, drawPiano),
    ghost: createPool(group, 12, drawGhost),
    puff: createPool(group, 48, drawPuff),
    plus: createPool(group, 24, drawPlus, glowMaterial),
    dash: createPool(group, 420, drawDash, glowMaterial),
    ring: createPool(group, 16, drawRing, glowMaterial),
    light: createPool(group, 12, drawPuff, glowMaterial),
  };
  const rising = [];         // ghosts and good news on their way up
  const ways = new Map();    // the arrows of each route, until the route changes
  const wayOf = (key, path, stamp) => {
    let way = ways.get(key);
    if (!way || way.stamp !== stamp) {
      const points = [];
      for (let at = 1.2; at < path.length; at += 2.4) {
        const { x, z, dx, dz } = pointOnPath(town, path, at);
        points.push({ at, x, z, angle: Math.atan2(-dz, dx) });
      }
      way = { stamp, points };
      ways.set(key, way);
    }
    return way.points;
  };
  const legs = (x, y, z, angle, clock, seed, tilt = 0) => {
    for (const side of [-1, 1]) {
      const kick = Math.sin(clock * 9 + seed + side * 1.4) * 0.5;
      pools.leg.add(x + Math.sin(angle) * side * 0.2, y, z + Math.cos(angle) * side * 0.2, { angle, tilt: tilt + kick, colour: 0x3f4f74 });
    }
  };

  return {
    rise(kind, x, z) { rising.push({ kind, x, z, age: 0 }); },
    show(clock, dt, marks) {
      for (const pool of Object.values(pools)) pool.start();
      const dashSize = 1.6 - 0.18 * marks.zoom; // broader from far away, or you can't see them
      for (const ambulance of rescue.ambulances) {
        if (ambulance.state === 'base') continue;
        const { x, z, angle } = ambulance;
        const y = LAYER.paint + 0.02;
        const scale = ambulance.state === 'leaving' || ambulance.state === 'arriving' ? 0.3 + 0.7 * ambulance.door : 1;
        const isUrgent = ambulance.state !== 'returning' && ambulance.state !== 'arriving';
        pools.ambulance.add(x, y, z, { angle, scale, roll: isUrgent && ambulance.v > 2 ? Math.sin(clock * 11 + ambulance.id) * 0.05 : 0 });
        const flash = Math.sin(clock * 16 + ambulance.id) > 0;
        for (const side of [-1, 1]) {
          const lit = isUrgent && (side > 0) === flash;
          pools.lamp.add(x + (Math.cos(angle) * 0.75 + Math.sin(angle) * side * 0.45) * scale, y + 2.7 * scale, z + (-Math.sin(angle) * 0.75 + Math.cos(angle) * side * 0.45) * scale,
            { angle, scale, colour: side > 0 ? (lit ? 0xff2a3c : 0x5a1620) : (lit ? 0x3c7bff : 0x14285e) });
        }
        // Whoever is inside does not quite fit.
        if (ambulance.patient) legs(x - Math.cos(angle) * 2.1 * scale, y + 1.7 * scale, z + Math.sin(angle) * 2.1 * scale, angle, clock, ambulance.id, Math.PI / 2);
        if (ambulance.path && (ambulance.goal || ambulance.patient) && ambulance.state !== 'arriving') {
          const colour = ambulance.goal ? 0xffd23f : COLOURS.ambulance;
          for (const dash of wayOf(ambulance, ambulance.path, ambulance.redrawn)) {
            if (dash.at > ambulance.done + 2.5) pools.dash.add(dash.x, LAYER.paint + 0.05, dash.z, { angle: dash.angle, colour, scale: dashSize });
          }
        }
        if (marks.selected === ambulance || marks.hovered === ambulance) {
          pools.ring.add(x, LAYER.glow + 0.1, z, { scale: 1 + Math.sin(clock * 8) * 0.06, colour: marks.selected === ambulance ? 0xffd23f : 0xffffff });
        } else if (marks.hint > 0 && Math.sin(clock * 20) > 0) pools.ring.add(x, LAYER.glow + 0.1, z, { colour: 0xffd23f });
      }
      if (marks.way) {
        for (const dash of wayOf('preview', marks.way, marks.way)) {
          if ((dash.at / 2.4 - clock * 6 + 1e5) % 4 < 2.4) pools.dash.add(dash.x, LAYER.paint + 0.06, dash.z, { angle: dash.angle, colour: 0xffffff, scale: dashSize });
        }
      }
      for (const accident of rescue.accidents) {
        const { person, kind, state, car } = accident;
        if (state === 'riding') continue;
        if (!accident.move && !car && person.lie === 1) legs(person.x, LAYER.lot + 0.3, person.z, person.angle, clock, accident.id * 2);
        const [back, side] = [Math.cos(person.angle), -Math.sin(person.angle)];
        if (kind === 'banana') pools.peel.add(accident.x + back * 1.3, LAYER.lot + 0.02, accident.z + side * 1.3, { angle: accident.id });
        if (kind === 'piano') {
          const share = Math.min(1, accident.age / (accident.fall * 0.85));
          const bounce = share < 1 ? 18 * (1 - share * share) : Math.max(0, Math.sin((accident.age - accident.fall * 0.85) * 9)) * Math.max(0, 1.2 - accident.age);
          pools.piano.add(accident.x - back * 1.7, LAYER.lot + 0.35 + bounce, accident.z - side * 1.7, { angle: person.angle, tilt: share < 1 ? share * 0.4 : 0.08 });
        }
        if (car && accident.age > accident.fall * 0.25) {
          for (let i = 0; i < 5; i++) {
            const share = (clock * 0.45 + i / 5 + accident.id * 0.37) % 1;
            pools.puff.add(car.x + Math.cos(car.angle) * 1.4 + Math.sin(i * 7 + accident.id) * share * 0.9, 1.4 + share * 5.5, car.z - Math.sin(car.angle) * 1.4 + Math.cos(i * 5) * share * 0.9,
              { angle: i, scale: 1.5 * Math.sin(Math.PI * Math.min(1, share * 0.85 + 0.12)), colour: share < 0.3 ? 0x34363d : 0x6a6d75 });
          }
        }
      }
      for (const one of rising) {
        one.age += dt;
        if (one.kind === 'ghost') {
          pools.ghost.add(one.x + Math.sin(one.age * 4) * 0.6, 0.6 + one.age * 5, one.z, { angle: marks.facing + Math.sin(one.age * 7) * 0.35, scale: 1.5 * Math.min(1, one.age * 4, (3.5 - one.age) * 2) });
        } else {
          for (let i = 0; i < 3; i++) {
            pools.plus.add(one.x + Math.cos(i * 2.1) * 1.8, 6 + one.age * 4 + i, one.z + Math.sin(i * 2.1) * 1.8, { angle: one.age * 4 + i, scale: 1.2 * Math.max(0, 1 - one.age / 2), colour: 0x5dff9a });
          }
        }
      }
      while (rising.length && rising[0].age > 3.4) rising.shift();
      // How many ambulances are at home: one light each above the roof. They shake their heads when there is none.
      const free = countFree(rescue);
      const shake = marks.refuse > 0 ? Math.sin(marks.refuse * 40) * 0.9 : 0;
      rescue.ambulances.forEach((_, i) => {
        const along = (i - (rescue.ambulances.length - 1) / 2) * 1.9 + shake;
        pools.light.add(base.lot.x + Math.cos(marks.facing - Math.PI / 2) * along, 7.6, base.lot.z - Math.sin(marks.facing - Math.PI / 2) * along,
          { scale: 1.25, colour: marks.refuse > 0 ? 0xff2a3c : i < free ? 0x5dff9a : 0x2c3346 });
      });
      for (const pool of Object.values(pools)) pool.end();
    },
  };
}

// ---- above the town, in metres, always facing you
const MARKER = {
  vertexShader: 'varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform float left; uniform float blink; uniform float helped; uniform float lit;
    varying vec2 at;
    float box(vec2 p, vec2 size) { vec2 d = abs(p) - size; return max(d.x, d.y); }
    void main() {
      float r = length(at);
      float soft = fwidth(r) * 1.2;
      float turn = fract(atan(at.x, at.y) / 6.2831853 + 1.0);
      vec3 time = left > 0.5 ? mix(vec3(1.0, 0.62, 0.02), vec3(0.08, 0.75, 0.16), left * 2.0 - 1.0) : mix(vec3(0.95, 0.02, 0.03), vec3(1.0, 0.62, 0.02), left * 2.0);
      vec3 colour = mix(vec3(0.012, 0.016, 0.03), vec3(0.6, 0.02, 0.02), blink);
      float ring = smoothstep(0.62, 0.62 + soft, r) * (1.0 - smoothstep(0.9, 0.9 + soft, r));
      colour = mix(colour, turn < left ? time : vec3(0.06, 0.07, 0.1), ring);
      if (lit > 0.0) colour = mix(colour, vec3(1.0), smoothstep(0.9, 0.9 + soft, r) * lit);
      float shape = helped > 0.5 ? min(box(at, vec2(0.36, 0.12)), box(at, vec2(0.12, 0.36)))
        : min(box(at - vec2(0.0, 0.17), vec2(0.09 + at.y * 0.09, 0.27)), length(at - vec2(0.0, -0.34)) - 0.13);
      colour = mix(helped > 0.5 ? vec3(0.02, 0.6, 0.5) : vec3(1.0), colour, smoothstep(0.0, soft, shape));
      gl_FragColor = vec4(colour, 1.0 - smoothstep(0.98 - soft, 0.98, r));
      #include <colorspace_fragment>
    }`,
};

function createMarkers(scene, most) {
  const plane = new THREE.PlaneGeometry(2, 2);
  const stick = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -0.5);
  const arrow = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1.3)]);
  return Array.from({ length: most }, () => {
    const uniforms = { left: { value: 1 }, blink: { value: 0 }, helped: { value: 0 }, lit: { value: 0 } };
    const face = new THREE.Mesh(plane, new THREE.ShaderMaterial({ ...MARKER, uniforms, transparent: true, depthWrite: false }));
    const pole = new THREE.Mesh(stick, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const pointer = new THREE.Mesh(arrow, new THREE.MeshBasicMaterial({ color: 0xff5a3c, side: THREE.DoubleSide }));
    face.renderOrder = 5;
    for (const part of [face, pole, pointer]) { part.visible = false; scene.add(part); }
    return { uniforms, face, pole, pointer, accident: null, foot: new THREE.Vector3(), size: 0 };
  });
}

// A picture that is drawn once and then only when it changes.
function createPicture(scene, wide, high, pixels, draw) {
  const page = document.createElement('canvas');
  page.width = pixels;
  page.height = Math.round(pixels * high / wide);
  const texture = new THREE.CanvasTexture(page);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  mesh.renderOrder = 6;
  scene.add(mesh);
  let shown = null;
  return {
    mesh,
    set(...values) {
      if (shown === values.join()) return;
      shown = values.join();
      const pen = page.getContext('2d');
      pen.clearRect(0, 0, page.width, page.height);
      draw(pen, page.width, page.height, ...values);
      texture.needsUpdate = true;
    },
  };
}

function paintBoot(pen, size) {
  pen.fillStyle = '#ff8a2a';
  pen.beginPath();
  pen.arc(size / 2, size / 2, size * 0.48, 0, 7);
  pen.fill();
  pen.scale(size / 100, size / 100);
  pen.translate(4, 4);
  pen.fillStyle = '#2a1a12';
  pen.fill(new Path2D('M22 26 h20 v26 q14 4 28 8 q8 3 8 12 h-56 z'));
  pen.fillStyle = '#fff';
  pen.fillRect(20, 74, 60, 6);
  pen.fillStyle = '#ffffffcc';
  for (const y of [32, 44, 56]) pen.fillRect(50 + (y - 32) / 3, y - 8, 18, 4);
}

function paintCounter(pen, wide, high, saved, lost) {
  pen.fillStyle = '#141e32';
  pen.beginPath();
  pen.roundRect(4, 4, wide - 8, high - 8, high * 0.3);
  pen.fill();
  pen.font = `bold ${high * 0.62}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  pen.save();
  pen.translate(high * 0.35, high * 0.2);
  pen.scale(high / 170, high / 170);
  pen.fillStyle = '#ff6b8a';
  pen.fill(new Path2D('M50 95 C-20 45 15 0 50 28 C85 0 120 45 50 95 Z'));
  pen.restore();
  pen.save();
  pen.translate(wide * 0.52, high * 0.18);
  pen.scale(high / 160, high / 160);
  pen.fillStyle = '#dfe9ff';
  pen.fill(new Path2D('M10 100 V45 a40 40 0 0 1 80 0 V100 l-13 -12 l-13 12 l-14 -12 l-13 12 l-13 -12 z'));
  pen.fillStyle = '#141e32';
  pen.fillRect(32, 40, 10, 16);
  pen.fillRect(58, 40, 10, 16);
  pen.restore();
  pen.fillStyle = '#fff';
  pen.fillText(saved, high * 1.12, high * 0.54);
  pen.fillText(lost, wide * 0.52 + high * 0.78, high * 0.54);
}
