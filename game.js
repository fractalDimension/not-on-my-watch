'use strict';
/* global THREE, createTown, drawTown, disposeTown, tableEdge, createTraffic, updateTraffic, drawTraffic */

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

function placeTable(x, y, z) {
  table.position.set(x, y, z);
  leg.scale.y = y - 0.06;
  leg.position.y = -0.06 - leg.scale.y / 2;
  floor.position.set(x, 0, z);
  tableEdge.centre.value.set(x, y, z);
  tableEdge.radius.value = TABLE_RADIUS;
}

// ---- the town and how you look at it
// focus is the place in town that lies in the middle of the table. Spinning and zooming happen around it.
const view = { angle: 0, zoom: 1, focus: new THREE.Vector2(), spin: 0, grow: 0, slide: new THREE.Vector2() };
let town = null;
let drawn = null;
let traffic = null;
let showTraffic = null;     // moves the drawn cars and people to where the traffic says they are
function newTown(seed) {
  if (drawn) disposeTown(drawn);
  town = createTown(seed);
  drawn = drawTown(town);
  traffic = createTraffic(town);
  showTraffic = drawTraffic(traffic, drawn.group);
  scene.add(drawn.group);
  setPaused(false);
  Object.assign(view, { angle: Math.PI / 4, zoom: 1, spin: 0, grow: 0 });
  view.focus.set(0, 0);
  view.slide.set(0, 0);
  hovered = null;
  alarm = 0;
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

// ---- pointing. Aim goes to the nearest target, because the things in town are tiny.
let hovered = null;
let alarm = 0;              // seconds left of the lamps' hurry after a press
const onTable = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const cursor = flatRing(0.008, 0.013, 0xffffff);
cursor.visible = false;
scene.add(cursor);
function findTarget(ray) {
  let best = null;
  let nearest = Infinity;
  for (const [type, base] of Object.entries(drawn.bases)) {
    const centre = base.centre.clone().applyMatrix4(drawn.group.matrixWorld);
    if (Math.hypot(centre.x - table.position.x, centre.z - table.position.z) > TABLE_RADIUS) continue;
    const half = Math.max(base.lot.x1 - base.lot.x0, base.lot.z1 - base.lot.z0) / 2 * drawn.group.scale.x;
    const miss = ray.distanceToPoint(centre) - half;
    if (miss < AIM_HELP && miss < nearest) { best = type; nearest = miss; }
  }
  return best;
}
function press(ray) {
  const target = ray && findTarget(ray);
  if (!target) return false;
  alarm = 1.5;              // dispatching comes later; for now the building only shows that it heard you
  return true;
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

let clock = 0;
function update(dt) {
  updateTraffic(traffic, dt);
  showTraffic();
  clock += dt;
  alarm = Math.max(0, alarm - dt);
  for (const [type, base] of Object.entries(drawn.bases)) {
    const first = Math.sin(clock * (alarm ? 28 : 4)) > 0;
    base.lamps[0].material.color.set(first ? 0xff2a3c : 0x5a1620);
    base.lamps[1].material.color.set(first ? 0x14285e : 0x3c7bff);
    base.glow.visible = type === hovered || alarm > 0;
  }
}
function showAim(ray) {
  hovered = ray ? findTarget(ray) : null;
  onTable.constant = -table.position.y - 0.012;
  const spot = ray && ray.intersectPlane(onTable, cursor.position);
  cursor.visible = Boolean(spot) && Math.hypot(spot.x - table.position.x, spot.z - table.position.z) < TABLE_RADIUS;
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
$('play').addEventListener('click', () => { $('play').blur(); setPlaying(true); });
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
  if (drag && !drag.far) press(mouseRay());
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
    if (press(handRay(hand))) vibrate(hand);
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
  try {
    await renderer.xr.setSession(await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }));
  } catch (error) { $('status').textContent = `VR could not start: ${error.message}`; }
});
renderer.xr.addEventListener('sessionstart', () => {
  setPlaying(false);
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
  placeTable(0, 0.9, 0);
  camera.scale.set(1, 1, 1);
  camera.position.set(0, 2.4, 1.66);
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
  } else view.angle -= 0.12 * dt;     // the town turns slowly behind the menu
  placeTown();
  showAim(ray);
  if (paused) {
    pauseSign.position.copy(table.position).setY(table.position.y + 0.35);
    pauseSign.lookAt(camera.position);
  } else update(dt);
  renderer.render(scene, camera);
}
resetView();
newTown(options.has('seed') ? Number(options.get('seed')) || 0 : randomSeed());
renderer.setAnimationLoop(frame);
