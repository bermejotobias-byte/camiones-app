/**
 * Los fondos de las tarjetas de Juegos (spec v2 §3): la LCD de la Viborita y la escena de
 * Cruzá, cada una con su piloto, pintadas en un canvas como una imagen "cover", a pixel entero
 * y sin suavizado. Sólo anima la tarjeta abierta; la vista los para fuera de pantalla, en
 * segundo plano y con "reducir movimiento" (entonces queda el cuadro quieto).
 */

import { crearDemoCamioncito } from './piloto-camioncito.js';
import { crearDemoCruza } from './piloto-cruza.js';
import { jugando } from '../viborita/pantallas.js';
import { pintar } from '../viborita/lcd.js';
import { ANCHO, ALTO } from '../cruza/reglas.js';
import { lienzo } from '../cruza/sprites.js';
import { dibujarJuego, precalentar } from '../cruza/pantallas.js';

/** El recorte de la fuente que llena el destino sin deformar (como object-fit: cover). */
export function encuadre(sw, sh, dw, dh, alto = 0.5) {
  const escala = Math.max(dw / sw, dh / sh);
  const w = dw / escala;
  const h = dh / escala;
  return { sx: (sw - w) / 2, sy: (sh - h) * alto, sw: w, sh: h };
}

/** Una semilla fija, para que el cuadro quieto sea siempre el mismo. */
const repetible = (s) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };

function volcar(canvas, fuente, alto) {
  const dpr = globalThis.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const c = canvas.getContext('2d');
  c.imageSmoothingEnabled = false;
  const r = encuadre(fuente.width, fuente.height, w, h, alto);
  c.drawImage(fuente, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
}

function camioncito(canvas) {
  const demo = crearDemoCamioncito(repetible(7));
  const lcd = document.createElement('canvas');
  let espera = 0;
  const dibujar = () => { pintar(lcd, jugando(demo.partida, { record: 0 }).ordenes, 3); volcar(canvas, lcd, 0.45); };
  return {
    adelantar(n) { for (let i = 0; i < n; i++) demo.paso(); },
    cuadro(dt) {
      espera += dt;
      while (espera >= demo.ms) { espera -= demo.ms; demo.paso(); }
      dibujar();
    },
    dibujar
  };
}

function cruza(canvas) {
  const demo = crearDemoCruza(3);
  const escena = lienzo(ANCHO, ALTO);
  const c = escena.getContext('2d');
  let t = 0;
  precalentar();
  const dibujar = () => { dibujarJuego(c, demo.partida, demo.vis, t / 1000, { hi: 0 }); volcar(canvas, escena, 0.6); };
  return {
    adelantar(ms) { for (let i = 0; i < ms; i += 1000 / 60) { demo.avanzar(1000 / 60); t += 1000 / 60; } },
    cuadro(dt) {
      for (let resta = Math.min(dt, 100); resta > 0; resta -= 1000 / 60) {
        const paso = Math.min(resta, 1000 / 60);
        demo.avanzar(paso);
        t += paso;
      }
      dibujar();
    },
    dibujar
  };
}

/** Un fondo para un canvas: iniciar (anima), parar, o quieto (un solo cuadro, el de siempre). */
export function crearFondo(canvas, tipo) {
  const motor = tipo === 'camioncito' ? camioncito(canvas) : cruza(canvas);
  let cuadro = 0;
  let ultimo = null;

  function bucle(ahora) {
    cuadro = requestAnimationFrame(bucle);
    const dt = ultimo === null ? 0 : Math.min(100, ahora - ultimo);
    ultimo = ahora;
    motor.cuadro(dt);
  }

  return {
    iniciar() {
      if (cuadro) return;
      ultimo = null;
      cuadro = requestAnimationFrame(bucle);
    },
    parar() {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
    },
    quieto() {
      motor.adelantar(tipo === 'camioncito' ? 40 : 2500);
      motor.dibujar();
    }
  };
}
