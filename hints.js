'use strict';
/* global isOpen, countFree, canCommand, statusOf */
// What to show a new player, and the pictures for it. Each lesson stops for good once it has been done.

const LESSONS = ['spin', 'zoom', 'send', 'redirect', 'boot'];

// done: the lessons that are over. Returns null, or { lesson, at }, where at is what to click:
// 'base', an ambulance, 'boot' or an accident. Spinning and zooming have none.
function chooseHint(rescue, selected, done, number) {
  const waiting = rescue.accidents.filter((one) => isOpen(one) && !rescue.ambulances.some((other) => other.goal === one)).sort((a, b) => a.left - b.left);
  const [next] = waiting;
  const free = countFree(rescue);
  if (!done.send && next && free) return { lesson: 'send', at: selected ? next : 'base' };
  if (!done.spin) return { lesson: 'spin', at: null };
  if (!done.zoom) return { lesson: 'zoom', at: null };
  if (!next || free) return null;
  // Everyone is out, and someone is still waiting.
  const out = rescue.ambulances.filter(canCommand);
  if (!done.redirect && number >= 2) {
    const better = out.find((one) => statusOf(one) === 'home') || out.find((one) => statusOf(one) === 'going' && one.goal.left > next.left + 12);
    if (better) return { lesson: 'redirect', at: selected === better ? next : better };
  }
  if (!done.boot && number >= 4 && next.left < 24) {
    const full = out.find((one) => statusOf(one) === 'carrying' && one.patient.left > next.left + 8);
    if (full) return { lesson: 'boot', at: selected === full ? 'boot' : full };
  }
  return null;
}

// A right-hand Quest controller with one part lit, in a square of 100. From the owner's earlier game.
const CONTROLLER = {
  body: 'M17 57A33 33 0 1 1 74 80L76 99H50L49 90A33 33 0 0 1 17 57Z',
  trigger: 'M25 20Q25 2 40 2H60Q75 2 75 20Q50 13 25 20Z',
  triggerLit: 'M17 25Q17 0 38 0H62Q83 0 83 25Q50 13 17 25Z',
  grip: 'M12 71Q12 66 17 66H24Q29 66 31 71L36 88Q37 95 30 95H20Q12 95 12 87Z',
};
const LIT = '#ffd23f';
function paintController(pen, part) {
  const fill = (colour, path) => { pen.fillStyle = colour; pen.fill(new Path2D(path)); };
  const dot = (colour, x, y, radius) => { pen.fillStyle = colour; pen.beginPath(); pen.arc(x, y, radius, 0, 7); pen.fill(); };
  if (part !== 'trigger') fill('#7d879b', CONTROLLER.trigger);
  fill('#7d879b', CONTROLLER.grip);
  fill('#46516a', CONTROLLER.body);
  dot('#7d879b', 39, 42, 7);
  dot('#7d879b', 55, 66, 7);
  if (part === 'stick') { dot('#10182a', 70, 42, 19); dot(LIT, 70, 42, 15); } else dot('#2a3246', 70, 42, 9);
  if (part === 'trigger') fill(LIT, CONTROLLER.triggerLit);
}
function paintMouse(pen, part) {
  pen.fillStyle = '#46516a';
  pen.beginPath();
  pen.roundRect(22, 4, 56, 92, 28);
  pen.fill();
  if (part === 'left') {
    pen.fillStyle = LIT;
    pen.fill(new Path2D('M48 4 V44 H22 V32 A28 28 0 0 1 48 4 Z'));
  }
  pen.strokeStyle = '#10182a';
  pen.lineWidth = 3;
  pen.stroke(new Path2D('M50 4 V44 M22 44 H78'));
  pen.fillStyle = part === 'wheel' ? LIT : '#7d879b';
  pen.beginPath();
  pen.roundRect(44, 16, 12, 22, 6);
  pen.fill();
}

// kind: spin, zoom or press. The finger tip of a press is at the bottom, in the middle.
function paintHint(pen, wide, high, kind, isVr) {
  pen.scale(wide / 200, wide / 200);
  pen.lineJoin = pen.lineCap = 'round';
  const device = (x, y, size, part) => {
    pen.save();
    pen.translate(x, y);
    pen.scale(size / 100, size / 100);
    if (isVr) paintController(pen, part); else paintMouse(pen, part);
    pen.restore();
  };
  pen.fillStyle = '#141e32';
  pen.strokeStyle = LIT;
  pen.lineWidth = 5;
  pen.beginPath();
  pen.roundRect(kind === 'press' ? 45 : 5, 5, kind === 'press' ? 110 : 190, 120, 26);
  pen.fill();
  pen.stroke();
  pen.fillStyle = '#fff';
  if (kind === 'press') {
    device(55, 20, 90, isVr ? 'trigger' : 'left');
    pen.strokeStyle = '#10182a';
    pen.lineWidth = 6;
    const hand = new Path2D('M91 236 V188 q0 -8 -8 -8 h-14 q-9 0 -9 -10 v-26 q0 -12 13 -12 h54 q13 0 13 13 v30 q0 8 -9 8 h-13 v53 q0 9 -13 9 t-14 -9 z');
    pen.fill(hand);
    pen.stroke(hand);
    pen.lineWidth = 4;
    pen.stroke(new Path2D('M118 183 v-16 M129 181 v-14'));
    return;
  }
  device(55, 20, 90, isVr ? 'stick' : kind === 'spin' ? 'left' : 'wheel');
  if (kind === 'spin') pen.fill(new Path2D('M14 65 l24 -22 v44 z M186 65 l-24 -22 v44 z'));
  else pen.fill(new Path2D('M26 56 l-16 0 l16 -26 l16 26 z M26 74 l-16 0 l16 26 l16 -26 z M174 56 l-16 0 l16 -26 l16 26 z M174 74 l-16 0 l16 26 l16 -26 z'));
}

if (typeof module !== 'undefined') module.exports = { LESSONS, chooseHint };
