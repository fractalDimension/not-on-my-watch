'use strict';
/* global THREE, SIZES, createTown, drawTown, edge, createLife, stepLife, Cast, drawLife, paintBoard, paintPause */

const VERSION = '0.2.0';
const VR_LIFT = 0.15;      // metres added to the real height in a headset
const DEAD_ZONE = 0.15;
const TABLE = 0.95;        // metres from the middle of the table to its edge
const LAPTOP = { eye: [0, 3.05, 1.95], table: 0.9, look: 0.14, fov: 39 }; // like standing at a kitchen table
const HEADSET = { away: 1.7, below: 1 };                      // metres from your eyes to the middle of the table
const SPIN_SPEED = 1.6;    // radians per second with the stick pushed all the way
const ZOOM_SPEED = 1.3;    // times e per second
const SLIDE_SPEED = 0.8;   // metres of table per second
const CLOSEST = 10;        // how much of the town still shows when zoomed in all the way, from the middle to the edge
const HOLD = 1;            // seconds to hold for a new town

const $ = (id) => document.getElementById(id);
const options = new URLSearchParams(location.search);
const { clamp } = THREE.MathUtils;

// ---- renderer. The scale is for the Quest 2; ?scale=1 goes back to the browser's own size.
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.xr.enabled = true;
const scale = Number(options.get('scale'));
renderer.xr.setFramebufferScaleFactor(scale >= 0.5 && scale <= 2 ? scale : 1.2);
renderer.xr.setFoveation(0.5);
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;

// ---- scene. The rig is the player's body; the camera and controllers are its children. It never moves by itself.
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1020);
scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x8a8f86, 2.2));
const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
sun.position.set(-2, 4, 1.5);
scene.add(sun);
const rig = new THREE.Group();
const camera = new THREE.PerspectiveCamera(LAPTOP.fov, 1, 0.05, 60);
rig.add(camera);
scene.add(rig);

// ---- a simple dark space: a floor with rings, which steadies the eye
const plain = (color, more) => new THREE.MeshBasicMaterial({ color, ...more });
scene.add(new THREE.Mesh(new THREE.CircleGeometry(9, 48).rotateX(-Math.PI / 2), plain(0x10172a)));
for (const radius of [2, 3.5, 5, 7]) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.02, 64).rotateX(-Math.PI / 2), plain(0x263352));
  ring.position.y = 0.005;
  scene.add(ring);
}

// ---- the table. It turns to face the player; only the town on it spins.
const table = new THREE.Group();
scene.add(table);
const wood = new THREE.MeshLambertMaterial({ color: 0x9a6b45 });
const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE + 0.02, 0.03, 10, 72).rotateX(Math.PI / 2), wood);
rim.position.y = 0.008;     // higher than the ground of the town, also when zoomed in
const slab = new THREE.Mesh(new THREE.CylinderGeometry(TABLE, TABLE * 0.92, 0.06, 72), wood);
slab.position.y = -0.035;
const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.3, 1, 24).translate(0, -0.5, 0), wood);
leg.position.y = -0.05;
const board = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1 * 352 / 1536), plain(0xffffff, { map: paintBoard(), transparent: true }));
board.position.set(0, 0.36, -TABLE - 0.25);
board.rotation.x = -0.35;
board.visible = false;     // the laptop shows its keys on the page
table.add(rim, slab, leg, board);

// ---- the town, and how it lies on the table: turned, enlarged, and with (x, z) of the town in the middle
let town = null;
let townMesh = null;
let life = null;
const cast = new Cast();
const fresh = () => ({ turn: 0.5, zoom: 1, x: 0, z: 0 });
const wanted = fresh();    // where the player steers it
const view = fresh();      // where it is: it follows a little later, so that it moves softly

function openTown(seed) {
  if (townMesh) {
    table.remove(townMesh);
    townMesh.geometry.dispose();
  }
  town = createTown(seed, SIZES[options.get('size')] ? options.get('size') : 'small');
  townMesh = drawTown(town);
  townMesh.add(cast.group);
  table.add(townMesh);
  life = createLife(town);
  for (let i = 0; i < 90; i++) stepLife(life, 1 / 30); // so that the cars are on their way
  Object.assign(wanted, fresh());
  Object.assign(view, wanted);
}
const newSeed = () => 1 + Math.floor(Math.random() * 999999);

const townScale = (zoom) => TABLE / (town.half * 1.43) * zoom; // at zoom 1 the corners just fit on the round table
function spin(angle) { wanted.turn += angle; }
function zoomBy(factor) {
  wanted.zoom = clamp(wanted.zoom * factor, 1, town.half * 1.43 / CLOSEST);
  keepInside();
}
// Moves what you look at by metres of table, as seen by the player: right and away.
function slide(right, away) {
  const [sin, cos, size] = [Math.sin(wanted.turn), Math.cos(wanted.turn), townScale(wanted.zoom)];
  wanted.x += (right * cos + away * sin) / size;
  wanted.z += (right * sin - away * cos) / size;
  keepInside();
}
// The more you zoom in, the farther you can slide, up to the last road.
function keepInside() {
  const far = town.half * Math.min(1, (1 - 1 / wanted.zoom) * 1.5);
  wanted.x = clamp(wanted.x, -far, far);
  wanted.z = clamp(wanted.z, -far, far);
}
function moveTown(dt) {
  const follow = 1 - Math.exp(-dt * 14);
  for (const key of Object.keys(view)) view[key] += (wanted[key] - view[key]) * follow;
  placeTown();
}
function placeTown() {
  const size = townScale(view.zoom);
  const [sin, cos] = [Math.sin(view.turn), Math.cos(view.turn)];
  townMesh.scale.setScalar(size);
  townMesh.rotation.y = view.turn;
  townMesh.position.set(-(view.x * cos + view.z * sin) * size, 0, (view.x * sin - view.z * cos) * size);
  table.getWorldPosition(edge.middle.value);
  edge.radius.value = TABLE;
}
// How large something in town is drawn: it shrinks to nothing before it reaches the edge of the table.
function shows(x, z, reach) {
  const inside = TABLE / townScale(view.zoom) - Math.hypot(x - view.x, z - view.z);
  const size = clamp((inside - reach * 0.4) / (reach * 0.6), 0, 1);
  return size < 0.05 ? 0 : size;
}
function showWholeTown() {
  const { turn } = wanted;
  Object.assign(wanted, fresh(), { turn });
}

// ---- where the table stands
const head = (target = new THREE.Vector3()) => target.copy(camera.position).applyQuaternion(rig.quaternion).add(rig.position);
function setTable(x, y, z, turn) {
  table.position.set(x, y, z);
  table.rotation.y = turn;
  leg.scale.y = Math.max(0.05, y - 0.05);
  table.updateMatrixWorld(true);
}
function bringTable() {
  const at = head();
  const ahead = camera.getWorldDirection(new THREE.Vector3()).setY(0);
  if (ahead.lengthSq() < 1e-4) ahead.set(0, 0, -1);
  ahead.normalize();
  setTable(at.x + ahead.x * HEADSET.away, clamp(at.y - HEADSET.below, 0.3, 1.2), at.z + ahead.z * HEADSET.away, Math.atan2(-ahead.x, -ahead.z));
}

// ---- pause. The headset view must go on following the head, so rendering never stops.
let paused = false;
const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), plain(0xffffff, { transparent: true, depthTest: false }));
sign.renderOrder = 10;
sign.visible = false;
scene.add(sign);
const pausePictures = { true: paintPause(true), false: paintPause(false) };
sign.material.map = pausePictures.false;
function togglePause() {
  paused = !paused;
  sign.visible = paused;
  held = 0;
  if (!paused) return;
  sign.material.map = pausePictures[renderer.xr.isPresenting];
  const ahead = camera.getWorldDirection(new THREE.Vector3());
  if (renderer.xr.isPresenting) ahead.setY(-0.25).normalize();
  sign.position.copy(head()).addScaledVector(ahead, 1.4);
  sign.lookAt(head());
}

// ---- hold for a new town: a ring over the table fills up
let held = 0;
let isHoldDone = false;    // until the button is let go, so that one long hold makes one town
const ring = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.19, 48, 1), plain(0xffc857, { depthTest: false, side: THREE.DoubleSide }));
ring.renderOrder = 9;
scene.add(ring);
function updateHold(isDown, dt) {
  if (!isDown) isHoldDone = false;
  held = isDown && !isHoldDone ? held + dt : 0;
  if (held >= HOLD) {
    openTown(newSeed());
    held = 0;
    isHoldDone = true;
  }
}
function updateRing() {
  ring.visible = held > 0.1;
  if (!ring.visible) return;
  ring.geometry.setDrawRange(0, Math.ceil(held / HOLD * 48) * 6);
  ring.position.copy(table.position).y += 0.35;
  ring.lookAt(head());
}

// ---- laptop
const keys = new Set();
let playing = false;
let dragFrom = null;
function setPlaying(on) {
  playing = on;
  keys.clear();
  dragFrom = null;
  $('menu').hidden = on;
  $('keys').hidden = !on || renderer.xr.isPresenting;
  resize();
}
$('play').addEventListener('click', () => { $('play').blur(); setPlaying(true); });
const isSteering = () => playing && !paused && !renderer.xr.isPresenting;
canvas.addEventListener('pointerdown', (event) => {
  if (!isSteering()) return;
  dragFrom = event.clientX;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (dragFrom === null || !isSteering()) return;
  spin((event.clientX - dragFrom) * 0.006);
  dragFrom = event.clientX;
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { dragFrom = null; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  // Mice report big steps and touchpads many small ones, some browsers in lines instead of pixels.
  if (isSteering()) zoomBy(Math.exp(-clamp(event.deltaY * (event.deltaMode ? 33 : 1), -120, 120) * 0.0018));
}, { passive: false });
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
document.addEventListener('keydown', (event) => {
  if (!playing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'KeyP') togglePause();
  else if (event.code === 'Escape') {
    if (paused) togglePause();
    setPlaying(false);
  } else if (event.code === 'KeyB' && !paused) showWholeTown();
  if (playing) keys.add(event.code);
});
document.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => { keys.clear(); dragFrom = null; });

function updateLaptop(dt) {
  const down = (...codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);
  const right = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
  const away = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
  const length = Math.hypot(right, away);
  if (length) slide(right / length * SLIDE_SPEED * dt, away / length * SLIDE_SPEED * dt);
  spin((down('KeyE') - down('KeyQ')) * SPIN_SPEED * dt);
  zoomBy(Math.exp((down('KeyR') - down('KeyF')) * ZOOM_SPEED * dt));
  updateHold(Boolean(down('KeyN')), dt);
}

// ---- headset. buttons: 0 trigger, 1 grip, 3 stick pushed in, 4 A or X, 5 B or Y. axes 2 and 3: the stick.
const hands = [0, 1].map((index) => {
  const space = renderer.xr.getController(index);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -0.5)]),
    new THREE.LineBasicMaterial({ color: 0x7d89a3 }));
  space.add(new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.13), new THREE.MeshLambertMaterial({ color: 0x46526e })), line);
  rig.add(space);
  const hand = { space, source: null, down: {} };
  space.addEventListener('connected', (event) => { hand.source = event.data; });
  space.addEventListener('disconnected', () => { hand.source = null; hand.down = {}; });
  return hand;
});
function vibrate(hand) {
  const pad = hand.source && hand.source.gamepad;
  const motor = pad && pad.hapticActuators && pad.hapticActuators[0];
  if (motor && motor.pulse) motor.pulse(0.4, 40);
}
// From zero at the edge of the dead zone, so that a light push moves slowly.
const push = (value = 0) => Math.sign(value) * Math.max(0, Math.abs(value) - DEAD_ZONE) / (1 - DEAD_ZONE);

let needsTable = false;    // once the headset has told where the head is
function updateHeadset(dt) {
  if (needsTable && camera.position.lengthSq() > 0) {
    needsTable = false;
    bringTable();
  }
  let isHolding = false;
  for (const hand of hands) {
    const pad = hand.source && hand.source.gamepad;
    if (!pad) continue;
    const isLeft = hand.source.handedness === 'left';
    const isDown = (i) => Boolean(pad.buttons[i] && pad.buttons[i].pressed);
    const pressed = {};
    for (const [name, i] of [['stick', 3], ['upper', 5]]) {
      pressed[name] = isDown(i) && !hand.down[name];
      hand.down[name] = isDown(i);
    }
    if (pressed.stick) { togglePause(); vibrate(hand); }
    if (paused) continue;
    if (pressed.upper && !isLeft) { bringTable(); showWholeTown(); vibrate(hand); }
    if (!isLeft && isDown(4)) isHolding = true;
    if (isDown(3)) continue; // pushing the stick in often moves it a little too
    const [x, y] = [pad.axes[2] || 0, pad.axes[3] || 0];
    if (isLeft) slide(push(x) * SLIDE_SPEED * dt, -push(y) * SLIDE_SPEED * dt);
    else if (Math.abs(x) > Math.abs(y)) spin(push(x) * SPIN_SPEED * dt); // one at a time: no zooming by accident
    else zoomBy(Math.exp(-push(y) * ZOOM_SPEED * dt));
  }
  if (!paused) updateHold(isHolding, dt);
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
  if (paused) togglePause();
  rig.position.y = VR_LIFT;
  camera.position.set(0, 0, 0);
  needsTable = true;
  board.visible = true;
  setPlaying(true);
  showWholeTown();
});
renderer.xr.addEventListener('sessionend', () => {
  if (paused) togglePause();
  held = 0;
  rig.position.y = 0;
  board.visible = false;
  resetCamera();           // the headset leaves its own position, turn and scale behind
  setPlaying(false);
});

// ---- main loop
function resetCamera() {
  camera.position.set(...LAPTOP.eye);
  camera.scale.set(1, 1, 1);
  setTable(0, LAPTOP.table, 0, 0);
  camera.lookAt(0, LAPTOP.table, LAPTOP.look); // a little nearer than the middle: room for the keys below
}
function resize() {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight;
  // The whole table fits: in a narrow window too, and beside the menu.
  camera.fov = LAPTOP.fov * Math.max(1, 1.2 / camera.aspect);
  camera.clearViewOffset();
  if (!playing && innerWidth > 800) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.13, 0, innerWidth, innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);

$('version').textContent = `v${VERSION}`;
openTown(Number(options.get('seed')) || newSeed());
resetCamera();
resize();

let last = null;
function frame(milliseconds) {
  const dt = last === null ? 0 : clamp((milliseconds - last) / 1000, 0, 0.05);
  last = milliseconds;
  if (renderer.xr.isPresenting) {
    renderer.xr.updateCamera(camera); // this frame's head position, not the last one's
    updateHeadset(dt);
  } else if (isSteering()) updateLaptop(dt);
  else if (!playing) spin(0.12 * dt);  // behind the menu
  if (!paused) {
    moveTown(dt);
    stepLife(life, dt);
    drawLife(cast, life, town, shows, dt);
  }
  updateRing();
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
