import fs from 'node:fs'; import { png } from './pixelar.mjs';
const [, , f, o] = process.argv; const j = JSON.parse(fs.readFileSync(f)); const { W, H, paleta } = j; const fr = Buffer.from(j.frames[0], 'base64');
const E = 6; const v = new Uint8ClampedArray(W * E * H * E * 4);
for (let y = 0; y < H * E; y++) for (let x = 0; x < W * E; x++) { const k = fr[Math.floor(y / E) * W + Math.floor(x / E)]; let c = k === 255 ? [40, 44, 52] : paleta[k];
  const gx = Math.floor(x / E), gy = Math.floor(y / E); if ((x % E === 0 && gx % 10 === 0) || (y % E === 0 && gy % 10 === 0)) c = gx % 50 === 0 && x % E === 0 || gy % 50 === 0 && y % E === 0 ? [255, 255, 0] : [0, 255, 255];
  v.set([...c, 255], (y * W * E + x) * 4); }
fs.writeFileSync(o, png(W * E, H * E, v)); console.log(o, W, H);
