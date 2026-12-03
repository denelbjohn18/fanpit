export const ARENA_WIDTH = 900;
export const ARENA_HEIGHT = 660;
export const ARENA_X = 450;
export const ARENA_Y = 334;

const TAU = Math.PI * 2;

export function fanRadius(percentile: number): number {
  return 112 + 170 * Math.log10(1 + 1000 * percentile) / Math.log10(100001);
}

type Point = [number, number];

function polygon(ctx: CanvasRenderingContext2D, points: Point[], fill: string, stroke?: string, width = 1) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function line(ctx: CanvasRenderingContext2D, points: Point[], color: string, width = 1) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, fill?: string, stroke?: string, width = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function regularPolygon(x: number, y: number, radius: number, sides: number): Point[] {
  return Array.from({ length: sides }, (_, index) => {
    const angle = (index + 0.5) * TAU / sides;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });
}

function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function tint(color: string, opacity: number) {
  return /^#[0-9a-f]{6}$/i.test(color) ? color + Math.round(255 * opacity).toString(16).padStart(2, "0") : color;
}

function drawRig(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, accent: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  polygon(ctx, [[-34, -17], [34, -17], [34, 17], [-34, 17]], "#101010", "#87816a");
  ctx.fillStyle = "#5b584b";
  ctx.fillRect(-29, -13, 58, 3);
  ctx.fillRect(-29, 10, 58, 3);
  for (let a = -28; a < 25; a += 11) {
    line(ctx, [[a, 12], [a + 10, -11], [a + 10, 12]], "#827c64");
  }
  for (const px of [-23, 0, 23]) {
    circle(ctx, px, 0, 3, accent);
  }
  ctx.restore();
}

function drawPerformer(ctx: CanvasRenderingContext2D, accent: string) {
  ctx.save();
  ctx.translate(ARENA_X, ARENA_Y - 4);
  ctx.rotate(-0.33);
  // This oblique little stencil keeps the stage readable as a live performance.
  ctx.beginPath();
  ctx.ellipse(-1, 25, 30, 10, 0, 0, TAU);
  ctx.fillStyle = "#10100f";
  ctx.fill();
  line(ctx, [[-7, 7], [-12, 24], [-23, 27]], "#e8dec2", 8);
  line(ctx, [[5, 7], [13, 24], [22, 27]], "#e8dec2", 8);
  line(ctx, [[-13, -11], [-23, -4], [-32, -13]], "#edd5b0", 8);
  line(ctx, [[11, -10], [21, -18], [21, -28]], "#edd5b0", 8);
  polygon(ctx, [[-13, -17], [11, -16], [18, -3], [11, 13], [-12, 11], [-17, -2]], accent, "#111210", 3);
  line(ctx, [[-9, -12], [0, 1], [11, -12]], "#111210", 1.8);
  circle(ctx, 0, -25, 9, "#d0a67e", "#111210", 2.5);
  polygon(ctx, [[-9, -26], [-7, -31], [2, -35], [9, -29], [12, -26], [0, -25]], "#f4edcf", "#111210", 1.8);
  line(ctx, [[20, -28], [24, -35]], "#0c0c0c", 4);
  circle(ctx, 24, -36, 2.5, "#ece8d9");
  ctx.restore();
}

export function drawArena(canvas: HTMLCanvasElement, accent: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(canvas.width / ARENA_WIDTH, 0, 0, canvas.height / ARENA_HEIGHT, 0, 0);
  ctx.fillStyle = "#1a1916";
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  for (let x = 12; x < ARENA_WIDTH; x += 24) line(ctx, [[x, 0], [x, ARENA_HEIGHT]], "#24221c");
  for (let y = 12; y < ARENA_HEIGHT; y += 24) line(ctx, [[0, y], [ARENA_WIDTH, y]], "#24221c");

  const field = regularPolygon(ARENA_X, ARENA_Y, 312, 12);
  polygon(ctx, field.map(([x, y]) => [x + 4, y + 10]), "#10100f");
  polygon(ctx, field, "#25281f", "#64604d", 2);
  polygon(ctx, regularPolygon(ARENA_X, ARENA_Y, 305, 12), tint(accent, 0.07), "#424333", 1);
  circle(ctx, ARENA_X, ARENA_Y, 294, undefined, tint(accent, 0.42), 1);

  const bounds = [fanRadius(0.01), fanRadius(0.1), fanRadius(1), 289];
  bounds.slice().reverse().forEach((radius, index) => {
    circle(ctx, ARENA_X, ARENA_Y, radius, tint(accent, index % 2 === 0 ? 0.025 : 0.055));
  });

  for (const radius of bounds) {
    ctx.setLineDash([4, 6]);
    circle(ctx, ARENA_X, ARENA_Y, radius, undefined, tint(accent, 0.33));
    ctx.setLineDash([]);
  }

  for (const angle of [0, 60, 120, 180, 240, 300]) {
    ctx.save();
    ctx.translate(ARENA_X, ARENA_Y);
    ctx.rotate(angle * Math.PI / 180);
    ctx.fillStyle = "#26281f";
    ctx.fillRect(268, -13, 36, 26);
    line(ctx, [[282, -10], [295, 0], [282, 10]], tint(accent, 0.62), 1.6);
    line(ctx, [[275, -10], [288, 0], [275, 10]], tint(accent, 0.37), 1.2);
    ctx.restore();
  }

  const crowd = randomSequence(61521);
  const cloth = ["#8b8367", "#9c956f", "#d8cf98", "#5e6855", "#c1b690", "#8b9475", accent];
  for (let index = 0; index < 1080; index++) {
    const a = crowd() * TAU;
    const radius = Math.sqrt(104 ** 2 + (285 ** 2 - 104 ** 2) * crowd());
    if (radius > 271 && Math.abs(Math.sin(a * 3)) < 0.14) continue;
    const x = ARENA_X + radius * Math.cos(a);
    const y = ARENA_Y + radius * Math.sin(a);
    const size = 1.35 + crowd() * 1.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + Math.PI / 2 + crowd() * 0.6 - 0.3);
    ctx.globalAlpha = 0.34 + crowd() * 0.4;
    ctx.fillStyle = cloth[Math.floor(crowd() * cloth.length)];
    ctx.fillRect(-size, -size * 0.1, size * 2, size * 1.25);
    circle(ctx, 0, -size * 0.58, size * 0.48, crowd() < 0.62 ? "#e8d5a7" : "#9b775b");
    ctx.restore();
  }

  const rigSpacing = 102;
  drawRig(ctx, ARENA_X - rigSpacing, ARENA_Y - rigSpacing, Math.PI / 4, accent);
  drawRig(ctx, ARENA_X + rigSpacing, ARENA_Y - rigSpacing, -Math.PI / 4, accent);
  drawRig(ctx, ARENA_X - rigSpacing, ARENA_Y + rigSpacing, -Math.PI / 4, accent);
  drawRig(ctx, ARENA_X + rigSpacing, ARENA_Y + rigSpacing, Math.PI / 4, accent);

  circle(ctx, ARENA_X, ARENA_Y, 99, "#27281f", "#13130f", 3);
  circle(ctx, ARENA_X + 3, ARENA_Y + 5, 86, "#151512", "#0d0d0d", 4);
  circle(ctx, ARENA_X, ARENA_Y, 85, "#454638", "#b5ac85", 1);
  circle(ctx, ARENA_X, ARENA_Y, 79, "#303126", accent, 2);

  ctx.save();
  ctx.beginPath();
  ctx.arc(ARENA_X, ARENA_Y, 77, 0, TAU);
  ctx.clip();
  for (let i = -70; i <= 70; i += 12) {
    line(ctx, [[ARENA_X - 83, ARENA_Y + i], [ARENA_X + 83, ARENA_Y + i]], "#454536");
  }
  circle(ctx, ARENA_X, ARENA_Y, 51, undefined, "#898363", 1);
  circle(ctx, ARENA_X, ARENA_Y, 47, tint(accent, 0.12), "#9d976e", 0.7);
  ctx.restore();

  for (let index = 0; index < 30; index++) {
    const angle = index / 30 * TAU;
    circle(ctx, ARENA_X + Math.cos(angle) * 92, ARENA_Y + Math.sin(angle) * 92, 2, index % 3 === 0 ? accent : "#8c8767");
  }

  ctx.fillStyle = "#161613";
  ctx.fillRect(ARENA_X - 29, ARENA_Y - 66, 58, 14);
  ctx.strokeStyle = "#8e8769";
  ctx.strokeRect(ARENA_X - 29, ARENA_Y - 66, 58, 14);
  for (const dx of [-17, 17]) {
    circle(ctx, ARENA_X + dx, ARENA_Y - 59, 4, "#525146", accent);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(ARENA_X - 4, ARENA_Y - 61, 8, 4);
  drawPerformer(ctx, accent);

  for (const sign of [{ x: 56, y: 63, n: "N" }, { x: 844, y: 595, n: "S" }]) {
    const { x, y, n } = sign;
    circle(ctx, x, y, 21, "#24231c", "#78735b");
    line(ctx, [[x - 11, y], [x + 11, y]], "#797359");
    line(ctx, [[x, y - 11], [x, y + 11]], "#797359");
    polygon(ctx, [[x, y - 12], [x + 5, y + 5], [x, y + 2], [x - 5, y + 5]], accent);
    ctx.fillStyle = "#b3ab8b";
    ctx.font = "700 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(n, x, y + 36);
  }
}
