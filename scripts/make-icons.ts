#!/usr/bin/env node
/**
 * Generates Cortexa's icons with no image tooling: an ink "C" ring on neutral paper with a
 * biro-blue square at its opening (the cursor of a student writing). Supersampled for AA.
 * Usage: node scripts/make-icons.ts
 */
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

type RGB = [number, number, number];
type RGBA = [number, number, number, number];
type IconOptions = { bg: RGB | null; glyph: RGB; accent: RGB | null; scale: number };

const PAPER: RGB = [250, 250, 250];
const INK: RGB = [10, 10, 10];
const BIRO: RGB = [31, 69, 214];

function crc32(buf: Buffer): number {
  let c: number;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]!) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size: number, rgba: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Returns [r,g,b,a] for a sample point in unit space (0..1). */
function shade(x: number, y: number, { bg, glyph, accent, scale }: IconOptions): RGBA {
  const cx = 0.5, cy = 0.5;
  const dx = (x - cx) / scale, dy = (y - cy) / scale;
  const r = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx); // 0 = right
  const outer = 0.33, inner = 0.215, gap = 0.62; // gap half-angle (rad)
  // biro mark: square centred in the opening
  const s = 0.062;
  const mx = 0.275;
  if (Math.abs(dx - mx) <= s && Math.abs(dy) <= s) return accent ? [...accent, 255] : [...glyph, 255];
  if (r <= outer && r >= inner && Math.abs(ang) > gap) return [...glyph, 255];
  return bg ? [...bg, 255] : [0, 0, 0, 0];
}

function render(size: number, opts: IconOptions, ss = 4): Buffer {
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size, opts);
          r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
        }
      const i = (y * size + x) * 4;
      buf[i] = a ? Math.round(r / a) : 0;
      buf[i + 1] = a ? Math.round(g / a) : 0;
      buf[i + 2] = a ? Math.round(b / a) : 0;
      buf[i + 3] = Math.round(a / (ss * ss));
    }
  }
  return png(size, buf);
}

mkdirSync("public/icons", { recursive: true });
const full = { bg: PAPER, glyph: INK, accent: BIRO, scale: 1 };
const out: [string, number, IconOptions][] = [
  ["public/icons/icon-192.png", 192, full],
  ["public/icons/icon-512.png", 512, full],
  ["public/icons/icon-maskable-512.png", 512, { ...full, scale: 0.82 }],
  ["public/icons/apple-touch-icon.png", 180, full],
  ["assets/icon.png", 1024, full],
  ["assets/favicon.png", 48, full],
  ["assets/splash-icon.png", 1024, { bg: null, glyph: INK, accent: BIRO, scale: 1 }],
  ["assets/android-icon-foreground.png", 512, { bg: null, glyph: INK, accent: BIRO, scale: 0.7 }],
  ["assets/android-icon-background.png", 512, { bg: PAPER, glyph: PAPER, accent: PAPER, scale: 1 }],
  ["assets/android-icon-monochrome.png", 512, { bg: null, glyph: [255, 255, 255], accent: [255, 255, 255], scale: 0.7 }],
];
for (const [file, size, opts] of out) {
  writeFileSync(file, render(size, opts, size > 600 ? 2 : 4));
  console.log("wrote", file);
}
