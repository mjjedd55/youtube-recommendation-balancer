import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const root = process.cwd();
const distDir = resolve(root, 'dist');
const distFirefoxDir = resolve(root, 'dist-firefox');
const iconsDir = resolve(distDir, 'icons');

mkdirSync(iconsDir, { recursive: true });
copyFileSync(resolve(root, 'manifest.json'), resolve(distDir, 'manifest.json'));

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Generates a sharp, Swiss-inspired monochrome + vermilion geometric icon PNG:
 * Solid dark charcoal background (#111111) with three balanced vertical bars
 * (white, neutral gray, vermilion #D9381E) representing recommendation distribution.
 */
function generateIconPng(size) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);

  const bg = [17, 17, 17, 255];
  const border = [42, 42, 42, 255];
  const bar1 = [245, 245, 244, 255]; // Long-term (off-white)
  const bar2 = [163, 163, 163, 255]; // Related (mid-gray)
  const bar3 = [217, 56, 30, 255];   // Discovery / accent (Swiss vermilion)

  const pad = Math.max(2, Math.floor(size * 0.16));
  const gap = Math.max(1, Math.floor(size * 0.08));
  const innerW = size - pad * 2;
  const barW = Math.max(2, Math.floor((innerW - gap * 2) / 3));
  const x1 = pad;
  const x2 = x1 + barW + gap;
  const x3 = x2 + barW + gap;

  const bottom = size - pad;
  const top1 = pad;
  const top2 = pad + Math.floor((size - pad * 2) * 0.28);
  const top3 = pad + Math.floor((size - pad * 2) * 0.52);

  for (let y = 0; y < size; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      let color = bg;
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        color = border;
      } else if (y < bottom) {
        if (x >= x1 && x < x1 + barW && y >= top1) color = bar1;
        else if (x >= x2 && x < x2 + barW && y >= top2) color = bar2;
        else if (x >= x3 && x < x3 + barW && y >= top3) color = bar3;
      }
      const idx = rowStart + 1 + x * 4;
      raw[idx] = color[0];
      raw[idx + 1] = color[1];
      raw[idx + 2] = color[2];
      raw[idx + 3] = color[3];
    }
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon${size}.png`), generateIconPng(size));
}

// Build dedicated Firefox MV3 bundle in dist-firefox/
rmSync(distFirefoxDir, { recursive: true, force: true });
cpSync(distDir, distFirefoxDir, { recursive: true });
copyFileSync(resolve(root, 'manifest.firefox.json'), resolve(distFirefoxDir, 'manifest.json'));

console.log('Copied manifests and generated icons in dist/ (Chrome) and dist-firefox/ (Firefox)');
