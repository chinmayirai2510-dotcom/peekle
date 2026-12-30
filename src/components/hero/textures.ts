import { CanvasTexture, SRGBColorSpace } from 'three';

const HEAD = '"Bricolage Grotesque", sans-serif';
const BODY = '"Plus Jakarta Sans", sans-serif';
type Ctx = CanvasRenderingContext2D;

function make(w: number, h: number, draw: (c: Ctx) => void) {
  const el = document.createElement('canvas');
  const k = window.innerWidth < 600 ? 1.5 : 2;
  el.width = w * k;
  el.height = h * k;
  const c = el.getContext('2d')!;
  c.scale(k, k);
  c.textAlign = 'center';
  draw(c);
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function text(c: Ctx, s: string, x: number, y: number, size: number, color: string, font = BODY, weight = 600) {
  c.fillStyle = color;
  c.font = `${weight} ${size}px ${font}`;
  c.fillText(s, x, y);
}

function plum(c: Ctx) {
  const g = c.createLinearGradient(0, 0, 768, 1152);
  g.addColorStop(0, '#7a2d6b');
  g.addColorStop(1, '#3d1238');
  c.fillStyle = g;
  c.fillRect(0, 0, 768, 1152);
  c.fillStyle = 'rgba(255,255,255,.14)';
  for (let x = 0; x < 768; x += 24) {
    c.fillRect(x, 0, 10, 74);
    c.fillRect(x, 1078, 10, 74);
  }
}

export const front = () => make(768, 1152, (c) => {
  plum(c);
  text(c, 'Oat & Honey', 384, 390, 108, '#faf6ef', HEAD, 800);
  text(c, 'Crunch bites', 384, 480, 66, '#f2c36b', HEAD, 700);
  c.fillStyle = '#e8a94a';
  for (const [x, y] of [[270, 700], [420, 650], [500, 790], [340, 830]]) {
    c.beginPath();
    c.arc(x, y, 82, 0, Math.PI * 2);
    c.fill();
  }
  text(c, 'Example snack, 120 g', 384, 1010, 36, '#faf6ef');
});

export const back = () => make(768, 1152, (c) => {
  plum(c);
  c.fillStyle = '#fff';
  c.fillRect(184, 790, 400, 230);
  c.fillStyle = '#17101a';
  for (let x = 214, i = 0; x < 550; i++) {
    const w = 4 + ((i * 7) % 3) * 4;
    c.fillRect(x, 815, w, 150);
    x += w + 7;
  }
  text(c, '0 00000 00000 0', 384, 1002, 30, '#17101a');
});

// name, icon tint, allergen word to highlight
const ROWS = [
  ['Wheat flour', '#fbe8bd', 'Wheat'],
  ['Sugar', '#f9dbe8', ''],
  ['Milk solids', '#dbe8ff', 'Milk'],
  ['Soy lecithin', '#e6efc4', 'Soy'],
] as const;
const rowY = (i: number) => 212 + i * 108;

function oval(c: Ctx, x: number, y: number, rx: number, ry: number, turn: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  c.fill();
}

function icon(c: Ctx, i: number, y: number) {
  const x = 100;
  if (i === 0) {
    c.fillStyle = '#a86f12';
    c.fillRect(x - 2, y - 8, 4, 36);
    for (const dy of [-6, 8]) {
      oval(c, x - 10, y + dy, 7, 13, -0.6, '#d18f1f');
      oval(c, x + 10, y + dy, 7, 13, 0.6, '#d18f1f');
    }
    oval(c, x, y - 18, 7, 13, 0, '#d18f1f');
  } else if (i === 1) {
    c.save();
    c.translate(x, y);
    c.rotate(0.3);
    c.fillStyle = '#c2487c';
    c.beginPath();
    c.roundRect(-18, -18, 36, 36, 7);
    c.fill();
    c.restore();
  } else if (i === 2) {
    c.fillStyle = '#3f72d8';
    c.beginPath();
    c.moveTo(x, y - 27);
    c.bezierCurveTo(x + 8, y - 12, x + 19, y - 2, x + 19, y + 8);
    c.arc(x, y + 8, 19, 0, Math.PI);
    c.bezierCurveTo(x - 19, y - 2, x - 8, y - 12, x, y - 27);
    c.fill();
  } else {
    oval(c, x - 9, y + 7, 17, 14, -0.5, '#7f9424');
    oval(c, x + 11, y - 9, 17, 14, -0.5, '#9cb22f');
  }
}

export const label = () => make(768, 640, (c) => {
  c.fillStyle = '#fffdf8';
  c.beginPath();
  c.roundRect(0, 0, 768, 640, 44);
  c.fill();
  c.textAlign = 'left';
  text(c, 'Ingredients', 60, 108, 72, '#3d1238', HEAD, 800);
  c.fillStyle = '#3d1238';
  c.fillRect(60, 138, 648, 6);
  ROWS.forEach(([name, tint], i) => {
    const y = rowY(i);
    oval(c, 100, y, 40, 40, 0, tint);
    icon(c, i, y);
    text(c, name, 172, y + 21, 60, '#17101a');
    if (i < 3) {
      c.fillStyle = '#eadfe6';
      c.fillRect(172, y + 53, 536, 2);
    }
  });
});

export const tag = (word: string) => make(384, 160, (c) => {
  c.fillStyle = '#6c3fd1';
  c.beginPath();
  c.roundRect(4, 4, 376, 152, 76);
  c.fill();
  text(c, word, 192, 106, 72, '#fff', HEAD, 700);
});

export const card = () => make(768, 640, (c) => {
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(384, 44); c.lineTo(456, 168); c.lineTo(312, 168);
  c.fill();
  text(c, '!', 384, 156, 84, '#b3261e', HEAD, 800);
  text(c, 'Example:', 384, 250, 48, '#ffe4e0');
  text(c, 'contains selected', 384, 336, 70, '#fff', HEAD, 800);
  text(c, 'allergens', 384, 414, 70, '#fff', HEAD, 800);
  ['Wheat', 'Milk', 'Soy'].forEach((w, i) => {
    c.fillStyle = '#fff';
    c.beginPath();
    c.roundRect(84 + i * 212, 480, 176, 80, 40);
    c.fill();
    text(c, w, 172 + i * 212, 534, 44, '#8f1d17', HEAD, 800);
  });
});

/** Highlighter strokes as [x, y, width] in label units. */
export function markRects() {
  const c = document.createElement('canvas').getContext('2d')!;
  c.font = `600 60px ${BODY}`;
  return ROWS.flatMap(([, , word], i) => {
    if (!word) return [];
    const w = c.measureText(word).width + 20;
    return [[((162 + w / 2) / 768 - 0.5) * 1.2, 0.5 - rowY(i) / 640, (w / 768) * 1.2]];
  });
}

export const glow = () => make(16, 128, (c) => {
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(139,92,246,0)');
  g.addColorStop(0.5, 'rgba(139,92,246,.75)');
  g.addColorStop(1, 'rgba(139,92,246,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 16, 128);
});

export const shadow = () => make(256, 256, (c) => {
  c.shadowColor = '#000';
  c.shadowBlur = 60;
  // The square is drawn off canvas, so only its blurred shadow shows.
  c.shadowOffsetX = c.canvas.width;
  c.fillRect(48 - 256, 48, 160, 160);
});

export const bars = () => make(336, 150, (c) => {
  c.fillStyle = '#8b3dff';
  for (let x = 0, i = 0; x < 336; i++) {
    const w = 4 + ((i * 7) % 3) * 4;
    c.fillRect(x, 0, w, 150);
    x += w + 7;
  }
});
