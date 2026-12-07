import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const rowLen = 1 + size * 4;
  const raw = Buffer.alloc(rowLen * size);
  const cobalt = [46, 88, 189, 255];
  const white = [255, 255, 255, 255];
  const gap = Math.max(1, Math.round(size * 0.08));
  const barW = Math.max(1, Math.round(size * 0.12));
  const barH = Math.round(size * 0.46);
  const top = Math.round((size - barH) / 2);
  const cx = size / 2;
  const left1 = Math.round(cx - gap - barW);
  const left2 = Math.round(cx + gap);
  for (let y = 0; y < size; y += 1) {
    const row = y * rowLen;
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const inBar = (lx) => x >= lx && x < lx + barW && y >= top && y < top + barH;
      const px = inBar(left1) || inBar(left2) ? white : cobalt;
      const i = row + 1 + x * 4;
      raw[i] = px[0];
      raw[i + 1] = px[1];
      raw[i + 2] = px[2];
      raw[i + 3] = px[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(dir, { recursive: true });
for (const size of [16, 48, 128]) writeFileSync(join(dir, `${size}.png`), png(size));
