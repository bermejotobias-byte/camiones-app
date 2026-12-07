/**
 * La capa de lugares: los puntos de interes sobre el mapa como pines de 32
 * (el prototipo, tableros "Capas" y "Lugar"). Disco oscuro con un anillo de
 * 3 que dice de donde sale el dato —blanco lo verificado, celeste lo de la
 * comunidad con el contador de votos, gris lo que nadie confirmo— y la
 * calcomania de la categoria adentro. Lo comunitario no se ve igual que lo
 * verificado (AD-46), tampoco en el pin.
 *
 * Lo puro —que pin le toca a cada lugar, como viaja al mapa, como se pide,
 * que dice la ficha— esta probado en tests/web/lugares.test.mjs. Lo de
 * MapLibre va en el medio: `instalarLugares` deja la fuente y la capa listas
 * y `mostrarLugares` las llena; los pines se dibujan a pedido cuando el mapa
 * los reclama (`styleimagemissing`), asi que no hay que registrar 6 x 3
 * imagenes de antemano. Como los otros iconos del mapa, van con colores
 * fijos. Al final, la ficha y el voto; navigate.js los engancha.
 */

import { dibujoDelPin, calcomania, dibujo } from './piezas.js';
import { escapeHtml } from '../ui.js';
import { t, tn, clave } from '../i18n.js';
import { CATEGORIAS } from './buscar.js';
import {
  CATEGORIA_EN_SINGULAR, calcomaniaDeCategoria, resumenDeVotos, destacadosOrdenados, manosMarkup, experienciaMarkup, EXPERIENCIA
} from './valorar.js';
import { volantesMarkup } from './volantes.js';

export { calcomaniaDeCategoria };

/* ---------------------------------------------------------------------------
   Que pin le toca a cada lugar
--------------------------------------------------------------------------- */

const ANILLO = { verificado: '#eaf1f5', comunidad: '#35b8e8', sin: '#5d6f7c', elegido: '#35b8e8' };

/** El disco del pin: vidrio oscuro; el del lugar elegido, azul petroleo con el anillo celeste (GPS sobrio). */
const DISCO = { elegido: '#0f2f3f' };
const DISCO_DE_SIEMPRE = '#16212a';

const votos = (poi) => (poi.community?.suitable ?? 0) + (poi.community?.notSuitable ?? 0);

/**
 * 'verificado' si la fuente lo confirma (Confirmed: lo dice el operador, una
 * fuente oficial o las reseñas); 'comunidad' si lo aporto alguien o
 * si hay votos; 'sin' cuando nadie dijo nada todavia. Lo verificado manda:
 * los votos nunca tocan lo verificado.
 */
export function estadoDelPin(poi) {
  if (poi.verificationLevel === 'Confirmed') return 'verificado';
  if (poi.community?.contributed || votos(poi) > 0) return 'comunidad';
  return 'sin';
}

/** El total de votos, solo en los pines de la comunidad; null si no va contador. */
export function contadorDelPin(poi) {
  if (estadoDelPin(poi) !== 'comunidad') return null;
  const total = votos(poi);
  return total > 0 ? total : null;
}

/* ---------------------------------------------------------------------------
   Al mapa y al servidor
--------------------------------------------------------------------------- */

/**
 * Los lugares como GeoJSON de puntos, con lo que la capa necesita para dibujar cada pin.
 * El lugar `elegido` (el de la ficha abierta) lleva el pin celeste y `elegido: true` para que la
 * capa lo agrande; en los demas las propiedades son las de siempre.
 */
export function featuresDeLugares(pois, elegido = null) {
  return {
    type: 'FeatureCollection',
    features: (pois ?? []).map((poi) => {
      const estado = estadoDelPin(poi);
      const contador = contadorDelPin(poi);
      const calcomania = calcomaniaDeCategoria(poi.category);
      const esElegido = elegido !== null && poi.id === elegido;

      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [poi.longitude, poi.latitude] },
        properties: {
          id: poi.id,
          nombre: poi.name,
          icono: `pin-${calcomania}-${esElegido ? 'elegido' : estado}`,
          estado,
          contador: contador === null ? '' : String(contador),
          ...(esElegido ? { elegido: true } : {})
        }
      };
    })
  };
}

/** Los ids de los chips como los nombres del servidor, en el orden de los chips. */
export function categoriasParaPedir(ids) {
  const activas = new Set(ids ?? []);
  return CATEGORIAS.filter((c) => activas.has(c.id)).map((c) => c.categoria).join(',');
}

/* ---------------------------------------------------------------------------
   El pin

   32 de ancho y 38 de alto con la cola, dibujado al doble para pantallas
   densas. El disco oscuro con un anillo fino de 2 y el trazo de 20 adentro,
   como el pin del GPS sobrio (lienzo del 08/11/2026).
--------------------------------------------------------------------------- */

const PIN_ANCHO = 32;
const PIN_ALTO = 38;

export function pinSvg(calcomania, estado) {
  const anillo = ANILLO[estado] ?? ANILLO.sin;
  const { inner, caja } = dibujoDelPin(calcomania);
  const disco = DISCO[estado] ?? DISCO_DE_SIEMPRE;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PIN_ANCHO * 2}" height="${PIN_ALTO * 2}" viewBox="0 0 ${PIN_ANCHO} ${PIN_ALTO}">` +
    `<path d="M11.5 28l4.5 8 4.5-8z" fill="${anillo}"/>` +
    `<circle cx="16" cy="16" r="15.2" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1"/>` +
    `<circle cx="16" cy="16" r="14.2" fill="${disco}" stroke="${anillo}" stroke-width="2"/>` +
    `<svg x="6" y="6" width="20" height="20" viewBox="0 0 ${caja} ${caja}" overflow="visible">${inner}</svg>` +
    '</svg>';
}

/** El disco del contador de votos: 17 dp, gris con borde blanco; el numero lo pone la capa. */
const badgeSvg = () =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 18 18">' +
  '<circle cx="9" cy="9" r="7.5" fill="#6e7378" stroke="#ffffff" stroke-width="2"/></svg>';

const ESTADOS = ['verificado', 'comunidad', 'sin'];

/** Todas las imagenes que la capa puede pedir: un pin por categoria y estado, mas el contador. */
export function nombresDePines() {
  return [
    ...CATEGORIAS.flatMap((c) => ESTADOS.map((estado) => `pin-${c.calcomania}-${estado}`)),
    'lugar-badge'
  ];
}

/** Las imagenes del pin elegido: una por categoria. Se dibujan de antemano como las otras. */
export function nombresDePinesElegidos() {
  return CATEGORIAS.map((c) => `pin-${c.calcomania}-elegido`);
}

/* ---------------------------------------------------------------------------
   MapLibre
--------------------------------------------------------------------------- */

export const CAPA_LUGARES = 'lugar-pin';
const CAPA_CONTADOR = 'lugar-contador';
const FUENTE = 'lugares';

const pendientes = new Set();

/** Los mapas que ya escuchan los iconos que faltan: el oyente va una sola vez por mapa. */
const escuchando = new WeakSet();

/** Carga un SVG como imagen y la registra; se llama cuando el mapa pide un icono que no tiene. */
function registrarImagen(map, nombre, svg) {
  if (map.hasImage(nombre) || pendientes.has(nombre)) return;
  pendientes.add(nombre);

  const img = new Image();
  img.onload = () => {
    pendientes.delete(nombre);
    if (!map.hasImage(nombre)) map.addImage(nombre, img, { pixelRatio: 2 });
  };
  img.onerror = () => pendientes.delete(nombre);
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/**
 * Deja la fuente y las capas listas, vacias. Idempotente: al cambiar de
 * estilo (el raster de respaldo, el dia) las capas se pierden y map.js las
 * vuelve a instalar en cada 'style.load'.
 */
/** Dibuja un pin (o el contador) y lo registra, si todavia no esta. */
function pedirImagen(map, id) {
  if (id === 'lugar-badge') return registrarImagen(map, id, badgeSvg());

  const partes = /^pin-([a-z]+)-(verificado|comunidad|sin|elegido)$/i.exec(id);
  if (partes) registrarImagen(map, id, pinSvg(partes[1], partes[2]));
}

export function instalarLugares(map) {
  // Al cambiar de pantalla el mapa se destruye y su estilo todavia dispara
  // eventos: el anfitrion puede llegar sin mapa (medido en el telefono el
  // 18/09/2026: "Invalid value used in weak set").
  if (!map) return;

  if (!escuchando.has(map)) {
    escuchando.add(map);
    map.on('styleimagemissing', ({ id }) => pedirImagen(map, id));
  }

  // Se dibujan todos de antemano: son 19 imagenes chicas y cargan mucho
  // antes de que lleguen los lugares del servidor. Sin esto MapLibre pide
  // cada una al encontrarla, la carga tarda un instante y avisa por consola
  // "could not be loaded" (medido en el telefono el 18/09/2026). El oyente
  // queda de respaldo: un estilo nuevo pierde las imagenes.
  for (const id of [...nombresDePines(), ...nombresDePinesElegidos()]) pedirImagen(map, id);

  if (map.getSource(FUENTE)) return;

  map.addSource(FUENTE, { type: 'geojson', data: featuresDeLugares([]) });

  map.addLayer({
    id: CAPA_LUGARES,
    // De lejos los pines se amontonan y no dicen nada: aparecen desde el zoom
    // en que se distingue una cuadra, como en Waze y Maps.
    minzoom: 13,
    type: 'symbol',
    source: FUENTE,
    layout: {
      'icon-image': ['get', 'icono'],
      // El lugar elegido (el de la ficha abierta) crece: se ve cual es.
      'icon-size': ['case', ['==', ['get', 'elegido'], true], 1.3, 1],
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true
    },
    paint: {
      // Lo que nadie confirmo se ve, pero apagado; el elegido, nunca.
      'icon-opacity': ['case', ['==', ['get', 'elegido'], true], 1, ['match', ['get', 'estado'], 'sin', 0.72, 1]]
    }
  });

  // El contador de votos, arriba a la derecha del pin, solo donde hay.
  map.addLayer({
    id: CAPA_CONTADOR,
    minzoom: 13,
    type: 'symbol',
    source: FUENTE,
    // El elegido crece y su contador quedaria suelto adentro del pin: no lo lleva.
    filter: ['all', ['!=', ['get', 'contador'], ''], ['!=', ['get', 'elegido'], true]],
    layout: {
      'icon-image': 'lugar-badge',
      'icon-size': 1,
      'icon-anchor': 'center',
      'icon-offset': [13, -33],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'text-field': ['get', 'contador'],
      'text-font': ['NotoSans-Bold'],
      'text-size': 11,
      'text-anchor': 'center',
      'text-offset': [1.18, -3],
      'text-allow-overlap': true,
      'text-ignore-placement': true
    },
    paint: { 'text-color': '#ffffff' }
  });

  aplicarPinesPlanos(map);
}

/**
 * Con el mapa en 3D (AD-67) los lugares son gotas holograficas y los pines
 * planos se esconden; si el 3D no anda, vuelven. Se recuerda para reaplicarlo
 * cuando un estilo nuevo reinstala las capas.
 */
let pinesEnHolograma = false;

export function ocultarPinesPlanos(map, si) {
  pinesEnHolograma = Boolean(si);
  aplicarPinesPlanos(map);
}

function aplicarPinesPlanos(map) {
  for (const id of [CAPA_LUGARES, CAPA_CONTADOR]) {
    if (map?.getLayer(id)) map.setLayoutProperty(id, 'visibility', pinesEnHolograma ? 'none' : 'visible');
  }
}

/** Pone estos lugares en el mapa (o ninguno), con el de la ficha abierta destacado si hay. */
export function mostrarLugares(map, pois, elegido = null) {
  map?.getSource(FUENTE)?.setData(featuresDeLugares(pois, elegido));
}

/* ---------------------------------------------------------------------------
   La ficha (el prototipo, tableros "Lugar verificado" y "Lugar de la comunidad")

   La tarjeta de Waze: la calcomania en una caja de 48, el nombre en 22
   negrita, la categoria, la distancia y la direccion en 14 gris, y "Ir"
   celeste. Lo que Waze no tiene: lo verificado separado de lo comunitario.
   Arriba la evidencia con su fecha —en verde porque es un si; en rojo si la
   fuente dice que NO recibe tu camion; en gris lo probable—, abajo cuantos
   camioneros con un camion como el tuyo lo recomiendan, el total y tu voto.
   Los votos nunca tocan lo verificado (AD-46).
--------------------------------------------------------------------------- */

const EVIDENCIA = {
  Operator: clave('Lo declara el comercio'),
  Official: clave('Lo dice una fuente oficial'),
  Reviews: clave('Lo cuentan conductores en reseñas')
};

const RECIBE = [
  ['suitableForLightTruck', clave('livianos')],
  ['suitableForHeavyTruck', clave('pesados')],
  ['suitableForSemiTrailer', clave('semis')],
  ['suitableForTrailer', clave('acoplados')]
];

/** La distancia en linea recta entre dos puntos {lat, lng}, en metros. */
export function metrosEntre(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * Si dos puntos son el mismo lugar para un viaje. El numero es el de navigation.js
 * (ARRIVAL_METERS): a menos de eso el guiado daria por llegado al arrancar.
 */
export function mismoLugar(a, b) {
  return Boolean(a && b) && metrosEntre(a, b) <= 35;
}

const distanciaLegible = (metros) => (metros < 1000
  ? t('a {n} m', { n: Math.round(metros) })
  : t('a {n} km', { n: (metros / 1000).toFixed(1).replace('.', ',') }));

/** "2026-09-15" → "15/09/2026". */
const fechaLegible = (iso) => {
  const [a, m, d] = String(iso ?? '').split('-');
  return a && m && d ? `${d}/${m}/${a}` : '';
};

/** "camiones livianos y pesados", "camiones pesados, semis y acoplados", "semis". */
function loQueRecibe(poi) {
  const tipos = RECIBE.filter(([campo]) => poi[campo] === true).map(([, nombre]) => nombre);
  if (tipos.length === RECIBE.length) return t('todo tipo de camión');
  if (tipos.length === 0) return t('camiones');

  // "camiones" va una sola vez, adelante, si lo que recibe son camiones
  // livianos o pesados; semis y acoplados se nombran solos. Se decide por la
  // clave del primero, que es con lo que arranca la lista.
  const nombres = tipos.map((tipo) => t(tipo));
  const lista = nombres.length === 1
    ? nombres[0]
    : t('{lista} y {ultimo}', { lista: nombres.slice(0, -1).join(', '), ultimo: nombres.at(-1) });
  return /^(livianos|pesados)/.test(tipos[0]) ? t('camiones {lista}', { lista }) : lista;
}

const conFecha = (texto, poi) => {
  const fecha = fechaLegible(poi.sourceRetrievedOn);
  return fecha ? `${texto} · ${fecha}` : texto;
};

/** El bloque de lo verificado, o null si nadie confirmo nada. */
function bloqueVerificado(poi) {
  if (poi.verificationLevel === 'Probable') {
    return {
      nivel: 'probable',
      titulo: t('Probable · hay señales de que recibe camiones'),
      sub: conFecha(t('Por el nombre, una etiqueta o fotos; nadie lo confirmó'), poi)
    };
  }

  if (poi.verificationLevel !== 'Confirmed') return null;

  const evidencia = EVIDENCIA[poi.suitabilityEvidenceKind] ? t(EVIDENCIA[poi.suitabilityEvidenceKind]) : t('Lo confirma la fuente');

  if (poi.suitableForSelectedTruck === false) {
    const recibe = loQueRecibe(poi);
    return {
      nivel: 'no-apto',
      titulo: t('Verificado · no recibe tu camión'),
      sub: conFecha(t('Recibe {recibe} · {evidencia}', { recibe, evidencia: `${evidencia.charAt(0).toLowerCase()}${evidencia.slice(1)}` }), poi)
    };
  }

  return { nivel: 'confirmado', titulo: t('Verificado · recibe {recibe}', { recibe: loQueRecibe(poi) }), sub: conFecha(evidencia, poi) };
}

/** Lo que dice la comunidad, con los votos de camiones como el tuyo adelante. */
function bloqueComunidad(poi) {
  const c = poi.community ?? {};
  const total = (c.suitable ?? 0) + (c.notSuitable ?? 0);
  const tuyo = c.forYourTruck;

  if (total === 0) return { titulo: t('Nadie votó todavía'), sub: t('Sé el primero: ¿es apto para tu camión?') };

  let titulo;
  if (!tuyo) {
    titulo = c.suitable > 0
      ? tn('{n} camionero lo recomienda', '{n} camioneros lo recomiendan', c.suitable)
      : tn('{n} camionero lo desaconseja', '{n} camioneros lo desaconsejan', c.notSuitable);
  } else if (tuyo.suitable > 0) {
    titulo = tn('{n} camionero con un camión como el tuyo lo recomienda', '{n} camioneros con un camión como el tuyo lo recomiendan', tuyo.suitable);
  } else if (tuyo.notSuitable > 0) {
    titulo = tn('{n} camionero con un camión como el tuyo lo desaconseja', '{n} camioneros con un camión como el tuyo lo desaconsejan', tuyo.notSuitable);
  } else {
    titulo = t('Nadie con un camión como el tuyo votó todavía');
  }

  const enContra = c.notSuitable > 0 ? tn('{n} lo desaconseja', '{n} lo desaconsejan', c.notSuitable) : t('nadie lo desaconseja');
  const sinVerificar = poi.verificationLevel === 'Confirmed' || poi.verificationLevel === 'Probable'
    ? ''
    : ` · ${c.notSuitable > 0 ? t('sin verificar') : t('sin verificar: nadie confirmó el dato todavía')}`;

  const sub = c.notSuitable > 0 || !sinVerificar
    ? t('{total} en total · {contra}{sinVerificar}', { total, contra: enContra, sinVerificar })
    : t('{total} en total{sinVerificar}', { total, sinVerificar });

  return { titulo, sub };
}

/**
 * Lo que dice la ficha de un lugar, listo para dibujar.
 *
 * @param {object} poi                            el PoiDto
 * @param {{camion?: object, desde?: {lat, lng}}} contexto  el camion elegido y donde esta uno
 */
export function fichaDeLugar(poi, { camion = null, desde = null } = {}) {
  const partes = [CATEGORIA_EN_SINGULAR[poi.category] ?? t('Lugar')];
  if (desde) partes.push(distanciaLegible(metrosEntre(desde, { lat: poi.latitude, lng: poi.longitude })));
  if (poi.address) partes.push(poi.address);

  const aporte = poi.community?.contributed;

  return {
    id: poi.id,
    calcomania: calcomaniaDeCategoria(poi.category),
    nombre: poi.name,
    sub: partes.join(' · '),
    // GPS sobrio: arriba en celeste la categoria y la direccion; la distancia, debajo del nombre.
    ojo: [CATEGORIA_EN_SINGULAR[poi.category] ?? t('Lugar'), poi.address].filter(Boolean).join(' · '),
    distancia: desde ? distanciaLegible(metrosEntre(desde, { lat: poi.latitude, lng: poi.longitude })) : null,
    comunidadCruda: poi.community ?? null,
    comoElTuyo: poi.community?.forYourTruck?.suitable ?? 0,
    conteos: poi.community?.destacados ?? null,
    aportado: aporte ? t('Aportado por la comunidad · @{alias} · {fecha}', { alias: aporte.byAlias ?? t('anónimo'), fecha: fechaLegible(aporte.at) }) : null,
    verificado: bloqueVerificado(poi),
    comunidad: bloqueComunidad(poi),
    voto: poi.community?.yourVote ?? null,
    // GPS sobrio: la pregunta no nombra el camion; el nombre largo no entra al lado de las manos.
    pregunta: t('¿Es apto para tu camión?'),
    telefono: poi.phone ?? null,

    // Valorar un lugar (29/10/2026): el resumen de la comunidad, los iconos mas marcados con su
    // conteo y los que marcaste vos.
    categoria: poi.category,
    resumen: resumenDeVotos(poi.community),
    destacados: destacadosOrdenados(poi.community, poi.category),
    tusDestacados: poi.community?.yourHighlights ?? []
  };
}

/**
 * La ficha dibujada; navigate.js la engancha por data-accion (el boceto 1 de valorar un lugar,
 * vuelto a dibujar en el GPS sobrio: vistas/Ficha.jpg y FichaEntera.jpg).
 *
 * A medias —lo que se ve al tocar el pin— son la categoria y la direccion, el nombre, los
 * volantes, Ir · Llamar · Compartir y ¿Es apto? con las dos manos. Entera suma lo verificado, lo
 * que dice la comunidad, los iconos de la experiencia con cuantos los marcaron y quien lo aporto.
 * La hoja se muestra a medias recortada en alto (js/mapa/hoja-arrastrable.js), no redibujada: por
 * eso la app dibuja SIEMPRE la entera, arrastrar solo revela lo que ya esta, y cada cosa se dibuja
 * una sola vez (las acciones no se repiten al pie de la entera, como en el lienzo).
 *
 * @param {object} f                       lo de fichaDeLugar
 * @param {{estado?: 'medio'|'entera'}} o
 */
export function fichaLugar(f, { estado = 'entera' } = {}) {
  const nota = volantesMarkup(f.comunidadCruda, {
    sub: f.comoElTuyo > 0 ? tn('{n} como el tuyo lo recomienda', '{n} como el tuyo lo recomiendan', f.comoElTuyo) : null
  });
  const hayIconos = (EXPERIENCIA[f.categoria] ?? []).length > 0;

  const resto = estado === 'entera' ? `
  <div class="gps-ficha-resto">
    <div class="gps-sep"></div>
    ${f.verificado ? `
    <div class="gps-bloque gps-bloque-${f.verificado.nivel}">
      <div class="gps-bloque-titulo"><i>${dibujo(f.verificado.nivel === 'no-apto' ? 'cerrar' : 'check', 14, 3.2)}</i><b>${escapeHtml(f.verificado.titulo)}</b></div>
      <span>${escapeHtml(f.verificado.sub)}</span>
    </div>` : ''}
    <div class="gps-bloque gps-bloque-comunidad">
      <div class="gps-bloque-titulo">${calcomania('comunidad', 20)}<b>${escapeHtml(f.comunidad.titulo)}</b></div>
      <span>${escapeHtml(f.comunidad.sub)}</span>
    </div>
    ${hayIconos ? `
    <div class="gps-valorar">
      <div class="gps-valorar-titulo">${t('Valorá tu experiencia')} <small>${t('opcional')}</small></div>
      <div class="gps-exp">${experienciaMarkup({ categoria: f.categoria, voto: f.voto, destacados: f.tusDestacados, conteos: f.conteos })}</div>
    </div>` : ''}
    ${f.aportado ? `<div class="gps-etiqueta-comunidad">${calcomania('comunidad', 16)}<span>${escapeHtml(f.aportado)}</span></div>` : ''}
  </div>` : '';

  return `
  <div class="gps-ficha-medio">
    <div class="gps-manija"></div>
    <button type="button" class="gps-ficha-cerrar" data-accion="cerrar" aria-label="${t('Cerrar')}">${dibujo('cerrar', 16, 2.4)}</button>
    <div class="gps-ficha-cabeza">
      <p class="gps-eyebrow centro">${calcomania(f.calcomania, 18)}<span>${escapeHtml(f.ojo ?? f.sub)}</span></p>
      <b class="gps-titulo">${escapeHtml(f.nombre)}</b>
      ${f.distancia ? `<p class="gps-bajada">${escapeHtml(f.distancia)}</p>` : ''}
    </div>
    ${nota || `<p class="gps-valo-vacio">${t('Nadie la valoró todavía')}</p>`}
    <div class="gps-ficha-acciones">
      <button type="button" class="gps-btn-uno" data-accion="ir">${dibujo('flecha', 20, 2.4)}<span>${t('Ir')}</span></button>
      ${f.telefono ? `<button type="button" class="gps-btn-dos gps-btn-ico" data-accion="llamar" aria-label="${t('Llamar')}">${dibujo('telefono', 22, 2.2)}</button>` : ''}
      <button type="button" class="gps-btn-dos gps-btn-ico" data-accion="compartir" aria-label="${t('Compartir')}">${dibujo('compartir', 22, 2.2)}</button>
    </div>
    <div class="gps-sep"></div>
    <div class="gps-ficha-apto">
      <span>${escapeHtml(f.pregunta)}</span>
      ${manosMarkup(f.voto)}
    </div>
  </div>${resto}`;
}
