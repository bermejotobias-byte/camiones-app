import fs from 'node:fs'; import { decodificar, Busto, poligono } from '../pagina/js/motor-v9.js'; import { CABEZAS } from './cabezas.mjs';
const ARCH = { m: '../pagina/js/mono-sf2.js', d: '../pagina/js/mandril-sf2.js', o: '../pagina/js/orangutan-sf2.js', g: '../pagina/js/gorila-sf2.js' };
const b64 = s => new Uint8Array(Buffer.from(s, 'base64'));
for (const [n, l] of [['o', 1], ['m', 1], ['d', 0], ['g', 0]]) { const h = decodificar((await import(ARCH[n])).MUECAS, b64);
  const B = new Busto(h, { quieto: true, vaiven: true, parpadeoConCuadro: !l, anteojos: !!l, densidad: 26, margen: 2, antes: { 5: 14, 6: 15, 7: 16, 8: 17, 9: 18 }, cabeza: CABEZAS[n] });
  const M = B.mascara, F0 = h.frames[0]; let ropa = 0, abajo = 0, cuadros = new Set();
  for (let k = 0; k < 500; k++) { B.paso(16); const b = B.dibujar().buf; cuadros.add(Buffer.from(b).toString('base64').length + ':' + b.reduce((a, v, i) => a + v * (i % 97), 0));
    for (let i = 0; i < b.length; i++) if (b[i] !== F0[i]) { const x = i % h.W, y = (i / h.W) | 0; let cerca = false;
      for (let dx = -1; dx <= 1 && !cerca; dx++) for (let dy = -2; dy <= 0 && !cerca; dy++) { const j = (y + dy) * h.W + x + dx; if (y + dy >= 0 && x + dx >= 0 && x + dx < h.W && M[j]) cerca = true; } if (!cerca) ropa++; } }
  console.log(n, 'píxeles de ropa tocados (lejos de la cabeza) en 8 s:', ropa, '| imágenes distintas:', cuadros.size); }
