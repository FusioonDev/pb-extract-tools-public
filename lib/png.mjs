// PNG encode / decode, 8-bit RGB(A), non-interlaced. Pure Node.

import zlib from 'node:zlib';
import { fail } from './paths.mjs';

// zlib level of the IDAT stream. 9 = the default, the bytes every earlier run wrote. PB_PNG_LEVEL=0-8 is faster for 6 and
// gives other, slightly bigger bytes: a sha of the PNGs then differs from the default.
export const PNG_LEVEL = pngLevel();
function pngLevel() {
  const v = process.env.PB_PNG_LEVEL;
  if (v === undefined || v === '') return 9;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 9) fail(`PB_PNG_LEVEL must be an integer 0-9, got "${v}"`);
  return n;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** rgba: w*h*4 bytes. withAlpha = false writes an RGB PNG (the alpha bytes are dropped) */
export function encodePNG(rgba, w, h, withAlpha = true) {
  const ch = withAlpha ? 4 : 3, row = w * ch + 1;
  const raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    if (withAlpha) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * row + 1); // RGBA row is already the PNG row
    else for (let x = 0; x < w; x++) for (let k = 0; k < ch; k++) raw[y * row + 1 + x * ch + k] = rgba[(y * w + x) * 4 + k];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = withAlpha ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: PNG_LEVEL })), chunk('IEND', Buffer.alloc(0))]);
}
/** 8-bit RGBA / RGB non-interlaced PNGs (what encodePNG and common tools write) -> { w, h, rgba } */
export function decodePNG(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; if (d[8] !== 8 || d[12]) throw new Error('unsupported PNG'); }
    else if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0;
  if (!bpp) throw new Error('unsupported PNG color type ' + ct);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, cur = Buffer.alloc(stride), prev = Buffer.alloc(stride);
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) rgba[(y * w + x) * 4 + k] = k < bpp ? cur[x * bpp + k] : 255;
    cur.copy(prev);
  }
  return { w, h, rgba };
}
