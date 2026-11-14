/**
 * Lo que decide el mapa en 3D (AD-67), sin three.js ni MapLibre: qué color lleva
 * cada cosa, qué gálibo se proyecta, cuánto mide en pantalla, cuánto se inclina y
 * cuáles se ven sin pisarse. El dibujo vive en holograma.js; esto tiene tests en
 * tests/web/holograma.test.mjs.
 */

/**
 * El neón de cada categoría de lugar. El rojo y el verde quedan afuera a
 * propósito: en la app el rojo es "no pasás" y el verde es "correcto" (skill de
 * diseño §10), así que el auxilio, que en el boceto era rojo, pasó a violeta, y
 * la playa a índigo para no confundirse con él.
 */
export const COLOR_DE_LUGAR = {
  taller: '#19d3ff',
  gomeria: '#ff2bd6',
  estacion: '#ff6a2b',
  comer: '#14ffd2',
  auxilio: '#b45cff',
  playa: '#5c7cff'
};

/** Los avisos: rojo sólo lo que tu camión no pasa; ámbar lo justo y los radares. */
export const COLOR_DE_AVISO = { noPasa: '#ff2d55', justo: '#ffc21a', radar: '#ffc21a' };

export const colorDelLugar = (calcomania) => COLOR_DE_LUGAR[calcomania] ?? COLOR_DE_LUGAR.taller;

/** Hasta cuántos metros de más un gálibo "pasa justo". Lo usa también la señal plana (layers.js). */
export const MARGEN_JUSTO = 0.3;

/**
 * El globo que le toca a un gálibo para este camión, o null si no va ninguno.
 *
 * Un gálibo que el camión pasa con aire no es un aviso: en el Paseo del Bajo cada
 * puente de 5,1 m era un globo y la avenida quedaba tapada por una pared de
 * carteles (medido en el boceto del 14/11/2026). Sin camión no hay con qué
 * comparar. Y un gálibo sin altura no es "0 m": `Number(null)` da 0.
 */
export function globoDeGalibo(metros, altoCamion) {
  const alto = typeof altoCamion === 'number' ? altoCamion : NaN;
  const m = typeof metros === 'number' ? metros : Number.parseFloat(metros);
  if (!Number.isFinite(alto) || !Number.isFinite(m)) return null;

  if (m < alto) return { estado: 'no-pasa', color: COLOR_DE_AVISO.noPasa, prioridad: 3 };
  if (m < alto + MARGEN_JUSTO) return { estado: 'justo', color: COLOR_DE_AVISO.justo, prioridad: 2 };
  return null;
}

/** Metros que mide un píxel en este zoom y esta latitud (tiles de 512). */
export function metrosPorPixel(zoom, lat) {
  return 40075016.686 * Math.cos(lat * Math.PI / 180) / (512 * 2 ** zoom);
}

/**
 * Cuánto agrandar algo de `metros` para que en pantalla no mida menos de
 * `pixeles`. De cerca va a su escala (1); de lejos crece, para que el camión no
 * desaparezca y los pines no sean puntitos (pedido del usuario, 14/11/2026).
 */
export const escalaMinima = (mpp, metros, pixeles) => Math.max(1, pixeles * mpp / metros);

/**
 * Cuánto se inclina un holograma hacia la cámara, como fracción del ángulo que
 * le falta para mirarla de frente. Con la cámara del viaje, poco ("no inclines
 * tanto"); desde arriba, más, para que el cartel no se vea de canto.
 */
export const inclinacion = (pitch) => 0.4 + 0.45 * Math.max(0, (45 - pitch) / 45);

/** Desde este zoom para afuera, con ruta, sólo se ve lo que está sobre ella. */
export const ZOOM_LEJOS = 16.5;

/**
 * Desde que zoom se ven los hologramas. Era 13, como los pines planos, y el usuario
 * pidio verlos desde mas lejos (14/11/2026): a 11 ya entra media Ciudad, y el tope de
 * MAXIMO_VISIBLES y la separacion en pantalla siguen evitando el confeti.
 */
export const ZOOM_MINIMO = 11;

/**
 * Lo que no llega a holograma —lejos, o fuera de los MAXIMO_VISIBLES— queda como un
 * destello de su color, a cualquier zoom: mirando toda la Ciudad tiene que verse que
 * los lugares prendidos estan ahi (pedido del usuario, 14/11/2026). En pixeles de
 * pantalla: 10 de lejos, 18 desde el zoom 15.
 */
export function tamanoDeSena(zoom) {
  const f = Math.min(1, Math.max(0, (zoom - 9) / 6));
  return 10 + 8 * f;
}

/** Cuantos destellos entran en la unica llamada que los dibuja. */
export const MAXIMO_SENAS = 600;

/** Cuántos hologramas puede haber a la vez: el teléfono también tiene que dibujar el mapa. */
export const MAXIMO_VISIBLES = 12;

const A_LA_RUTA = { pin: 220, globo: 60 };
const LIBRE_DEL_CAMION = 40;

/**
 * Cuáles se ven. Cada candidato trae su punto en pantalla (`x`, `y`), su
 * `prioridad` (3 lo que no pasás, 2 lo justo y los radares, 1 los lugares), su
 * `tipo` (pin o globo), `aRuta` (metros a la ruta, o null sin ruta) y si es el
 * lugar `elegido`. Gana el más importante y, a igual importancia, el más cercano
 * a vos; nada se pisa a menos de `sep` px, y durante el viaje nada tapa al camión.
 */
/** Cuantos de los MAXIMO_VISIBLES quedan para los lugares cuando hay a la vista. */
export const RESERVA_DE_LUGARES = 4;

export function elegirVisibles(candidatos, { yo, camion = false, lejos, sep }) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lista = candidatos
    .filter((c) => c.elegido || !lejos || c.aRuta === null || c.aRuta === undefined || c.aRuta < A_LA_RUTA[c.tipo])
    .filter((c) => c.elegido || !camion || dist(c, yo) > LIBRE_DEL_CAMION)
    .sort((a, b) => (Number(Boolean(b.elegido)) - Number(Boolean(a.elegido))) || (b.prioridad - a.prioridad) || (dist(a, yo) - dist(b, yo)));

  // Los globos van primero por prioridad, pero no se quedan con todo: con lugares
  // a la vista, RESERVA_DE_LUGARES quedan para ellos. Lo que la separacion no deje
  // usar a los lugares vuelve a los globos en la segunda vuelta.
  const reserva = Math.min(RESERVA_DE_LUGARES, lista.filter((c) => c.tipo === 'pin').length);
  const elegidos = [];
  const entra = (c) => c.elegido || elegidos.every((e) => dist(e, c) > sep);
  for (const vuelta of [1, 2]) {
    for (const c of lista) {
      if (elegidos.length >= MAXIMO_VISIBLES) break;
      if (elegidos.includes(c)) continue;
      const globos = elegidos.filter((e) => e.tipo === 'globo').length;
      if (vuelta === 1 && c.tipo === 'globo' && !c.elegido && globos >= MAXIMO_VISIBLES - reserva) continue;
      if (entra(c)) elegidos.push(c);
    }
  }
  return elegidos;
}

/** Metros de un punto [lng, lat] al tramo más cercano de la ruta; null sin ruta. */
export function distanciaALaRuta(punto, ruta) {
  if (!ruta || ruta.length < 2) return null;

  const k = Math.cos(punto[1] * Math.PI / 180) * 111320;
  let mejor = Infinity;
  for (let i = 1; i < ruta.length; i++) {
    const ax = (ruta[i - 1][0] - punto[0]) * k, ay = (ruta[i - 1][1] - punto[1]) * 111320;
    const bx = (ruta[i][0] - punto[0]) * k, by = (ruta[i][1] - punto[1]) * 111320;
    const dx = bx - ax, dy = by - ay, largo = dx * dx + dy * dy;
    const t = largo ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / largo)) : 0;
    mejor = Math.min(mejor, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return mejor;
}
