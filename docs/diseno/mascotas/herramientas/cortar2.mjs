// Hoja 3x3 -> cuadros sobre la media grilla, sin magenta, registrados entre sí.
// node cortar2.mjs raw nombre paso modo(cara|pies)
import fs from 'node:fs'; import { leerRaw, pixelar, png } from './pixelar.mjs';
const [, , f, nombre, pasoS, modo, colsS = '3', filasS = '3'] = process.argv; const P = +pasoS / 2; const img = leerRaw(f);
const COLS = +colsS, FILAS = +filasS, CW0 = Math.floor(img.w / COLS), CH0 = Math.floor(img.h / FILAS), N = COLS * FILAS;
const mag = (r, g, b) => Math.min(r, b) - g > 45;
// 1) llave de croma en la fuente
const src = new Uint8ClampedArray(img.px); for (let i = 0; i < src.length; i += 4) if (mag(src[i], src[i+1], src[i+2])) src[i+3] = 0;
const cuadros = [];
for (let k = 0; k < N; k++) { const cx = (k % COLS) * CW0, cy = Math.floor(k / COLS) * CH0; const px = new Uint8ClampedArray(CW0 * CH0 * 4);
  for (let y = 0; y < CH0; y++) px.set(src.subarray(((cy + y) * img.w + cx) * 4, ((cy + y) * img.w + cx + CW0) * 4), y * CW0 * 4);
  if (modo === 'camina') for (let y = 0; y < CH0; y++) { // la raya de sombra bajo los pies: fila oscura y larga
    let osc = 0; for (let x = 0; x < CW0; x++) { const i = (y * CW0 + x) * 4; if (px[i + 3] && px[i] + px[i + 1] + px[i + 2] < 150) osc++; }
    if (osc > CW0 * 0.12 && y > CH0 * 0.8) for (let x = 0; x < CW0; x++) { const i = (y * CW0 + x) * 4; if (px[i] + px[i + 1] + px[i + 2] < 150) px[i + 3] = 0; } }
  const r = pixelar({ w: CW0, h: CH0, px }, P, 48); const { W, H } = r; const out = r.out;
  // filo: opacos mezclados con magenta, y manchas sueltas fuera de la más grande
  for (let i = 0; i < W * H; i++) if (out[i*4+3] && Math.min(out[i*4], out[i*4+2]) - out[i*4+1] > 25) out[i*4+3] = 0;
  const comp = new Int32Array(W * H).fill(-1); let mejor = -1, mn = 0;
  for (let s = 0; s < W * H; s++) { if (!out[s*4+3] || comp[s] >= 0) continue; const q = [s]; comp[s] = s;
    for (let j = 0; j < q.length; j++) { const i = q[j], x = i % W, y = (i / W) | 0; for (const n of [x>0?i-1:-1, x<W-1?i+1:-1, y>0?i-W:-1, y<H-1?i+W:-1]) if (n >= 0 && out[n*4+3] && comp[n] < 0) { comp[n] = s; q.push(n); } }
    if (q.length > mn) { mn = q.length; mejor = s; } }
  for (let i = 0; i < W * H; i++) if (comp[i] !== mejor) out[i*4+3] = 0;
  cuadros.push({ W, H, out }); }
// 2) registro: corrimiento entero que mejor calza con el primero (cara: todo; pies: el tercio de abajo)
const ref = cuadros[0]; const desde = modo === 'pies' ? 0.72 : 0;
const dif = (a, dx, dy) => { let e = 0, n = 0; for (let y = Math.floor(ref.H * desde); y < ref.H; y++) for (let x = 0; x < ref.W; x++) { const xx = x - dx, yy = y - dy;
  if (xx < 0 || yy < 0 || xx >= a.W || yy >= a.H) continue; const i = (y*ref.W+x)*4, j = (yy*a.W+xx)*4; n++;
  if (!ref.out[i+3] && !a.out[j+3]) continue; if (!ref.out[i+3] || !a.out[j+3]) { e += 300; continue; }
  e += Math.abs(ref.out[i]-a.out[j]) + Math.abs(ref.out[i+1]-a.out[j+1]) + Math.abs(ref.out[i+2]-a.out[j+2]); } return e / n; };
const caja = c => { let y1 = -1; for (let y = 0; y < c.H; y++) { let n = 0; for (let x = 0; x < c.W; x++) if (c.out[(y*c.W+x)*4+3]) n++; if (n >= 8) y1 = y; }
  let xs = 0, n = 0; for (let i = 0; i < c.W * c.H; i++) if (c.out[i*4+3]) { const y = (i / c.W) | 0; if (y < c.H * 0.25) { xs += i % c.W; n++; } } return { piso: y1, cx: xs / n }; };
const res = modo === 'camina' ? cuadros.map(c => { const a = caja(cuadros[0]), b = caja(c); return { ...c, dx: Math.round(a.cx - b.cx), dy: a.piso - b.piso }; }) : cuadros.map((c, k) => { let b = [0, 0, Infinity]; if (k) for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { const e = dif(c, dx, dy); if (e < b[2]) b = [dx, dy, e]; }
  return { ...c, dx: b[0], dy: b[1] }; });
// 3) lienzo común y paleta común
let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
for (const c of res) for (let i = 0; i < c.W * c.H; i++) if (c.out[i*4+3]) { const x = (i % c.W) + c.dx, y = ((i / c.W) | 0) + c.dy; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
const W = x1 - x0 + 3, H = y1 - y0 + 3; const pal = new Map(); const cols = [];
const fr = res.map(c => { const idx = new Uint16Array(W * H).fill(65535);
  for (let i = 0; i < c.W * c.H; i++) if (c.out[i*4+3]) { const x = (i % c.W) + c.dx - x0 + 1, y = ((i / c.W) | 0) + c.dy - y0 + 1;
    const key = (c.out[i*4] << 16) | (c.out[i*4+1] << 8) | c.out[i*4+2]; if (!pal.has(key)) { pal.set(key, cols.length); cols.push([c.out[i*4], c.out[i*4+1], c.out[i*4+2]]); } idx[y * W + x] = pal.get(key); }
  return idx; });
// cada cuadro trae su propia paleta de 48: se unifica a 64 por k-medias
const NP = 64; let cen = cols.slice(0, 1); while (cen.length < NP && cen.length < cols.length) { let far = null, fd = -1; for (const c of cols) { const d = Math.min(...cen.map(m => (m[0]-c[0])**2 + (m[1]-c[1])**2 + (m[2]-c[2])**2)); if (d > fd) { fd = d; far = c; } } cen.push(far.slice()); }
const near = c => { let bi = 0, bd = 1e9; cen.forEach((m, i) => { const d = (m[0]-c[0])**2 + (m[1]-c[1])**2 + (m[2]-c[2])**2; if (d < bd) { bd = d; bi = i; } }); return bi; };
for (let it = 0; it < 10; it++) { const s = cen.map(() => [0, 0, 0, 0]); for (const c of cols) { const i = near(c); s[i][0] += c[0]; s[i][1] += c[1]; s[i][2] += c[2]; s[i][3]++; } cen = cen.map((m, i) => s[i][3] ? s[i].slice(0, 3).map(v => Math.round(v / s[i][3])) : m); }
const mapa = cols.map(near); const frames = fr.map(idx => { const o = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) o[i] = idx[i] === 65535 ? 255 : mapa[idx[i]]; return Buffer.from(o).toString('base64'); });
fs.writeFileSync(`out/g-${nombre}.json`, JSON.stringify({ W, H, paleta: cen, frames }));
// vista de contacto a x2
const E = 2, CW = (W + 2) * N * E, CH = H * E, v = new Uint8ClampedArray(CW * CH * 4); for (let i = 0; i < CW * CH; i++) v.set([60, 64, 72, 255], i * 4);
fr.forEach((_, n) => { const o = Buffer.from(frames[n], 'base64'); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = o[y * W + x]; if (k === 255) continue;
  for (let a = 0; a < E; a++) for (let b = 0; b < E; b++) v.set([...cen[k], 255], ((y * E + a) * CW + (n * (W + 2) + x) * E + b) * 4); } });
fs.writeFileSync(`out/g-${nombre}.png`, png(CW, CH, v));
console.log(nombre, W + 'x' + H, res.map(r => r.dx + ',' + r.dy).join(' '));
