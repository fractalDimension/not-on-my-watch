'use strict';
/* global THREE */
// Pictures painted once on a canvas: the board that shows what the controllers do, and the pause sign.

// A controller on a 100 by 100 square, as you see the right one in your hand. The left one is its mirror image.
const ICON = {
  body: 'M17 57A33 33 0 1 1 74 80L76 99H50L49 90A33 33 0 0 1 17 57Z',
  trigger: 'M25 20Q25 2 40 2H60Q75 2 75 20Q50 13 25 20Z',
  grip: 'M12 71Q12 66 17 66H24Q29 66 31 71L36 88Q37 95 30 95H20Q12 95 12 87Z',
  upper: [39, 42], lower: [55, 66], stick: [70, 42],
};
const LIT = '#ffc857';
const DIM = '#7d89a3';
const FONT = 'system-ui, sans-serif';

function dot(ctx, colour, [x, y], radius) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

// An arrow from one place to another. With `isDouble` it has a head at both ends.
function arrow(ctx, x0, y0, x1, y1, isDouble) {
  const angle = Math.atan2(y1 - y0, x1 - x0);
  const head = (x, y, a) => {
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
    for (const side of [-1, 1]) ctx.lineTo(x + Math.cos(a + side * 2.2) * 9, y + Math.sin(a + side * 2.2) * 9);
    ctx.fill();
  };
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  head(x1, y1, angle);
  if (isDouble) head(x0, y0, angle + Math.PI);
}

// lit: 'left-right', 'up-down', 'around', 'press' for the stick, or the letter on a button.
function drawController(ctx, lit, isRight, x, y, size) {
  ctx.save();
  ctx.translate(x + (isRight ? 0 : size), y);
  ctx.scale((isRight ? 1 : -1) * size / 100, size / 100);
  const fill = (colour, path) => { ctx.fillStyle = colour; ctx.fill(new Path2D(path)); };
  fill(DIM, ICON.trigger);
  fill(DIM, ICON.grip);
  fill('#46526e', ICON.body);
  for (const part of ['upper', 'lower']) dot(ctx, DIM, ICON[part], 7);
  const button = { A: 'lower', B: 'upper' }[lit];
  dot(ctx, button ? DIM : LIT, ICON.stick, button ? 9 : 14);
  if (button) {
    dot(ctx, LIT, ICON[button], 17);
    ctx.translate(...ICON[button]);
    ctx.fillStyle = '#1a2136';
    ctx.font = `800 26px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lit, 0, 2);
  } else {
    const [cx, cy] = ICON.stick;
    ctx.strokeStyle = ctx.fillStyle = LIT;
    ctx.lineWidth = 7;
    if (lit !== 'up-down' && lit !== 'press') arrow(ctx, cx - 30, cy, cx + 30, cy, true);
    if (lit === 'up-down' || lit === 'around') arrow(ctx, cx, cy - 30, cx, cy + 30, true);
    if (lit === 'press') {
      dot(ctx, '#1a2136', ICON.stick, 6);
      arrow(ctx, cx, cy - 46, cx, cy - 26);
    }
  }
  ctx.restore();
}

// What each does, on a 100 by 100 square: the table seen from above.
const RESULTS = {
  spin(ctx) {
    ctx.beginPath();
    ctx.ellipse(50, 56, 38, 22, 0, 0.5, Math.PI * 1.75);
    ctx.stroke();
    arrow(ctx, 74, 36, 82, 44);
    ctx.fillRect(38, 44, 24, 22);
  },
  zoom(ctx) {
    ctx.beginPath();
    ctx.arc(42, 42, 26, 0, Math.PI * 2);
    ctx.moveTo(61, 61);
    ctx.lineTo(86, 86);
    ctx.moveTo(30, 42);
    ctx.lineTo(54, 42);
    ctx.moveTo(42, 30);
    ctx.lineTo(42, 54);
    ctx.stroke();
  },
  slide(ctx) {
    arrow(ctx, 16, 50, 84, 50, true);
    arrow(ctx, 50, 16, 50, 84, true);
  },
  whole(ctx) {              // the table comes to you
    ctx.beginPath();
    ctx.ellipse(50, 26, 36, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    arrow(ctx, 50, 46, 50, 62);
    dot(ctx, '#ffffff', [50, 88], 10);
  },
  fresh(ctx) {              // another town: a die
    ctx.beginPath();
    ctx.roundRect(18, 18, 64, 64, 12);
    ctx.stroke();
    for (const at of [[36, 36], [64, 36], [50, 50], [36, 64], [64, 64]]) dot(ctx, '#ffffff', at, 6);
  },
  pause(ctx) {
    ctx.fillRect(28, 20, 14, 60);
    ctx.fillRect(58, 20, 14, 60);
  },
};

const BOARD = [
  ['left-right', true, 'spin'], ['up-down', true, 'zoom'], ['around', false, 'slide'],
  ['B', true, 'whole'], ['A', true, 'fresh', '1 s'], ['press', true, 'pause'],
];

function picture(wide, high, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = wide;
  canvas.height = high;
  const ctx = canvas.getContext('2d');
  ctx.lineCap = 'round';
  paint(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function drawResult(ctx, name, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  ctx.strokeStyle = ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 8;
  RESULTS[name](ctx);
  ctx.restore();
}

const paintBoard = () => picture(1536, 352, (ctx) => {
  ctx.fillStyle = '#141e32';
  ctx.beginPath();
  ctx.roundRect(0, 0, 1536, 352, 40);
  ctx.fill();
  BOARD.forEach(([lit, isRight, result, note], i) => {
    const middle = 128 + i * 256;
    drawController(ctx, lit, isRight, middle - 72, 24, 160);
    drawResult(ctx, result, middle - (note ? 82 : 48), 222, 96);
    if (!note) return;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 48px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(note, middle + 26, 272);
  });
});

// The pause sign: two bars, and below them how to go on.
const paintPause = (isVr) => picture(512, 512, (ctx) => {
  ctx.fillStyle = '#141e32';
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 512, 60);
  ctx.fill();
  drawResult(ctx, 'pause', 136, 20, 240);
  if (isVr) drawController(ctx, 'press', true, 156, 290, 190);
  else {
    ctx.fillStyle = LIT;
    ctx.beginPath();
    ctx.roundRect(196, 320, 120, 120, 24);
    ctx.fill();
    ctx.fillStyle = '#1a2136';
    ctx.font = `800 84px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', 256, 386);
  }
});
