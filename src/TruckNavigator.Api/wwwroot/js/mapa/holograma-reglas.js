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

/**
 * Los avisos, cada uno con su color (decisión del usuario, 15/11/2026): rojo lo que
 * tu camión no pasa, verde lo que pasa, ámbar —naranja de verdad— lo que pasa muy
 * justo, y amarillo el radar. Con el ámbar y el radar del mismo amarillo, "pasás
 * justo" se leía como "cámara".
 */
export const COLOR_DE_AVISO = { noPasa: '#ff2d55', pasa: '#30d158', justo: '#ff8a00', radar: '#ffc21a' };

export const colorDelLugar = (calcomania) => COLOR_DE_LUGAR[calcomania] ?? COLOR_DE_LUGAR.taller;

/** Hasta cuántos metros de más un gálibo "pasa muy justo" (15 cm). Lo usa también la señal plana (layers.js). */
export const MARGEN_JUSTO = 0.15;

/**
 * El globo que le toca a un gálibo para este camión, o null si no va ninguno.
 *
 * Lo que pasás también se proyecta, en verde y con la menor prioridad: lo tapan
 * los avisos y los lugares. Para que una serie de puentes no sea una pared de
 * globos (el Paseo del Bajo, boceto del 14/11/2026) está `seriesDeGalibos`. Sin
 * camión no hay con qué comparar. Y un gálibo sin altura no es "0 m": `Number(null)` da 0.
 */
export function globoDeGalibo(metros, altoCamion) {
  const alto = typeof altoCamion === 'number' ? altoCamion : NaN;
  const m = typeof metros === 'number' ? metros : Number.parseFloat(metros);
  if (!Number.isFinite(alto) || !Number.isFinite(m)) return null;

  if (m < alto) return { estado: 'no-pasa', color: COLOR_DE_AVISO.noPasa, prioridad: 3 };
  if (m < alto + MARGEN_JUSTO) return { estado: 'justo', color: COLOR_DE_AVISO.justo, prioridad: 2 };
  return { estado: 'pasa', color: COLOR_DE_AVISO.pasa, prioridad: 0 };
}

/** Hasta cuántos metros de distancia dos gálibos verdes son de la misma serie. */
export const DISTANCIA_DE_SERIE = 150;

const metrosEntre = (a, b) => {
  const k = Math.cos(a[1] * Math.PI / 180) * 111320;
  return Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * 111320);
};

/** Las series: cada una, los índices de los que cumplen `entra` y están a menos de DISTANCIA_DE_SERIE en cadena. */
function seriesDe(galibos, entra) {
  const verdes = galibos.map((g, i) => i).filter((i) => entra(galibos[i].estado));
  const raiz = new Map(verdes.map((i) => [i, i]));
  const de = (i) => { while (raiz.get(i) !== i) { raiz.set(i, raiz.get(raiz.get(i))); i = raiz.get(i); } return i; };
  for (let a = 0; a < verdes.length; a++) {
    for (let b = a + 1; b < verdes.length; b++) {
      if (metrosEntre(galibos[verdes[a]].lngLat, galibos[verdes[b]].lngLat) < DISTANCIA_DE_SERIE) raiz.set(de(verdes[a]), de(verdes[b]));
    }
  }
  const series = new Map();
  for (const i of verdes) series.set(de(i), [...(series.get(de(i)) ?? []), i]);
  return [...series.values()];
}

/**
 * Qué va en cada gálibo de la lista: 'globo' o 'estela'. Los verdes a menos de
 * DISTANCIA_DE_SERIE uno de otro forman una serie; con tres o más, sólo las dos
 * puntas —las más lejanas entre sí— son globo y el medio lo cubre la estela, la
 * línea de energía de `trazosDeSeries` (pedido del usuario, 15/11/2026). Rojo y
 * ámbar son siempre globo y no entran en la serie. Recibe `{ lngLat, estado }`.
 */
export function seriesDeGalibos(galibos) {
  const que = new Array(galibos.length).fill('globo');
  for (const serie of seriesDe(galibos, (e) => e === 'pasa')) {
    if (serie.length < 3) continue;
    const lejos = (desde) => serie.reduce((m, i) => (metrosEntre(galibos[desde].lngLat, galibos[i].lngLat) > metrosEntre(galibos[desde].lngLat, galibos[m].lngLat) ? i : m), serie[0]);
    const una = lejos(serie[0]);
    const otra = lejos(una);
    for (const i of serie) if (i !== una && i !== otra) que[i] = 'estela';
  }
  return que;
}

/** Cuánto pesa cada estado: un tramo lleva el peor de sus dos puntas. */
const GRAVEDAD = { pasa: 0, justo: 1, 'no-pasa': 2 };

/**
 * Los tramos de la estela, por todos los gálibos (pedido del usuario, 15/11/2026):
 * por cada serie de dos o más, el árbol más corto que los une (Prim). Sobre una
 * calle eso es la calle misma, punto a punto, y en un distribuidor sigue las ramas
 * en vez de cruzar en zigzag. Cada tramo lleva el peor estado de sus dos puntas:
 * entre un verde y un rojo, el flujo ya es rojo. Devuelve `[{ tramo: [a, b], estado }]`
 * con `[lng, lat]`.
 */
export function trazosDeSeries(galibos) {
  const tramos = [];
  for (const serie of seriesDe(galibos, (e) => e in GRAVEDAD)) {
    if (serie.length < 2) continue;
    const dentro = new Set([serie[0]]);
    while (dentro.size < serie.length) {
      let mejor = null;
      for (const a of dentro) {
        for (const b of serie) {
          if (dentro.has(b)) continue;
          const d = metrosEntre(galibos[a].lngLat, galibos[b].lngLat);
          if (!mejor || d < mejor.d) mejor = { a, b, d };
        }
      }
      dentro.add(mejor.b);
      const [ea, eb] = [galibos[mejor.a].estado, galibos[mejor.b].estado];
      tramos.push({ tramo: [galibos[mejor.a].lngLat, galibos[mejor.b].lngLat], estado: GRAVEDAD[ea] >= GRAVEDAD[eb] ? ea : eb });
    }
  }
  return tramos;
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
 * `prioridad` (3 lo que no pasás, 2 lo muy justo y los radares, 1 los lugares, 0 lo que pasás), su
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
