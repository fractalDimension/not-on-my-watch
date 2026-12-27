'use strict';
/* global THREE, COLOURS, LAYER, OWN, Shapes, clipToTable, movingMaterial, inset, isOpen, pointOnPath, statusOf */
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
    add(x, y, z, { angle = 0, tilt = 0, roll = 0, scale = 1, tall = scale, long = scale, colour = 0xffffff } = {}) {
      if (count >= most) return;
      turn.setFromEuler(angles.set(roll, angle, tilt));
      mesh.setMatrixAt(count, matrix.compose(place.set(x, y, z), turn, size.set(long, tall, scale)));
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
  for (const side of ['north', 'south', 'west']) shapes.onWall(back, side, 0, side === 'west' ? 1.7 : 3.2, 1.1, 1.8, OWN);
  shapes.box(back, 2.7, 2.85, OWN);
  shapes.box({ x0: -1.5, x1: 0.3, z0: -0.2, z1: 0.2 }, 2.85, 2.95, COLOURS.white);
  shapes.box({ x0: -0.8, x1: -0.4, z0: -0.65, z1: 0.65 }, 2.85, 2.951, COLOURS.white);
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
const drawLine = (shapes) => shapes.flat({ x0: 0, x1: 1, z0: -0.5, z1: 0.5 }, 0, OWN);
function drawRing(shapes) {
  for (let i = 0; i < 20; i++) {
    const [a, b] = [i, i + 1].map((k) => -k * Math.PI / 10);
    const at = (angle, r) => [Math.cos(angle) * r, 0, Math.sin(angle) * r];
    shapes.face([at(a, 2.7), at(a, 3.3), at(b, 3.3), at(b, 2.7)], OWN);
  }
}

// ---- routes. One alone runs down the middle of the road; where several share a road, they run side by side.
const ROUTE = { step: 1.2, arrows: 3, speed: 5, gap: 2.1 };

function createRoutes(town, pools) {
  const known = new Map();   // the points along each route, until the route changes
  const pointsOf = (key, path) => {
    let route = known.get(key);
    if (!route || route.path !== path) {
      const points = [];
      for (let at = 0; at <= path.length; at += ROUTE.step) {
        const { x, z, dx, dz, part } = pointOnPath(town, path, at) || {};
        if (part) points.push({ at, x, z, dx, dz, part: path.parts.indexOf(part), aside: null });
      }
      route = { path, points, asides: [], company: [] }; // for each part: how far aside, and how many share it
      known.set(key, route);
    }
    return route;
  };
  // Every route's place on every road: counted from the road's own right-hand side, whichever way the route goes.
  const share = (routes) => {
    const roads = new Map();
    for (const route of routes) {
      route.path.parts.forEach((part, i) => {
        if (part.node !== undefined || part.at + part.length <= route.done) return;
        const way = Math.sign(part.to - part.from);
        const from = part.from + way * Math.max(0, route.done - part.at);
        const stretch = { route, i, way, low: Math.min(from, part.to), high: Math.max(from, part.to) };
        if (!roads.has(part.edge)) roads.set(part.edge, []);
        roads.get(part.edge).push(stretch);
      });
    }
    for (const stretches of roads.values()) {
      for (const one of stretches) {
        const together = stretches.filter((other) => other === one || (other.low < one.high && one.low < other.high));
        const place = together.indexOf(one) - (together.length - 1) / 2;
        one.route.asides[one.i] = place * Math.min(ROUTE.gap, 6 / together.length) * one.way;
        one.route.company[one.i] = together.length;
      }
    }
  };
  return (list, clock, dt, zoom) => {
    const routes = list.map(({ key, path, done, colour, isSolid }) => Object.assign(pointsOf(key, path), { done, colour, isSolid }));
    share(routes);
    const broad = 1.45 - 0.15 * zoom; // broader from far away, or you can't see them
    routes.forEach(({ path, points, asides, company, done, colour, isSolid }, order) => {
      const place = points.map((point) => {
        let target = asides[point.part] || 0;
        const part = path.parts[point.part];
        if (part.node !== undefined) { // round a corner, from one road's place to the next one's
          const [before, after] = [asides[point.part - 1], asides[point.part + 1]];
          const along = (point.at - part.at) / part.length;
          target = before === undefined ? after || 0 : after === undefined ? before : before + (after - before) * along;
        }
        point.aside = point.aside === null ? target : point.aside + (target - point.aside) * (1 - Math.exp(-7 * dt));
        return { at: point.at, x: point.x - point.dz * point.aside, z: point.z + point.dx * point.aside };
      });
      const y = LAYER.paint + 0.05 + order * 0.012;
      if (isSolid) {
        for (let i = 1; i < place.length; i++) {
          const [a, b] = [place[i - 1], place[i]];
          if (a.at < done + 1.5) continue;
          const [dx, dz] = [b.x - a.x, b.z - a.z];
          pools.line.add(a.x, y, a.z, { angle: Math.atan2(-dz, dx), long: Math.hypot(dx, dz) + 0.12, scale: broad * 0.75, colour });
        }
        return;
      }
      const every = ROUTE.step * ROUTE.arrows;
      for (let at = (clock * ROUTE.speed) % every; at < path.length - 0.5; at += every) {
        const i = Math.floor(at / ROUTE.step);
        if (at < done + 2.8 || i + 1 >= place.length) continue;
        const [a, b, part] = [place[i], place[i + 1], at / ROUTE.step - i];
        pools.dash.add(a.x + (b.x - a.x) * part, y, a.z + (b.z - a.z) * part, { angle: Math.atan2(a.z - b.z, b.x - a.x), colour, scale: company[points[i].part] > 1 ? broad * 0.8 : broad });
      }
    });
  };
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
    line: createPool(group, 900, drawLine, glowMaterial),
    ring: createPool(group, 16, drawRing, glowMaterial),
    light: createPool(group, 12, drawPuff, glowMaterial),
  };
  const rising = [];         // ghosts and good news on their way up
  const drawRoutes = createRoutes(town, pools);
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
      const routes = [];
      for (const ambulance of rescue.ambulances) {
        if (ambulance.state === 'base') continue;
        const { x, z, angle } = ambulance;
        const y = LAYER.paint + 0.02;
        const scale = ambulance.state === 'leaving' || ambulance.state === 'arriving' ? 0.3 + 0.7 * ambulance.door : 1;
        const isUrgent = ambulance.state !== 'returning' && ambulance.state !== 'arriving';
        pools.ambulance.add(x, y, z, { angle, scale, colour: COLOURS.fleet[ambulance.id], roll: isUrgent && ambulance.v > 2 ? Math.sin(clock * 11 + ambulance.id) * 0.05 : 0 });
        const flash = Math.sin(clock * 16 + ambulance.id) > 0;
        for (const side of [-1, 1]) {
          const lit = isUrgent && (side > 0) === flash;
          pools.lamp.add(x + (Math.cos(angle) * 0.6 + Math.sin(angle) * side * 0.45) * scale, y + 2.85 * scale, z + (-Math.sin(angle) * 0.6 + Math.cos(angle) * side * 0.45) * scale,
            { angle, scale, colour: side > 0 ? (lit ? 0xff2a3c : 0x5a1620) : (lit ? 0x3c7bff : 0x14285e) });
        }
        // Whoever is inside does not quite fit.
        if (ambulance.patient) legs(x - Math.cos(angle) * 2.1 * scale, y + 1.7 * scale, z + Math.sin(angle) * 2.1 * scale, angle, clock, ambulance.id, Math.PI / 2);
        const status = statusOf(ambulance);
        if (ambulance.path && ambulance.state !== 'arriving' && (status === 'going' || status === 'carrying')) {
          routes.push({ key: ambulance, path: ambulance.path, done: ambulance.done, colour: COLOURS.fleet[ambulance.id], isSolid: status === 'carrying' });
        }
        if (marks.selected === ambulance || marks.hovered === ambulance) {
          pools.ring.add(x, LAYER.glow + 0.1, z, { scale: marks.selected === ambulance ? 1.1 + Math.sin(clock * 8) * 0.1 : 0.9 });
        } else if (marks.hint > 0 && Math.sin(clock * 20) > 0) pools.ring.add(x, LAYER.glow + 0.1, z);
      }
      if (marks.way) routes.push({ key: 'preview', path: marks.way, done: 0, colour: COLOURS.fleet[marks.wayFor.id], isSolid: false });
      drawRoutes(routes, clock, dt, marks.zoom);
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
      // When a level is lost, everyone who was lost comes back to say what they think of it.
      const haunt = Math.min(marks.haunt, 10);
      for (let i = 0; i < haunt; i++) {
        const angle = clock * 0.5 + i / haunt * Math.PI * 2;
        const radius = town.half * 0.72;
        pools.ghost.add(Math.cos(angle) * radius, 11 + Math.sin(clock * 3 + i * 2) * 1.5, Math.sin(angle) * radius,
          { angle: marks.facing + Math.sin(clock * 5 + i) * 0.4, scale: 2.2 / marks.zoom });
      }
      // Who is at home: one light each above the roof. They shake their heads when nobody is.
      const shake = marks.refuse > 0 ? Math.sin(marks.refuse * 40) * 0.9 : 0;
      rescue.ambulances.forEach((ambulance, i) => {
        const along = (i - (rescue.ambulances.length - 1) / 2) * 1.9 + shake;
        pools.light.add(base.lot.x + Math.cos(marks.facing - Math.PI / 2) * along, 7.6, base.lot.z - Math.sin(marks.facing - Math.PI / 2) * along,
          { scale: 1.25, colour: marks.refuse > 0 ? 0xff2a3c : ambulance.state === 'base' ? COLOURS.fleet[ambulance.id] : 0x2c3346 });
      });
      for (const pool of Object.values(pools)) pool.end();
    },
  };
}

// ---- above the town, in metres, always facing you
const MARKER = {
  vertexShader: 'varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform float left; uniform float blink; uniform float helped; uniform float lit; uniform vec3 helper;
    varying vec2 at;
    float box(vec2 p, vec2 size) { vec2 d = abs(p) - size; return max(d.x, d.y); }
    void main() {
      float r = length(at);
      float soft = fwidth(r) * 1.2;
      float turn = fract(atan(at.x, at.y) / 6.2831853 + 1.0);
      vec3 time = left > 0.5 ? mix(vec3(1.0, 0.62, 0.02), vec3(0.08, 0.75, 0.16), left * 2.0 - 1.0) : mix(vec3(0.95, 0.02, 0.03), vec3(1.0, 0.62, 0.02), left * 2.0);
      vec3 colour = mix(vec3(0.012, 0.016, 0.03), vec3(0.6, 0.02, 0.02), blink);
      if (helped > 0.5) colour = helper;
      float ring = smoothstep(0.62, 0.62 + soft, r) * (1.0 - smoothstep(0.9, 0.9 + soft, r));
      colour = mix(colour, turn < left ? mix(time, vec3(1.0), blink * helped) : vec3(0.06, 0.07, 0.1), ring);
      if (lit > 0.0) colour = mix(colour, vec3(1.0), smoothstep(0.9, 0.9 + soft, r) * lit);
      float shape = helped > 0.5 ? min(box(at, vec2(0.36, 0.12)), box(at, vec2(0.12, 0.36)))
        : min(box(at - vec2(0.0, 0.17), vec2(0.09 + at.y * 0.09, 0.27)), length(at - vec2(0.0, -0.34)) - 0.13);
      colour = mix(helped > 0.5 ? vec3(0.012, 0.016, 0.03) : vec3(1.0), colour, smoothstep(0.0, soft, shape));
      gl_FragColor = vec4(colour, 1.0 - smoothstep(0.98 - soft, 0.98, r));
      #include <colorspace_fragment>
    }`,
};

function createMarkers(scene, most) {
  const plane = new THREE.PlaneGeometry(2, 2);
  const stick = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -0.5);
  const arrow = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1.3)]);
  return Array.from({ length: most }, () => {
    const uniforms = { left: { value: 1 }, blink: { value: 0 }, helped: { value: 0 }, lit: { value: 0 }, helper: { value: new THREE.Color() } };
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
      pen.save();              // so that one drawing's scale doesn't add to the next
      draw(pen, page.width, page.height, ...values);
      pen.restore();
      texture.needsUpdate = true;
    },
  };
}

// What an ambulance is doing, in a circle of 100 by 100 around the middle of (x, y).
function paintStatus(pen, x, y, size, status, colour) {
  pen.save();
  pen.translate(x, y);
  pen.scale(size / 100, size / 100);
  pen.fillStyle = colour;
  pen.beginPath();
  pen.arc(0, 0, 49, 0, 7);
  pen.fill();
  pen.fillStyle = '#10182a';
  pen.beginPath();
  pen.arc(0, 0, 37, 0, 7);
  pen.fill();
  pen.fillStyle = pen.strokeStyle = '#fff';
  pen.lineCap = pen.lineJoin = 'round';
  if (status === 'going') {
    pen.fill(new Path2D('M-8 -26 h16 l-4 32 h-8 z'));
    pen.beginPath();
    pen.arc(0, 19, 7, 0, 7);
    pen.fill();
  } else if (status === 'loading') {
    pen.fill(new Path2D('M-20 -26 h40 v6 h-40 z M-20 20 h40 v6 h-40 z M-15 -18 h30 L3 0 L15 18 h-30 L-3 0 z'));
  } else if (status === 'carrying') { // someone who has had better days
    pen.fillStyle = '#f0c8a0';
    pen.beginPath();
    pen.arc(0, 0, 27, 0, 7);
    pen.fill();
    pen.strokeStyle = '#10182a';
    pen.lineWidth = 5;
    pen.stroke(new Path2D('M-15 -11 l9 9 m0 -9 l-9 9 M6 -11 l9 9 m0 -9 l-9 9 M-11 14 q5.5 -8 11 0 t11 0'));
  } else if (status === 'home') {
    pen.fill(new Path2D('M0 -27 L28 -2 h-8 v24 h-13 v-14 h-14 v14 h-13 v-24 h-8 z'));
  } else {                   // asleep at the base
    pen.lineWidth = 6;
    pen.stroke(new Path2D('M-20 -4 h20 l-20 22 h20'));
    pen.lineWidth = 4.5;
    pen.stroke(new Path2D('M7 -20 h13 l-13 14 h13'));
  }
  pen.restore();
}
const inkOf = (id) => `#${COLOURS.fleet[id].toString(16).padStart(6, '0')}`;
const paintBadge = (pen, size, _, status, id) => paintStatus(pen, size / 2, size / 2, size, status, inkOf(id));

// One ambulance's place on the board. left: seconds for the person it is on its way to, or -1.
function paintSlot(pen, wide, high, status, id, left, isLit) {
  pen.fillStyle = isLit ? '#33456b' : '#141e32';
  pen.strokeStyle = isLit ? '#ffffff' : inkOf(id);
  pen.lineWidth = high * (isLit ? 0.08 : 0.05);
  pen.globalAlpha = status === 'base' && !isLit ? 0.75 : 1;
  pen.beginPath();
  pen.roundRect(high * 0.05, high * 0.05, wide - high * 0.1, high * 0.9, high * 0.28);
  pen.fill();
  pen.stroke();
  paintStatus(pen, left < 0 ? wide / 2 : high * 0.52, high / 2, high * 0.72, status, inkOf(id));
  if (left < 0) return;
  pen.font = `bold ${high * 0.54}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  pen.textAlign = 'center';
  pen.fillStyle = left <= 10 ? '#ff6b5e' : '#fff';
  pen.fillText(left, high * 1.38, high * 0.54);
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

const HEART = 'M50 95 C-20 45 15 0 50 28 C85 0 120 45 50 95 Z';
const GHOST = 'M10 100 V45 a40 40 0 0 1 80 0 V100 l-13 -12 l-13 12 l-14 -12 l-13 12 l-13 -12 z';
const STAR = 'M50 2 L64 36 L99 38 L72 61 L81 96 L50 77 L19 96 L28 61 L1 38 L36 36 Z';
// A picture of 100 by 100 with its top left corner at (x, y).
function paintIcon(pen, path, x, y, size, colour) {
  pen.save();
  pen.translate(x, y);
  pen.scale(size / 100, size / 100);
  pen.fillStyle = colour;
  pen.fill(new Path2D(path));
  if (path === GHOST) {
    pen.fillStyle = '#141e32';
    pen.fillRect(32, 40, 10, 16);
    pen.fillRect(58, 40, 10, 16);
  }
  pen.restore();
}
function paintText(pen, text, x, y, size, colour = '#fff', align = 'left') {
  pen.font = `bold ${size}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  pen.textAlign = align;
  pen.fillStyle = colour;
  pen.fillText(text, x, y);
}
function paintCard(pen, wide, high, colour = '#141e32', edge = null) {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.roundRect(5, 5, wide - 10, high - 10, 40);
  pen.fill();
  if (!edge) return;
  pen.strokeStyle = edge;
  pen.lineWidth = 8;
  pen.stroke();
}

// 1024 by 256: the level, the health bar, and below them the score, the people saved out of the goal, and those lost.
function paintCounter(pen, wide, high, number, health, score, multiplier, saved, goal, lost) {
  paintCard(pen, wide, high);
  pen.fillStyle = '#33456b';
  pen.beginPath();
  pen.roundRect(28, 28, 120, 88, 26);
  pen.fill();
  paintText(pen, number, 88, 75, 66, '#fff', 'center');
  const colour = health > 0.6 ? '#4ddb74' : health > 0.3 ? '#ffb020' : '#ff4a3d';
  pen.fillStyle = '#2a3246';
  pen.beginPath();
  pen.roundRect(250, 42, 736, 60, 30);
  pen.fill();
  if (health > 0) {
    pen.fillStyle = colour;
    pen.beginPath();
    pen.roundRect(250, 42, Math.max(60, 736 * health), 60, 30);
    pen.fill();
  }
  paintIcon(pen, HEART, 172, 30, 84, colour);
  paintIcon(pen, STAR, 32, 148, 72, '#ffd23f');
  paintText(pen, score, 118, 188, 70);
  if (multiplier > 1) paintText(pen, `×${multiplier}`, 330, 188, 62, '#ffd23f');
  paintStatus(pen, 520, 184, 84, 'carrying', '#4ddb74');
  paintText(pen, `${saved}/${goal}`, 576, 188, 70);
  paintIcon(pen, GHOST, 806, 146, 78, '#dfe9ff');
  paintText(pen, lost, 902, 188, 70);
}

// 768 by 640. stars is 0 for a level that was not won.
function paintResult(pen, wide, high, number, stars, score, saved, lost, isBest) {
  paintCard(pen, wide, high, '#141e32', stars ? '#4ddb74' : '#ff4a3d');
  paintText(pen, stars ? `Level ${number}` : 'Oh crap!', wide / 2, 88, 92, '#fff', 'center');
  if (stars) for (let i = 0; i < 3; i++) paintIcon(pen, STAR, 170 + i * 150, 150 + (i === 1 ? -4 : 14), 130, i < stars ? '#ffd23f' : '#33405e');
  else paintIcon(pen, GHOST, wide / 2 - 78, 150, 156, '#dfe9ff');
  paintText(pen, score, wide / 2, 392, 116, isBest ? '#ffd23f' : '#fff', 'center');
  if (isBest) for (const x of [70, wide - 142]) paintIcon(pen, STAR, x, 352, 72, '#ffd23f');
  paintStatus(pen, 210, 536, 110, 'carrying', '#4ddb74');
  paintText(pen, saved, 284, 542, 88);
  paintIcon(pen, GHOST, 446, 486, 100, '#dfe9ff');
  paintText(pen, lost, 566, 542, 88);
}

// 640 by 224: what this level asks for.
function paintGoal(pen, wide, high, number, goal) {
  paintCard(pen, wide, high, '#141e32', '#ffd23f');
  paintText(pen, `Level ${number}`, 46, high / 2 + 4, 82);
  paintStatus(pen, 446, high / 2, 104, 'carrying', '#4ddb74');
  paintText(pen, goal, 514, high / 2 + 4, 88);
}

function paintPoints(pen, wide, high, points, multiplier) {
  pen.lineWidth = 14;
  pen.lineJoin = 'round';
  pen.strokeStyle = '#141e32';
  const text = multiplier > 1 ? `+${points}  ×${multiplier}` : `+${points}`;
  pen.font = `bold ${high * 0.6}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  pen.textAlign = 'center';
  pen.strokeText(text, wide / 2, high / 2);
  paintText(pen, text, wide / 2, high / 2, high * 0.6, '#ffd23f', 'center');
}

// retry: once more, town: another town, next: on to the next level.
function paintButton(pen, size, _, kind, isLit) {
  pen.scale(size / 100, size / 100);
  pen.fillStyle = kind === 'next' ? '#2fae57' : '#33456b';
  pen.strokeStyle = isLit ? '#fff' : '#141e32';
  pen.lineWidth = 6;
  pen.beginPath();
  pen.arc(50, 50, 45, 0, 7);
  pen.fill();
  pen.stroke();
  pen.fillStyle = pen.strokeStyle = '#fff';
  pen.lineJoin = 'round';
  if (kind === 'next') pen.fill(new Path2D('M38 26 L76 50 L38 74 Z'));
  else if (kind === 'retry') {
    pen.lineWidth = 9;
    pen.beginPath();
    pen.arc(50, 51, 21, -0.6, 4.4);
    pen.stroke();
    pen.fill(new Path2D('M42 14 L66 28 L43 43 Z'));
  } else {
    pen.fill(new Path2D('M22 76 V48 L36 36 L50 48 V76 Z M54 76 V30 H78 V76 Z'));
    pen.fillStyle = '#33456b';
    for (const [x, y] of [[60, 37], [69, 37], [60, 50], [69, 50], [32, 58]]) pen.fillRect(x, y, 5, 7);
  }
}
