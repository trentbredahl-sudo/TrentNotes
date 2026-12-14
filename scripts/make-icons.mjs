// Draws the app icons as PNG files using only Node built-ins.
// Run: node scripts/make-icons.mjs   (writes public/icons/*.png)
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

const BG = [0x15, 0x17, 0x1a];
const DOT = [0x35, 0x3a, 0x42];
const NOTE = [0x3a, 0x40, 0x48];
const ACCENT = [0x7c, 0xc4, 0xff];
const SAGE = [0x3d, 0x4a, 0x40];
const SAGE_RING = [0x58, 0x6b, 0x5b];

/** Signed distance from point (x, y) to a rounded box. Negative inside. */
function roundBox(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const qx = Math.abs(x - cx) - ((x1 - x0) / 2 - r);
  const qy = Math.abs(y - cy) - ((y1 - y0) / 2 - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - r;
}

/** Colour at a point in unit space. `scale` shrinks the drawing toward the centre (for the maskable safe zone). */
function colourAt(ux, uy, scale) {
  const x = (ux - 0.5) / scale + 0.5;
  const y = (uy - 0.5) / scale + 0.5;
  const bubbles = [
    { box: [0.12, 0.18, 0.64, 0.42, 0.1], fill: NOTE, ring: ACCENT, ringW: 0.03 },
    { box: [0.36, 0.52, 0.88, 0.76, 0.1], fill: SAGE, ring: SAGE_RING, ringW: 0.018 },
  ];
  for (const b of bubbles) {
    const d = roundBox(x, y, ...b.box);
    if (d <= 0) return d > -b.ringW ? b.ring : b.fill;
  }
  // Dot grid on the canvas, like the app.
  const gx = x * 8 - Math.round(x * 8);
  const gy = y * 8 - Math.round(y * 8);
  if (Math.hypot(gx, gy) < 0.07) return DOT;
  return BG;
}

function render(size, scale) {
  const ss = 4; // 4x4 samples per pixel for smooth edges
  const px = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let pxi = 0; pxi < size; pxi++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = colourAt((pxi + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, scale);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const n = ss * ss;
      const o = (py * size + pxi) * 4;
      px[o] = Math.round(r / n);
      px[o + 1] = Math.round(g / n);
      px[o + 2] = Math.round(b / n);
      px[o + 3] = 255;
    }
  }
  return px;
}

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0; // no filter
    rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(outDir, { recursive: true });
const icons = [
  { name: 'icon-192.png', size: 192, scale: 0.86 },
  { name: 'icon-512.png', size: 512, scale: 0.86 },
  // Android crops maskable icons to a circle: keep the drawing inside the middle 80%.
  { name: 'icon-maskable-512.png', size: 512, scale: 0.66 },
];
for (const icon of icons) {
  writeFileSync(join(outDir, icon.name), png(icon.size, render(icon.size, icon.scale)));
  console.log('wrote', icon.name);
}
