// Generates src-tauri/app-icon.png (1024x1024) without any image dependency.
// Design: amber dot on the left, three rules to the right, on a dark rounded square.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const OUT = new URL("../src-tauri/app-icon.png", import.meta.url);
const SIZE = 1024;
const SS = 2;
const N = SIZE * SS;

const BG = [28, 28, 30];
const AMBER = [224, 164, 88];
const INK = [245, 245, 247];

function insideRoundRect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hw = (x1 - x0) / 2 - r;
  const hh = (y1 - y0) / 2 - r;
  const qx = Math.abs(x - cx) - hw;
  const qy = Math.abs(y - cy) - hh;
  const d = Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
  return d <= 0;
}

function insideCircle(x, y, cx, cy, r) {
  return Math.hypot(x - cx, y - cy) <= r;
}

function insideCapsule(x, y, x0, x1, y0, w) {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dy = y - y0;
  return Math.hypot(dx, dy) <= w / 2;
}

const px = new Float32Array(N * N * 4);

for (let j = 0; j < N; j++) {
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / SS;
    const y = (j + 0.5) / SS;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;

    if (insideRoundRect(x, y, 64, 64, 960, 960, 220)) {
      [r, g, b] = BG;
      a = 255;
    }
    if (insideCircle(x, y, 342, 524, 42)) {
      [r, g, b] = AMBER;
    }
    for (const ly of [452, 524, 596]) {
      if (insideCapsule(x, y, 448, 752, ly, 26)) {
        [r, g, b] = INK;
      }
    }

    const o = (j * N + i) * 4;
    px[o] = r;
    px[o + 1] = g;
    px[o + 2] = b;
    px[o + 3] = a;
  }
}

const out = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let dy = 0; dy < SS; dy++) {
      for (let dx = 0; dx < SS; dx++) {
        const o = ((y * SS + dy) * N + (x * SS + dx)) * 4;
        r += px[o];
        g += px[o + 1];
        b += px[o + 2];
        a += px[o + 3];
      }
    }
    const o = (y * SIZE + x) * 4;
    const n = SS * SS;
    out[o] = Math.round(r / n);
    out[o + 1] = Math.round(g / n);
    out[o + 2] = Math.round(b / n);
    out[o + 3] = Math.round(a / n);
  }
}

const CRC = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c;
}

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6;

const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  out.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

writeFileSync(OUT, png);
console.log(`app-icon.png ${SIZE}x${SIZE} ${(png.length / 1024).toFixed(1)} KB`);
