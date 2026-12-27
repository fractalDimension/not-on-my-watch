'use strict';
/* global THREE, createTown, drawTown, disposeTown, tableEdge, createTraffic, updateTraffic, drawTraffic,
   CASE, POINTS, townFor, createRound, updateRound, nextCall, placePin, confirmPin, readDial,
   drawCase, createIcons, createPicture, createBoardPainter, paintPhone, paintDial, paintPin, paintResult, paintNext, paintBubble */

const TABLE_RADIUS = 0.95;  // metres
const TABLE_AWAY = 1.7;     // metres from your head to the middle of the table in a headset
const TABLE_BELOW = 1;      // metres from your eyes down to it, as when you stand at a kitchen table
const TOWN_WIDTH = 0.666;   // metres from the middle to the edge of a town when zoomed out: it just fits the table
const CLOSEST = 0.04;       // metres for one town unit when zoomed in, for towns of every size
const SPIN_SPEED = 1.4;     // radians per second with the stick pushed all the way
const ZOOM_SPEED = 1.1;     // at this rate it takes about 1.3 s from one limit to the other
const SLIDE_SPEED = 0.8;    // metres of table per second
const SMOOTHING = 0.12;     // seconds to follow the stick, so that nothing starts or stops with a jerk
const DEAD_ZONE = 0.15;
const AIM_HELP = 0.02;      // metres around a button that still count as pointing at it

const $ = (id) => document.getElementById(id);
const options = new URLSearchParams(location.search);
const clamp = THREE.MathUtils.clamp;

// ---- what is kept in this browser between visits
const save = { best: 0 };   // the most points for one case
try { save.best = Number(JSON.parse(localStorage.getItem('not-on-my-watch-save')).best) || 0; } catch { /* nothing kept yet */ }
function keep() {
  try { localStorage.setItem('not-on-my-watch-save', JSON.stringify(save)); } catch { /* a browser that keeps nothing */ }
}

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

// Behind the table: the board with the calls, and the phone beside it. In front of it: the dial.
const board = new THREE.Group();
scene.add(board);
const calls = createPicture(board, 1.5, 0.68, 1500, createBoardPainter(createIcons()));
const phone = createPicture(board, 0.26, 0.26, 200, paintPhone);
phone.mesh.position.set(0.91, -0.18, 0.01);
const dial = new THREE.Group();
scene.add(dial);
const scaleOfDial = createPicture(dial, 0.42, 0.246, 512, paintDial);
const needle = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })); // transparent things are drawn last
needle.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.009, 0, 0, 0.009, 0, 0, 0, 0.138, 0], 3));
needle.position.set(0, -0.056, 0.001);
needle.renderOrder = 7;
dial.add(needle);

function placeTable(x, y, z) {
  table.position.set(x, y, z);
  leg.scale.y = y - 0.06;
  leg.position.y = -0.06 - leg.scale.y / 2;
  floor.position.set(x, 0, z);
  tableEdge.centre.value.set(x, y, z);
  // The board stands behind the table, seen from where you are.
  const away = new THREE.Vector3(x - camera.position.x, 0, z - camera.position.z).setLength(TABLE_RADIUS + 0.12);
  board.position.set(x + away.x, y + 0.44, z + away.z);
  dial.position.set(x - away.x * 1.08, y + 0.03, z - away.z * 1.08);
  tableEdge.radius.value = TABLE_RADIUS;
}

// ---- the town and how you look at it
// focus is the place in town that lies in the middle of the table. Spinning and zooming happen around it.
const view = { angle: 0, zoom: 1, focus: new THREE.Vector2(), spin: 0, grow: 0, slide: new THREE.Vector2() };
let town = null;
let drawn = null;
let traffic = null;
let round = null;
let casePicture = null;
let showTraffic = null;     // moves the drawn cars and people to where the traffic says they are
let unit = 0.01;            // metres for one town unit when zoomed out; bigger in small towns
let maxZoom = 4;
let phase = 'idle';         // idle: a town behind the menu, playing, or over: the result is showing
let number = 1;             // of the case
let score = 0;

// Every case has a town of its own. The same seed gives the same case.
function openCase(newNumber, seed, newPhase) {
  if (drawn) disposeTown(drawn);
  [number, phase] = [newNumber, newPhase];
  const size = townFor(number);
  round = null;
  for (let next = seed; !round; next++) { // a few towns have no room for a good case
    town = createTown(next, size);
    round = createRound(town, next);
  }
  unit = TOWN_WIDTH / (town.half + 6.6);
  maxZoom = CLOSEST / unit;
  drawn = drawTown(town);
  traffic = createTraffic(town, town.seed, size);
  showTraffic = drawTraffic(traffic, drawn);
  casePicture = drawCase(round, drawn);
  scene.add(drawn);
  setPaused(false);
  Object.assign(view, { angle: Math.PI / 4, zoom: 1, spin: 0, grow: 0 });
  view.focus.set(0, 0);
  view.slide.set(0, 0);
  hovered = null;
  heat = 0;
  placeTown();
}
const randomSeed = () => Math.floor(Math.random() * 100000);

function placeTown() {
  // Zoomed out there is nowhere to slide to; zoomed in you can reach the edge of town.
  const reach = town.half * (1 - 1 / view.zoom);
  view.focus.x = clamp(view.focus.x, -reach, reach);
  view.focus.y = clamp(view.focus.y, -reach, reach);
  const group = drawn;
  const size = unit * view.zoom;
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
  const size = unit * view.zoom;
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
  view.zoom = clamp(view.zoom * Math.exp(view.grow * ZOOM_SPEED * dt), 1, maxZoom);
  slideBy(view.slide.x * SLIDE_SPEED * dt, view.slide.y * SLIDE_SPEED * dt, facing);
}

// ---- signs and the pin
function createSign(wide, high, pixels, paint) {
  const sign = createPicture(scene, wide, high, pixels, paint);
  sign.mesh.material.depthTest = false; // in front of everything
  sign.mesh.renderOrder = 8;
  sign.mesh.visible = false;
  return sign;
}
const resultSign = createSign(1.06, 0.66, 900, paintResult);
const nextButton = createSign(0.24, 0.24, 256, paintNext);
const bubble = createSign(0.56, 0.164, 512, paintBubble);
const pinHead = createSign(0.075, 0.075, 128, paintPin);
const createStick = (color, thick) => {
  const stick = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color }));
  stick.visible = false;
  scene.add(stick);
  return stick;
};
const pinStick = createStick(0x4ddb74, 0.004);
const ruler = createStick(0xffd23f, 0.007);  // from the pin to the culprit
function stretch(stick, from, to) {
  stick.position.copy(from);
  stick.lookAt(to);
  stick.scale.z = Math.max(0.0001, from.distanceTo(to));
}

const inTown = (x, y, z, target = new THREE.Vector3()) => target.set(x, y, z).applyMatrix4(drawn.matrixWorld);
const fromMiddle = (point) => Math.hypot(point.x - table.position.x, point.z - table.position.z);
const toRight = new THREE.Vector3();
const foot = new THREE.Vector3();
const target = new THREE.Vector3();
let heat = 0;               // what the needle shows; it follows the real value slowly
let overFor = 0;            // seconds that the result has been showing

function showSigns(dt) {
  toRight.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
  const onBoard = (sign, right) => { // the result takes the place of the calls
    sign.mesh.position.copy(board.position).addScaledVector(toRight, right);
    sign.mesh.quaternion.copy(facingYou(sign.mesh.position));
  };
  const isPlaying = phase === 'playing';
  const isOver = phase === 'over';
  board.visible = isPlaying || (isOver && overFor <= 1.1);
  board.quaternion.copy(facingYou(board.position));
  board.updateMatrixWorld(true);
  calls.set(number, score, round.clues.slice(0, round.heard).map(({ value, text }) => ({ value, text })));
  phone.mesh.visible = isPlaying;
  const isLast = round.heard === round.clues.length;
  const isLit = (thing) => Boolean(hovered) && hovered === thing;
  phone.set(Math.ceil(Math.max(0, round.wait)), isLast ? CASE.last : CASE.every, isLast, isLit('phone'));
  phone.mesh.scale.setScalar(isLit('phone') && !isLast ? 1.12 : 1);

  dial.visible = isPlaying;
  dial.quaternion.copy(facingYou(dial.position));
  scaleOfDial.set(!round.heard ? 'Wait for the first call' : !round.pin ? 'Drop a pin on the ground' : 'Press the ✓ if you are sure');
  heat += (readDial(round) - heat) * (1 - Math.exp(-dt * 6));
  needle.rotation.z = Math.PI / 2 - Math.PI * clamp(heat + (heat > 0.02 ? Math.sin(clock * 9) * 0.006 : 0), 0.015, 0.985);

  const { pin, result } = round;
  const size = drawn.scale.x;
  pinHead.mesh.visible = pinStick.visible = false;
  if (pin && phase !== 'idle' && fromMiddle(inTown(pin.x, 0.6, pin.z, foot)) < TABLE_RADIUS) {
    pinHead.mesh.visible = isPlaying;
    pinStick.visible = true;
    pinHead.set(isLit('confirm'));
    pinHead.mesh.position.copy(foot).y += 0.11 + 4 * size + (isPlaying ? Math.sin(clock * 4) * 0.004 : 0);
    pinHead.mesh.scale.setScalar(isLit('confirm') ? 1.25 : 1);
    pinHead.mesh.quaternion.copy(facingYou(pinHead.mesh.position));
    stretch(pinStick, foot, pinHead.mesh.position);
  }

  overFor = isOver ? overFor + dt : 0;
  ruler.visible = isOver && Boolean(pin) && pinStick.visible;
  if (ruler.visible) {
    const share = clamp((overFor - 0.3) / 0.7, 0, 1);
    foot.y += 0.02;
    inTown(result.at.x, 0.6, result.at.z, target).y += 0.02;
    stretch(ruler, foot, target.lerp(foot, 1 - share));
  }
  resultSign.mesh.visible = isOver && overFor > 1.1;
  nextButton.mesh.visible = resultSign.mesh.visible;
  onBoard(resultSign, 0);
  onBoard(nextButton, 0.7);
  nextButton.set(isLit('next'));
  nextButton.mesh.scale.setScalar(isLit('next') ? 1.15 : 1);
  // The culprit has something to say, or whoever was accused.
  bubble.mesh.visible = isOver && overFor > 0.9;
  if (bubble.mesh.visible) {
    const who = result.innocent || round.culprit;
    inTown(who.x, 5, who.z, bubble.mesh.position).y += 0.1;
    if (fromMiddle(bubble.mesh.position) > TABLE_RADIUS) bubble.mesh.visible = false;
    bubble.mesh.quaternion.copy(facingYou(bubble.mesh.position));
  }
}
const looker = new THREE.Object3D();
function facingYou(position) {
  looker.position.copy(position);
  looker.lookAt(camera.position);
  return looker.quaternion;
}

// ---- pointing and pressing
let hovered = null;         // what a press would do: next, confirm, phone, or { x, z } for the ground
const onTable = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const cursor = flatRing(0.008, 0.013, 0xffffff);
cursor.visible = false;
scene.add(cursor);
const spot = new THREE.Vector3();
function findTarget(ray) {
  const isAt = ({ mesh }, radius) => mesh.visible && ray.distanceToPoint(mesh.getWorldPosition(spot)) < radius + AIM_HELP;
  if (phase === 'over') return isAt(nextButton, 0.12) ? 'next' : null;
  if (phase !== 'playing') return null;
  if (isAt(phone, 0.12)) return 'phone';
  if (isAt(pinHead, 0.035)) return 'confirm';
  // At the height of someone's middle, so that pointing at a person hits where they stand.
  onTable.constant = -table.position.y - 1.6 * drawn.scale.x;
  if (!ray.intersectPlane(onTable, spot) || fromMiddle(spot) > TABLE_RADIUS) return null;
  drawn.worldToLocal(spot);
  const edge = town.half + 5;
  return Math.max(Math.abs(spot.x), Math.abs(spot.z)) < edge ? { x: spot.x, z: spot.z } : null;
}

// Returns 'yes', 'no' or null, for the controller to answer with.
function press(ray) {
  const thing = ray && findTarget(ray);
  if (!thing) return null;
  if (thing === 'next') { play('choose'); openCase(number + 1, randomSeed(), 'playing'); return 'yes'; }
  if (thing === 'phone') { if (nextCall(round)) return 'yes'; play('refuse'); return 'no'; }
  if (thing === 'confirm') { if (confirmPin(round)) return 'yes'; play('refuse'); return 'no'; }
  placePin(round, thing.x, thing.z);
  play('pin');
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
  if (on && phase !== 'playing') return;
  paused = on;
  pauseSign.visible = on;
}

// ---- another town for the same case: hold the button for a second, because it ends the one you're in.
const HOLD = 1;
let held = 0;
const holdBar = new THREE.Group();
const [holdBack, holdFill] = [0x141e32, 0xffd23f].map((color, i) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.035), new THREE.MeshBasicMaterial({ color, depthTest: false }));
  mesh.renderOrder = 9 + i;
  holdBar.add(mesh);
  return mesh;
});
holdBack.scale.set(1.06, 1.5, 1);
holdBar.visible = false;
scene.add(holdBar);
function holdForTown(isDown, dt) {
  if (!isDown || held < 0) { if (!isDown) held = 0; holdBar.visible = false; return; }
  held += dt;
  holdBar.visible = true;
  holdBar.position.copy(table.position).y += 0.25;
  holdBar.quaternion.copy(facingYou(holdBar.position));
  holdFill.scale.x = Math.min(1, held / HOLD);
  holdFill.position.x = (holdFill.scale.x - 1) * 0.15;
  if (held < HOLD) return;
  held = -1;                 // and not again until the button has been let go
  openCase(number, randomSeed(), 'playing');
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
  pin: ['triangle', [[700, 380, 0, 0.09]]],
  refuse: ['sawtooth', [[120, 105, 0, 0.16], [100, 80, 0.2, 0.28]]],
  call: ['square', [[880, 880, 0, 0.05], [1100, 1100, 0.06, 0.05], [880, 880, 0.12, 0.05], [1100, 1100, 0.18, 0.05], [880, 880, 0.45, 0.05], [1100, 1100, 0.51, 0.05]]],
  caught: ['triangle', [[523, 523, 0, 0.12], [659, 659, 0.13, 0.12], [784, 784, 0.26, 0.12], [1047, 1047, 0.39, 0.45]]],
  escaped: ['sawtooth', [[392, 370, 0, 0.3], [370, 349, 0.32, 0.3], [349, 330, 0.64, 0.3], [330, 165, 0.96, 0.9]]],
};
function play(name) {
  if (!audio || audio.state !== 'running') return;
  const [type, notes] = SOUNDS[name];
  for (const [from, to, when, long] of notes) {
    const start = audio.currentTime + when;
    const tone = audio.createOscillator();
    const level = audio.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + long);
    level.gain.setValueAtTime(type === 'sawtooth' || type === 'square' ? 0.05 : 0.12, start);
    level.gain.exponentialRampToValueAtTime(0.001, start + long);
    tone.connect(level).connect(audio.destination);
    tone.start(start);
    tone.stop(start + long);
  }
}

// ---- the game goes on
let clock = 0;
function update(dt) {
  clock += dt;
  if (phase === 'over') return; // the town holds its breath
  updateTraffic(traffic, dt);
  if (phase === 'playing') updateRound(round, dt);
}

// What they say about it. The first for someone caught red-handed.
const LAST_WORDS = {
  gnome: 'He followed me home!', pigeons: 'They were hungry!', mower: 'It was too long!', fence: 'Purple is a neutral!',
  trash: "Isn't it Tuesday?", tuba: 'You just hate music!', bath: 'Do you MIND?', goose: 'She has rights!',
};
const INNOCENT = ['I live here!', 'I have a permit!', "I'm calling my lawyer!", 'I pay my HOA dues!'];

function endCase() {
  phase = 'over';
  const { result, culprit } = round;
  result.at = { x: culprit.x, z: culprit.z };
  score += result.points;
  const isBest = result.points > save.best;
  if (isBest) { save.best = result.points; keep(); showBest(); }
  resultSign.set(
    result.caught ? 'CAUGHT!' : 'GOT AWAY!',
    result.caught ? 'The neighborhood can sleep again.' : result.innocent ? "That wasn't them. The neighbors are talking." : result.distance === null ? 'You took too long.' : 'Nobody was even there.',
    result.distance === null ? 'no pin' : `${result.distance.toFixed(1)} m away, after ${result.calls} ${result.calls === 1 ? 'call' : 'calls'}`,
    result.base, result.bonus, result.points, isBest,
  );
  bubble.set(result.caught ? LAST_WORDS[culprit.act] : result.innocent ? INNOCENT[number % INNOCENT.length] : 'You never saw me!');
}

// Draws everything as it is now, also during a pause. dt is 0 then.
function show(dt) {
  for (const event of round.events.splice(0)) {
    play(event.type);
    if (event.type !== 'call') endCase();
  }
  showTraffic();
  showSigns(dt);
  casePicture.show(clock, phase === 'over' && round.result.caught ? overFor : null);
}
function showAim(ray) {
  hovered = ray ? findTarget(ray) : null;
  cursor.visible = Boolean(hovered) && typeof hovered === 'object';
  if (cursor.visible) inTown(hovered.x, 0.6, hovered.z, cursor.position).y += 0.004;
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
// Goes on with the game that the menu interrupted.
function begin() {
  startAudio();
  if (phase === 'idle') phase = 'playing';
}
$('play').addEventListener('click', () => {
  $('play').blur();
  begin();
  setPlaying(true);
});
const showBest = () => { $('best').textContent = save.best ? ` · best case ${save.best} points` : ''; };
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
  view.zoom = clamp(view.zoom * Math.exp(-clamp(pixels, -150, 150) * 0.0015), 1, maxZoom);
}, { passive: false });
document.addEventListener('keydown', (event) => {
  if (!playing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'Escape') { setPlaying(false); return; }
  if (event.code === 'KeyP') setPaused(!paused);
  if (!paused && event.code === 'KeyC' && phase === 'playing' && !nextCall(round)) play('refuse');
  if (!paused && event.code === 'Enter' && phase === 'playing' && !confirmPin(round)) play('refuse');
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
  holdForTown(keys.has('KeyN'), dt);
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
  placeTable(camera.position.x + ahead.x * TABLE_AWAY, clamp(camera.position.y - TABLE_BELOW, 0.3, 1.2), camera.position.z + ahead.z * TABLE_AWAY);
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
    if (!left) buttons.push(['B', 5, bringTable]);
    for (const [name, i, run] of buttons) {
      const down = Boolean(pad.buttons[i] && pad.buttons[i].pressed);
      if (down && !hand.down[name]) { run(); vibrate(hand); }
      hand.down[name] = down;
    }
    if (!left) holdForTown(Boolean(pad.buttons[4] && pad.buttons[4].pressed), dt);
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
  begin();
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
  camera.position.set(0, 3.05, 1.95);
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
  } else if (phase === 'idle') view.angle -= 0.12 * dt; // the town turns slowly behind the menu
  placeTown();
  if (paused) {
    pauseSign.position.copy(table.position).setY(table.position.y + 0.35);
    pauseSign.lookAt(camera.position);
  }
  // Nobody dies while you are in a menu, the game's own or the headset's.
  const session = renderer.xr.getSession();
  const isAway = phase !== 'idle' && (renderer.xr.isPresenting ? session.visibilityState !== 'visible' : !playing);
  const step = paused || isAway ? 0 : dt;
  if (step) update(step);
  showAim(paused ? null : ray);
  show(step);
  renderer.render(scene, camera);
}
resetView();
showBest();
const asked = Number(options.get('case'));    // ?case=3 starts in a bigger town
openCase(Number.isInteger(asked) && asked > 0 ? asked : 1, options.has('seed') ? Number(options.get('seed')) || 0 : randomSeed(), 'idle');
renderer.setAnimationLoop(frame);
