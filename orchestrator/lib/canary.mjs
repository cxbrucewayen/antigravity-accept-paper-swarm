/**
 * Vision canary: renders a random 6-digit code as a large black-on-white PNG (zero dependencies).
 * Used by `aps-swarm doctor` to prove a worker really sees images before it is routed vision roles
 * (pdf-reader / pdf-checker / latex-checker read 300 DPI page renders).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as zlib from 'node:zlib';

// 5x7 bitmap digits, one string per row
const GLYPHS = Object.freeze({
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
});

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Renders `code` (digits only) to an 8-bit grayscale PNG buffer. */
export function renderDigitsPng(code, { scale = 12, gap = 24, margin = 40 } = {}) {
  const digits = String(code).split('');
  if (!digits.every((d) => Object.hasOwn(GLYPHS, d))) throw new Error('renderDigitsPng: digits only');
  const gw = 5 * scale;
  const gh = 7 * scale;
  const width = margin * 2 + digits.length * gw + (digits.length - 1) * gap;
  const height = margin * 2 + gh;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width, 0xff);
    row[0] = 0; // filter: none
    const gy = Math.floor((y - margin) / scale);
    if (gy >= 0 && gy < 7) {
      digits.forEach((d, i) => {
        const x0 = margin + i * (gw + gap);
        const bits = GLYPHS[d][gy];
        for (let gx = 0; gx < 5; gx++) {
          if (bits[gx] === '1') row.fill(0x00, 1 + x0 + gx * scale, 1 + x0 + (gx + 1) * scale);
        }
      });
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function randomCode(len = 6) {
  let s = '';
  while (s.length < len) s += String(crypto.randomInt(0, 10));
  return s;
}

/**
 * Decodes a PNG produced by `renderDigitsPng` (same layout parameters) back to its digits. Used by tests and the
 * fake worker to prove the canary is machine-readable; returns '' for any other image.
 */
export function readDigitsPng(buf, { scale = 12, gap = 24, margin = 40 } = {}) {
  try {
    if (buf.readUInt32BE(0) !== 0x89504e47) return '';
    let off = 8;
    let width = 0;
    let height = 0;
    const idat = [];
    while (off < buf.length) {
      const len = buf.readUInt32BE(off);
      const type = buf.toString('ascii', off + 4, off + 8);
      const data = buf.subarray(off + 8, off + 8 + len);
      if (type === 'IHDR') {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
      } else if (type === 'IDAT') idat.push(data);
      off += 12 + len;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const stride = width + 1;
    const px = (x, y) => raw[y * stride + 1 + x];
    const gw = 5 * scale;
    const count = Math.round((width - 2 * margin + gap) / (gw + gap));
    if (count < 1 || height !== margin * 2 + 7 * scale) return '';
    let out = '';
    for (let i = 0; i < count; i++) {
      const x0 = margin + i * (gw + gap);
      const rows = [];
      for (let gy = 0; gy < 7; gy++) {
        let bits = '';
        for (let gx = 0; gx < 5; gx++) bits += px(x0 + gx * scale + (scale >> 1), margin + gy * scale + (scale >> 1)) < 128 ? '1' : '0';
        rows.push(bits);
      }
      const hit = Object.entries(GLYPHS).find(([, g]) => g.join() === rows.join());
      if (!hit) return '';
      out += hit[0];
    }
    return out;
  } catch {
    return '';
  }
}

export function writeCanary(file, code = randomCode()) {
  fs.writeFileSync(file, renderDigitsPng(code));
  return code;
}
