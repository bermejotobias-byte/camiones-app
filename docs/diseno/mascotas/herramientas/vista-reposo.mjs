import fs from 'node:fs'; import { png } from './pixelar.mjs'; import { decodificar, Busto, pintar } from '../pagina/js/motor-v9.js'; import { CABEZAS } from './cabezas.mjs';
const ARCH = { m: '../pagina/js/mono-sf2.js', d: '../pagina/js/mandril-sf2.js', o: '../pagina/js/orangutan-sf2.js', g: '../pagina/js/gorila-sf2.js' };
const b64 = s => new Uint8Array(Buffer.from(s, 'base64'));
for (const [n, l] of [['o', 1], ['m', 1], ['d', 0], ['g', 0]]) { const h = decodificar((await import(ARCH[n])).MUECAS, b64);
  const B = new Busto(h, { quieto: true, vaiven: true, parpadeoConCuadro: !l, anteojos: !!l, densidad: 26, margen: 2, antes: { 5: 14, 6: 15, 7: 16, 8: 17, 9: 18 }, cabeza: CABEZAS[n] });
  B.prox.parpadeo = 1e9; B.proxBrillo = 1e9; const cs = [];
  for (const t of [0, 450, 900]) { B.t = t; cs.push(B.dibujar().buf.slice()); } // 0, +1, -1
  const E = 5, M = 2, OW = h.W + 2 * M, OH = h.H + 2 * M, CW = OW * 3 * E, CH = OH * E, v = new Uint8ClampedArray(CW * CH * 4);
  for (let i = 0; i < CW * CH; i++) v.set([60, 64, 72, 255], i * 4);
  cs.forEach((buf, k) => { const img = { data: new Uint8ClampedArray(OW * OH * 4) }; pintar(h, { buf, sx: 1, sy: 1, dy: 0 }, img, M);
    for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) { const s = (y * OW + x) * 4; if (!img.data[s + 3]) continue;
      for (let a = 0; a < E; a++) for (let c = 0; c < E; c++) v.set(img.data.subarray(s, s + 4), ((y * E + a) * CW + (k * OW + x) * E + c) * 4); } });
  fs.writeFileSync(`vista-reposo-${n}.png`, png(CW, CH, v)); }
console.log('ok');
