'use strict';
/* global THREE, createTown, drawTown, disposeTown, tableEdge, createTraffic, updateTraffic, drawTraffic,
   RESCUE, createRescue, updateRescue, isOpen, countFree, canCommand, sendAmbulance, redirectAmbulance, dropPatient, createPath, whereIs,
   nextFree, statusOf, COLOURS, drawRescue, createMarkers, createPicture, paintBoot, paintCounter, paintBadge, paintSlot */

const TABLE_RADIUS = 0.95;  // metres
const TABLE_AWAY = 1.4;     // metres from your head to the middle of the table in a headset
const UNIT = 0.01;          // metres for one town unit when zoomed out: the whole town just fits the table
const MAX_ZOOM = 4;
const SPIN_SPEED = 1.4;     // radians per second with the stick pushed all the way
const ZOOM_SPEED = 1.1;     // at this rate it takes about 1.3 s from one limit to the other
const SLIDE_SPEED = 0.8;    // metres of table per second
const SMOOTHING = 0.12;     // seconds to follow the stick, so that nothing starts or stops with a jerk
const DEAD_ZONE = 0.15;
const AIM_HELP = 0.06;      // metres around a target that still count as pointing at it

const $ = (id) => document.getElementById(id);
const options = new URLSearchParams(location.search);
const clamp = THREE.MathUtils.clamp;

// ---- renderer. The scale is for the Quest 2; ?scale=1 goes back to the browser's own size.
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.xr.enabled = true;
const scale = Number(options.get('scale'));
renderer.xr.setFramebufferScaleFactor(scale >= 0.5 && scale <= 2 ? scale : 1.2);
renderer.xr.setFoveation(0.5);
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;

// ---- scene. You stay where you are; only the town on the table turns, grows and slides.
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1020);
scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x7a7568, 1.9));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
scene.add(camera);

// The table, the floor and the rings on it never move while you play. That fixed frame helps against motion sickness.
const table = new THREE.Group();
const flatRing = (inner, outer, colour) => new THREE.Mesh(new THREE.RingGeometry(inner, outer, 72).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: colour }));
const wood = new THREE.MeshLambertMaterial({ color: 0x5a4636 });
const plate = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_RADIUS + 0.05, TABLE_RADIUS - 0.02, 0.06, 72), wood);
plate.position.y = -0.036;    // the town lies just above the wood
const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 1, 24), wood);
const rim = flatRing(TABLE_RADIUS, TABLE_RADIUS + 0.05, 0x8d6f54);
rim.position.y = 0.004;
table.add(plate, leg, rim);
scene.add(table);
const floor = new THREE.Group();
floor.add(flatRing(0, 6, 0x121a2e));
for (const radius of [1.6, 2.6, 3.8, 5.2]) {
  const ring = flatRing(radius, radius + 0.025, 0x2b3a5e);
  ring.position.y = 0.003;
  floor.add(ring);
}
scene.add(floor);

// The board behind the table: people saved and lost, and below that a place for each ambulance.
const board = new THREE.Group();
scene.add(board);
const counter = createPicture(board, 0.5, 0.143, 512, paintCounter);
counter.mesh.position.y = 0.15;
const slots = COLOURS.fleet.map(() => createPicture(board, 0.25, 0.13, 256, paintSlot));

function placeTable(x, y, z) {
  table.position.set(x, y, z);
  leg.scale.y = y - 0.06;
  leg.position.y = -0.06 - leg.scale.y / 2;
  floor.position.set(x, 0, z);
  tableEdge.centre.value.set(x, y, z);
  // The board stands behind the table, seen from where you are.
  const away = new THREE.Vector3(x - camera.position.x, 0, z - camera.position.z).setLength(TABLE_RADIUS + 0.12);
  board.position.set(x + away.x, y + 0.13, z + away.z);
  tableEdge.radius.value = TABLE_RADIUS;
}

// ---- the town and how you look at it
// focus is the place in town that lies in the middle of the table. Spinning and zooming happen around it.
const view = { angle: 0, zoom: 1, focus: new THREE.Vector2(), spin: 0, grow: 0, slide: new THREE.Vector2() };
let town = null;
let drawn = null;
let traffic = null;
let rescue = null;
let rescuePicture = null;
let showTraffic = null;     // moves the drawn cars and people to where the traffic says they are
function newTown(seed) {
  if (drawn) disposeTown(drawn);
  town = createTown(seed);
  drawn = drawTown(town);
  traffic = createTraffic(town);
  showTraffic = drawTraffic(traffic, drawn.group);
  rescue = createRescue(town, traffic);
  rescuePicture = drawRescue(rescue, drawn.group, drawn.bases.ambulance);
  scene.add(drawn.group);
  setPaused(false);
  Object.assign(view, { angle: Math.PI / 4, zoom: 1, spin: 0, grow: 0 });
  view.focus.set(0, 0);
  view.slide.set(0, 0);
  select(null);
  hovered = null;
  Object.assign(marks, { hint: 0, refuse: 0, way: null });
  placeTown();
  $('seed').textContent = `Town ${seed}`;
}
const randomSeed = () => Math.floor(Math.random() * 100000);

function placeTown() {
  // Zoomed out there is nowhere to slide to; zoomed in you can reach the edge of town.
  const reach = town.half * (1 - 1 / view.zoom);
  view.focus.x = clamp(view.focus.x, -reach, reach);
  view.focus.y = clamp(view.focus.y, -reach, reach);
  const { group } = drawn;
  const size = UNIT * view.zoom;
  group.scale.setScalar(size);
  group.rotation.y = view.angle;
  group.position.set(-view.focus.x, 0, -view.focus.y).multiplyScalar(size).applyAxisAngle(group.up, view.angle).add(table.position);
  // The sun turns with the town, so that shade stays on the painted side.
  sun.position.set(-3, 6, -2).applyAxisAngle(group.up, view.angle).add(table.position);
  sun.target.position.copy(table.position);
  group.updateMatrixWorld(true);
}

// Metres on the table, seen by the player: right and away. facing is where the player looks.
function slideBy(right, away, facing) {
  const size = UNIT * view.zoom;
  const angle = facing - view.angle;
  view.focus.x += (right * Math.cos(angle) - away * Math.sin(angle)) / size;
  view.focus.y += (-right * Math.sin(angle) - away * Math.cos(angle)) / size;
}

// Each input is from -1 to 1. Right spins you around the town to the right, up zooms in.
function steer(dt, { spin, zoom, right, away }, facing) {
  const follow = 1 - Math.exp(-dt / SMOOTHING);
  view.spin += (spin - view.spin) * follow;
  view.grow += (zoom - view.grow) * follow;
  view.slide.x += (right - view.slide.x) * follow;
  view.slide.y += (away - view.slide.y) * follow;
  view.angle -= view.spin * SPIN_SPEED * dt;
  view.zoom = clamp(view.zoom * Math.exp(view.grow * ZOOM_SPEED * dt), 1, MAX_ZOOM);
  slideBy(view.slide.x * SLIDE_SPEED * dt, view.slide.y * SLIDE_SPEED * dt, facing);
}

// ---- markers above the accidents. One that is out of view waits at the edge of the table and points the way.
const markers = createMarkers(scene, RESCUE.mostOpen + 5);
const boot = createPicture(scene, 0.09, 0.09, 128, paintBoot);
boot.set('boot');
boot.mesh.visible = false;
const badges = COLOURS.fleet.map(() => {
  const badge = createPicture(scene, 1, 1, 128, paintBadge);
  const pole = new THREE.Mesh(markers[0].pole.geometry, new THREE.MeshBasicMaterial());
  scene.add(pole);
  return { ...badge, pole, foot: new THREE.Vector3(), order: 0, size: 0 };
});
const inTown = (x, y, z, target = new THREE.Vector3()) => target.set(x, y, z).applyMatrix4(drawn.group.matrixWorld);
const fromMiddle = (point) => Math.hypot(point.x - table.position.x, point.z - table.position.z);
const toRight = new THREE.Vector3();

function showMarkers() {
  // While someone is being loaded, the ambulance's badge says so.
  const shown = rescue.accidents.filter(isOpen);
  const size = 0.036 * Math.pow(view.zoom, 0.35);
  toRight.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
  markers.forEach((marker, i) => {
    const accident = shown[i] || null;
    const { face, pole, pointer, uniforms, foot } = marker;
    marker.accident = accident;
    face.visible = pole.visible = Boolean(accident);
    pointer.visible = false;
    if (!accident) return;
    const helper = rescue.ambulances.find((ambulance) => ambulance.goal === accident);
    // Nobody is coming: big and bouncing. Someone is: small and quiet.
    marker.size = size * (helper ? 0.68 : 1);
    inTown(accident.x, 1, accident.z, foot);
    const away = fromMiddle(foot);
    if (away > TABLE_RADIUS - 0.02) {
      const [x, z] = [(foot.x - table.position.x) / away, (foot.z - table.position.z) / away];
      face.position.set(table.position.x + x * (TABLE_RADIUS + 0.025), table.position.y + 0.06, table.position.z + z * (TABLE_RADIUS + 0.025));
      pole.visible = false;
      pointer.visible = true;
      pointer.position.set(face.position.x + x * 0.03, table.position.y + 0.012, face.position.z + z * 0.03);
      pointer.rotation.y = Math.atan2(-x, -z);
      pointer.scale.setScalar(0.028);
    } else {
      const bounce = helper ? 0 : Math.abs(Math.sin(clock * 4 + accident.id)) * 0.014;
      face.position.copy(foot).setY(table.position.y + 13 * drawn.group.scale.x + size + bounce);
    }
    const isUrgent = accident.left < 10 && isOpen(accident);
    uniforms.left.value = accident.left / accident.limit;
    uniforms.blink.value = isUrgent && Math.sin(clock * 14) > 0 ? 1 : 0;
    uniforms.helped.value = helper ? 1 : 0;
    if (helper) uniforms.helper.value.set(COLOURS.fleet[helper.id]);
    uniforms.lit.value = hovered && hovered.thing === accident ? 1 : selected && isOpen(accident) ? 0.5 + 0.5 * Math.sin(clock * 7) : 0;
    face.scale.setScalar(marker.size * (isUrgent ? 1.15 : 1) * (hovered && hovered.thing === accident ? 1.2 : 1));
  });
  badges.forEach((badge, i) => {
    const ambulance = rescue.ambulances[i];
    const { mesh, pole, foot } = badge;
    mesh.visible = Boolean(ambulance) && ambulance.state !== 'base' && fromMiddle(inTown(ambulance.x, 2, ambulance.z, foot)) < TABLE_RADIUS;
    pole.visible = mesh.visible;
    if (!mesh.visible) return;
    const isMarked = ambulance === selected || (hovered && hovered.thing === ambulance);
    badge.set(statusOf(ambulance), ambulance.id);
    badge.size = size * 0.8;
    pole.material.color.set(COLOURS.fleet[ambulance.id]);
    mesh.position.copy(foot).setY(table.position.y + 8 * drawn.group.scale.x + badge.size);
    mesh.scale.setScalar(badge.size * 2 * (isMarked ? 1.25 : 1));
  });
  // Those at one spot, as after a crash, move apart.
  const floating = [
    ...markers.filter(({ accident }) => accident).map(({ face, pole, foot, size: radius, accident }) => ({ face, pole, foot, radius, order: accident.id })),
    ...badges.filter(({ mesh }) => mesh.visible).map(({ mesh, pole, foot, size: radius }, i) => ({ face: mesh, pole, foot, radius, order: i - 100 })),
  ];
  for (let round = 0; round < 4; round++) {
    for (const a of floating) {
      for (const b of floating) {
        if (a.order >= b.order) continue;
        const gap = (a.radius + b.radius) * 1.1 - a.face.position.distanceTo(b.face.position);
        if (gap <= 0) continue;
        const way = Math.sign(toRight.dot(b.foot) - toRight.dot(a.foot)) || 1;
        a.face.position.addScaledVector(toRight, -way * gap / 2);
        b.face.position.addScaledVector(toRight, way * gap / 2);
      }
    }
  }
  for (const { face, pole, foot } of floating) {
    face.quaternion.copy(facingYou(face.position));
    if (!pole.visible) continue;
    pole.position.copy(face.position);
    pole.lookAt(foot);         // a mesh looks along +z, and the stick lies along -z
    pole.scale.set(0.0022, 0.0022, -face.position.distanceTo(foot));
  }
  board.visible = started;
  board.quaternion.copy(facingYou(board.position));
  board.updateMatrixWorld(true);
  slots.forEach((slot, i) => {
    const ambulance = rescue.ambulances[i];
    slot.mesh.visible = Boolean(ambulance);
    if (!ambulance) return;
    slot.mesh.position.x = (i - (rescue.ambulances.length - 1) / 2) * 0.265;
    const isLit = ambulance === selected || (hovered && hovered.thing === ambulance);
    slot.set(statusOf(ambulance), i, ambulance.goal && isOpen(ambulance.goal) ? Math.ceil(ambulance.goal.left) : -1, Boolean(isLit));
  });
  boot.mesh.visible = Boolean(selected) && selected.state === 'carrying';
  if (boot.mesh.visible) {
    // Above the badge, or above its place on the board when the ambulance is out of view.
    const { mesh } = badges[selected.id].mesh.visible ? badges[selected.id] : slots[selected.id];
    mesh.getWorldPosition(boot.mesh.position).y += mesh.visible && mesh.parent === scene ? 0.06 + badges[selected.id].size : 0.11;
    boot.mesh.scale.setScalar(hovered && hovered.type === 'boot' ? 1.25 : 1);
    boot.mesh.quaternion.copy(facingYou(boot.mesh.position));
  }
  counter.set(rescue.saved, rescue.lost);
}
const looker = new THREE.Object3D();
function facingYou(position) {
  looker.position.copy(position);
  looker.lookAt(camera.position);
  return looker.quaternion;
}

// ---- pointing and choosing. Aim goes to the nearest target, because the things in town are tiny.
let hovered = null;         // { type, thing }: base, ambulance, accident or boot
let selected = null;        // 'base' (any free one) or an ambulance: what the next accident that you choose is for
const marks = { selected: null, hovered: null, hint: 0, refuse: 0, way: null, facing: 0 };
const onTable = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const cursor = flatRing(0.008, 0.013, 0xffffff);
cursor.visible = false;
scene.add(cursor);
function select(thing) {
  selected = thing;
  marks.way = null;
}

const spot = new THREE.Vector3();
const near = new THREE.Vector3();
function findTarget(ray) {
  let best = null;
  let nearest = Infinity;
  const consider = (type, thing, point, radius, ease = 0) => {
    const miss = ray.distanceToPoint(point);
    if (miss > radius + AIM_HELP) return;
    const score = miss - radius / 2 - ease;
    if (score < nearest) { nearest = score; best = { type, thing }; }
  };
  const unit = drawn.group.scale.x;
  const { lot, centre } = drawn.bases.ambulance;
  if (fromMiddle(inTown(centre.x, centre.y, centre.z, spot)) < TABLE_RADIUS) consider('base', 'base', spot, (lot.x1 - lot.x0) / 2 * unit);
  for (const ambulance of rescue.ambulances) {
    if (canCommand(ambulance) && fromMiddle(inTown(ambulance.x, 1.5, ambulance.z, spot)) < TABLE_RADIUS) consider('ambulance', ambulance, spot, 2.2 * unit);
  }
  badges.forEach(({ mesh, size }, i) => { if (mesh.visible && canCommand(rescue.ambulances[i])) consider('ambulance', rescue.ambulances[i], mesh.position, size); });
  if (board.visible) {
    rescue.ambulances.forEach((ambulance, i) => {
      if (ambulance.state !== 'base' && !canCommand(ambulance)) return;
      // A slot is wide, so aim counts from the nearest point along its middle.
      const middle = slots[i].mesh.getWorldPosition(spot);
      const across = ray.closestPointToPoint(middle, near).sub(middle).dot(toRight);
      consider('ambulance', ambulance, middle.addScaledVector(toRight, clamp(across, -0.07, 0.07)), 0.05);
    });
  }
  for (const { accident, face, foot, size } of markers) {
    if (!accident || !isOpen(accident)) continue;
    // Once you have chosen who goes, accidents are what you are after.
    consider('accident', accident, face.position, size, selected ? 0.03 : 0);
    if (fromMiddle(foot) < TABLE_RADIUS) consider('accident', accident, foot, 2 * unit, selected ? 0.03 : 0);
  }
  if (boot.mesh.visible) consider('boot', selected, boot.mesh.position, 0.045, 0.02);
  return best;
}

// Returns 'yes', 'no' or null, for the controller to answer with.
function press(ray) {
  const target = ray && findTarget(ray);
  const was = selected;
  if (!target) { select(null); return was ? 'yes' : null; }
  const { type, thing } = target;
  if (type === 'boot') { dropPatient(rescue, thing); select(null); return 'yes'; }
  if (type === 'accident') {
    if (!was) { marks.hint = 1.5; play('hint'); return 'no'; } // first choose who goes: they light up
    const isHome = was === 'base' || was.state === 'base';
    const went = isHome ? sendAmbulance(rescue, thing, was === 'base' ? undefined : was) : redirectAmbulance(rescue, was, thing);
    select(null);
    return went ? 'yes' : 'no';
  }
  if (type === 'base' && !countFree(rescue)) { select(null); marks.refuse = 0.7; play('refuse'); return 'no'; }
  select(was === thing ? null : thing);
  marks.hint = 0;
  play('choose');
  return 'yes';
}

// ---- pause. The town stands still, but you can go on looking around it.
let paused = false;
const pauseSign = new THREE.Group();
for (const x of [-0.045, 0.045]) {
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.02), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  bar.position.x = x;
  pauseSign.add(bar);
}
pauseSign.visible = false;
scene.add(pauseSign);
function setPaused(on) {
  paused = on;
  pauseSign.visible = on;
}

// ---- sound: a few beeps for now. Browsers allow it only after a click.
let audio = null;
function startAudio() {
  audio = audio || new AudioContext();
  audio.resume().catch(() => {});
}
// Each note: pitch at the start, pitch at the end, when, how long.
const SOUNDS = {
  choose: ['triangle', [[520, 700, 0, 0.07]]],
  hint: ['triangle', [[420, 420, 0, 0.06], [420, 420, 0.12, 0.06]]],
  refuse: ['sawtooth', [[120, 105, 0, 0.16], [100, 80, 0.2, 0.28]]],
  accident: ['square', [[880, 430, 0, 0.16], [430, 880, 0.18, 0.12]]],
  sent: ['triangle', [[600, 800, 0, 0.12], [800, 600, 0.14, 0.12], [600, 800, 0.28, 0.12]]],
  picked: ['sine', [[300, 620, 0, 0.14]]],
  dropped: ['sine', [[900, 160, 0, 0.45]]],
  saved: ['triangle', [[523, 523, 0, 0.1], [659, 659, 0.1, 0.1], [784, 784, 0.2, 0.22]]],
  lost: ['sawtooth', [[330, 300, 0, 0.22], [294, 262, 0.24, 0.22], [247, 150, 0.48, 0.6]]],
};
function play(name, x = null, z = null) {
  if (!audio || audio.state !== 'running') return;
  const [type, notes] = SOUNDS[name];
  const pan = audio.createStereoPanner();
  if (x !== null) {          // from the side where it happened
    inTown(x, 0, z, spot).sub(camera.position).setY(0).normalize();
    pan.pan.value = clamp(spot.dot(toRight) * 1.3, -1, 1);
  }
  pan.connect(audio.destination);
  for (const [from, to, when, long] of notes) {
    const start = audio.currentTime + when;
    const tone = audio.createOscillator();
    const level = audio.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + long);
    level.gain.setValueAtTime(type === 'sawtooth' || type === 'square' ? 0.05 : 0.12, start);
    level.gain.exponentialRampToValueAtTime(0.001, start + long);
    tone.connect(level).connect(pan);
    tone.start(start);
    tone.stop(start + long);
  }
}

// ---- the game goes on
let clock = 0;
let started = false;        // until the first game, the town behind the menu has no accidents
function update(dt) {
  clock += dt;
  if (started) updateRescue(rescue, dt); else updateTraffic(traffic, dt);
  for (const event of rescue.events.splice(0)) {
    const { x, z } = event.accident || event.ambulance || event;
    play(event.type, x, z);
    if (event.type === 'lost') rescuePicture.rise('ghost', x, z);
    if (event.type === 'saved') rescuePicture.rise('saved', x, z);
  }
}

// Draws everything as it is now, also during a pause. dt is 0 then.
function show(dt) {
  showTraffic();
  if (selected && (selected === 'base' ? !countFree(rescue) : selected.state !== 'base' && !canCommand(selected))) select(null);
  marks.selected = selected;
  marks.hovered = hovered && hovered.thing;
  marks.hint = Math.max(0, marks.hint - dt);
  marks.refuse = Math.max(0, marks.refuse - dt);
  marks.zoom = view.zoom;
  marks.facing = Math.atan2(-(camera.position.z - table.position.z), camera.position.x - table.position.x) - view.angle;
  // The way that they would take, while you point at an accident.
  if (selected && hovered && hovered.type === 'accident') {
    marks.wayFor = selected === 'base' ? nextFree(rescue) : selected;
    if (!marks.way || marks.wayTo !== hovered.thing || clock - marks.wayAt > 0.25) {
      const isOut = marks.wayFor.path;
      marks.way = createPath(town, isOut ? whereIs(selected, town) : rescue.base, hovered.thing.access);
      Object.assign(marks, { wayTo: hovered.thing, wayAt: clock });
    }
  } else marks.way = null;
  rescuePicture.show(clock, dt, marks);
  showMarkers();
  const { lamps, glow } = drawn.bases.ambulance;
  const first = Math.sin(clock * (selected === 'base' ? 20 : 4)) > 0;
  lamps[0].material.color.set(first ? 0xff2a3c : 0x5a1620);
  lamps[1].material.color.set(first ? 0x14285e : 0x3c7bff);
  glow.visible = selected === 'base' || marks.hovered === 'base' || (marks.hint > 0 && Math.sin(clock * 20) > 0);
}
function showAim(ray) {
  hovered = ray ? findTarget(ray) : null;
  onTable.constant = -table.position.y - 0.012;
  const at = ray && ray.intersectPlane(onTable, cursor.position);
  cursor.visible = Boolean(at) && !hovered && fromMiddle(at) < TABLE_RADIUS;
}

// ---- laptop
const keys = new Set();
const mouse = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
let playing = false;
let drag = null;            // the button is down; `far` once it has moved too much to be a click
function setPlaying(on) {
  playing = on;
  keys.clear();
  drag = null;
  $('menu').hidden = on;
}
function mouseRay() {
  raycaster.setFromCamera(mouse, camera);
  return raycaster.ray;
}
const readMouse = (event) => mouse.set(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2);
$('play').addEventListener('click', () => {
  $('play').blur();
  startAudio();
  started = true;
  setPlaying(true);
});
// Remembered for when there is a darker mode.
try { $('dark').checked = localStorage.getItem('oh-crap-dark') === 'yes'; } catch { /* a browser that keeps nothing */ }
$('dark').addEventListener('change', () => {
  try { localStorage.setItem('oh-crap-dark', $('dark').checked ? 'yes' : 'no'); } catch { /* the same */ }
});
canvas.addEventListener('pointerdown', (event) => {
  readMouse(event);
  if (!playing) return;
  canvas.setPointerCapture(event.pointerId);
  drag = { x: event.clientX, y: event.clientY, far: false };
});
canvas.addEventListener('pointermove', (event) => {
  readMouse(event);
  if (!drag) return;
  if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.far = true;
  if (drag.far) view.angle += event.movementX * 0.006; // the near side goes with the mouse
});
canvas.addEventListener('pointerup', (event) => {
  readMouse(event);
  if (drag && !drag.far && !paused) press(mouseRay());
  drag = null;
});
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (!playing) return;
  const pixels = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY; // Firefox counts lines
  view.zoom = clamp(view.zoom * Math.exp(-clamp(pixels, -150, 150) * 0.0015), 1, MAX_ZOOM);
}, { passive: false });
document.addEventListener('keydown', (event) => {
  if (!playing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'Escape') { setPlaying(false); return; }
  if (event.code === 'KeyN') newTown(randomSeed());
  if (event.code === 'KeyP') setPaused(!paused);
  if (event.code.startsWith('Arrow')) event.preventDefault();
  keys.add(event.code);
});
document.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

function updateLaptop(dt) {
  const down = (...codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);
  steer(dt, {
    spin: down('KeyE') - down('KeyQ'),
    zoom: down('KeyR') - down('KeyF'),
    right: down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'),
    away: down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown'),
  }, 0);
}

// ---- headset. buttons: 0 trigger, 1 grip, 3 stick pushed in, 4 A or X, 5 B or Y. axes 2 and 3: the stick.
let tableWaits = false;     // put the table in front of you as soon as the headset says where you are
const hands = [0, 1].map((index) => {
  const space = renderer.xr.getController(index);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: 0x9fb2d0 }));
  line.scale.z = 2.5;
  space.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.12), new THREE.MeshLambertMaterial({ color: 0x2c3950 })), line);
  scene.add(space);
  const hand = { space, line, source: null, down: {}, ray: new THREE.Ray() };
  space.addEventListener('connected', (event) => { hand.source = event.data; });
  space.addEventListener('disconnected', () => { hand.source = null; hand.down = {}; });
  space.addEventListener('selectstart', () => {
    pointing = hand;
    const answer = paused ? null : press(handRay(hand));
    if (answer) vibrate(hand);
    if (answer === 'no') setTimeout(() => vibrate(hand), 110);
  });
  return hand;
});
let pointing = null;        // the hand that aims: the right one until the other pulls its trigger
function handRay(hand) {
  hand.space.updateWorldMatrix(true, false);
  hand.ray.origin.setFromMatrixPosition(hand.space.matrixWorld);
  hand.ray.direction.set(0, 0, -1).transformDirection(hand.space.matrixWorld);
  return hand.ray;
}
function vibrate(hand) {
  const pad = hand.source && hand.source.gamepad;
  const motor = pad && pad.hapticActuators && pad.hapticActuators[0];
  if (motor && motor.pulse) motor.pulse(0.4, 40);
}
function bringTable() {
  const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
  if (ahead.lengthSq() < 1e-4) return false;
  ahead.normalize();
  // Its height follows your eyes, so it fits sitting down and standing up.
  placeTable(camera.position.x + ahead.x * TABLE_AWAY, clamp(camera.position.y - 0.65, 0.4, 1.2), camera.position.z + ahead.z * TABLE_AWAY);
  return true;
}
// From zero at the edge of the dead zone, so that a light push moves slowly.
const soften = (value) => (Math.abs(value) < DEAD_ZONE ? 0 : Math.sign(value) * (Math.abs(value) - DEAD_ZONE) / (1 - DEAD_ZONE));

function updateHeadset(dt) {
  if (tableWaits && camera.position.lengthSq() > 0 && bringTable()) tableWaits = false;
  const input = { spin: 0, zoom: 0, right: 0, away: 0 };
  for (const hand of hands) {
    const pad = hand.source && hand.source.gamepad;
    if (!pad) continue;
    const x = pad.axes[2] || 0;
    const y = pad.axes[3] || 0;
    const left = hand.source.handedness === 'left';
    const buttons = [['stick', 3, () => setPaused(!paused)]];
    if (!left) buttons.push(['A', 4, () => newTown(randomSeed())], ['B', 5, bringTable]);
    for (const [name, i, run] of buttons) {
      const down = Boolean(pad.buttons[i] && pad.buttons[i].pressed);
      if (down && !hand.down[name]) { run(); vibrate(hand); }
      hand.down[name] = down;
    }
    if (left) {
      input.right = soften(x);
      input.away = -soften(y);
      continue;
    }
    // Only the stronger direction counts, or every spin would zoom a little too.
    if (Math.abs(x) > Math.abs(y)) input.spin = soften(x); else input.zoom = -soften(y);
  }
  const toTable = Math.atan2(camera.position.x - table.position.x, camera.position.z - table.position.z);
  steer(dt, input, toTable);
  const right = hands.find((hand) => hand.source && hand.source.handedness === 'right');
  if (!pointing || !pointing.source) pointing = right || hands.find((hand) => hand.source) || null;
  for (const hand of hands) hand.line.visible = hand === pointing;
}

if (!navigator.xr) {
  $('status').textContent = isSecureContext ? 'No VR in this browser.' : 'VR needs an https address. Mouse and keyboard work here.';
} else {
  navigator.xr.isSessionSupported('immersive-vr').then((yes) => {
    $('enter-vr').disabled = !yes;
    $('status').textContent = yes ? 'Headset ready.' : 'No headset found. Mouse and keyboard work.';
  }).catch((error) => { $('status').textContent = `The headset check failed (${error.name}).`; });
}
$('enter-vr').addEventListener('click', async () => {
  startAudio();
  try {
    await renderer.xr.setSession(await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }));
  } catch (error) { $('status').textContent = `VR could not start: ${error.message}`; }
});
renderer.xr.addEventListener('sessionstart', () => {
  setPlaying(false);
  started = true;
  tableWaits = true;
  // Holding the Meta button moves the middle of the room, so the table has to follow.
  const space = renderer.xr.getReferenceSpace();
  if (space) space.addEventListener('reset', () => { tableWaits = true; });
});
renderer.xr.addEventListener('sessionend', () => {
  resetView();              // the headset leaves its own position, turn and scale behind
  setPlaying(false);
});

// ---- main loop
function resetView() {
  camera.scale.set(1, 1, 1);
  camera.position.set(0, 2.4, 1.66);
  placeTable(0, 0.9, 0);
  camera.lookAt(0, 0.86, 0.08);
  resize();
}
function resize() {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight;
  // Keep the whole table in view in a narrow window too.
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(0.5 * Math.max(1, 1.35 / camera.aspect)));
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);

let last = null;
function frame(milliseconds) {
  const dt = last === null ? 0 : Math.min(0.05, Math.max(0, (milliseconds - last) / 1000));
  last = milliseconds;
  let ray = null;
  if (renderer.xr.isPresenting) {
    renderer.xr.updateCamera(camera); // this frame's head position, not the last one's
    updateHeadset(dt);
    ray = pointing && handRay(pointing);
  } else if (playing) {
    updateLaptop(dt);
    ray = mouseRay();
  } else if (!started) view.angle -= 0.12 * dt; // the town turns slowly behind the menu
  placeTown();
  if (paused) {
    pauseSign.position.copy(table.position).setY(table.position.y + 0.35);
    pauseSign.lookAt(camera.position);
  }
  // Nobody dies while you are in a menu, the game's own or the headset's.
  const session = renderer.xr.getSession();
  const isAway = started && (renderer.xr.isPresenting ? session.visibilityState !== 'visible' : !playing);
  const step = paused || isAway ? 0 : dt;
  if (step) update(step);
  showAim(paused ? null : ray);
  show(step);
  renderer.render(scene, camera);
}
resetView();
newTown(options.has('seed') ? Number(options.get('seed')) || 0 : randomSeed());
renderer.setAnimationLoop(frame);
