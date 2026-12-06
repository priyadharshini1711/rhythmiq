/**
 * Draws the app icons with no image dependencies, as supersampled PNGs plus a matching SVG.
 * The mark: a violet→magenta gradient tile, a white check, and a four-point sparkle where the check ends.
 * Sparkles are |dx/r|^½ + |dy/r|^½ ≤ 1, which is exactly the SVG's quadratic curves through the centre.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const STOPS = [[0, [46, 16, 101]], [0.5, [124, 58, 237]], [1, [217, 70, 239]]];
const FG = [255, 255, 255];
const CHECK = [[0.25, 0.56], [0.41, 0.71], [0.63, 0.45]];
const STROKE = 0.052;
const SPARKS = [{ x: 0.72, y: 0.29, r: 0.155, a: 1 }, { x: 0.33, y: 0.3, r: 0.075, a: 0.75 }];
const out = join(process.cwd(), 'public', 'icons');
mkdirSync(out, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    for (let x = 0; x < size; x++) raw.set(pixel(x, y), row + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function gradient(t) {
  t = Math.max(0, Math.min(1, t));
  for (let k = 1; k < STOPS.length; k++) {
    const [t1, c1] = STOPS[k];
    if (t <= t1) {
      const [t0, c0] = STOPS[k - 1], f = (t - t0) / (t1 - t0);
      return c0.map((c, i) => c + (c1[i] - c) * f);
    }
  }
  return STOPS[STOPS.length - 1][1];
}
function sparkle(u, v, s) {
  const dx = Math.abs(u - s.x) / s.r, dy = Math.abs(v - s.y) / s.r;
  return Math.sqrt(dx) + Math.sqrt(dy) <= 1;
}
function icon(size, { radius, scale, opaque }) {
  const samples = 4;
  return png(size, (x, y) => {
    let cover = 0, mark = 0;
    const acc = [0, 0, 0];
    for (let i = 0; i < samples; i++) for (let j = 0; j < samples; j++) {
      const u = (x + (i + 0.5) / samples) / size, v = (y + (j + 0.5) / samples) / size;
      const qx = Math.abs(u - 0.5) - (0.5 - radius), qy = Math.abs(v - 0.5) - (0.5 - radius);
      const inside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) <= radius;
      if (!(inside || opaque)) continue;
      cover++;
      // Diagonal gradient from deep violet (bottom left) to magenta (top right), with a soft top-left sheen.
      const bg = gradient((u + (1 - v)) / 2);
      const sheen = Math.max(0, 1 - Math.hypot(u - 0.2, v - 0.15) / 0.6) * 0.18;
      const cu = 0.5 + (u - 0.5) / scale, cv = 0.5 + (v - 0.5) / scale;
      const d = Math.min(segDist(cu, cv, ...CHECK[0], ...CHECK[1]), segDist(cu, cv, ...CHECK[1], ...CHECK[2]));
      let m = d <= STROKE ? 1 : 0;
      for (const sp of SPARKS) if (sparkle(cu, cv, sp)) m = Math.max(m, sp.a);
      mark += m;
      bg.forEach((c, k) => { const base = c + (255 - c) * sheen; acc[k] += base * (1 - m) + FG[k] * m; });
    }
    if (!cover) return [0, 0, 0, 0];
    return [...acc.map((c) => Math.round(c / cover)), Math.round((cover / (samples * samples)) * 255)];
  });
}
function svg() {
  const p = (n) => +(n * 100).toFixed(2);
  const star = (s) => {
    const { x, y, r } = s, X = p(x), Y = p(y), R = p(r);
    return `<path d="M${X} ${Y - R}Q${X} ${Y} ${X + R} ${Y}Q${X} ${Y} ${X} ${Y + R}Q${X} ${Y} ${X - R} ${Y}Q${X} ${Y} ${X} ${Y - R}Z" fill="#fff"${s.a < 1 ? ` fill-opacity="${s.a}"` : ''}/>`;
  };
  const stops = STOPS.map(([t, c]) => `<stop offset="${t}" stop-color="rgb(${c.join(',')})"/>`).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
    + `<defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0">${stops}</linearGradient>`
    + '<radialGradient id="s" cx="0.2" cy="0.15" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.18"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'
    + '<rect width="100" height="100" rx="22" fill="url(#g)"/><rect width="100" height="100" rx="22" fill="url(#s)"/>'
    + `<path d="M${CHECK.map(([x, y]) => `${p(x)} ${p(y)}`).join(' ')}" fill="none" stroke="#fff" stroke-width="${p(STROKE * 2)}" stroke-linecap="round" stroke-linejoin="round"/>`
    + SPARKS.map(star).join('') + '</svg>';
}
writeFileSync(join(out, 'favicon-32.png'), icon(32, { radius: 0.22, scale: 1 }));
writeFileSync(join(out, 'icon-192.png'), icon(192, { radius: 0.22, scale: 1 }));
writeFileSync(join(out, 'icon-512.png'), icon(512, { radius: 0.22, scale: 1 }));
writeFileSync(join(out, 'maskable-512.png'), icon(512, { radius: 0, scale: 0.72, opaque: true }));
writeFileSync(join(out, 'apple-touch-icon.png'), icon(180, { radius: 0, scale: 0.9, opaque: true }));
writeFileSync(join(out, 'icon.svg'), svg());
console.log('Icons written to public/icons');
