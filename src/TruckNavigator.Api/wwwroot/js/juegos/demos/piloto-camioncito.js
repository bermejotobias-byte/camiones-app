/**
 * El piloto automático de CAMIONCITO para el fondo de su tarjeta (spec v2 §3): busca la caja
 * por el camino más corto sin pisarse, y si no hay camino va hacia donde haya más lugar. Usa el
 * motor de la Viborita tal cual: no lo cambia, sólo le pide giros.
 */

import { crearPartida, girar, avanzar } from '../viborita/motor.js';
import { COLUMNAS, FILAS, pasoMs } from '../viborita/reglas.js';

const DIRS = { arr: [0, -1], aba: [0, 1], izq: [-1, 0], der: [1, 0] };
const clave = (x, y) => y * COLUMNAS + x;
const dentro = (x, y) => x >= 0 && x < COLUMNAS && y >= 0 && y < FILAS;

/** Las celdas libres en el próximo paso: la cola se corre, así que su celda está libre. */
function libres(cuerpo) {
  const ocupado = new Set(cuerpo.slice(0, -1).map((c) => clave(c.x, c.y)));
  return (x, y) => dentro(x, y) && !ocupado.has(clave(x, y));
}

function lugar(x, y, libre) {
  const vistos = new Set([clave(x, y)]);
  const cola = [[x, y]];
  while (cola.length) {
    const [a, b] = cola.shift();
    for (const [dx, dy] of Object.values(DIRS)) {
      const k = clave(a + dx, b + dy);
      if (libre(a + dx, b + dy) && !vistos.has(k)) { vistos.add(k); cola.push([a + dx, b + dy]); }
    }
  }
  return vistos.size;
}

/** El giro que conviene: el primer paso hacia la caja, si deja lugar; si no, hacia el lugar más grande. */
export function elegirGiro(p) {
  const cab = p.cuerpo[0];
  const libre = libres(p.cuerpo);

  if (p.caja) {
    const previo = new Map([[clave(cab.x, cab.y), null]]);
    const cola = [[cab.x, cab.y]];
    while (cola.length) {
      const [x, y] = cola.shift();
      if (x === p.caja.x && y === p.caja.y) break;
      for (const [n, [dx, dy]] of Object.entries(DIRS)) {
        const k = clave(x + dx, y + dy);
        if (libre(x + dx, y + dy) && !previo.has(k)) { previo.set(k, [clave(x, y), n]); cola.push([x + dx, y + dy]); }
      }
    }
    let k = clave(p.caja.x, p.caja.y);
    if (previo.has(k)) {
      while (previo.get(k) && previo.get(k)[0] !== clave(cab.x, cab.y)) k = previo.get(k)[0];
      const paso = previo.get(k)?.[1];
      if (paso) {
        const [dx, dy] = DIRS[paso];
        if (lugar(cab.x + dx, cab.y + dy, libre) > p.cuerpo.length) return paso;
      }
    }
  }

  let mejor = null;
  let max = -1;
  for (const [n, [dx, dy]] of Object.entries(DIRS)) {
    if (!libre(cab.x + dx, cab.y + dy)) continue;
    const a = lugar(cab.x + dx, cab.y + dy, libre);
    if (a > max) { max = a; mejor = n; }
  }
  return mejor;
}

/** Una partida que se juega sola, paso a paso. Si choca o gana, arranca otra. */
export function crearDemoCamioncito(azar = Math.random) {
  let p = crearPartida(azar);
  return {
    get partida() { return p; },
    /** Lo que dura el paso que viene, como en el juego: se acelera con las cajas. */
    get ms() { return pasoMs(p.cajas); },
    paso() {
      const dir = elegirGiro(p);
      if (dir && dir !== p.rumbo) p = girar(p, dir);
      p = avanzar(p, azar).partida;
      if (p.estado !== 'jugando') p = crearPartida(azar);
      return p;
    }
  };
}
