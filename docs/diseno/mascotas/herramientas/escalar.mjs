// Lleva cada celda de la hoja de animación a la escala y posición de la celda 1 de muecas.
// node escalar.mjs muecas.raw anim.raw salida.raw
import fs from 'node:fs'; import { leerRaw } from './pixelar.mjs';
const [, , fm, fa, fo] = process.argv; const M = leerRaw(fm), A = leerRaw(fa); const C = Math.floor(M.w / 3);
const mag = (p, i) => Math.min(p[i], p[i + 2]) - p[i + 1] > 45;
const celda = (img, k) => { const cx = (k % 3) * C, cy = Math.floor(k / 3) * C; const op = new Uint8Array(C * C);
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const i = ((cy + y) * img.w + cx + x) * 4; op[y * C + x] = mag(img.px, i) ? 0 : 1; } return { cx, cy, op }; };
const ancla = c => { let top = -1; for (let y = 0; y < C && top < 0; y++) { let n = 0; for (let x = 0; x < C; x++) n += c.op[y * C + x]; if (n >= 8) top = y; }
  let s = 0, n = 0; for (let y = top; y < top + C * 0.2; y++) for (let x = 0; x < C; x++) if (c.op[y * C + x]) { s += x; n++; } return { top, cx: s / n }; };
const ref = celda(M, 0), ar = ancla(ref); const R = Math.floor(C * 0.42);
const puntaje = (c, ac, s, dx = 0) => { let mal = 0, n = 0; for (let y = ar.top; y < Math.min(C, ar.top + R); y += 2) for (let x = 0; x < C; x += 2) {
  const xa = Math.round(ac.cx + (x - ar.cx) / s + dx), ya = Math.round(ac.top + (y - ar.top) / s); const v = xa >= 0 && ya >= 0 && xa < C && ya < C ? c.op[ya * C + xa] : 0;
  n++; if (v !== ref.op[y * C + x]) mal++; } return mal / n; };
const celdas = [...Array(9)].map((_, k) => celda(A, k)); const escalas = celdas.map(c => { const ac = ancla(c); let b = [1, 1e9];
  for (let s = 0.7; s <= 1.6; s += 0.005) { const e = puntaje(c, ac, s); if (e < b[1]) b = [s, e]; } return b; });
console.log(escalas.map(b => b[0].toFixed(3) + '/' + b[1].toFixed(3)).join(' '));
const sv = escalas.map(b => b[0]).slice(0, 4).sort((a, b) => a - b); const S = (sv[1] + sv[2]) / 2; console.log('escala', S.toFixed(3));
const out = Buffer.alloc(8 + A.w * A.h * 4); out.writeUInt32LE(A.w, 0); out.writeUInt32LE(A.h, 4); const o = out.subarray(8);
for (let i = 0; i < A.w * A.h; i++) o.set([255, 0, 255, 255], i * 4);
celdas.forEach((c, k) => { const ac = ancla(c); for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
  const xa = Math.round(ac.cx + (x - ar.cx) / S), ya = Math.round(ac.top + (y - ar.top) / S); if (xa < 0 || ya < 0 || xa >= C || ya >= C) continue;
  const si = ((c.cy + ya) * A.w + c.cx + xa) * 4, di = ((c.cy + y) * A.w + c.cx + x) * 4; o.set(A.px.subarray(si, si + 4), di); } });
fs.writeFileSync(fo, out); console.log(fo);
