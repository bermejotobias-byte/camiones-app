// Recorta una hoja de letras de ChatGPT en una imagen por palabra, con el fondo transparente.
// node letras.mjs <hoja.raw> <fondo: verde|negro> <carpeta> <nombre1,nombre2,...> [paso]
// Con [fN] en lugar de paso, todas las palabras se achican N veces (el mismo factor, así conservan la altura de letra) (promedio de área, con el alfa premultiplicado).
// El crudo sale de mascotas/herramientas/fuente-a-raw.ps1. Con [paso] (pixel art) cada palabra se lleva a su grilla real.
import fs from 'node:fs';
import { leerRaw, png, pixelar } from '../../mascotas/herramientas/pixelar.mjs';

const [, , entrada, fondo, carpeta, nombres, pasoTxt] = process.argv;
const { w, h, px } = leerRaw(entrada);
const out = new Uint8ClampedArray(px);

// el fondo: lo que toca el borde y es del color del fondo, por inundación
const esFondo = fondo === 'verde'
  ? (i) => px[i + 1] - Math.max(px[i], px[i + 2]) > 70
  : (i) => Math.max(px[i], px[i + 1], px[i + 2]) < 34;
const fondoM = new Uint8Array(w * h), pila = [];
for (let x = 0; x < w; x++) pila.push(x, (h - 1) * w + x);
for (let y = 0; y < h; y++) pila.push(y * w, y * w + w - 1);
while (pila.length) { const p = pila.pop(); if (fondoM[p] || !esFondo(p * 4)) continue; fondoM[p] = 1;
  const x = p % w, y = (p / w) | 0; if (x) pila.push(p - 1); if (x < w - 1) pila.push(p + 1); if (y) pila.push(p - w); if (y < h - 1) pila.push(p + w); }
for (let p = 0; p < w * h; p++) { const i = p * 4;
  if (fondo === 'verde') {
    if (fondoM[p]) out[i + 3] = 0;
    else out[i + 1] = Math.min(px[i + 1], Math.max(px[i], px[i + 2]) + 24); // sin el verde que rebota en el borde
  } else if (fondoM[p]) {
    // el resplandor sobre el negro queda como luz: alfa del brillo, color sin premultiplicar
    const m = Math.max(px[i], px[i + 1], px[i + 2]); const a = Math.min(1, m / 34) ** 2 * (m / 255);
    out[i + 3] = Math.round(a * 255); if (m) for (let k = 0; k < 3; k++) out[i + k] = Math.round(px[i + k] * 255 / m);
  }
}

// las filas: bandas con letras separadas por renglones vacíos
const lleno = (y) => { let n = 0; for (let x = 0; x < w; x++) if (!fondoM[y * w + x]) n++; return n; };
const bandas = []; let ini = -1;
for (let y = 0; y <= h; y++) { const hay = y < h && lleno(y) > 2;
  if (hay && ini < 0) ini = y; if (!hay && ini >= 0) { if (y - ini > 12) bandas.push([ini, y]); ini = -1; } }
// las bandas muy juntas (la tilde de la Ó) van con la de abajo
for (let k = bandas.length - 2; k >= 0; k--) if (bandas[k + 1][0] - bandas[k][1] < 16 && bandas[k][1] - bandas[k][0] < 60) { bandas[k + 1][0] = bandas[k][0]; bandas.splice(k, 1); }
const lista = nombres.split(',');
if (bandas.length !== lista.length) console.warn(`ojo: ${bandas.length} bandas y ${lista.length} nombres`, bandas);
fs.mkdirSync(carpeta, { recursive: true });
bandas.forEach(([y0, y1], k) => {
  let x0 = w, x1 = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) if (!fondoM[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  const m = 6; x0 = Math.max(0, x0 - m); x1 = Math.min(w - 1, x1 + m); const Y0 = Math.max(0, y0 - m), Y1 = Math.min(h, y1 + m);
  const W = x1 - x0 + 1, H = Y1 - Y0, c = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) c.set(out.subarray(((Y0 + y) * w + x0) * 4, ((Y0 + y) * w + x1 + 1) * 4), y * W * 4);
  const nombre = lista[k] || `fila${k}`;
  if (pasoTxt && pasoTxt.startsWith('f')) { const r = achicar(W, H, c, +pasoTxt.slice(1)); fs.writeFileSync(`${carpeta}/${nombre}.png`, png(r.w, r.h, r.px)); console.log(nombre, `${r.w}x${r.h}`); }
  else if (pasoTxt) { const r = pixelar({ w: W, h: H, px: c }, +pasoTxt, 24); fs.writeFileSync(`${carpeta}/${nombre}.png`, png(r.W, r.H, r.out)); console.log(nombre, `${r.W}x${r.H}`, 'grilla'); }
  else { fs.writeFileSync(`${carpeta}/${nombre}.png`, png(W, H, c)); console.log(nombre, `${W}x${H}`); }
});

function achicar(w, h, px, factor) {
  const f = factor, W = Math.round(w / f), H = Math.round(h / f), o = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = Math.floor(y * f); yy < Math.min(h, Math.floor((y + 1) * f)); yy++) for (let xx = Math.floor(x * f); xx < Math.min(w, Math.floor((x + 1) * f)); xx++) {
      const i = (yy * w + xx) * 4, al = px[i + 3]; r += px[i] * al; g += px[i + 1] * al; b += px[i + 2] * al; a += al; n++; }
    const i = (y * W + x) * 4; if (a) { o[i] = r / a; o[i + 1] = g / a; o[i + 2] = b / a; } o[i + 3] = a / n;
  }
  return { w: W, h: H, px: o };
}
