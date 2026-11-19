/**
 * Recorta las imágenes del rebranding a fondo transparente, sin bibliotecas: ffmpeg pasa el PNG a
 * RGBA crudo, esto lo limpia, y ffmpeg lo vuelve a codificar.
 *
 *   node recortar.mjs <entrada.png> <salida.png> alfa    → ya trae alfa: se limpian las manchas sueltas
 *   node recortar.mjs <entrada.png> <salida.png> fondo   → fondo liso: se borra desde los bordes
 *
 * Imprime el recuadro de cada pieza que queda (x, y, ancho, alto), para cortarlas después.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const FF = process.env.FFMPEG ?? join(process.env.LOCALAPPDATA, 'Programs/Stremio/ffmpeg.exe');
const [entrada, salida, modo] = process.argv.slice(2);

const info = spawnSync(FF, ['-hide_banner', '-i', entrada], { encoding: 'utf8' }).stderr;
const [, W, H] = info.match(/, (\d+)x(\d+)/).map(Number);
const px = spawnSync(FF, ['-v', 'error', '-i', entrada, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 30 }).stdout;
const N = W * H;
const dist = (i, c) => Math.hypot(px[i * 4] - c[0], px[i * 4 + 1] - c[1], px[i * 4 + 2] - c[2]);

if (modo === 'fondo') {
  // el color del fondo: el promedio de las cuatro esquinas
  const esquinas = [0, W - 1, (H - 1) * W, N - 1];
  const bg = [0, 1, 2].map((k) => esquinas.reduce((s, i) => s + px[i * 4 + k], 0) / 4);
  const DURO = 34, SUAVE = 64;
  const fuera = new Uint8Array(N);
  const cola = [];
  for (let x = 0; x < W; x++) cola.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) cola.push(y * W, y * W + W - 1);
  while (cola.length) {
    const i = cola.pop();
    if (fuera[i] || dist(i, bg) > DURO) continue;
    fuera[i] = 1;
    const x = i % W, y = (i / W) | 0;
    if (x > 0) cola.push(i - 1); if (x < W - 1) cola.push(i + 1);
    if (y > 0) cola.push(i - W); if (y < H - 1) cola.push(i + W);
  }
  for (let i = 0; i < N; i++) {
    if (fuera[i]) { px[i * 4 + 3] = 0; continue; }
    // el borde: si toca el fondo y se le parece, va medio transparente (el halo del render)
    const x = i % W, y = (i / W) | 0;
    const toca = (x > 0 && fuera[i - 1]) || (x < W - 1 && fuera[i + 1]) || (y > 0 && fuera[i - W]) || (y < H - 1 && fuera[i + W]);
    if (toca) {
      const d = dist(i, bg);
      if (d < SUAVE) px[i * 4 + 3] = Math.round(255 * (d - DURO) / (SUAVE - DURO));
    }
  }
}

// lo casi transparente afuera, y sólo las piezas grandes: las manchas sueltas se van
for (let i = 0; i < N; i++) if (px[i * 4 + 3] < 110) px[i * 4 + 3] = 0;
const marca = new Int32Array(N).fill(-1);
const piezas = [];
for (let s = 0; s < N; s++) {
  if (marca[s] !== -1 || px[s * 4 + 3] === 0) continue;
  const id = piezas.length, pila = [s];
  const p = { id, n: 0, x0: W, y0: H, x1: 0, y1: 0 };
  marca[s] = id;
  while (pila.length) {
    const i = pila.pop(); p.n++;
    const x = i % W, y = (i / W) | 0;
    if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
      if (j >= 0 && marca[j] === -1 && px[j * 4 + 3] > 0) { marca[j] = id; pila.push(j); }
    }
  }
  piezas.push(p);
}
const MINIMO = 20000;
const quedan = new Set(piezas.filter((p) => p.n >= MINIMO).map((p) => p.id));
for (let i = 0; i < N; i++) if (px[i * 4 + 3] > 0 && !quedan.has(marca[i])) px[i * 4 + 3] = 0;

spawnSync(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-i', '-', salida], { input: px });
// Y cada pieza sola, con sus píxeles y nada más: un recuadro puede pisar al vecino (el paragolpes del
// pesado asomaba en el del semirremolque). Sale <salida>-1.png, -2.png… de izquierda a derecha, con 8 px de aire.
const AIRE = 8;
piezas.filter((p) => quedan.has(p.id)).sort((a, b) => a.x0 - b.x0).forEach((p, k) => {
  const w = p.x1 - p.x0 + 1 + 2 * AIRE, h = p.y1 - p.y0 + 1 + 2 * AIRE;
  const sola = Buffer.alloc(w * h * 4);
  for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) {
    const i = y * W + x;
    if (marca[i] !== p.id || px[i * 4 + 3] === 0) continue;
    px.copy(sola, ((y - p.y0 + AIRE) * w + (x - p.x0 + AIRE)) * 4, i * 4, i * 4 + 4);
  }
  const nombre = salida.replace(/\.png$/, `-${k + 1}.png`);
  spawnSync(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', '-', nombre], { input: sola });
  console.log(`${nombre}: ${p.x0},${p.y0} ${w}x${h} (${p.n} px)`);
});
