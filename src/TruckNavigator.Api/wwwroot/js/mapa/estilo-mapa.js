/**
 * El mapa de fondo, con la jerarquia de Waze.
 *
 * Tiles vectoriales propios en formato PMTiles —un solo archivo estatico que el
 * navegador lee por rangos de bytes— generados por `data/build-basemap.ps1`
 * (esquema Protomaps basemap). Reemplaza a los tiles raster de OpenStreetMap y
 * resuelve el minimalismo, el modo dia y noche del fondo, y la limitacion L-4.
 *
 * ## El criterio del estilo (16/09/2026, AD-48)
 *
 * Se calco de Waze de noche, medido sobre las capturas de docs/referencias/waze:
 *
 * · **las calles no llevan borde** y tienen puntas redondas; la jerarquia es por
 *   ancho y por claridad: calle, avenida, y encima de todo la Red de Transito
 *   Pesado —que la pinta layers.js— en el lugar que en Waze ocupa la autopista.
 *   De dia, en cambio, las calles son blancas y llevan un filete gris;
 * · **la autopista** es una banda clara con dos lineas de carril (waze-08). La
 *   linea central punteada se saco el 03/10/2026 (AD-53): de lejos se leia como
 *   un tramo cortado;
 * · **las manzanas no son todas iguales**: lo residencial va apenas distinto de
 *   la tierra, los predios (industria, comercio, escuelas, hospitales, vias)
 *   mas claros, los parques en verde y el agua en azul;
 * · **los rotulos son pocos y chicos**: nombres de calle en 12 sp claros a lo
 *   largo de la calle, barrios en 17 sp gris, parques en verde, lugares en
 *   celeste claro;
 * · **nada de puntos de interes** del mapa base. Los lugares utiles para un
 *   camion son capa nuestra y aparte.
 *
 * Los `kind` de cada capa se VERIFICARON sobre los tiles del AMBA el
 * 16/09/2026 (`tnMap.querySourceFeatures`), no se supusieron: roads trae
 * highway, major_road (primary, secondary, tertiary, trunk y sus links),
 * minor_road, path, rail, aeroway, ferry; landuse trae residential, park,
 * pitch, industrial, grass, school, railway, commercial, recreation_ground,
 * hospital, university, pedestrian, wood, scrub, garden, military, college,
 * wetland, cemetery, golf_course, playground, meadow, forest, nature_reserve
 * y mas; places trae neighbourhood, macrohood, locality.
 */

import { t } from '../i18n.js';

/** De donde sale el archivo de tiles. Lo sirve la API fuera de wwwroot. */
export const BASEMAP_URL = 'tiles/servicio.pmtiles';

const token = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* Afuera de buildBasemapStyle: adentro, `t` es la tabla de colores del tema. */
const atribucion = () => t('© colaboradores de OpenStreetMap');

/**
 * Registra el protocolo `pmtiles://` en MapLibre.
 *
 * Hay que hacerlo una sola vez y antes de crear cualquier mapa: si no, MapLibre
 * no sabe leer la URL y el estilo falla entero.
 */
let protocol = null;
const archivos = new Set();

/** La direccion del archivo de tiles, con el backend delante si lo hay. */
const urlDelMapaBase = (apiBase) => (apiBase ? `${apiBase}/${BASEMAP_URL}` : BASEMAP_URL);

/**
 * Registra el protocolo y el archivo del mapa base.
 *
 * El archivo se abre con `ResolvedValueCache`, la cache de la misma libreria
 * que guarda SOLO lo que salio bien. La de fabrica (`SharedPromiseCache`)
 * guarda el pedido de cada directorio antes de saber si salio bien y no lo
 * borra si falla: un 502 del tunel o un corte de datos dejaba todos los tiles
 * de ese directorio fallando para siempre, sin salir a la red (AD-54). El
 * precio es que dos tiles que piden el mismo directorio a la vez lo bajan dos
 * veces: unos pocos KB.
 */
export function registerPmtilesProtocol(apiBase = '') {
  if (typeof pmtiles === 'undefined' || typeof maplibregl === 'undefined') {
    return false;
  }

  if (!protocol) {
    protocol = new pmtiles.Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);
  }

  const url = urlDelMapaBase(apiBase);
  if (!archivos.has(url)) {
    protocol.add(new pmtiles.PMTiles(url, new pmtiles.ResolvedValueCache()));
    archivos.add(url);
  }

  return true;
}

/* ---------------------------------------------------------------------------
   Que es cada cosa en los tiles
--------------------------------------------------------------------------- */

const VERDE = ['park', 'grass', 'garden', 'wood', 'scrub', 'forest', 'nature_reserve', 'golf_course',
  'recreation_ground', 'pitch', 'playground', 'meadow', 'grassland', 'wetland', 'zoo', 'farmland'];

const PREDIO = ['industrial', 'commercial', 'railway', 'military', 'aerodrome', 'other', 'school',
  'university', 'college', 'hospital', 'kindergarten', 'pier', 'retail', 'brownfield', 'construction'];

const MANZANA_B = ['pedestrian', 'residential'];

const esKind = (lista) => ['in', ['get', 'kind'], ['literal', lista]];
const esDetalle = (lista) => ['in', ['get', 'kind_detail'], ['literal', lista]];

/** Nombre en castellano si lo hay. */
const NOMBRE = ['coalesce', ['get', 'name:es'], ['get', 'name']];

/**
 * Ancho de una clase de via segun el zoom. De cerca (z17) reproduce las
 * medidas de waze-03 y waze-06: calle 10, avenida 12, autopista 16; de lejos
 * (z13) las de waze-08: 2,5 / 4 / 14.
 *
 * `por` y `mas` escalan y corren las paradas ANTES de armar la expresion:
 * `['zoom']` solo puede ir en el nivel superior de un `interpolate`, y
 * envolverlo en una suma o un producto hace que MapLibre rechace la capa
 * entera — por el evento `error`, sin excepcion (ver CLAUDE.md, AD-36).
 */
export const ancho = ([z13, z15, z17, z19], { por = 1, mas = 0 } = {}) =>
  ['interpolate', ['exponential', 1.4], ['zoom'],
    13, z13 * por + mas, 15, z15 * por + mas, 17, z17 * por + mas, 19, z19 * por + mas];

export const PARADAS = {
  calle: [1, 2.6, 10, 26],
  avenida: [2.2, 4.5, 12, 30],
  principal: [3, 6, 14, 34],
  autopista: [5, 8, 16, 38],
  sendero: [0.4, 0.8, 2, 4],
  ferrocarril: [1.2, 2, 4, 8],
  // La Red de Transito Pesado (la pinta red.js): la via mas ancha en todo zoom,
  // y su resplandor mide casi el triple.
  red: [10, 13.5, 20, 40],
  // La ruta (la dibuja map.js): la misma curva que las calles, para que pinte
  // la calzada en vez de flotar como un hilo de 8 px fijos (AD-53).
  ruta: [4, 7, 14, 30]
};

const ANCHO = Object.fromEntries(Object.entries(PARADAS).map(([k, p]) => [k, ancho(p)]));

/** La misma escala, sumandole un filete de 2 px (de dia). */
const conBorde = (clase) => ancho(PARADAS[clase], { mas: 2 });

/**
 * Los anchos de la ruta y de la flecha de la maniobra, que dibuja map.js.
 *
 * El contorno y el relieve de la ruta los arma mapa/cinta.js. La flecha mide tres cuartos de la ruta,
 * con su propio canto, y la punta se dibujo para una linea de 6 px: escala en
 * la misma proporcion para no quedar mas angosta que la linea que marca.
 */
export const ANCHO_DE_RUTA = {
  linea: ancho(PARADAS.ruta),
  flecha: ancho(PARADAS.ruta, { por: 0.75 }),
  flechaCanto: ancho(PARADAS.ruta, { por: 0.75, mas: 3 })
};

export const TAMANO_DE_PUNTA = ancho(PARADAS.ruta, { por: 0.75 / 6 });

const esAutopista = ['==', ['get', 'kind'], 'highway'];
const esPrincipal = ['all', ['==', ['get', 'kind'], 'major_road'], esDetalle(['primary', 'primary_link', 'trunk', 'trunk_link'])];
const esAvenida = ['all', ['==', ['get', 'kind'], 'major_road'], esDetalle(['secondary', 'secondary_link', 'tertiary', 'tertiary_link'])];
const esCalle = ['==', ['get', 'kind'], 'minor_road'];
const esSendero = ['==', ['get', 'kind'], 'path'];
const esFerrocarril = ['all', ['==', ['get', 'kind'], 'rail'], esDetalle(['rail'])];

/**
 * Que nombres de calle dibuja el mapa base.
 *
 * Una avenida de la Red salia dos veces: en mayusculas desde la capa de la Red
 * y en minusculas desde aca. Con la lista de nombres de la Red, este filtro deja
 * afuera los suyos (por igualdad exacta del `name` de OSM, que es el mismo en
 * los dos lados). La lista llega cuando se descarga la Red; hasta entonces van
 * todos.
 *
 * @param {string[]} nombresDeLaRed
 */
export function filtroCallesNombre(nombresDeLaRed = []) {
  const deUnaVia = ['any', esCalle, esAvenida, esPrincipal, esAutopista];
  if (!nombresDeLaRed.length) return deUnaVia;

  return ['all', deUnaVia, ['!', ['in', ['get', 'name'], ['literal', nombresDeLaRed]]]];
}

/**
 * Arma el estilo completo, leyendo los colores del tema activo.
 *
 * Se construye en JavaScript y no como archivo JSON porque los colores salen de
 * las variables CSS: asi el mapa cambia de dia a noche con el resto de la app,
 * en lugar de mantener dos estilos que hay que actualizar a la par.
 */
export function buildBasemapStyle(apiBase = '') {
  const url = urlDelMapaBase(apiBase);

  const t = {
    tierra: token('--map-tierra'),
    manzana: token('--map-manzana'),
    manzanaB: token('--map-manzana-b'),
    predio: token('--map-predio'),
    agua: token('--map-agua'),
    parque: token('--map-parque'),
    cementerio: token('--map-cementerio'),
    calle: token('--map-calle'),
    calleBorde: token('--map-calle-borde'),
    avenida: token('--map-avenida'),
    autopista: token('--map-autopista'),
    carril: token('--map-carril'),
    ferrocarril: token('--map-ferrocarril'),
    ferrocarril2: token('--map-ferrocarril-2'),
    edificio: token('--map-edificio'),
    sendero: token('--map-sendero'),
    rotulo: token('--map-rotulo'),
    halo: token('--map-halo'),
    barrio: token('--map-barrio'),
    parqueRotulo: token('--map-parque-rotulo'),
    lugar: token('--map-lugar')
  };

  // Desde que zoom se ve cada clase (medido en el telefono el 18/09/2026: con
  // todas en 11, al alejar para ver la Ciudad entera quedaba la Red sola
  // flotando sin calles). Como en Waze: de lejos, autopistas y vias
  // principales; las calles chicas al acercarse.
  const DESDE = { autopista: 8, principal: 9, avenida: 10, calle: 12, sendero: 14, ferrocarril: 11 };

  const linea = (id, filtro, color, width, extra = {}, desde = 11) => ({
    id,
    type: 'line',
    source: 'base',
    'source-layer': 'roads',
    minzoom: desde,
    filter: filtro,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': color, 'line-width': width, ...extra }
  });

  return {
    version: 8,
    glyphs: 'fonts/{fontstack}/{range}.pbf',

    sources: {
      base: {
        type: 'vector',
        url: `pmtiles://${url}`,
        attribution: atribucion()
      }
    },

    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': t.tierra } },

      { id: 'tierra', type: 'fill', source: 'base', 'source-layer': 'earth', paint: { 'fill-color': t.tierra } },

      /* -- manzanas y predios: la textura de la ciudad --------------------- */
      {
        id: 'manzanas',
        type: 'fill',
        source: 'base',
        'source-layer': 'landuse',
        filter: esKind(MANZANA_B),
        paint: { 'fill-color': ['match', ['get', 'kind'], 'pedestrian', t.manzanaB, t.manzana] }
      },
      {
        id: 'predios',
        type: 'fill',
        source: 'base',
        'source-layer': 'landuse',
        filter: esKind(PREDIO),
        paint: { 'fill-color': t.predio }
      },
      {
        id: 'verde',
        type: 'fill',
        source: 'base',
        'source-layer': 'landuse',
        filter: esKind([...VERDE, 'cemetery']),
        paint: { 'fill-color': ['match', ['get', 'kind'], 'cemetery', t.cementerio, t.parque] }
      },

      // El agua si se distingue: el rio y el Riachuelo son referencias de
      // orientacion de primer orden.
      //
      // Solo POLIGONOS. La capa `water` trae tambien las lineas de arroyos y
      // conductos —el Arroyo Maldonado entubado bajo la Juan B. Justo, el
      // Antiguo cauce del Riachuelo—, y una capa de relleno cierra cada linea
      // como si fuera un poligono: salian cunas azules que cambiaban de forma
      // con el zoom, porque cada tile corta la linea en otro lugar (AD-54).
      {
        id: 'agua',
        type: 'fill',
        source: 'base',
        'source-layer': 'water',
        filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
        paint: { 'fill-color': t.agua }
      },

      /* -- calles: sin borde de noche, con filete de dia -------------------- */
      linea('calles-borde', esCalle, t.calleBorde, conBorde('calle'), {}, DESDE.calle),
      linea('avenidas-borde', esAvenida, t.calleBorde, conBorde('avenida'), {}, DESDE.avenida),
      linea('principales-borde', esPrincipal, t.calleBorde, conBorde('principal'), {}, DESDE.principal),

      linea('senderos', esSendero, t.sendero, ANCHO.sendero, { 'line-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, 1] }, DESDE.sendero),
      linea('calles', esCalle, t.calle, ANCHO.calle, {}, DESDE.calle),
      linea('avenidas', esAvenida, t.avenida, ANCHO.avenida, {}, DESDE.avenida),
      linea('principales', esPrincipal, t.avenida, ANCHO.principal, {}, DESDE.principal),

      // El tren: linea gris con rayas claras, como "Ferrocarril Mitre" en
      // waze-09. Explica los pasos a nivel: un sapito suelto no se entiende.
      linea('ferrocarril', esFerrocarril, t.ferrocarril, ANCHO.ferrocarril),
      linea('ferrocarril-rayas', esFerrocarril, t.ferrocarril2, ancho(PARADAS.ferrocarril, { por: 0.45 }),
        { 'line-dasharray': [1.5, 3] }),

      /* -- la autopista: banda clara y dos carriles ------------------------- */
      linea('autopista', esAutopista, t.autopista, ANCHO.autopista, {}, DESDE.autopista),
      linea('autopista-carril-a', esAutopista, t.carril, 1, { 'line-offset': ancho(PARADAS.autopista, { por: 0.28 }), 'line-opacity': 0.8 }),
      linea('autopista-carril-b', esAutopista, t.carril, 1, { 'line-offset': ancho(PARADAS.autopista, { por: -0.28 }), 'line-opacity': 0.8 }),

      // Los edificios aparecen recien muy cerca y sin contorno: sirven para
      // reconocer una esquina, no para mirarlos.
      {
        id: 'edificios',
        type: 'fill',
        source: 'base',
        'source-layer': 'buildings',
        minzoom: 16,
        paint: {
          'fill-color': t.edificio,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 16, 0, 17.5, 0.7]
        }
      },

      /* -- rotulos: pocos, chicos, a lo largo de la calle ------------------- */
      // Las calles que no son de la Red se leen MENOS que las de la Red, siempre:
      // regular, gris y un escalon mas chicas (la Red va en negrita blanca desde
      // el zoom 10, en red.js). Aparecen desde el 13, y su halo del color del
      // fondo corta la calle donde va el texto.
      {
        id: 'calles-nombre',
        type: 'symbol',
        source: 'base',
        'source-layer': 'roads',
        minzoom: 13,
        filter: filtroCallesNombre(),
        layout: {
          'symbol-placement': 'line',
          'text-field': NOMBRE,
          'text-font': ['NotoSans-Regular'],
          // Siguen creciendo al acercarse: congelados desde el zoom 16 no se leian
          // con el mapa a 19 (AD-53).
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 9.5, 16, 11.5, 18, 13, 19, 14],
          'symbol-spacing': 260,
          'text-max-angle': 30,
          'text-padding': 6
        },
        paint: {
          'text-color': t.rotulo,
          'text-halo-color': t.tierra,
          'text-halo-width': 2.4
        }
      },

      {
        id: 'parques-nombre',
        type: 'symbol',
        source: 'base',
        'source-layer': 'pois',
        minzoom: 13.5,
        filter: esKind(['park', 'golf_course', 'recreation_ground', 'nature_reserve', 'zoo']),
        layout: {
          'text-field': NOMBRE,
          'text-font': ['NotoSans-Regular'],
          'text-size': 12,
          'text-max-width': 8,
          'text-padding': 10
        },
        paint: {
          'text-color': t.parqueRotulo,
          'text-halo-color': t.halo,
          'text-halo-width': 1.4
        }
      },

      // Los lugares grandes que orientan —un hospital, una universidad, una
      // estacion, un shopping—, en celeste claro como los pone Waze. Nada de
      // comercios chicos: eso es ruido para quien maneja treinta toneladas.
      {
        id: 'lugares-nombre',
        type: 'symbol',
        source: 'base',
        'source-layer': 'pois',
        minzoom: 14,
        filter: esKind(['hospital', 'university', 'station', 'mall', 'sports_centre', 'stadium', 'bus_station',
          'exhibition_centre', 'port', 'harbour', 'industrial', 'commercial', 'military', 'cemetery', 'aerodrome']),
        layout: {
          'text-field': NOMBRE,
          'text-font': ['NotoSans-Regular'],
          'text-size': 12,
          'text-max-width': 8,
          'text-padding': 12
        },
        paint: {
          'text-color': t.lugar,
          'text-halo-color': t.halo,
          'text-halo-width': 1.4
        }
      },

      {
        id: 'barrios',
        type: 'symbol',
        source: 'base',
        'source-layer': 'places',
        filter: ['in', ['get', 'kind'], ['literal', ['neighbourhood', 'locality', 'macrohood']]],
        layout: {
          'text-field': NOMBRE,
          'text-font': ['NotoSans-Regular'],
          // 17 sp de cerca (waze-03, "Villa Maipu"); de lejos, menos.
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 14, 14, 16, 17],
          'text-max-width': 7,
          'text-padding': 10
        },
        paint: {
          'text-color': t.barrio,
          'text-halo-color': t.halo,
          'text-halo-width': 1.6
        }
      }
    ]
  };
}
