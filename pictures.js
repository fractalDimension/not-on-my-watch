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

// lit: 'left-right', 'up-down', 'around', 'press' for the stick, 'trigger', or the letter on a button.
function drawController(ctx, lit, isRight, x, y, size) {
  ctx.save();
  ctx.translate(x + (isRight ? 0 : size), y);
  ctx.scale((isRight ? 1 : -1) * size / 100, size / 100);
  const fill = (colour, path) => { ctx.fillStyle = colour; ctx.fill(new Path2D(path)); };
  fill(lit === 'trigger' ? LIT : DIM, ICON.trigger);
  fill(DIM, ICON.grip);
  fill('#46526e', ICON.body);
  for (const part of ['upper', 'lower']) dot(ctx, DIM, ICON[part], 7);
  const button = { A: 'lower', B: 'upper' }[lit];
  const isStick = !button && lit !== 'trigger';
  dot(ctx, isStick ? LIT : DIM, ICON.stick, isStick ? 14 : 9);
  if (button) {
    dot(ctx, LIT, ICON[button], 17);
    ctx.translate(...ICON[button]);
    ctx.fillStyle = '#1a2136';
    ctx.font = `800 26px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lit, 0, 2);
  } else if (isStick) {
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
  pin(ctx) {
    ctx.beginPath();
    ctx.moveTo(50, 30);
    ctx.lineTo(50, 90);
    ctx.stroke();
    dot(ctx, '#ff4d6d', [50, 26], 20);
  },
  phone(ctx) {
    ctx.save();
    ctx.translate(50, 50);
    ctx.rotate(-0.8);
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.arc(0, 24, 38, Math.PI * 1.17, Math.PI * 1.83);
    ctx.stroke();
    for (const side of [-1, 1]) ctx.fillRect(side * 34 - 12, 4, 24, 20);
    ctx.restore();
  },
  pause(ctx) {
    ctx.fillRect(28, 20, 14, 60);
    ctx.fillRect(58, 20, 14, 60);
  },
};

const BOARD = [
  ['trigger', true, 'pin'], ['left-right', true, 'spin'], ['up-down', true, 'zoom'], ['around', false, 'slide'],
  ['trigger', true, 'phone'], ['B', true, 'whole'], ['A', true, 'fresh', '1 s'], ['press', true, 'pause'],
];

function tile(ctx, colour, x, y, wide, high, round) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, wide, high, round);
  ctx.fill();
}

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

const paintBoard = () => picture(1024, 704, (ctx) => {
  tile(ctx, '#141e32', 0, 0, 1024, 704, 40);
  BOARD.forEach(([lit, isRight, result, note], i) => {
    const [middle, y] = [128 + (i % 4) * 256, i < 4 ? 0 : 352];
    drawController(ctx, lit, isRight, middle - 72, y + 34, 160);
    drawResult(ctx, result, middle - (note ? 82 : 48), y + 224, 96);
    if (!note) return;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 48px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(note, middle + 26, y + 274);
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

// ---------------------------------------------------------------- panels that change during a case

const INK = '#1a2136';
const PAPER = '#f6f2e7';
const GOOD = '#1f9d57';
const BAD = '#d63d3d';

// The same canvas is shown on the page of a laptop and on a board in the headset.
class Panel {
  constructor(wide, high, metres) {
    this.texture = picture(wide, high, () => {});
    this.canvas = this.texture.image;
    this.ctx = this.canvas.getContext('2d');
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(metres, metres * high / wide), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true }));
    this.shown = null;
  }

  // Paints only when `key` is another one than last time.
  paint(key, draw) {
    if (key === this.shown) return;
    this.shown = key;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    draw(this.ctx, this.canvas.width, this.canvas.height);
    this.texture.needsUpdate = true;
  }
}

function writeLines(ctx, text, x, y, wide, high) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = `${lines[lines.length - 1]} ${word}`.trim();
    if (ctx.measureText(longer).width > wide) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  lines.forEach((line, i) => ctx.fillText(line, x, y + (i - (lines.length - 1) / 2) * high));
}

function drawShirt(ctx, colour, size) {
  ctx.save();
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = colour;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  const shape = new Path2D('M36 16Q50 28 64 16L92 32L82 52L73 47V86H27V47L18 52L8 32Z');
  ctx.fill(shape);
  ctx.stroke(shape);
  ctx.restore();
}
// Pictures of things in town come from the models themselves (`icons`); shirts are painted.
function drawIcon(ctx, icons, shirts, name, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, size * 0.14);
  ctx.clip();
  if (icons[name]) ctx.drawImage(icons[name], 0, 0, size, size);
  else {
    ctx.fillStyle = '#b9d3e6';
    ctx.fillRect(0, 0, size, size);
    drawShirt(ctx, shirts[name], size);
  }
  ctx.restore();
}
function drawIcons(ctx, icons, shirts, names, x, y, room) {
  const size = names.length > 1 ? (room - 10) / 2 : room;
  names.forEach((name, i) => {
    const isAlone = i === names.length - 1 && i % 2 === 0 && names.length > 1;
    drawIcon(ctx, icons, shirts, name, x + (isAlone ? (room - size) / 2 : (i % 2) * (size + 10)), y + (names.length === 2 ? size / 2 : Math.floor(i / 2) * (size + 10)), size);
  });
}

// The newest call in a speech bubble, and below it one card for each call: what it told, and the bonus for stopping there.
function drawCalls(ctx, { clues, heard, result }, { icons, shirts, bonuses, share, tally }) {
  tile(ctx, PAPER, 0, 0, 1200, 400, 44);
  ctx.beginPath();
  ctx.moveTo(1080, 398);
  ctx.lineTo(1140, 398);
  ctx.lineTo(1150, 424);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  if (result) {
    ctx.textAlign = 'left';
    ctx.fillStyle = result.isCaught ? GOOD : BAD;
    ctx.font = `800 96px ${FONT}`;
    ctx.fillText(result.isCaught ? 'CAUGHT!' : 'GOT AWAY', 44, 74);
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(result.total * share).toLocaleString('en-US'), 1156, 74);
    ctx.fillStyle = INK;
    ctx.font = `600 40px ${FONT}`;
    const away = Number.isFinite(result.distance) && !result.isLate ? `${result.blocks < 0.15 ? 'Right on the spot' : `${result.blocks.toFixed(1)} blocks away`}` : 'No pin confirmed';
    ctx.fillText(result.isCaught ? `${result.points.toLocaleString('en-US')} × ${result.bonus}` : '', 1156, 146);
    ctx.textAlign = 'left';
    ctx.fillText(away, 44, 146);
    ctx.font = `500 46px ${FONT}`;
    writeLines(ctx, result.quote, 44, 244, 1112, 56);
    ctx.font = `600 34px ${FONT}`;
    ctx.fillStyle = '#5b6680';
    ctx.fillText(`${tally.caught} of ${tally.cases} caught · ${tally.points.toLocaleString('en-US')} points so far`, 44, 356);
  } else if (heard) {
    const { text, pictures } = clues[heard - 1];
    drawIcons(ctx, icons, shirts, pictures, 36, 36, 328);
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.font = `600 58px ${FONT}`;
    writeLines(ctx, text, 400, 200, 770, 70);
  } else {
    ctx.textAlign = 'center';
    ctx.font = `600 58px ${FONT}`;
    ctx.fillText('All quiet in the neighborhood…', 600, 200);
  }
  clues.forEach(({ pictures }, i) => {
    const [x, isNow, isHeard] = [i * 242, i === heard - 1, i < heard];
    tile(ctx, isNow ? LIT : isHeard ? '#3a4867' : '#1c2740', x, 430, 232, 210, 26);
    if (isHeard) drawIcons(ctx, icons, shirts, pictures, x + 44, 440, 144);
    ctx.fillStyle = isNow ? INK : isHeard ? '#8492b0' : '#c9d2e6';
    ctx.textAlign = 'center';
    ctx.font = `800 ${isHeard ? 42 : 60}px ${FONT}`;
    ctx.fillText(`×${bonuses[i]}`, x + 116, isHeard ? 613 : 535);
  });
}

// The phone, with the time until the next call around it. After a case it becomes the button for the next one.
function drawPhone(ctx, { isDone, canCall, share, isLast }) {
  dot(ctx, '#141e32', [128, 128], 126);
  if (isDone) {
    dot(ctx, LIT, [128, 128], 108);
    ctx.fillStyle = INK;
    ctx.fill(new Path2D('M98 72L188 128L98 184Z'));
    return;
  }
  dot(ctx, canCall ? '#2f7d5b' : '#4a5568', [128, 128], 94);
  ctx.strokeStyle = isLast ? '#ff5c5c' : LIT;
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(128, 128, 110, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
  ctx.stroke();
  drawResult(ctx, 'phone', 68, 68, 120);
}

// Cold on one side, hot on the other. Without a pin the needle rests.
function drawDial(ctx, heat, isOn) {
  tile(ctx, '#141e32', 0, 0, 512, 300, 36);
  const colours = ['#3f8cff', '#59b7e8', '#c9cfd8', '#ffb347', '#ff7a2f', '#f0342c'];
  ctx.lineCap = 'butt';
  ctx.lineWidth = 58;
  ctx.globalAlpha = isOn ? 1 : 0.35;
  colours.forEach((colour, i) => {
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.arc(256, 252, 178, Math.PI * (1 + i / 6) + 0.015, Math.PI * (1 + (i + 1) / 6) - 0.015);
    ctx.stroke();
  });
  // A snowflake and a flame
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#a9d3ff';
  ctx.lineWidth = 6;
  for (let i = 0; i < 3; i++) {
    const [x, y] = [Math.cos(i * Math.PI / 3) * 24, Math.sin(i * Math.PI / 3) * 24];
    ctx.beginPath();
    ctx.moveTo(42 - x, 44 - y);
    ctx.lineTo(42 + x, 44 + y);
    ctx.stroke();
  }
  ctx.fillStyle = '#ff7a2f';
  ctx.fill(new Path2D('M470 14Q500 40 492 62Q486 80 468 80Q448 78 446 58Q446 44 456 36Q458 48 466 48Q476 40 470 14Z'));
  ctx.globalAlpha = 1;
  const angle = Math.PI * (1 + (isOn ? heat : 0) * 0.94 + 0.03);
  ctx.strokeStyle = isOn ? '#ffffff' : '#5b6680';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(256, 252);
  ctx.lineTo(256 + Math.cos(angle) * 170, 252 + Math.sin(angle) * 170);
  ctx.stroke();
  dot(ctx, isOn ? '#ffffff' : '#5b6680', [256, 252], 24);
}
