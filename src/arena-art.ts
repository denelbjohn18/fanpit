export const ARENA_WIDTH = 900;
export const ARENA_HEIGHT = 660;
export const ARENA_X = 450;
export const ARENA_Y = 334;

const PERFORMER_Y = ARENA_Y + 25;
const TAU = Math.PI * 2;
const INK = "#292b23";
const GROUND = "#c6c6a5";
const CLOTHES = ["#748565", "#73958a", "#e7d5a9", "#ab735f", "#9881a4", "#7c96a8", "#c49365", "#666e56", "#d3ad83"];
const SKIN = ["#f3d5ad", "#dfac82", "#bc845f", "#926347", "#704a3c"];
const HAIR = ["#382b27", "#2f3029", "#694c3b", "#987050", "#cab181"];
const TROUSERS = ["#4d5549", "#555a66", "#736458", "#5d5d49"];

type Point = readonly [number, number];
type Painter = CanvasRenderingContext2D;
type Random = () => number;

interface Viewport {
  width: number;
  height: number;
  artWidth: number;
}

// Clockwise outline of the truss and platform, including their strokes.
const stageOutline: readonly Point[] = [
  [-118, -97], [118, -97], [132, -19], [132, 41], [92, 73],
  [-93, 73], [-130, 43], [-130, -17],
];
const stageEdges = stageOutline.map(([x, y], index) => {
  const [endX, endY] = stageOutline[(index + 1) % stageOutline.length];
  const length = Math.hypot(endX - x, endY - y);
  return { x, y, normalX: (endY - y) / length, normalY: (x - endX) / length };
});

export function fanRadius(percentile: number): number {
  return 112 + 170 * Math.log10(1 + 1000 * percentile) / Math.log10(100001);
}

export function stageClearance(x: number, y: number, halfWidth = 0, aboveFeet = 0, belowFeet = 0): number {
  let clearance = -Infinity;
  for (const edge of stageEdges) {
    const cornerX = x - ARENA_X - edge.x - Math.sign(edge.normalX) * halfWidth;
    const cornerY = y - ARENA_Y - edge.y + (edge.normalY > 0 ? -aboveFeet : belowFeet);
    clearance = Math.max(clearance, cornerX * edge.normalX + cornerY * edge.normalY);
  }
  return clearance;
}

export function fanStageClearance(x: number, y: number, scale: number): number {
  // Include raised hands, hair, shoes and the full range of fan lean.
  return stageClearance(x, y, 14 * scale + 1, 28 * scale + 1, 4 * scale + 1);
}

function path(ctx: Painter, points: readonly Point[]) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
}

function polygon(ctx: Painter, points: readonly Point[], fill: string | CanvasGradient, outline?: number) {
  path(ctx, points);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline) {
    ctx.lineWidth = outline;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

function line(ctx: Painter, points: readonly Point[], color: string, width = 1) {
  path(ctx, points);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function oval(ctx: Painter, x: number, y: number, a: number, b: number, fill: string, outline?: number) {
  ctx.beginPath();
  ctx.ellipse(x, y, a, b, 0, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = outline;
    ctx.stroke();
  }
}

function randomSequence(seed: number): Random {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function pick<T>(values: readonly T[], random: Random) {
  return values[Math.floor(random() * values.length)];
}

function limb(ctx: Painter, points: readonly Point[], color: string, width: number) {
  line(ctx, points, INK, width + 1.65);
  line(ctx, points, color, width);
}

const POSES = [
  [[-4, -13], [-8, -10], [-9, -6], [4, -13], [8, -10], [8, -6]],
  [[-4, -13], [-8, -16], [-10, -21], [4, -13], [7, -10], [8, -7]],
  [[-4, -13], [-7, -11], [-8, -7], [4, -13], [8, -17], [9, -23]],
  [[-4, -13], [-8, -12], [-10, -16], [4, -13], [7, -11], [10, -15]],
] as const;

function drawFan(ctx: Painter, x: number, y: number, scale: number, accent: string, random: Random) {
  const skin = pick(SKIN, random);
  const hair = pick(HAIR, random);
  const shirt = random() < .05 ? accent : pick(CLOTHES, random);
  const pants = pick(TROUSERS, random);
  const towardX = ARENA_X - x;
  const towardY = (PERFORMER_Y - y) / .78;
  const distance = Math.hypot(towardX, towardY);
  const turn = towardX / distance;
  const front = towardY / distance;
  const showsFace = front > -.35;
  const hat = random();
  const lean = (random() - .5) * .2;
  const stand = (random() - .5) * 3;
  const [left, leftElbow, leftHand, right, rightElbow, rightHand] = pick(POSES, random);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  oval(ctx, 2, 1, 8, 2.2, "#51523a38");
  ctx.rotate(lean);

  limb(ctx, [[-2.4, -7], [-3.4, -3], [-5.6 + stand, 0]], pants, 3.2);
  limb(ctx, [[2.1, -7], [3.5, -3], [5.2 + stand, 0]], pants, 3.2);
  line(ctx, [[-6 + stand, .1], [-3.4 + stand, .1]], INK, 2);
  line(ctx, [[4 + stand, .1], [6.7 + stand, -.2]], INK, 2);
  limb(ctx, [left, leftElbow, leftHand], skin, 2.25);
  limb(ctx, [right, rightElbow, rightHand], skin, 2.25);
  polygon(ctx, [[-3, -16], [3.1, -16], [6.5, -13], [5, -10], [4.5, -7], [-4.7, -7], [-5, -10], [-6.4, -13]], shirt, 1.25);
  line(ctx, [[-2.4, -15.3], [turn, showsFace ? -14 : -15.6], [2.3, -15.1]], "#403b3277", .8);

  oval(ctx, turn * .55, -20, 4.3, 4.6, skin, 1.2);
  if (!showsFace) oval(ctx, turn * .55, -21, 4.35, 4.25, hair, 1);
  if (hat < .17) {
    oval(ctx, -.8 * turn, -22.1, 4.7, 3.4, hair, .8);
    for (const offset of [-2.6, .1, 2.7]) oval(ctx, offset - .5 * turn, -24.4, 1.8, 1.7, hair);
  } else if (hat < .32) {
    oval(ctx, 0, -22.5, 4.7, 2.9, shirt, 1.05);
    if (showsFace) {
      const brim = turn * 2.8;
      line(ctx, [[brim - 3.2, -21.8], [brim + 3.2, -21.8]], INK, 1.5);
    } else {
      line(ctx, [[-1.6, -21.1], [1.6, -21.1]], INK, 1);
    }
  } else if (hat < .47) {
    oval(ctx, -2.1 * turn, -22, 3.5, 3.8, hair, .75);
    oval(ctx, -3.3 * turn, -25.3, 2, 1.7, hair, .65);
  } else {
    oval(ctx, -.7 * turn, -23, 4.15, 2.6, hair, .7);
  }

  if (showsFace) {
    const eyeCenter = turn * 2.1;
    if (front > .72) {
      oval(ctx, eyeCenter - 1.25, -19.5, .52, .66, INK);
      oval(ctx, eyeCenter + 1.25, -19.5, .52, .66, INK);
    } else {
      oval(ctx, eyeCenter + turn * .45, -19.5, .57, .72, INK);
    }
    line(ctx, [[eyeCenter - .55, -17.5], [eyeCenter + .55, -17.5]], "#58372d", .7);
  }
  ctx.restore();
}

function drawCrowd(ctx: Painter, accent: string, left: number, top: number, width: number, height: number) {
  const rowStep = 17;
  const columnStep = 20;
  for (let row = Math.floor(top / rowStep); row <= Math.ceil((top + height + 29) / rowStep); row++) {
    for (let column = Math.floor((left - 20) / columnStep); column <= Math.ceil((left + width + 20) / columnStep); column++) {
      const random = randomSequence(Math.imul(row + 921, 73856093) ^ Math.imul(column - 113, 19349663));
      const x = column * columnStep + (row % 2) * (columnStep / 2) + (random() - .5) * 13;
      const y = row * rowStep + (random() - .5) * 12;
      const scale = .69 + random() * .36;
      const clearance = fanStageClearance(x, y, scale);
      if (clearance <= 0) continue;

      // Draw the nearest rows in toward the stage while keeping every sprite clear.
      const pull = .8 * clearance * Math.max(0, 1 - clearance / (2 * rowStep));
      const distance = Math.hypot(ARENA_X - x, PERFORMER_Y - y);
      const approach = pull / distance;
      drawFan(ctx, x + (ARENA_X - x) * approach, y + (PERFORMER_Y - y) * approach, scale, accent, random);
    }
  }
}

function drawSpeaker(ctx: Painter, x: number, y: number, side: number, accent: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  polygon(ctx, [[-13, -32], [6, -37], [16, -32], [16, 0], [4, 6], [-13, 2]], "#232720", 1.7);
  polygon(ctx, [[6, -34], [15, -30], [15, -1], [6, 3]], "#525344", 1);
  polygon(ctx, [[-11, -29], [6, -33], [6, 2], [-11, 0]], "#383b30", 1.1);
  oval(ctx, -2.5, -20.5, 5.1, 5.8, "#171c17", 1);
  oval(ctx, -2.5, -8, 6, 6, "#171c17", 1);
  oval(ctx, -2.5, -20.5, 2, 2.4, "#696b54");
  oval(ctx, -2.5, -8, 2.7, 2.7, "#696b54");
  line(ctx, [[-10, -28], [-6, -29]], accent, 1.5);
  ctx.restore();
}

function drawRig(ctx: Painter, accent: string) {
  const truss = "#454638";
  const edge = "#9c9880";
  for (const x of [-104, 104]) {
    polygon(ctx, [[x - 8, -84], [x + 8, -84], [x + 8, -39], [x - 8, -36]], truss, 1.7);
    for (let y = -77; y <= -46; y += 10) line(ctx, [[x - 5, y - 4], [x + 5, y + 2], [x - 5, y + 6]], edge, 1);
  }
  polygon(ctx, [[-111, -94], [111, -94], [117, -89], [109, -83], [-109, -83], [-117, -89]], "#292e25", 2);
  for (let x = -102; x <= 93; x += 15) line(ctx, [[x, -85], [x + 6, -91], [x + 12, -85]], edge, .95);

  const foil = ctx.createLinearGradient(-100, 0, 109, 0);
  foil.addColorStop(0, "#b9a4d9");
  foil.addColorStop(.28, "#a6d2cb");
  foil.addColorStop(.51, "#f3e1bb");
  foil.addColorStop(.71, accent);
  foil.addColorStop(1, "#b9a4d9");
  polygon(ctx, [[-107, -96], [107, -96], [109, -93], [-109, -93]], foil);

  for (const x of [-85, -61, 61, 85]) {
    polygon(ctx, [[x - 3.5, -83], [x + 3.5, -83], [x + 3, -77], [x - 3, -77]], "#3c3e30", 1);
    line(ctx, [[x - 2, -77], [x + 2, -77]], accent, 1.7);
  }
}

function drawStage(ctx: Painter, accent: string) {
  ctx.save();
  ctx.translate(ARENA_X, ARENA_Y);
  const deck = [[-126, -16], [-101, -56], [96, -56], [128, -19], [123, 25], [89, 56], [-92, 56], [-128, 27]] as const;

  polygon(ctx, deck.map(([x, y]) => [x + 2, y + 15]), "#4b4d3e", 2);
  polygon(ctx, [[-128, 27], [-92, 56], [89, 56], [123, 25], [125, 40], [91, 71], [-90, 71], [-126, 42]], "#66604e", 2);
  polygon(ctx, deck, "#f1e7cb", 2.4);

  ctx.save();
  path(ctx, deck);
  ctx.closePath();
  ctx.clip();
  polygon(ctx, [[-115, -31], [-102, -52], [96, -52], [114, -31], [92, -23], [-97, -21]], "#d8ccaa");
  for (let y = -41; y <= 56; y += 9) line(ctx, [[-128, y], [128, y]], "#9d906741", .8);
  for (let x = -123; x < 125; x += 7) {
    line(ctx, [[x, 44], [x + 14, 55]], "#6c695529", .8);
  }
  polygon(ctx, [[-110, -19], [-90, -46], [88, -46], [110, -20], [105, 28], [78, 46], [-75, 46], [-110, 22]], "#fff3ce29");
  oval(ctx, 0, 25, 64, 18, "#d2c49b63");
  ctx.beginPath();
  ctx.ellipse(0, 25, 57, 15, 0, 0, TAU);
  ctx.strokeStyle = "#b9a87a";
  ctx.lineWidth = 1.15;
  ctx.stroke();
  ctx.restore();

  drawRig(ctx, accent);
  drawSpeaker(ctx, -111, 8, 1, accent);
  drawSpeaker(ctx, 111, 8, -1, accent);
  line(ctx, [[-89, 61], [86, 61]], "#bbb291", 1.5);
  for (const x of [-80, -69, 68, 79]) oval(ctx, x, 66, 2.7, 1.5, accent);
  ctx.restore();
}

export function drawArena(canvas: HTMLCanvasElement, accent: string, viewport?: Viewport, showSpotRings = false) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height, artWidth } = viewport ?? { width: ARENA_WIDTH, height: ARENA_HEIGHT, artWidth: ARENA_WIDTH };
  if (width <= 0 || height <= 0 || artWidth <= 0) return;
  const worldWidth = width * ARENA_WIDTH / artWidth;
  const worldHeight = height * ARENA_WIDTH / artWidth;
  const left = (ARENA_WIDTH - worldWidth) / 2;
  const top = (ARENA_HEIGHT - worldHeight) / 2;
  const scaleX = canvas.width / worldWidth;
  const scaleY = canvas.height / worldHeight;

  ctx.setTransform(scaleX, 0, 0, scaleY, -left * scaleX, -top * scaleY);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.fillStyle = GROUND;
  ctx.fillRect(left, top, worldWidth, worldHeight);
  ctx.fillStyle = "#5c644235";
  for (let y = Math.floor(top / 6) * 6; y <= top + worldHeight; y += 6) {
    for (let x = Math.floor(left / 6) * 6; x <= left + worldWidth; x += 6) ctx.fillRect(x + (y % 12) / 2, y, .9, .8);
  }

  oval(ctx, ARENA_X + 4, ARENA_Y + 28, 133, 47, "#41462e59");
  drawCrowd(ctx, accent, left, top, worldWidth, worldHeight);
  if (showSpotRings) {
    ctx.save();
    ctx.setLineDash([12, 8]);
    for (const radius of [176, 227, 278]) {
      ctx.beginPath();
      ctx.ellipse(ARENA_X, ARENA_Y, radius, radius * .78, 0, 0, TAU);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#292b23b3";
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#f3ead4e6";
      ctx.stroke();
    }
    ctx.restore();
  }
  drawStage(ctx, accent);
}
