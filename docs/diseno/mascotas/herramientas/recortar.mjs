// Recorte limpio sobre la grilla nativa: detecta el paso, pixela, saca el fondo y el halo.
// node recortar.mjs raw/mono.raw salida/mono [paso]
import fs from 'node:fs';
import { leerRaw, pixelar, png, vista } from './pixelar.mjs';

export function paso(img) {
  const { w, h, px } = img; const P = new Float64Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) { const i = (y * w + x) * 4;
    P[x] += Math.abs(px[i] - px[i + 4]) + Math.abs(px[i + 1] - px[i + 5]) + Math.abs(px[i + 2] - px[i + 6]); }
  const tot = P.reduce((a, b) => a + b, 0); const sc = [];
  for (let p = 4; p <= 16; p += 0.02) { let re = 0, im = 0; for (let x = 0; x < w; x++) { const a = 2 * Math.PI * x / p; re += P[x] * Math.cos(a); im += P[x] * Math.sin(a); } sc.push([p, Math.hypot(re, im) / tot]); }
  const max = Math.max(...sc.map(s => s[1]));
  // el pico más grande; los armónicos (p/2) puntúan menos con bloques nítidos
  return sc.find(s => s[1] === max)[0];
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const lum = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

export function limpiar(r, { tol = 38, halo = 75, huecos = 3, sueloDesde = Infinity, sombraDesde = Infinity, tolHuecos = tol } = {}) {
  const { W, H, out } = r; const col = i => [out[i * 4], out[i * 4 + 1], out[i * 4 + 2]];
  const op = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) op[i] = out[i * 4 + 3] ? 1 : 0;
  // color del fondo: mediana del borde
  const borde = []; for (let x = 0; x < W; x++) borde.push(col(x), col((H - 1) * W + x)); for (let y = 0; y < H; y++) borde.push(col(y * W), col(y * W + W - 1));
  const bg = [0, 1, 2].map(k => borde.map(c => c[k]).sort((a, b) => a - b)[borde.length >> 1]);
  const esFondo = (i, t) => d2(col(i), bg) <= t * t;
  // 1) relleno desde el borde
  const fondo = new Uint8Array(W * H); const q = [];
  for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0; if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && esFondo(i, tol)) { fondo[i] = 1; q.push(i); } }
  const vec = i => { const x = i % W, y = (i / W) | 0; return [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1].filter(j => j >= 0); };
  while (q.length) { const i = q.pop(); for (const j of vec(i)) if (!fondo[j] && esFondo(j, tol)) { fondo[j] = 1; q.push(j); } }
  // 2) huecos encerrados del color del fondo (entre las piernas, bajo el brazo)
  const visto = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) { if (fondo[s] || visto[s] || !esFondo(s, tolHuecos)) continue;
    const comp = [s]; visto[s] = 1; for (let k = 0; k < comp.length; k++) for (const j of vec(comp[k])) if (!visto[j] && !fondo[j] && esFondo(j, tolHuecos)) { visto[j] = 1; comp.push(j); }
    if (comp.length >= huecos) for (const i of comp) fondo[i] = 1; }
  // 3) sombra del piso: desde esa fila, lo oscuro que no toca nada claro
  if (sombraDesde < Infinity) { const osc = i => lum(col(i)) < 55; const sacar = [];
    for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0; if (y < sombraDesde || fondo[i] || !osc(i)) continue; let cerca = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (!fondo[j] && !osc(j) && d2(col(j), bg) > tol * tol) cerca = true; }
      if (!cerca) sacar.push(i); }
    for (const i of sacar) fondo[i] = 1; }
  // 3b) suelo: todo lo que esté desde esa fila
  for (let i = 0; i < W * H; i++) if (((i / W) | 0) >= sueloDesde) fondo[i] = 1;
  for (let i = 0; i < W * H; i++) if (fondo[i]) op[i] = 0;
  // 4) halo: borde claro mezclado con el fondo, dos vueltas
  for (let v = 0; v < 2; v++) { const sacar = [];
    for (let i = 0; i < W * H; i++) if (op[i] && vec(i).some(j => !op[j]) && esFondo(i, halo) && lum(col(i)) > 60) sacar.push(i);
    for (const i of sacar) op[i] = 0; }
  // 5) motas y agujeros de uno
  for (let v = 0; v < 2; v++) for (let i = 0; i < W * H; i++) { const n = vec(i).filter(j => op[j]).length;
    if (op[i] && n <= 1) op[i] = 0; else if (!op[i] && n >= 3 && !fondo[i]) op[i] = 1; }
  // 6) sólo la mancha más grande
  const comp = new Int32Array(W * H).fill(-1); let mejor = -1, mejorN = 0;
  for (let s = 0; s < W * H; s++) { if (!op[s] || comp[s] >= 0) continue; const c = [s]; comp[s] = s;
    for (let k = 0; k < c.length; k++) for (const j of vec(c[k])) if (op[j] && comp[j] < 0) { comp[j] = s; c.push(j); }
    if (c.length > mejorN) { mejorN = c.length; mejor = s; } }
  for (let i = 0; i < W * H; i++) if (comp[i] !== mejor) op[i] = 0;
  // recortar a la caja
  let x0 = W, y0 = H, x1 = 0, y1 = 0; for (let i = 0; i < W * H; i++) if (op[i]) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const NW = x1 - x0 + 3, NH = y1 - y0 + 2; const o2 = new Uint8ClampedArray(NW * NH * 4); const idx = new Int16Array(NW * NH).fill(-1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (!op[i]) continue; const j = (y - y0 + 1) * NW + (x - x0 + 1);
    o2.set(out.subarray(i * 4, i * 4 + 4), j * 4); idx[j] = r.idx[i]; }
  return { W: NW, H: NH, out: o2, idx, paleta: r.paleta, bg };
}

if (process.argv[1].endsWith('recortar.mjs')) {
  const [, , f, salida, pasoDado, opciones] = process.argv; const img = leerRaw(f);
  const p = pasoDado && pasoDado !== '-' ? +pasoDado : paso(img);
  const r = limpiar(pixelar(img, p, 32), opciones ? JSON.parse(opciones) : {});
  fs.writeFileSync(salida + '.png', png(r.W, r.H, r.out));
  fs.writeFileSync(salida + '.json', JSON.stringify({ W: r.W, H: r.H, paleta: r.paleta, idx: Array.from(r.idx) }));
  const vv = vista(r.W, r.H, r.out); fs.writeFileSync(salida + '-grilla.png', png(vv.VW, vv.VH, vv.v));
  console.log(`${salida}: paso ${p.toFixed(2)} → ${r.W}x${r.H}, fondo ${r.bg}`);
}
