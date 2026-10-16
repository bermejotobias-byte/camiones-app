/**
 * Las ruedas de la trivia: las vidas (spec §4).
 *
 * Cuatro dibujos con la estética de los íconos del zócalo —relleno, a dos tonos con
 * la sombra corrida 2 px—, aprobados por el usuario el 07/10/2026: cubierta negra con
 * tacos y llanta plateada con cinco tuercas. Colores fijos: un dibujo no cambia con
 * el tema. El movimiento lo dan las animaciones de la sección .trivia de app.css, y
 * con "reducir movimiento" la clase rueda-anim lo apaga entero.
 */

import { VUELTA_MS } from './reglas.js';

const PINCHADA = 'M16 3a13 13 0 0 1 13 13c0 5.4-1.1 8.6-2.6 10.8-.8 1.2-2 1.9-3.4 1.9H9c-1.4 0-2.6-.7-3.4-1.9C4.1 24.6 3 21.4 3 16A13 13 0 0 1 16 3z';
const VUELTA = 2 * Math.PI * 14.6;

const TUERCAS = [0, 72, 144, 216, 288].map((g) => {
  const a = (g - 90) * Math.PI / 180;
  return `<circle cx="${(16 + 4.3 * Math.cos(a)).toFixed(2)}" cy="${(16 + 4.3 * Math.sin(a)).toFixed(2)}" r="1.05" fill="#4a535c"></circle>`;
}).join('');

const INFLADA =
  '<circle cx="16" cy="18" r="13" fill="#050607"></circle>' +
  '<circle cx="16" cy="16" r="13" fill="#1c1f23"></circle>' +
  '<g style="transform-origin:16px 16px;animation:rueda-girar 9s linear infinite">' +
    '<circle cx="16" cy="16" r="11.3" fill="none" stroke="#33383e" stroke-width="2.4" stroke-dasharray="3.2 3.9"></circle>' +
    '<circle cx="16" cy="17.4" r="7.6" fill="#6f7a84"></circle>' +
    '<circle cx="16" cy="16" r="7.6" fill="#c3ccd4"></circle>' +
    '<path d="M16 8.4a7.6 7.6 0 0 1 7.6 7.6H16z" fill="#f4f7fa" opacity=".7"></path>' +
    TUERCAS +
    '<circle cx="16" cy="16" r="2.3" fill="#8a949d"></circle>' +
    '<circle cx="16" cy="16" r="1.1" fill="#f4f7fa"></circle>' +
  '</g>';

const APLASTADA =
  `<path d="${PINCHADA}" fill="#050607" transform="translate(0 2)"></path>` +
  `<path d="${PINCHADA}" fill="#1c1f23"></path>` +
  '<circle cx="16" cy="19.6" r="6.6" fill="#4b545c"></circle>' +
  '<circle cx="16" cy="18.4" r="6.6" fill="#8d979f"></circle>' +
  '<circle cx="16" cy="18.4" r="2" fill="#5a636b"></circle>' +
  '<path d="M24.6 4.2l-3 4" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"></path>' +
  '<circle cx="25" cy="3.7" r="1.6" fill="#ffffff"></circle>';

const SOPLOS =
  '<g style="animation:rueda-soplo 1.1s ease-out infinite"><path d="M26.5 9.5c1.6-.4 2.6-1.4 3-2.8" stroke="#f0736a" stroke-width="2" stroke-linecap="round" fill="none"></path></g>' +
  '<g style="animation:rueda-soplo 1.1s ease-out .35s infinite"><path d="M27.8 13c1.5.1 2.7-.4 3.4-1.4" stroke="#f0736a" stroke-width="2" stroke-linecap="round" fill="none"></path></g>';

/** Inflada, o volviendo con cuánto del anillo de 24 horas lleva hecho. */
export function estadoDeRueda(r, ahoraMs) {
  if (r.inflada || !r.vuelveAt) return { estado: 'inflada' };
  const falta = Date.parse(r.vuelveAt) - ahoraMs;
  if (falta <= 0) return { estado: 'inflada' };
  return { estado: 'volviendo', progreso: Math.max(0, Math.min(1, 1 - falta / VUELTA_MS)) };
}

export function rueda(estado, tam = 32, progreso = 0) {
  const abre = `<svg class="rueda-anim" width="${tam}" height="${tam}" viewBox="0 0 32 32" aria-hidden="true">`;
  if (estado === 'inflada') return `${abre}${INFLADA}</svg>`;
  if (estado === 'pinchada') return `${abre}${APLASTADA}</svg>`;
  if (estado === 'pinchandose') {
    return `${abre}<g style="transform-origin:16px 30px;animation:rueda-temblar .9s ease-in-out infinite">${APLASTADA}</g>${SOPLOS}</svg>`;
  }
  const largo = (VUELTA * progreso).toFixed(1);
  return `${abre}${APLASTADA}` +
    '<circle cx="16" cy="16" r="14.6" fill="none" stroke="#27373f" stroke-width="2.2"></circle>' +
    `<circle cx="16" cy="16" r="14.6" fill="none" stroke="#35b8e8" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${largo} ${VUELTA.toFixed(1)}" transform="rotate(-90 16 16)" style="animation:rueda-latir 1.8s ease-in-out infinite"></circle></svg>`;
}

/**
 * Las cinco ruedas en fila. En la partida (`anillo` apagado) van las infladas y
 * después las pinchadas de la más nueva a la más vieja: la recién pinchada queda
 * pegada a las infladas, como en el prototipo, y con `pinchandose` tiembla con su
 * "−1". En el inicio y "sin ruedas" (`anillo`) cada pinchada muestra su anillo.
 */
export function filaDeRuedas(ruedas, ahoraMs, { tam = 32, anillo = false, pinchandose = false } = {}) {
  const estados = ruedas.map((r) => ({ r, ...estadoDeRueda(r, ahoraMs) }));
  const infladas = estados.filter((e) => e.estado === 'inflada');
  const pinchadas = estados
    .filter((e) => e.estado !== 'inflada')
    .sort((a, b) => Date.parse(b.r.vuelveAt) - Date.parse(a.r.vuelveAt));

  const dibujos = infladas.map(() => rueda('inflada', tam));

  pinchadas.forEach((e, i) => {
    if (anillo) {
      dibujos.push(rueda('volviendo', tam, e.progreso));
    } else if (pinchandose && i === 0) {
      dibujos.push(`<span class="tv-recien">${rueda('pinchandose', tam)}<span class="tv-menos">−1</span></span>`);
    } else {
      dibujos.push(rueda('pinchada', tam));
    }
  });

  return dibujos.join('');
}
