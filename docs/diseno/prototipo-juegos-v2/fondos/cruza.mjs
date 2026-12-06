// El fondo animado de CRUZA, MONO: la demostracion del prototipo aprobado, que se juega
// sola, corrida en un DOM de mentira. Uso: node cruza.mjs <salida.png> [segundos] [fps]
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { Lienzo, guardarApng } from './lienzo.mjs';

const DIR = new URL('../../prototipo-cruza/', import.meta.url);
const js = ['sprites.js', 'escena.js', 'demo.js'].map((n) => readFileSync(new URL(n, DIR), 'utf8')).join('\n');

const elementos = new Map();
const elemento = (id) => {
  if (!elementos.has(id)) { const l = new Lienzo(); l.id = id; l.addEventListener = () => {}; elementos.set(id, l); }
  return elementos.get(id);
};
let ahora = 0, siguiente = null;
const ctx = vm.createContext({
  document: { getElementById: elemento, createElement: () => new Lienzo(), querySelectorAll: () => [], addEventListener: () => {} },
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: (f) => { siguiente = f; },
  performance: { now: () => ahora },
  console
});
ctx.window = ctx;
vm.runInContext(js + '\n;globalThis.__bucle = bucle;', ctx);

const segundos = Number(process.argv[3] ?? 8), fps = Number(process.argv[4] ?? 15);
const escena = elementos.get('escena');
const cuadros = [];
for (let i = 0; i < segundos * fps; i++) {
  ahora += 1000 / fps;
  (siguiente ?? ctx.__bucle)(ahora);
  cuadros.push({ buf: Uint8ClampedArray.from(escena.buf), ms: 1000 / fps });
}
guardarApng(process.argv[2].replace(".png", "-quieto.png"), escena.width, escena.height, [cuadros[Math.min(40, cuadros.length - 1)]], 1);
const bytes = guardarApng(process.argv[2], escena.width, escena.height, cuadros, 1);
console.log(cuadros.length, 'cuadros,', (bytes / 1024).toFixed(0), 'KB', escena.width + 'x' + escena.height);
