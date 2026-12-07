/**
 * La ruta del viaje como cinta turquesa (boceto B2, aprobado el 15/11/2026).
 *
 * Antes la ruta era celeste con un canto blanco y se confundía con la Red, que
 * es azul neón: las dos tienen la mayor prioridad y en un cruce no se sabía
 * cuál era cuál. Ahora la ruta es otra familia de color —turquesa, como la de
 * Google— y se separa de la Red por tres cosas:
 *
 * - un contorno negro finito (menos de un píxel por lado), opaco, que la corta
 *   de la Red donde se cruzan;
 * - un relieve sin blanco: una luz de turquesa clara a un lado y una sombra de
 *   turquesa oscura al otro, para que la cinta no quede plana;
 * - chevrones blancos que dicen hacia dónde se va.
 *
 * El `line-offset` del relieve sí sirve acá (en la Red no, red.test.mjs): la
 * ruta es UNA línea en el sentido del viaje, así que la luz queda siempre del
 * mismo lado. Los anchos salen de la misma escala que la ruta de siempre
 * (`ancho`, AD-53), con `['zoom']` en el nivel superior.
 */

import { ancho, PARADAS } from './estilo-mapa.js';

export const IMAGEN_CHEVRON = 'ruta-chevron';

export const CAPAS_DE_LA_CINTA = ['route-brillo', 'route-casing', 'route-line', 'route-sombra', 'route-luz', 'route-flechas'];

const R = PARADAS.ruta;
const LINEA = { 'line-join': 'round', 'line-cap': 'round' };

/** Medio píxel de contorno de cada lado, más un poco: 0,9 px por lado. */
const CONTORNO = 1.8;

/**
 * Las capas de línea de la cinta, de abajo arriba.
 *
 * @param {{ruta: string, luz: string, sombra: string, canto: string}} colores
 */
export function capasDeLaRuta(colores) {
  const capa = (id, paint) => ({ id, type: 'line', source: 'route', layout: LINEA, paint });
  return [
    capa('route-brillo', {
      'line-color': colores.ruta,
      'line-width': ancho(R, { por: 2.4 }),
      'line-blur': ancho(R, { por: 1.4 }),
      'line-opacity': 0.45
    }),
    capa('route-casing', { 'line-color': colores.canto, 'line-width': ancho(R, { mas: CONTORNO }) }),
    capa('route-line', { 'line-color': colores.ruta, 'line-width': ancho(R) }),
    capa('route-sombra', {
      'line-color': colores.sombra,
      'line-width': ancho(R, { por: 0.29 }),
      'line-offset': ancho(R, { por: 0.2 }),
      'line-blur': ancho(R, { por: 0.16 }),
      'line-opacity': 0.75
    }),
    capa('route-luz', {
      'line-color': colores.luz,
      'line-width': ancho(R, { por: 0.26 }),
      'line-offset': ancho(R, { por: -0.22 }),
      'line-blur': ancho(R, { por: 0.16 }),
      'line-opacity': 0.7
    })
  ];
}

/**
 * Los chevrones blancos, apoyados en el piso. La imagen mide 12 px de alto a
 * tamaño 1 (`dibujarChevron`), así que el tamaño es tres cuartos de la cinta.
 */
export function capaDeChevrones() {
  return {
    id: 'route-flechas',
    type: 'symbol',
    source: 'route',
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 80,
      'icon-image': IMAGEN_CHEVRON,
      'icon-size': ancho(R, { por: 0.75 / 12 }),
      'icon-rotation-alignment': 'map',
      'icon-pitch-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true
    }
  };
}

/**
 * Dibuja el chevron en un lienzo de 48 × 48 (se registra con pixelRatio 2: 24 ×
 * 24 de pantalla, 12 de alto el trazo). Apunta a la derecha, que es el sentido
 * de la línea para `symbol-placement: line`. Blanco con un filo oscuro: es una
 * imagen y no se repinta entre día y noche, así que se tiene que leer en los dos.
 *
 * @param {CanvasRenderingContext2D} g
 */
export function dibujarChevron(g) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(16, 12);
  g.lineTo(30, 24);
  g.lineTo(16, 36);
  g.strokeStyle = 'rgba(4, 40, 44, 0.55)';
  g.lineWidth = 11;
  g.stroke();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.stroke();
}
