// El fondo animado de CAMIONCITO: el motor y la LCD reales de la Viborita, con un piloto
// automatico que va a buscar cada caja sin chocarse. Uso: node camioncito.mjs <salida.png>
import { Lienzo, guardarApng } from './lienzo.mjs';

const RAIZ = new URL('../../../../src/TruckNavigator.Api/wwwroot/js/juegos/viborita/', import.meta.url).href;
const { crearPartida, girar, avanzar } = await import(RAIZ + 'motor.js');
const { jugando } = await import(RAIZ + 'pantallas.js');
const { pintar } = await import(RAIZ + 'lcd.js');
const { COLUMNAS, FILAS, pasoMs } = await import(RAIZ + 'reglas.js');

globalThis.devicePixelRatio = 1;
let semilla = 7;
const azar = () => { semilla = (semilla * 1103515245 + 12345) & 0x7fffffff; return semilla / 0x7fffffff; };

const DIRS = { arr: [0, -1], aba: [0, 1], izq: [-1, 0], der: [1, 0] };
const clave = (x, y) => y * COLUMNAS + x;
const dentro = (x, y) => x >= 0 && x < COLUMNAS && y >= 0 && y < FILAS;

function libres(cuerpo) {
  const ocupado = new Set(cuerpo.slice(0, -1).map((c) => clave(c.x, c.y)));
  return (x, y) => dentro(x, y) && !ocupado.has(clave(x, y));
}
function area(x, y, libre) {
  const vistos = new Set([clave(x, y)]), cola = [[x, y]];
  while (cola.length) { const [a, b] = cola.shift(); for (const [dx, dy] of Object.values(DIRS)) { const k = clave(a + dx, b + dy); if (libre(a + dx, b + dy) && !vistos.has(k)) { vistos.add(k); cola.push([a + dx, b + dy]); } } }
  return vistos.size;
}
function elegir(p) {
  const cab = p.cuerpo[0], libre = libres(p.cuerpo);
  // camino mas corto a la caja
  if (p.caja) {
    const prev = new Map([[clave(cab.x, cab.y), null]]), cola = [[cab.x, cab.y]];
    while (cola.length) {
      const [x, y] = cola.shift();
      if (x === p.caja.x && y === p.caja.y) break;
      for (const [n, [dx, dy]] of Object.entries(DIRS)) { const k = clave(x + dx, y + dy); if (libre(x + dx, y + dy) && !prev.has(k)) { prev.set(k, [clave(x, y), n]); cola.push([x + dx, y + dy]); } }
    }
    let k = clave(p.caja.x, p.caja.y), paso = null;
    if (prev.has(k)) { while (prev.get(k) && prev.get(k)[0] !== clave(cab.x, cab.y)) k = prev.get(k)[0]; paso = prev.get(k)?.[1]; }
    if (paso) { const [dx, dy] = DIRS[paso]; if (area(cab.x + dx, cab.y + dy, libre) > p.cuerpo.length) return paso; }
  }
  // si no, la salida con mas lugar
  let mejor = null, max = -1;
  for (const [n, [dx, dy]] of Object.entries(DIRS)) if (libre(cab.x + dx, cab.y + dy)) { const a = area(cab.x + dx, cab.y + dy, libre); if (a > max) { max = a; mejor = n; } }
  return mejor;
}

const cuadros = [], lienzo = new Lienzo();
let p = crearPartida(azar);
for (let i = 0; i < 140 && p.estado === 'jugando'; i++) {
  pintar(lienzo, jugando(p, { record: 31 }).ordenes, 3);
  cuadros.push({ buf: Uint8ClampedArray.from(lienzo.buf), ms: pasoMs(p.cajas) });
  const dir = elegir(p);
  if (dir && dir !== p.rumbo) p = girar(p, dir);
  p = avanzar(p, azar).partida;
}
guardarApng(process.argv[2].replace(".png", "-quieto.png"), lienzo.width, lienzo.height, [cuadros[Math.min(90, cuadros.length - 1)]], 1);
const bytes = guardarApng(process.argv[2], lienzo.width, lienzo.height, cuadros, 1);
console.log(cuadros.length, 'cuadros,', p.cajas, 'cajas,', (bytes / 1024).toFixed(0), 'KB', lienzo.width + 'x' + lienzo.height, p.estado);
