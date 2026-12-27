'use strict';
/* global THREE */

const EYE_HEIGHT = 1.6;    // metres, laptop only; the headset knows the real height
const VR_LIFT = 0.15;      // metres added to the real height in a headset
const WALK_SPEED = 2.2;    // metres per second
const TURN_SPEED = 2;      // radians per second with the stick pushed all the way
const DEAD_ZONE = 0.15;
const ROOM = 4;            // half the width of the room

const $ = (id) => document.getElementById(id);
const options = new URLSearchParams(location.search);

// ---- renderer. The scale is for the Quest 2; ?scale=1 goes back to the browser's own size.
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.xr.enabled = true;
const scale = Number(options.get('scale'));
renderer.xr.setFramebufferScaleFactor(scale >= 0.5 && scale <= 2 ? scale : 1.2);
renderer.xr.setFoveation(0.5);
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;

// ---- scene. The rig is the player's body; the camera and controllers are its children.
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080f);
scene.add(new THREE.HemisphereLight(0xe4efff, 0x5a6472, 3));
const rig = new THREE.Group();
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 100);
rig.add(camera);
scene.add(rig);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM * 2, ROOM * 2).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ color: 0x46536b }));
const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshLambertMaterial({ color: 0xffb454 }));
box.position.set(0, 1.2, -2);
scene.add(floor, box);

// ---- the game's own part: replace these three.
const raycaster = new THREE.Raycaster();
// space is what points: a controller or the camera. time is in seconds, when the button went down.
function press(button, space, time) {
  if (button !== 'trigger') return false;
  space.updateWorldMatrix(true, false);
  raycaster.set(new THREE.Vector3().setFromMatrixPosition(space.matrixWorld),
    new THREE.Vector3(0, 0, -1).transformDirection(space.matrixWorld));
  if (!raycaster.intersectObject(box).length) return false;
  box.material.color.setHSL(Math.random(), 0.8, 0.6);
  return true;             // makes the controller vibrate
}
function release(button, space, time) {}
function update(dt) { box.rotation.y += dt; }

// ---- moving
const head = (target = new THREE.Vector3()) => target.copy(camera.position).applyQuaternion(rig.quaternion).add(rig.position);
const isBlocked = (x, z) => Math.abs(x) > ROOM - 0.25 || Math.abs(z) > ROOM - 0.25;

function movePlayer(right, forward, distance) {
  const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).applyQuaternion(rig.quaternion).setY(0);
  if (ahead.lengthSq() < 1e-6) return;
  ahead.normalize();
  const dx = (ahead.x * forward - ahead.z * right) * distance;
  const dz = (ahead.z * forward + ahead.x * right) * distance;
  const at = head();       // each axis alone, so that you slide along walls
  const better = (from, to) => Math.abs(to) < Math.abs(from); // back in, if real walking took you outside
  if (!isBlocked(at.x + dx, at.z) || better(at.x, at.x + dx)) { rig.position.x += dx; at.x += dx; }
  if (!isBlocked(at.x, at.z + dz) || better(at.z, at.z + dz)) rig.position.z += dz;
}

// Turns around the head, not the middle of the real room, so the view does not swing sideways.
function turnPlayer(angle) {
  const before = head();
  rig.rotation.y += angle;
  const after = head();
  rig.position.x += before.x - after.x;
  rig.position.z += before.z - after.z;
}

// ---- pause. The headset view must go on following the head, so rendering never stops.
let paused = false;
const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ color: 0xffb454, depthTest: false }));
sign.renderOrder = 10;
sign.visible = false;      // give it a picture: the pause symbol and the button that goes on
scene.add(sign);
function togglePause() {
  paused = !paused;
  sign.visible = paused;
  if (!paused) return;
  sign.position.copy(head()).addScaledVector(camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), 1.2);
  sign.position.y -= 0.15;
  sign.lookAt(head());
}

// ---- laptop
const keys = new Set();
let playing = false;
let dragToLook = false;    // when the browser refuses to capture the mouse
let dragging = false;
function setPlaying(on) {
  playing = on;
  keys.clear();
  $('menu').hidden = on;
  $('crosshair').hidden = !on;
}
$('play').addEventListener('click', () => {
  $('play').blur();
  startAudio();
  const request = canvas.requestPointerLock && canvas.requestPointerLock();
  if (request && request.catch) request.catch(() => {}); // pointerlockerror deals with it
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) setPlaying(true);
  else if (!renderer.xr.isPresenting) setPlaying(false);
});
document.addEventListener('pointerlockerror', () => { dragToLook = true; setPlaying(true); });
document.addEventListener('mousemove', (event) => {
  if (!playing || paused || (dragToLook && !dragging)) return;
  rig.rotation.y -= event.movementX * 0.0022;
  camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - event.movementY * 0.0022, -1.5, 1.5);
});
canvas.addEventListener('mousedown', (event) => {
  dragging = true;
  if (playing && !paused) press(event.button === 2 ? 'grip' : 'trigger', camera, event.timeStamp / 1000);
});
document.addEventListener('mouseup', (event) => {
  dragging = false;
  if (playing) release(event.button === 2 ? 'grip' : 'trigger', camera, event.timeStamp / 1000);
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
document.addEventListener('keydown', (event) => {
  if (!playing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'KeyP') togglePause();
  if (event.code === 'Escape' && dragToLook) setPlaying(false);
  keys.add(event.code);
});
document.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

function updateLaptop(dt) {
  const down = (...codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);
  const right = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
  const forward = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
  const length = Math.hypot(right, forward);
  if (length) movePlayer(right / length, forward / length, WALK_SPEED * dt);
  const turn = down('KeyQ') - down('KeyE');
  if (turn) turnPlayer(turn * TURN_SPEED * dt);
}

// ---- headset. buttons: 0 trigger, 1 grip, 3 stick pushed in, 4 A or X, 5 B or Y. axes 2 and 3: the stick.
const hands = [0, 1].map((index) => {
  const space = renderer.xr.getController(index);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -3)]),
    new THREE.LineBasicMaterial({ color: 0xffffff }));
  space.add(new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.13), new THREE.MeshLambertMaterial({ color: 0x2c3950 })), line);
  rig.add(space);
  const hand = { space, source: null, down: {} };
  const on = (type, run) => space.addEventListener(type, run);
  on('connected', (event) => { hand.source = event.data; });
  on('disconnected', () => { hand.source = null; hand.down = {}; });
  on('selectstart', () => pressHand(hand, 'trigger'));
  on('selectend', () => release('trigger', space, performance.now() / 1000));
  on('squeezestart', () => pressHand(hand, 'grip'));
  on('squeezeend', () => release('grip', space, performance.now() / 1000));
  return hand;
});
function pressHand(hand, button) {
  if (!paused && press(button, hand.space, performance.now() / 1000)) vibrate(hand);
}
function vibrate(hand) {
  const pad = hand.source && hand.source.gamepad;
  const motor = pad && pad.hapticActuators && pad.hapticActuators[0];
  if (motor && motor.pulse) motor.pulse(0.4, 40);
}
function updateHeadset(dt) {
  for (const hand of hands) {
    const pad = hand.source && hand.source.gamepad;
    if (!pad) continue;
    const left = hand.source.handedness === 'left';
    const names = { 3: 'stick', 4: left ? 'X' : 'A', 5: left ? 'Y' : 'B' };
    for (const [i, name] of Object.entries(names)) {
      const down = Boolean(pad.buttons[i] && pad.buttons[i].pressed);
      const was = hand.down[name];
      hand.down[name] = down;
      if (down && !was) {
        if (name === 'stick') { togglePause(); vibrate(hand); } else pressHand(hand, name);
      } else if (was && !down && name !== 'stick') release(name, hand.space, performance.now() / 1000);
    }
    if (paused) continue;
    const [x, y] = [pad.axes[2] || 0, pad.axes[3] || 0].map((v) => (Math.abs(v) < DEAD_ZONE ? 0 : v));
    if (left) {
      if (x || y) movePlayer(x, -y, WALK_SPEED * dt);
    } else if (x) {        // from zero at the edge of the dead zone, so a light push turns slowly
      turnPlayer(-Math.sign(x) * (Math.abs(x) - DEAD_ZONE) / (1 - DEAD_ZONE) * TURN_SPEED * dt);
    }
  }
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
renderer.xr.addEventListener('sessionstart', () => { rig.position.y = VR_LIFT; });
renderer.xr.addEventListener('sessionend', () => {
  if (paused) togglePause();
  rig.position.y = 0;
  resetCamera();           // the headset leaves its own position, turn and scale behind
  resize();
  setPlaying(false);
});

// ---- sound. Browsers allow it only after a click.
let audio = null;
function startAudio() {
  audio = audio || new AudioContext();
  audio.resume().catch(() => {});
}

// ---- main loop
function resetCamera() {
  camera.position.set(0, EYE_HEIGHT, 0);
  camera.rotation.set(0, 0, 0);
  camera.scale.set(1, 1, 1);
}
function resize() {
  if (renderer.xr.isPresenting) return;
  camera.fov = 70;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);
resetCamera();
resize();

let last = null;
function frame(milliseconds) {
  const dt = last === null ? 0 : Math.min(0.05, Math.max(0, (milliseconds - last) / 1000));
  last = milliseconds;
  const inVr = renderer.xr.isPresenting;
  if (inVr) {
    renderer.xr.updateCamera(camera); // this frame's head position, not the last one's
    updateHeadset(dt);
  } else if (playing && !paused) updateLaptop(dt);
  if (!paused) update(dt);
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
