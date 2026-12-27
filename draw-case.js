'use strict';
/* global THREE, COLOURS, LAYER, OWN, Shapes, CASE, drawPerson, movingMaterial, glowMaterial, LANDMARK_LOOKS, inset */
// Draws the suspects and what they are up to, and paints the board, the phone, the dial and the signs.

// ---- props. The person stands in the middle and looks along x.
const PROPS = {
  gnome(shapes) { // held up high
    shapes.stack([[2.9, 0.45], [3.6, 0.5], [4, 0.3]], 0x3f6fd0);
    shapes.stack([[3.8, 0.42], [4.2, 0.4]], 0xf0c8a0);
    shapes.stack([[4.2, 0.5], [5.4, 0]], 0xd8322a);
    shapes.stack([[3.5, 0.1], [4, 0.34]], 0xffffff, 0.25);
  },
  mower(shapes) {
    shapes.box({ x0: 1.1, x1: 2.9, z0: -0.8, z1: 0.8 }, 0.25, 0.8, 0xff7a1a);
    shapes.box({ x0: 1.6, x1: 2.4, z0: -0.4, z1: 0.4 }, 0.8, 1.3, 0x2b2f38);
    for (const x of [1.3, 2.7]) shapes.box({ x0: x - 0.3, x1: x + 0.3, z0: -0.95, z1: 0.95 }, 0, 0.55, 0x23252b);
    shapes.face([[0.35, 1.7, 0.5], [1.2, 0.8, 0.5], [1.2, 0.8, -0.5], [0.35, 1.7, -0.5]], 0x9aa2ad);
  },
  tuba(shapes) {
    shapes.stack([[0.7, 0.5], [1.3, 0.62], [2, 0.4], [2.7, 0.5], [3.4, 1.25]], 0xffc21a, 0.7, 0, 8);
    shapes.stack([[3.38, 1.2], [2.9, 0]].reverse(), 0x9a6a10, 0.7, 0, 8);
  },
  goose(shapes) {
    shapes.stack([[0.35, 0.3], [0.7, 0.75], [1.3, 0.6], [1.5, 0]], 0xffffff, -2.1);
    shapes.box({ x0: -1.65, x1: -1.35, z0: -0.16, z1: 0.16 }, 1, 2.5, 0xffffff);
    shapes.box({ x0: -1.35, x1: -0.85, z0: -0.13, z1: 0.13 }, 2.15, 2.4, 0xff8a1a);
    for (const z of [-0.25, 0.25]) shapes.box({ x0: -2.15, x1: -1.95, z0: z - 0.08, z1: z + 0.08 }, 0, 0.45, 0xff8a1a);
  },
  bath(shapes) {
    shapes.stack([[0.1, 1.2], [1.3, 1.6], [1.4, 1.6], [1.4, 1.35], [1.1, 1.3]], 0xf4f7fa, 0, 0, 10);
    shapes.stack([[1.12, 1.35], [1.13, 0.4]], 0x8fdcff, 0, 0, 10);
    for (const [x, z, r] of [[0.9, 0.5, 0.35], [-0.8, 0.6, 0.4], [0.1, -0.95, 0.4], [0.8, -0.5, 0.28]]) shapes.stack([[1.1, r], [1.5, r], [1.75, 0]], 0xffffff, x, z);
  },
  // These stay where they are while the person moves about.
  trash(shapes) {
    for (const [x, z, r] of [[-1.5, 0.7, 0.75], [-0.2, 0.9, 0.85], [1.2, 0.75, 0.7]]) shapes.stack([[0, r * 0.8], [0.5, r], [1, r * 0.75], [1.3, 0.16], [1.6, 0.3], [1.6, 0]], 0x2c313c, x, z);
    shapes.stack([[0, 0.6], [1.7, 0.75], [1.8, 0.82], [2, 0]], 0x8d99a8, 2.5, 0.8, 8);
  },
  fence(shapes) {
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * 0.72;
      const paint = i < 4 ? 0xb04dff : 0xd9c9a8;
      shapes.box({ x0: x - 0.28, x1: x + 0.28, z0: 0.95, z1: 1.15 }, 0, 2.1, paint);
      shapes.face([[x - 0.28, 2.1, 1.05], [x + 0.28, 2.1, 1.05], [x, 2.5, 1.05]], paint);
      shapes.face([[x + 0.28, 2.1, 1.05], [x - 0.28, 2.1, 1.05], [x, 2.5, 1.05]], paint);
    }
    shapes.stack([[0, 0.35], [0.6, 0.4], [0.61, 0]], 0xb04dff, 2.6, 0.3);
  },
  pigeons(shapes) {
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4;
      const far = 1.1 + (i % 3) * 0.45;
      const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * Math.min(1.35, far)];
      shapes.stack([[0, 0.12], [0.25, 0.3], [0.5, 0.2], [0.55, 0]], i % 4 ? 0x8b97b0 : 0xe8edf5, x, z);
      shapes.box({ x0: x + 0.12, x1: x + 0.34, z0: z - 0.1, z1: z + 0.1 }, 0.4, 0.75, 0x5b6784);
    }
  },
};
const STAYS = ['trash', 'fence', 'pigeons'];

function drawCage(shapes) {
  shapes.box({ x0: -1.9, x1: 1.9, z0: -1.9, z1: 1.9 }, 5.2, 5.5, 0x39404e);
  for (let i = 0; i <= 5; i++) {
    const at = -1.8 + i * 0.72;
    for (const [x, z] of [[at, -1.8], [at, 1.8], [-1.8, at], [1.8, at]]) shapes.box({ x0: x - 0.09, x1: x + 0.09, z0: z - 0.09, z1: z + 0.09 }, 0, 5.3, 0x59657a);
  }
}

function drawCircle(shapes, radius) {
  for (let i = 0; i < 48; i += 2) {
    const corner = (at, r) => [Math.cos(-at * Math.PI / 24) * r, LAYER.glow, Math.sin(-at * Math.PI / 24) * r];
    shapes.belongTo({ x0: -radius, x1: radius, z0: -radius, z1: radius });
    shapes.face([corner(i, radius - 0.35), corner(i, radius), corner(i + 1.2, radius), corner(i + 1.2, radius - 0.35)], 0xffffff);
  }
}

const SUSPECT_SIZE = 1.25; // a little bigger than everyone else

// Adds the suspects to a drawn town. Call show(clock) after they have moved.
function drawCase(round, group) {
  const add = (draw, count, material = movingMaterial) => {
    const shapes = new Shapes();
    draw(shapes);
    const mesh = shapes.buildCopies(material, count);
    group.add(mesh);
    return mesh;
  };
  const { people } = round;
  const bodies = COLOURS.people.map((look, i) => {
    const mine = people.filter((person) => Math.floor(person.look * COLOURS.people.length) === i);
    const mesh = mine.length ? add((shapes) => drawPerson(shapes, look), mine.length) : null;
    mine.forEach((person, k) => mesh.setColorAt(k, new THREE.Color(COLOURS.suspects[person.colour])));
    return { mesh, mine };
  }).filter(({ mesh }) => mesh);
  const props = Object.entries(PROPS).map(([act, draw]) => {
    const mine = people.filter((person) => person.act === act);
    return { act, mine, mesh: mine.length ? add(draw, mine.length) : null };
  }).filter(({ mesh }) => mesh);
  const cage = add(drawCage, 1);
  cage.visible = false;
  const ring = new Shapes();
  drawCircle(ring, CASE.dial);
  const circle = new THREE.Mesh(ring.build(), glowMaterial);
  circle.frustumCulled = false;
  circle.visible = false;
  group.add(circle);

  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const angles = new THREE.Euler(0, 0, 0, 'YXZ');
  const size = new THREE.Vector3();
  const put = (mesh, i, x, y, z, angle, lean = 0, scale = SUSPECT_SIZE) => {
    mesh.setMatrixAt(i, matrix.compose(place.set(x, LAYER.lot + 0.01 + y, z), turn.setFromEuler(angles.set(lean, angle, 0)), size.setScalar(scale)));
    mesh.instanceMatrix.needsUpdate = true;
  };
  // The way a yard looks: a fence stands on the side away from the road.
  const facing = ({ lot }) => ({ north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 })[round.town.lots[lot].front.side];
  let caged = 0;
  return {
    // shut: seconds since the culprit was caught, or null.
    show(clock, shut) {
      const step = (person) => Math.sin(clock * 9 * person.pace * 2 + person.phase) * Math.abs(person.moving);
      for (const { mesh, mine } of bodies) {
        mine.forEach((person, i) => {
          const isWet = person.act === 'bath';
          put(mesh, i, person.x, isWet ? 0.25 : Math.abs(step(person)) * 0.25, person.z, person.angle, step(person) * 0.16);
        });
      }
      for (const { act, mesh, mine } of props) {
        mine.forEach((person, i) => {
          if (STAYS.includes(act)) {
            const hop = act === 'pigeons' ? Math.abs(Math.sin(clock * 5 + person.phase)) * 0.35 : 0;
            put(mesh, i, person.home.x, hop, person.home.z, facing(person));
          } else put(mesh, i, person.x, act === 'bath' ? 0 : Math.abs(step(person)) * 0.25, person.z, person.angle, step(person) * 0.1);
        });
      }
      const { culprit } = round;
      cage.visible = shut !== null;
      if (shut !== null) {
        caged = Math.max(0, 14 * (1 - (shut / 0.45) ** 2)); // it drops from above
        put(cage, 0, culprit.x, caged, culprit.z, 0, 0, 1.35);
      }
      circle.visible = Boolean(round.pin) && !round.result;
      if (round.pin) circle.position.set(round.pin.x, 0, round.pin.z);
    },
  };
}

// ---- small pictures of the real things, so that a call shows what to look for
function createIcons() {
  const size = 160;
  const icons = {};
  const painter = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  painter.setPixelRatio(1);
  painter.setSize(size, size);
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight(0xfff0d8, 2.4);
  light.position.set(-1, 3, 2);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8578, 2), light);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const picture = (name, draw) => {
    const shapes = new Shapes();
    draw(shapes);
    const mesh = new THREE.Mesh(shapes.build(), material);
    mesh.geometry.computeBoundingSphere();
    const { center, radius } = mesh.geometry.boundingSphere;
    camera.position.copy(center).add(new THREE.Vector3(18, 20, 30));
    camera.lookAt(center);
    camera.zoom = 1.02 / radius;
    camera.updateProjectionMatrix();
    scene.add(mesh);
    painter.render(scene, camera);
    const page = document.createElement('canvas');
    page.width = page.height = size;
    page.getContext('2d').drawImage(painter.domElement, 0, 0);
    icons[name] = page;
    scene.remove(mesh);
    mesh.geometry.dispose();
  };
  const rect = { x0: -3, x1: 3, z0: -2.6, z1: 2.6 };
  for (const [kind, look] of Object.entries(LANDMARK_LOOKS)) picture(kind, (shapes) => look(shapes, { x: 0, z: 0, size: 2.6 }, rect, 'south'));
  const house = (shapes) => {
    shapes.box(rect, 0, 3, 0xe8dcc2);
    shapes.gable(inset(rect, -0.35), 3, 2.2, COLOURS.roofs[0], 0xe8dcc2);
    shapes.onWall(rect, 'south', 0, 1, 0, 1.9, COLOURS.door);
    for (const at of [-1.9, 1.9]) shapes.onWall(rect, 'south', at, 1, 1, 2.1, COLOURS.glass);
  };
  const shop = (shapes) => {
    shapes.box(rect, 0, 3.8, 0xc9d0d2, COLOURS.flatRoof);
    shapes.onWall(rect, 'south', 0, 5, 0.4, 1.9, COLOURS.glass);
    shapes.box({ x0: -3, x1: 3, z0: 2.6, z1: 3.4 }, 2, 2.4, COLOURS.awnings[0]);
  };
  const flats = (shapes) => {
    shapes.box({ x0: -2.2, x1: 2.2, z0: -2, z1: 2 }, 0, 8, 0xd9b99b, COLOURS.flatRoof);
    for (let floor = 0; floor < 4; floor++) for (const at of [-1.4, 0, 1.4]) shapes.onWall({ x0: -2.2, x1: 2.2, z0: -2, z1: 2 }, 'south', at, 0.9, floor * 2 + 0.6, floor * 2 + 1.7, COLOURS.glass);
  };
  const trees = (shapes) => {
    shapes.flat({ x0: -3, x1: 3, z0: -2.4, z1: 2.4 }, 0, COLOURS.park);
    const dice = Object.assign(() => 0.3, { pick: (list) => list[0] });
    for (const [x, z, s] of [[-1.4, -0.8, 1.6], [1.3, -0.4, 1.8], [-0.2, 1.2, 1.4]]) shapes.tree(x, z, s, dice);
  };
  for (const [name, draw] of Object.entries({ house, home: house, shop, business: shop, flats, park: trees })) picture(name, draw);
  for (const [name, colour] of Object.entries(COLOURS.suspects)) {
    picture(name, (shapes) => { // clothes only, big
      shapes.stack([[0.05, 0.42], [0.9, 0.5], [1.65, 0.24]], colour);
      shapes.stack([[1.55, 0.2], [1.85, 0.42], [2.2, 0.42], [2.5, 0]], 0x59657a);
    });
  }
  for (const [act, draw] of Object.entries(PROPS)) picture(act, draw);
  material.dispose();
  painter.dispose();
  painter.forceContextLoss();
  return icons;
}

// ---- pictures painted on a canvas
function createPicture(parent, wide, high, pixels, draw) {
  const page = document.createElement('canvas');
  page.width = pixels;
  page.height = Math.round(pixels * high / wide);
  const texture = new THREE.CanvasTexture(page);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  mesh.renderOrder = 6;
  parent.add(mesh);
  let shown = null;
  return {
    mesh,
    set(...values) {
      const key = JSON.stringify(values);
      if (shown === key) return;
      shown = key;
      const pen = page.getContext('2d');
      pen.clearRect(0, 0, page.width, page.height);
      pen.save();              // so that one drawing's scale doesn't add to the next
      draw(pen, page.width, page.height, ...values);
      pen.restore();
      texture.needsUpdate = true;
    },
  };
}
const INK = { card: '#141e32', row: '#22304f', dim: '#6f7f9f', yellow: '#ffd23f', green: '#4ddb74', red: '#ff4a3d' };
function paintText(pen, text, x, y, size, colour = '#fff', align = 'left', most = undefined) {
  pen.font = `bold ${size}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  pen.textAlign = align;
  pen.fillStyle = colour;
  pen.fillText(text, x, y, most);
}
function paintCard(pen, wide, high, colour = INK.card, edge = null, round = 40) {
  pen.fillStyle = colour;
  pen.beginPath();
  pen.roundRect(5, 5, wide - 10, high - 10, round);
  pen.fill();
  if (!edge) return;
  pen.strokeStyle = edge;
  pen.lineWidth = 8;
  pen.stroke();
}

// 1500 by 680: the case, the score and every call so far. The newest one is the biggest.
function createBoardPainter(icons) {
  return (pen, wide, high, number, score, calls) => {
    paintCard(pen, wide, high);
    paintText(pen, `Case ${number}`, 48, 62, 62, INK.yellow);
    paintText(pen, `${score} points`, wide - 48, 62, 62, '#fff', 'right');
    let y = 112;
    for (let i = 0; i < 5; i++) {
      const call = calls[i];
      const isNew = i === Math.max(0, calls.length - 1);
      const tall = isNew ? 150 : 88;
      pen.fillStyle = INK.row;
      pen.globalAlpha = call ? 1 : 0.4;
      pen.beginPath();
      pen.roundRect(28, y, wide - 56, tall, 24);
      pen.fill();
      if (call && isNew) { pen.strokeStyle = INK.yellow; pen.lineWidth = 7; pen.stroke(); }
      if (call) {
        pen.fillStyle = '#8fa3c7'; // light enough for dark things
        pen.beginPath();
        pen.roundRect(38, y + 8, tall - 16, tall - 16, 18);
        pen.fill();
        pen.drawImage(icons[call.value], 40, y + 10, tall - 20, tall - 20);
        paintText(pen, call.text, tall + 48, y + tall / 2 + 3, isNew ? 66 : 56, isNew ? '#fff' : '#c3cee4', 'left', wide - tall - 100);
      } else for (const dot of [0, 1, 2]) { pen.fillStyle = INK.dim; pen.beginPath(); pen.arc(80 + dot * 30, y + tall / 2, 8, 0, 7); pen.fill(); }
      pen.globalAlpha = 1;
      y += tall + 9;
    }
  };
}

// 200 by 200: seconds until the next call, or until the culprit is gone. Pressing it gets the next call now.
function paintPhone(pen, wide, high, seconds, most, isLast, isLit) {
  const colour = isLast ? INK.red : INK.yellow;
  pen.fillStyle = isLit && !isLast ? '#33456b' : INK.card;
  pen.beginPath();
  pen.arc(100, 100, 94, 0, 7);
  pen.fill();
  pen.lineWidth = 12;
  pen.strokeStyle = '#33456b';
  pen.stroke();
  pen.strokeStyle = colour;
  pen.beginPath();
  pen.arc(100, 100, 94, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, seconds / most));
  pen.stroke();
  if (isLast) paintText(pen, seconds, 100, 104, 96, colour, 'center');
  else {
    pen.fillStyle = '#fff';  // a telephone receiver
    pen.fill(new Path2D('M44 88 C60 40 140 40 156 88 L150 108 Q148 114 142 112 L122 106 Q116 104 117 97 L118 88 Q100 80 82 88 L83 97 Q84 104 78 106 L58 112 Q52 114 50 108 Z'));
    paintText(pen, seconds, 100, 144, 48, colour, 'center');
  }
}

// 512 by 300: a scale from cold to hot. The needle is a shape of its own.
function paintDial(pen, wide, high, words) {
  paintCard(pen, wide, high, INK.card, '#33456b', 60);
  const parts = ['#3f7dff', '#53b4f5', '#8fd3d0', '#ffd23f', '#ff9a2e', '#ff4a3d'];
  pen.lineWidth = 46;
  parts.forEach((colour, i) => {
    pen.strokeStyle = colour;
    pen.beginPath();
    pen.arc(256, 218, 150, Math.PI * (1 + i / 6) + 0.02, Math.PI * (1 + (i + 1) / 6) - 0.02);
    pen.stroke();
  });
  paintText(pen, words, 256, 260, 44, '#fff', 'center', 450);
}

// 128 by 128: the head of the pin, which confirms it.
function paintPin(pen, size, _, isLit) {
  pen.fillStyle = isLit ? '#fff' : INK.green;
  pen.strokeStyle = isLit ? INK.green : INK.card;
  pen.lineWidth = 9;
  pen.beginPath();
  pen.arc(64, 64, 56, 0, 7);
  pen.fill();
  pen.stroke();
  pen.lineWidth = 15;
  pen.lineCap = pen.lineJoin = 'round';
  pen.stroke(new Path2D('M38 66 L57 85 L92 46'));
}

// 900 by 560
function paintResult(pen, wide, high, title, line, metres, base, bonus, points, isBest) {
  const caught = title === 'CAUGHT!';
  paintCard(pen, wide, high, INK.card, caught ? INK.green : INK.red);
  paintText(pen, title, wide / 2, 82, 92, caught ? INK.green : INK.red, 'center');
  paintText(pen, line, wide / 2, 172, 42, '#c3cee4', 'center', wide - 90);
  paintText(pen, metres, wide / 2, 262, 56, '#fff', 'center');
  paintText(pen, caught ? `${base} × ${bonus}` : 'no bonus', wide / 2, 344, 56, '#c3cee4', 'center');
  paintText(pen, points, wide / 2, 454, 118, INK.yellow, 'center');
  if (isBest) paintText(pen, 'best!', wide - 70, 470, 48, INK.yellow, 'right');
}

function paintNext(pen, size, _, isLit) {
  pen.scale(size / 100, size / 100);
  pen.fillStyle = '#2fae57';
  pen.strokeStyle = isLit ? '#fff' : INK.card;
  pen.lineWidth = 6;
  pen.beginPath();
  pen.arc(50, 50, 45, 0, 7);
  pen.fill();
  pen.stroke();
  pen.fillStyle = '#fff';
  pen.fill(new Path2D('M38 26 L76 50 L38 74 Z'));
}

// 512 by 150: what someone says, with a tip at the bottom
function paintBubble(pen, wide, high, words) {
  pen.fillStyle = '#fff';
  pen.strokeStyle = INK.card;
  pen.lineWidth = 6;
  pen.beginPath();
  pen.roundRect(6, 6, wide - 12, high - 46, 34);
  pen.fill();
  pen.stroke();
  pen.fill(new Path2D(`M${wide / 2 - 24} ${high - 46} h48 l-24 40 z`));
  paintText(pen, words, wide / 2, (high - 34) / 2, 44, INK.card, 'center', wide - 60);
}
