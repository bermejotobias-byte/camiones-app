/**
 * El piloto automático de CRUZÁ, MONO para el fondo de su tarjeta (spec v2 §3): avanza si la
 * fila de adelante está libre cuando caiga; si no, se queda donde está si ahí no corre peligro,
 * y si corre peligro se corre a un costado o vuelve. Usa el motor de Cruzá tal cual.
 */

import { crearPartida, avanzar, pedirPaso, choca, troncoBajo } from '../cruza/motor.js';
import { CEL, COLUMNAS, PASO_MS } from '../cruza/reglas.js';
import { crearVisual, actualizarVisual } from '../cruza/pantallas.js';

/** Cuánto hacia adelante mira el piloto, en milisegundos, para no caer frente a un auto. */
const MIRA_MS = 520;
const CADA_MS = 40;

function seguroDeCaer(p, fila, x) {
  if (fila < 0 || x < 0 || x > (COLUMNAS - 1) * CEL) return false;
  const f = p.mundo.fila(fila);
  if (f.t === 'rio') return troncoBajo(f, x, p.t + PASO_MS) >= 0 && troncoBajo(f, x, p.t + PASO_MS + 80) >= 0;
  if (f.bloq?.has(Math.round(x / CEL))) return false;
  if (f.t === 'calle') {
    for (let dt = 0; dt <= PASO_MS + MIRA_MS; dt += CADA_MS) if (choca(f, x, p.t + dt)) return false;
  }
  return true;
}

function aguantaQuieto(p) {
  const f = p.mundo.fila(p.fila);
  if (f.t === 'rio') return p.x > CEL / 2 && p.x < (COLUMNAS - 1.5) * CEL;
  if (f.t !== 'calle') return true;
  for (let dt = 0; dt <= MIRA_MS; dt += CADA_MS) if (choca(f, p.x, p.t + dt)) return false;
  return true;
}

/** El paso que da el piloto, o null para quedarse. Nunca en medio de un salto ni de un golpe. */
export function decidirPaso(p) {
  if (p.estado !== 'jugando' || p.salto || p.golpe) return null;
  if (seguroDeCaer(p, p.fila + 1, p.x)) return 'arr';
  if (aguantaQuieto(p)) return null;
  for (const [dir, fila, dx] of [['izq', p.fila, -CEL], ['der', p.fila, CEL], ['aba', p.fila - 1, 0]]) {
    if (seguroDeCaer(p, fila, p.x + dx)) return dir;
  }
  return null;
}

/** Una partida que se juega sola. Sin vidas, arranca otra con la semilla siguiente. */
export function crearDemoCruza(semilla = 1) {
  let s = semilla;
  let p = crearPartida(s);
  let vis = crearVisual();
  return {
    get partida() { return p; },
    get vis() { return vis; },
    avanzar(dt) {
      const dir = decidirPaso(p);
      if (dir) pedirPaso(p, dir);
      const eventos = avanzar(p, dt);
      actualizarVisual(vis, p, eventos, dt);
      if (p.estado !== 'jugando') {
        s += 1;
        p = crearPartida(s);
        vis = crearVisual();
      }
    }
  };
}
