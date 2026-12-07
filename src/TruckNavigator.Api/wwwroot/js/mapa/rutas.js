/**
 * Las rutas: lo que se dice de una ruta en una tarjeta de la vista general
 * del viaje, y la hoja de elegir ruta (waze-01, waze-02 y el prototipo).
 *
 *   · `porDonde`: "Por Av. Gral. Paz; Av. Lugones", las dos vias mas largas;
 *   · `textoDeEstado` y `chipsDeRuta`: la linea de estado y los chips;
 *   · `porcentajeEnRed` y `barraDeLaRedMarkup`: la barra de la Red;
 *   · `hojaRutas`, `cabeceraDeRutas`, `pildoraDelCamion`: la hoja de elegir.
 *
 * Todo puro y probado en tests/web/rutas.test.mjs. El marcado vive aca
 * tambien, para que la vista general y la lista de rutas lo compartan;
 * navigate.js lo engancha.
 */

import { abreviarCalle } from './viaje.js';
import { calcomania, chip, dibujo } from './piezas.js';
import { escapeHtml } from '../ui.js';
import { t, tn, clave } from '../i18n.js';

/* ---------------------------------------------------------------------------
   Las opciones que devuelve el servidor

   POST /api/routes trae la recomendada en la raiz y las demas en
   `alternatives`, ya ordenadas por lo que le conviene a un camion. Aca se
   aplanan, y elegir una es por posicion: la misma que despues viaja en
   `routeIndex` al arrancar el viaje.
--------------------------------------------------------------------------- */

/** La recomendada y sus alternativas, en ese orden. */
export function opcionesDeRuta(respuesta) {
  if (!respuesta) return [];
  return [respuesta, ...(respuesta.alternatives ?? [])];
}

/** La ruta de la posicion pedida; una posicion que no existe da la recomendada. */
export function elegirAlternativa(respuesta, indice) {
  const opciones = opcionesDeRuta(respuesta);
  if (opciones.length === 0) return null;
  return opciones[Number.isInteger(indice) && indice >= 0 && indice < opciones.length ? indice : 0];
}

/**
 * Si una opcion calculada desde donde esta el camion es, a los fines
 * practicos, la ruta que ya se sigue: va por las mismas vias y mide lo mismo
 * (con un 5 % de tolerancia, porque el punto de partida no es exactamente el
 * mismo). Se usa para no ofrecer "Ir" por la ruta en la que ya se esta.
 *
 * @param {{por: string, metros: number}} a  lo que falta de la ruta actual
 * @param {{por: string, metros: number}} b  la opcion
 */
export function mismaRuta(a, b) {
  if (!a || !b || a.por !== b.por) return false;
  const tolerancia = Math.max(50, a.metros * 0.05);
  return Math.abs(a.metros - b.metros) <= tolerancia;
}

/* ---------------------------------------------------------------------------
   Por donde
--------------------------------------------------------------------------- */

/**
 * La via con su nombre mas corto. OSM le pone a la misma ruta "Ruta Nacional 14" y
 * "Ruta Nacional 14 José Gervasio Artigas": son una. El espacio es lo que separa
 * la 14 de la 1.
 */
function nombreDeLaVia(nombre, todos) {
  let corto = nombre;
  for (const otro of todos) {
    if (otro.length < corto.length && nombre.startsWith(`${otro} `)) corto = otro;
  }
  return corto;
}

/**
 * "Por A; B": las dos vias por las que mas se anda, en el orden en que se
 * toman. La misma via en varios tramos suma una sola vez.
 *
 * @param {Array} instrucciones las de la ruta
 * @param {number} desde        el paso desde el que contar (lo anterior ya se hizo)
 */
export function porDonde(instrucciones, desde = 0) {
  if (!Array.isArray(instrucciones)) return '';

  const metros = new Map();
  const orden = [];
  const pasos = instrucciones.slice(desde);
  const nombres = new Set(pasos.map((paso) => (paso?.streetName ?? '').trim()).filter(Boolean));

  for (const instruccion of pasos) {
    const crudo = (instruccion?.streetName ?? '').trim();
    if (!crudo) continue;

    const nombre = nombreDeLaVia(crudo, nombres);

    if (!metros.has(nombre)) orden.push(nombre);
    metros.set(nombre, (metros.get(nombre) ?? 0) + (instruccion.distanceMeters ?? 0));
  }

  const principales = [...metros.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([nombre]) => nombre);

  if (principales.length === 0) return '';

  return t('Por {calles}', { calles: orden.filter((n) => principales.includes(n)).map(abreviarCalle).join('; ') });
}

/* ---------------------------------------------------------------------------
   Que dice cada ruta al elegir

   Donde Waze dice "Trafico habitual", aca va cuanto va por la Red: es lo que
   decide entre dos rutas para un camion. Y los chips cuentan lo que hay en el
   camino con el color de cada cosa: amarillo es salir de la Red; el rojo no
   aparece sobre ninguna ruta (AD-47).
--------------------------------------------------------------------------- */

const COLOR_CHIP = { red: '#f9c531', radar: '#4f6d8e', galibo: '#8b949e', paso: '#8b949e' };

const metrosLegibles = (metros) => (metros < 1000
  ? `${Math.round(metros)} m`
  : `${(metros / 1000).toFixed(1).replace('.', ',')} km`);

const fueraDeLaRed = (route) => (route.accessLegs ?? []).reduce((suma, leg) => suma + (leg.distanceMeters ?? 0), 0);

/* La Ley 2148 es de la Ciudad: una ruta que sale de CABA no se nombra con ella
   (AD-64). enCaba falta en un servidor viejo, y ahi se lee como siempre. */
export const fueraDeCaba = (route) => (route.enCaba ?? 'toda') !== 'toda';

export function porLaRed(route) {
  const enCaba = route.enCaba ?? 'toda';
  if (enCaba === 'nada') return t('por rutas');
  return enCaba === 'parte' ? t('por la Red y rutas') : t('por la Red');
}

/** La linea fija de Detalles: sin ella, la ruta parece prometer mas de lo que sabe. */
export function avisoFueraDeCaba(route) {
  return fueraDeCaba(route)
    ? t('Fuera de CABA sólo conocemos los puentes bajos que alguien declaró: mirá la señalización.')
    : null;
}

/**
 * "Toda por la Red" / "Mejor ruta, 85% por la Red" / "Sale de la Red 9,3 km".
 *
 * @param {object} route          la ruta, con heavyNetworkSharePercent y accessLegs
 * @param {boolean} esRecomendada si es la primera de la lista
 */
export function textoDeEstado(route, esRecomendada) {
  const share = route.heavyNetworkSharePercent ?? 0;

  const por = porLaRed(route);

  const metros = fueraDeLaRed(route);

  // "Toda" al lado de un chip con siete tramos locales se contradice: el porcentaje se
  // redondea para arriba y los tramos pueden ser pocos kilometros en mil.
  if (share >= 99.5) {
    if (metros <= 0) return t('Toda {por}', { por });
    const distancia = metrosLegibles(metros);
    return fueraDeCaba(route)
      ? t('Casi toda {por}, {distancia} locales', { por, distancia })
      : t('Casi toda {por}, {distancia} fuera', { por, distancia });
  }

  if (esRecomendada) return t('Mejor ruta, {p}% {por}', { p: Math.round(share), por });

  if (metros <= 0) return `${Math.round(share)}% ${por}`;

  const distancia = metrosLegibles(metros);
  return fueraDeCaba(route) ? t('Deja las rutas {distancia}', { distancia }) : t('Sale de la Red {distancia}', { distancia });
}

/**
 * Los chips de una ruta: fuera de la Red, radares, galibos (siempre "pasas":
 * uno que no se pasa no llega a la ruta) y pasos a nivel.
 *
 * @param {Array} alerts  lo que devuelve alertsAlongRoute para esa ruta
 * @param {object} route  la ruta
 * @returns {{color: string, texto: string}[]}
 */
export function chipsDeRuta(alerts, route) {
  const chips = [];
  const cuantos = (tipo) => alerts.filter((a) => a.tipo === tipo).length;

  if ((route.accessLegs ?? []).length) chips.push({ color: COLOR_CHIP.red, texto: fueraDeCaba(route) ? t('Tramo local') : t('Fuera de la Red') });

  const radares = cuantos('radar');
  if (radares) chips.push({ color: COLOR_CHIP.radar, texto: tn('{n} radar', '{n} radares', radares) });

  const galibos = alerts.filter((a) => a.tipo === 'galibo');
  if (galibos.length) {
    const masBajo = Math.min(...galibos.map((g) => g.metres));
    chips.push({ color: COLOR_CHIP.galibo, texto: t('Gálibo {altura} · pasás', { altura: masBajo.toFixed(2).replace('.', ',') }) });
  }

  const pasos = cuantos('paso');
  if (pasos) chips.push({ color: COLOR_CHIP.paso, texto: tn('{n} paso a nivel', '{n} pasos a nivel', pasos) });

  return chips;
}

/* ---------------------------------------------------------------------------
   La barra de la Red (el GPS sobrio, 08/11/2026)

   Reemplaza la linea de tiempo de Waze: un solo degradado, sin cortes, azul
   adentro de la Red y magenta afuera, con el violeta de la app en el punto
   que dice el porcentaje (`--p`). Los avisos no van sobre la barra: salen de
   la ruta (AD-47) y se dicen en la leyenda y en Detalles.
--------------------------------------------------------------------------- */

/** Cuanto de la ruta va por la Red, entero de 0 a 100: el dato de "85% por la Red". */
export function porcentajeEnRed(route) {
  const share = Number(route?.heavyNetworkSharePercent);
  if (!Number.isFinite(share)) return 0;
  return Math.min(100, Math.max(0, Math.round(share)));
}

/** La barra dibujada; el porcentaje se recorta a 0–100 y lo que no es numero vale 0. */
export function barraDeLaRedMarkup(porcentaje) {
  const p = Number.isFinite(porcentaje) ? Math.min(100, Math.max(0, Math.round(porcentaje))) : 0;
  return `<div class="gps-barra-red" style="--p: ${p}%" role="img" aria-label="${escapeHtml(t('{p} % por la Red', { p }))}"></div>`;
}

/* ---------------------------------------------------------------------------
   La tarjeta
--------------------------------------------------------------------------- */

/**
 * Una tarjeta de ruta de "cambiar de ruta" durante el viaje: la tarjeta
 * entera es el boton. El tiempo y los km, "Tu ruta" en la que se sigue,
 * "Por…" y la barra de la Red con cuanto va por ella.
 *
 * @param {object} r  { tiempo, km, por, datos, red, elegida, chips }
 *   `datos` son atributos para el boton (data-*), ya escapados;
 *   `red` es el porcentaje por la Red (porcentajeEnRed);
 *   `chips` lo que hay en ese camino (chipsDeRuta): sin eso se elige a ciegas.
 */
export function tarjetaDeRutaMarkup({ tiempo, km, por, datos = '', red = 0, elegida = false, chips = [] }) {
  const p = Number.isFinite(red) ? Math.round(Math.min(100, Math.max(0, red))) : 0;
  return `
  <button type="button" class="gps-tarjeta-ruta${elegida ? ' elegida' : ''}" ${datos}>
    <span class="gps-ruta-cabeza"><b>${escapeHtml(tiempo)}</b><span>${escapeHtml(km ?? '')}</span>${elegida ? `<em class="gps-tag">${t('Tu ruta')}</em>` : ''}</span>
    ${por ? `<span class="gps-ruta-por">${escapeHtml(por)}</span>` : ''}
    ${barraDeLaRedMarkup(p)}
    <span class="gps-barra-tx"><span class="gps-ruta-estado"><b>${p} %</b> ${t('por la Red')}</span></span>
    ${chips.length ? `<span class="gps-ruta-chips">${chips.map((c) => chip(c.color, c.texto)).join('')}</span>` : ''}
  </button>`;
}

/* ---------------------------------------------------------------------------
   La hoja de elegir ruta (el prototipo, tablero "Rutas")

   Cabecera negra de 55 con "origen → destino" en 18, la tira de mapa de 117
   con la pildora del camion flotando, filas de 145 —el tiempo en 27 negrita,
   celeste y sobre negro en la elegida; los km en 18 gris; "Por…" en 18; el
   estado en 16 gris; los chips de 25— y abajo las pildoras "Detalles" y
   "Arrancar" de 48. Donde Waze dice "Trafico habitual", aca cuanto va por la
   Red; donde dice "Evitar", el camion.
--------------------------------------------------------------------------- */

/** Lo que va antes de la primera coma de una direccion, abreviado como en los carteles. */
export function nombreCorto(label) {
  return abreviarCalle(String(label ?? '').split(',')[0].trim());
}

const toneladasDe = (camion) => (camion.grossWeightKg / 1000).toFixed(1).replace('.0', '').replace('.', ',');

/** "El Rayo · 40 t": la pildora que flota sobre la tira de mapa. */
export function textoDelCamion(camion) {
  if (!camion) return t('Elegí un camión');
  return `${camion.name} · ${toneladasDe(camion)} t`;
}

/**
 * "Semirremolque · 4,20 m · 40 t": el camion en Detalles, con la altura.
 *
 * La altura va porque es la medida que mas decide por donde se puede ir —en
 * CABA, 251 de los 576 galibos estan declarados en 4,10 m—, y en Detalles es
 * donde se revisa la ruta antes de salir. Sin altura declarada no se inventa:
 * queda el peso solo.
 */
export function medidasDelCamion(camion) {
  if (!camion) return t('Elegí un camión');

  const alto = Number.parseFloat(camion.heightMeters);
  return Number.isFinite(alto) && alto > 0
    ? `${camion.name} · ${alto.toFixed(2).replace('.', ',')} m · ${toneladasDe(camion)} t`
    : textoDelCamion(camion);
}

/**
 * La cabecera: la flecha de volver y "Mi ubicación → Puerto".
 *
 * El origen que salio del GPS se llama "Mi ubicación", como en Waze, aunque
 * ya tenga direccion: es lo que el conductor entiende sin leer.
 *
 * @param {{origen: {label: string, actual?: boolean}|null, destino: {label: string}|null}} puntos
 */
export function cabeceraDeRutas({ origen, destino }) {
  const desde = origen?.actual ? t('Mi ubicación') : nombreCorto(origen?.label);
  const hasta = nombreCorto(destino?.label);

  return `
  <div class="gps-cabecera">
    <button type="button" class="gps-cabecera-volver" data-accion="volver" aria-label="${t('Volver')}">${dibujo('atras', 22, 2.4)}</button>
    <div class="gps-cabecera-titulo"><span>${escapeHtml(desde)}</span><i>→</i><span>${escapeHtml(hasta)}</span></div>
  </div>`;
}

/** La pildora de 42 con el camion elegido; tocarla lleva a cambiarlo. */
export function pildoraDelCamion(camion) {
  return `<button type="button" class="gps-pildora-camion" data-accion="camion">${dibujo('camion', 20, 2.4)}<span>${escapeHtml(textoDelCamion(camion))}</span>${dibujo('abajo', 18, 2.6)}</button>`;
}

/**
 * Una tarjeta de la lista: el tiempo manda, con los km y "Mejor ruta" en la
 * primera; por donde va; la barra de la Red; y la leyenda —el estado y los
 * chips—. La recomendada ya dice "Mejor ruta" en la etiqueta: el estado no lo
 * repite.
 */
function filaDeRuta({ tiempo, km, por = '', estado = '', chips = [], red = 0 }, indice, elegida) {
  const mejor = indice === 0;
  const prefijo = `${t('Mejor ruta')}, `;
  const leyenda = mejor && estado.startsWith(prefijo) ? estado.slice(prefijo.length) : estado;

  return `
  <button type="button" class="gps-ruta${elegida ? ' elegida' : ''}" data-accion="elegir" data-indice="${indice}">
    <span class="gps-ruta-cabeza"><b>${escapeHtml(tiempo)}</b><span>${escapeHtml(km)}</span>${mejor ? `<em class="gps-tag">${t('Mejor ruta')}</em>` : ''}</span>
    ${por ? `<span class="gps-ruta-por">${escapeHtml(por)}</span>` : ''}
    ${barraDeLaRedMarkup(red)}
    <span class="gps-barra-tx">
      ${leyenda ? `<span class="gps-ruta-estado">${escapeHtml(leyenda)}</span>` : ''}
      ${chips.length ? `<span class="gps-ruta-chips">${chips.map((c) => chip(c.color, c.texto)).join('')}</span>` : ''}
    </span>
  </button>`;
}

/**
 * La hoja: la manija, "Elegí la ruta" con el camion al lado, una tarjeta por
 * ruta y el boton que manda.
 *
 * @param {{rutas: Array<{tiempo, km, por, estado, chips, red}>, elegida: number, camion?: string}} estado
 *   `camion` es el marcado de pildoraDelCamion, ya armado.
 */
export function hojaRutas({ rutas = [], elegida = 0, camion = '' } = {}) {
  return `
  <div class="gps-manija angosta"></div>
  <div class="gps-rutas-titulo"><b>${t('Elegí la ruta')}</b>${camion}</div>
  <div class="gps-rutas">${rutas.map((r, i) => filaDeRuta(r, i, i === elegida)).join('')}</div>
  <div class="gps-acciones">
    <button type="button" class="gps-btn-uno" id="gps-continuar" data-accion="detalles">${t('Continuar')}</button>
  </div>`;
}

/* ---------------------------------------------------------------------------
   Los detalles de la ruta (el prototipo, tablero "Detalles")

   Lo que en la hoja vieja era prosa pasa a filas como las de Waze: las
   cifras, el mono diciendo lo unico que importa de esta ruta —habla una
   vez, aca, antes de arrancar—, lo que hay en el camino y las fuentes.
   Donde falta el dato, se dice.
--------------------------------------------------------------------------- */

const metrosEnM = (metros) => `${metros.toFixed(2).replace('.', ',')} m`;
const kmDeRuta = (metros) => `km ${(metros / 1000).toFixed(1).replace('.', ',')}`;

/** Las calles de los tramos fuera de la Red, una vez cada una y en orden. */
function callesDeLosTramos(route) {
  const calles = [];

  for (const leg of route.accessLegs ?? []) {
    const nombre = (leg.streetName ?? '').trim();
    if (!nombre || /^tramo sin nombre$/i.test(nombre) || calles.includes(nombre)) continue;
    calles.push(nombre);
  }

  return calles;
}

/** "A, B, C y 17 más". */
function listaCorta(nombres, max = 3) {
  const resto = nombres.length - max;
  const cabeza = nombres.slice(0, max).join(', ');
  return resto > 0 ? t('{lista} y {n} más', { lista: cabeza, n: resto }) : cabeza;
}

/**
 * "Av. J. B. Justo km 3,2 · km 9,1 y 2 más": donde cae cada aviso sobre la
 * ruta. Dos en el mismo lugar —los radares vienen de a pares, uno por mano;
 * un paso a nivel por cada via— se nombran una vez.
 */
function dondeCaen(avisos, max = 3) {
  const lugares = [...new Set(avisos.map((a) => (a.calle ? `${abreviarCalle(a.calle)} ${kmDeRuta(a.at)}` : kmDeRuta(a.at))))];
  const resto = lugares.length - max;
  const cabeza = lugares.slice(0, max).join(' · ');
  return resto > 0 ? t('{lista} y {n} más', { lista: cabeza, n: resto }) : cabeza;
}

const pasaElCamion = (camion, terminal = '.') => (camion?.heightMeters
  ? t('{camion} mide {altura}: pasás{fin}', { camion: camion.name, altura: metrosEnM(camion.heightMeters), fin: terminal })
  : t('Pasás{fin}', { fin: terminal }));

/**
 * Lo unico que importa de esta ruta, para la tarjeta del mono: salir de la
 * Red antes que nada; si no, el galibo mas bajo; si no, los radares; si no,
 * los pasos a nivel; y si no hay nada, que esta todo en orden.
 *
 * @returns {{momento: string, titulo: string, texto: string}}
 */
export function loQueImporta(route, alerts, camion) {
  const tramos = (route.accessLegs ?? []).length;

  if (tramos && fueraDeCaba(route)) {
    return {
      momento: 'alerta',
      titulo: tn('{n} tramo local', '{n} tramos locales', tramos),
      texto: t('Son {distancia} de calles para llegar. Fuera de CABA no tenemos cargadas normas de tránsito pesado: respetá la señalización de cada ciudad.', { distancia: metrosLegibles(fueraDeLaRed(route)) })
    };
  }

  if (tramos) {
    return {
      momento: 'alerta',
      titulo: tn('Ojo: {n} tramo fuera de la Red', 'Ojo: {n} tramos fuera de la Red', tramos),
      texto: t('Son {distancia}. La norma admite salir de la Red sólo para llegar al destino y volver por el camino más corto.', { distancia: metrosLegibles(fueraDeLaRed(route)) })
    };
  }

  const galibos = alerts.filter((a) => a.tipo === 'galibo');
  if (galibos.length) {
    const masBajo = metrosEnM(Math.min(...galibos.map((g) => g.metres)));
    return {
      momento: 'alerta',
      titulo: galibos.length === 1
        ? t('Un gálibo de {altura} en el camino', { altura: masBajo })
        : t('{n} gálibos en el camino, el más bajo de {altura}', { n: galibos.length, altura: masBajo }),
      texto: pasaElCamion(camion)
    };
  }

  const radares = alerts.filter((a) => a.tipo === 'radar').length;
  if (radares) {
    return {
      momento: 'radar',
      titulo: tn('{n} radar en el camino', '{n} radares en el camino', radares),
      texto: t('Te aviso antes de cada uno. Manejá a la velocidad de la vía y listo.')
    };
  }

  const pasos = alerts.filter((a) => a.tipo === 'paso').length;
  if (pasos) {
    return {
      momento: 'alerta',
      titulo: tn('{n} paso a nivel en el camino', '{n} pasos a nivel en el camino', pasos),
      texto: t('Bajá la velocidad al cruzarlos: te aviso antes de cada uno.')
    };
  }

  // Afuera no hay dato de radares ni de pasos a nivel, y casi ninguno de galibos: que no haya aviso no es que no haya nada.
  if (fueraDeCaba(route)) {
    return {
      momento: 'ruta',
      titulo: t('Sin avisos cargados'),
      texto: t('Va toda {por}. Fuera de CABA no tenemos todos los avisos: mirá la señalización.', { por: porLaRed(route) })
    };
  }

  return {
    momento: 'ruta',
    titulo: t('Todo en orden'),
    texto: t('Va toda {por} y no hay nada que avisar en el camino.', { por: porLaRed(route) })
  };
}

/**
 * Las filas de "En el camino": fuera de la Red con sus calles, los radares y
 * los pasos a nivel con la calle y el km donde caen, y los galibos con el
 * mas bajo.
 *
 * @returns {{icono: string, titulo: string, sub: string}[]}
 */
export function filasDelCamino(route, alerts, camion) {
  const filas = [];

  if ((route.accessLegs ?? []).length) {
    const calles = callesDeLosTramos(route);
    filas.push({
      icono: 'red',
      titulo: `${fueraDeCaba(route) ? t('Tramos locales') : t('Fuera de la Red')} · ${metrosLegibles(fueraDeLaRed(route))}`,
      sub: calles.length ? listaCorta(calles) : t('Tramos sin nombre')
    });
  }

  const radares = alerts.filter((a) => a.tipo === 'radar');
  if (radares.length) {
    filas.push({ icono: 'radar', titulo: tn('{n} radar de velocidad', '{n} radares de velocidad', radares.length), sub: dondeCaen(radares) });
  }

  const galibos = alerts.filter((a) => a.tipo === 'galibo');
  if (galibos.length) {
    const masBajo = metrosEnM(Math.min(...galibos.map((g) => g.metres)));
    filas.push({
      icono: 'galiboOk',
      titulo: tn('{n} gálibo · {altura}', '{n} gálibos · el más bajo {altura}', galibos.length, { altura: masBajo }),
      sub: pasaElCamion(camion, '')
    });
  }

  const pasos = alerts.filter((a) => a.tipo === 'paso');
  if (pasos.length) {
    filas.push({ icono: 'paso', titulo: tn('{n} paso a nivel', '{n} pasos a nivel', pasos.length), sub: dondeCaen(pasos) });
  }

  return filas;
}

/* Las fuentes de lo que no viene con su referencia en la ruta. Ver
   docs/data-sources.md; la de la Red la trae cada hallazgo del servidor. */
const FUENTE_RED = {
  titulo: clave('Ley 2148, arts. 9.10.1 y 9.10.5 (mod. Ley 6.401/2020)'),
  sub: clave('Red de Tránsito Pesado · transcripción comunitaria en OpenStreetMap (hgv=designated)')
};

const FUENTE_RUTAS = {
  titulo: clave('Rutas nacionales y provinciales según OpenStreetMap. No es una norma.'),
  sub: clave('OpenStreetMap, etiqueta highway')
};

const FUENTES_DE_AVISOS = {
  radar: { titulo: clave('Radares: Buenos Aires Data'), sub: clave('Cámaras fijas de control vehicular, GCBA · CC-BY-2.5-AR') },
  galibo: { titulo: clave('Gálibos: OpenStreetMap'), sub: clave('Alturas máximas declaradas (maxheight) · ODbL') },
  paso: { titulo: clave('Pasos a nivel: OpenStreetMap'), sub: clave('Cruces ferroviarios (railway=level_crossing) · ODbL') }
};

/* Las fuentes fijas se traducen al mostrarlas, no al cargar el módulo. */
const traducida = (fuente) => ({ titulo: t(fuente.titulo), sub: t(fuente.sub) });

/**
 * Las fuentes de esta ruta: la norma y el dato de la Red —tal como los
 * declara el servidor en cada hallazgo, o la referencia fija si la ruta va
 * toda por la Red— y una por cada cosa que aparece en el camino.
 *
 * @returns {{titulo: string, sub: string}[]}
 */
export function fuentesDeLaRuta(route, alerts) {
  const fuentes = [];
  const vistas = new Set();

  for (const leg of route.accessLegs ?? []) {
    for (const hallazgo of leg.findings ?? []) {
      const titulo = (hallazgo.ruleReference ?? '').trim();
      if (!titulo || vistas.has(titulo)) continue;
      vistas.add(titulo);
      fuentes.push({ titulo, sub: (hallazgo.dataReference ?? '').trim() });
    }
  }

  const enCaba = route.enCaba ?? 'toda';
  const yaEsta = (texto) => fuentes.some((f) => f.titulo.includes(texto));

  if (enCaba !== 'nada' && !yaEsta('2148') && (enCaba === 'parte' || fuentes.length === 0)) fuentes.push(traducida(FUENTE_RED));
  // El hallazgo del servidor llega en el idioma del pedido: la frase se busca en el mismo.
  if (enCaba !== 'toda' && !yaEsta(t('No es una norma'))) fuentes.push(traducida(FUENTE_RUTAS));

  for (const tipo of ['radar', 'galibo', 'paso']) {
    if (alerts.some((a) => a.tipo === tipo)) fuentes.push(traducida(FUENTES_DE_AVISOS[tipo]));
  }

  return fuentes;
}

/** Una cabecera de 55 con solo la flecha de volver y un titulo. */
export function cabeceraSimple(titulo) {
  return `
  <div class="gps-cabecera">
    <button type="button" class="gps-cabecera-volver" data-accion="volver" aria-label="${t('Volver')}">${dibujo('atras', 22, 2.4)}</button>
    <div class="gps-cabecera-titulo"><span class="gps-cabecera-solo">${escapeHtml(titulo)}</span></div>
  </div>`;
}

const filaDeDetalle = ({ icono = '', titulo, sub }) => `
  <div class="gps-fila">
    ${icono ? `<div class="gps-fila-ico">${calcomania(icono, 30)}</div>` : ''}
    <div class="gps-fila-texto"><b>${escapeHtml(titulo)}</b>${sub ? `<span class="gris">${escapeHtml(sub)}</span>` : ''}</div>
  </div>`;

/**
 * La hoja de detalles, flotando sobre el mapa con la ruta a la vista: el
 * camion, el destino como titulo y por donde, el tiempo grande con la hora de
 * llegada, la barra de la Red, lo unico que importa de esta ruta, "En el
 * camino", las fuentes en letra chica, y "Volver" y "Comenzar viaje" pegados
 * abajo. Sin el mono desde el GPS sobrio (08/11/2026): lo que decia queda
 * como una linea.
 *
 * Es la revision obligatoria antes de salir (AD-52): toda opcion de ruta
 * abre Detalles y solo de aca se entra al viaje.
 *
 * @param {{camion?, destino?, por?, nota?, aviso?, tiempo, hora, km, red, redPct?,
 *          importa?: {titulo, texto}, camino: Array, fuentes: Array}} d
 */
export function hojaDetalles({
  camion = '', destino = '', por = '', nota = '', aviso = '', tiempo, hora, km, red, redPct = null,
  importa = null, camino = [], fuentes = []
}) {
  const nada = aviso
    ? { titulo: t('Sin avisos cargados'), sub: t('Radares y pasos a nivel sólo los tenemos en CABA') }
    : { titulo: t('Nada que avisar'), sub: t('Ni radares, ni gálibos, ni pasos a nivel en el camino') };

  const fuente = (f) => escapeHtml(f.sub ? `${f.titulo} (${f.sub})` : f.titulo);

  return `
  <div class="gps-manija ancha"></div>
  <div class="gps-detalles">
    ${camion ? `<p class="gps-eyebrow">${dibujo('camion', 18, 2.2)}<span>${escapeHtml(camion)}</span></p>` : ''}
    ${destino ? `<b class="gps-titulo">${escapeHtml(destino)}</b>` : ''}
    ${por ? `<p class="gps-bajada">${escapeHtml(por)}</p>` : ''}
    <div class="gps-det-cifras">
      <b>${escapeHtml(tiempo)}</b><span>${escapeHtml(km)}</span>
      ${hora ? `<em class="gps-tag">${escapeHtml(hora)}</em>` : ''}
    </div>
    ${Number.isFinite(redPct) ? barraDeLaRedMarkup(redPct) : ''}
    <p class="gps-barra-tx"><span class="gps-ruta-estado">${escapeHtml(red)}</span></p>
    ${importa ? `<p class="gps-det-importa"><b>${escapeHtml(importa.titulo)}</b>${importa.texto ? ` ${escapeHtml(importa.texto)}` : ''}</p>` : ''}
    <div class="gps-sep"></div>
    <p class="gps-seccion">${t('En el camino')}</p>
    ${(camino.length ? camino : [nada]).map(filaDeDetalle).join('')}
    ${aviso ? `<p class="gps-detalles-nota">${escapeHtml(aviso)}</p>` : ''}
    ${nota ? `<p class="gps-detalles-nota">${escapeHtml(nota)}</p>` : ''}
    ${fuentes.length ? `<p class="gps-fuentes">${t('Fuentes')} · ${fuentes.map(fuente).join(' · ')}</p>` : ''}
  </div>
  <div class="gps-acciones">
    <button type="button" class="gps-btn-dos" data-accion="volver">${t('Volver')}</button>
    <button type="button" class="gps-btn-uno" id="gps-arrancar" data-accion="arrancar">${dibujo('flecha', 21, 2.4)}${t('Comenzar viaje')}</button>
  </div>`;
}
