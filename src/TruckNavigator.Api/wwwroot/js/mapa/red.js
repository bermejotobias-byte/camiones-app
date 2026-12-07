/**
 * La Red de Transito Pesado como dibujo (AD-53; el neon, desde el 14/11/2026).
 *
 * La Red es la via que manda en el mapa: siempre visible, la mas ancha y con el
 * nombre que antes se lee. Se pinta como un neon: cuatro capas difuminadas de la
 * misma fuente —un resplandor celeste transparente, la base celeste, un celeste
 * claro y el centro blanco, que destella despacio—. Con `line-blur` cada capa se
 * funde en la de abajo y el corte es un degradé de celeste en los bordes a blanco
 * en el medio, no cuatro franjas planas.
 *
 * Todo lo de aca es puro y esta probado en tests/web/red.test.mjs; layers.js lo
 * instala en el mapa.
 */

import { ancho, PARADAS } from './estilo-mapa.js';

/** Cuanto del brillo se ve cuando no destella (y el punto medio del destello). */
export const BRILLO_REPOSO = 0.75;

/** El destello del brillo: va y viene entre estas intensidades. */
export const BRILLO_MIN = 0.55;
export const BRILLO_MAX = 0.95;

/** Cuanto tarda en ir y volver. */
export const CICLO_DESTELLO_MS = 2500;

/**
 * Cada cuanto se actualiza: 10 veces por segundo, no en cada cuadro. Es un solo
 * valor por capa —lo mas barato que permite MapLibre— y si en el telefono
 * cuesta, se baja a 200 (spec §3.3).
 */
export const LATIDO_DESTELLO_MS = 100;

/** La intensidad del brillo en el instante `ms`: una curva coseno, de 0,55 a 0,95 y de vuelta. */
export function opacidadDelBrillo(ms) {
  const fase = (ms % CICLO_DESTELLO_MS) / CICLO_DESTELLO_MS;
  return BRILLO_REPOSO - ((BRILLO_MAX - BRILLO_MIN) / 2) * Math.cos(2 * Math.PI * fase);
}

/**
 * Hace destellar el brillo de la Red. Devuelve la funcion que lo apaga.
 *
 * Late solo con la pagina a la vista: en segundo plano no hay nadie mirando y
 * cada latido es un redibujo del mapa. Con movimiento reducido no late; el
 * brillo queda en su punto medio.
 *
 * El reloj y el documento se inyectan para poder probarlo sin navegador.
 *
 * @param {{aplicar: (intensidad: number) => void, quieto?: boolean}} opciones
 */
export function destello({
  aplicar,
  quieto = false,
  ahora = () => performance.now(),
  cada = (fn, ms) => setInterval(fn, ms),
  parar = (id) => clearInterval(id),
  documento = globalThis.document
}) {
  if (quieto) {
    aplicar(BRILLO_REPOSO);
    return () => {};
  }

  let latido = null;
  const latir = () => aplicar(opacidadDelBrillo(ahora()));

  const arrancar = () => {
    if (latido !== null) return;
    latir();
    latido = cada(latir, LATIDO_DESTELLO_MS);
  };

  const frenar = () => {
    if (latido === null) return;
    parar(latido);
    latido = null;
  };

  const alCambiar = () => (documento?.hidden ? frenar() : arrancar());

  documento?.addEventListener?.('visibilitychange', alCambiar);
  if (!documento?.hidden) arrancar();

  return () => {
    frenar();
    documento?.removeEventListener?.('visibilitychange', alCambiar);
  };
}

/**
 * Mezcla dos colores `#rrggbb`: con `t` en 0 da `a`, en 1 da `b`.
 *
 * El tubo va con colores opacos y NO con opacidad: la Red son miles de tramos
 * con puntas redondas, y donde dos se tocan la opacidad se suma — cada union
 * salia como un punto mas claro, un collar sobre la Red. Sólo el resplandor es
 * transparente, y por eso los tramos se unen antes (`unirTramos`).
 */
export function mezclar(a, b, t) {
  const canal = (hex, i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return '#' + [0, 1, 2]
    .map((i) => Math.round(canal(a, i) + (canal(b, i) - canal(a, i)) * t).toString(16).padStart(2, '0'))
    .join('');
}

/**
 * El color del centro con una intensidad dada: el blanco sobre el celeste del
 * medio. Lo usa tambien el destello, que cambia este color.
 *
 * @param {{medio: string, centro: string}} c
 * @param {number} intensidad de 0 a 1
 */
export function colorDelBrillo(c, intensidad) {
  return mezclar(c.medio, c.centro, intensidad);
}

const linea = (id, color, width, extra = {}) => ({
  id,
  type: 'line',
  source: 'red',
  layout: { 'line-join': 'round', 'line-cap': 'round' },
  paint: { 'line-color': color, 'line-width': width, ...extra }
});

/**
 * El ancho de la Red, con dos paradas de lejos: a zoom 7, mirando una provincia,
 * es una linea de 3,5 y no un caño. Cada capa del neon es una fraccion de la base.
 */
const anchoDeLaRed = (por = 1) => {
  const [metodo, curva, zoom, ...paradas] = ancho(PARADAS.red, { por });
  return [metodo, curva, zoom, 7, 3.5 * por, 10, 6 * por, ...paradas];
};

/** Cuanto mide cada capa del neon contra la base, y cuanto se difumina. */
const NEON = {
  resplandor: { ancho: 2.8, blur: 1.9, opacidad: 0.42 },
  base: { ancho: 1, blur: 0.45 },
  medio: { ancho: 0.72, blur: 0.5 },
  centro: { ancho: 0.42, blur: 0.4 }
};

const capaDeNeon = (id, color, { ancho: por, blur, opacidad }) =>
  linea(id, color, anchoDeLaRed(por), {
    'line-blur': anchoDeLaRed(blur),
    ...(opacidad === undefined ? {} : { 'line-opacity': opacidad })
  });

/**
 * Las cuatro capas del neon, en el orden en que se apilan.
 *
 * El centro va CENTRADO, sin line-offset: los tramos de OSM y las dos manos de
 * una avenida van en sentidos distintos, y una linea corrida saltaria de un
 * borde al otro de tramo en tramo.
 *
 * @param {{resplandor: string, base: string, medio: string, centro: string}} c
 */
export function lineasDeLaRed(c) {
  return [
    capaDeNeon('red-resplandor', c.resplandor, NEON.resplandor),
    capaDeNeon('red-linea', c.base, NEON.base),
    capaDeNeon('red-medio', c.medio, NEON.medio),
    capaDeNeon('red-centro', colorDelBrillo(c, BRILLO_REPOSO), NEON.centro)
  ];
}

/**
 * El nombre de la avenida, en mayusculas blancas y negrita sobre el tubo.
 *
 * Es el rotulo que manda: se ve desde el zoom 10, mas grande que cualquier calle,
 * y va arriba de todo (layers.js lo agrega ultimo), asi que MapLibre lo ubica
 * antes que los demas. El halo oscuro, ancho y sin difuminar corta el tubo donde
 * va el texto.
 *
 * @param {{rotulo: string, halo: string}} c
 */
export function nombreDeLaRed(c) {
  return {
    id: 'red-nombre',
    type: 'symbol',
    source: 'red',
    // Sin nombre no hay nada que mostrar, y la linea ya la dibujan las de arriba.
    filter: ['all', ['has', 'name'], ['!=', ['get', 'name'], null]],
    minzoom: 10,
    layout: {
      'symbol-placement': 'line',
      // El rotulo abreviado que arma unirTramos; si falta, el nombre entero.
      'text-field': ['coalesce', ['get', 'rotulo'], ['get', 'name']],
      'text-transform': 'uppercase',
      'text-letter-spacing': 0.08,
      // Siempre arriba de los nombres de calle (estilo-mapa.js), y creciendo
      // hasta el zoom 19.
      'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10.5, 12, 12, 14, 13.5, 16, 15.5, 18, 18, 19, 19],
      'text-font': ['NotoSans-Bold'],
      // Se repite a lo largo de la avenida: sirve de referencia en cualquier
      // punto, no solo donde arranca el tramo. Que se repita depende de que la
      // avenida sea una linea larga: ver unirTramos.
      'symbol-spacing': 260,
      'text-max-angle': 40,
      'text-allow-overlap': false,
      'text-padding': 4
    },
    paint: {
      'text-color': c.rotulo,
      'text-halo-color': c.halo,
      'text-halo-width': 3,
      'text-halo-blur': 0
    }
  };
}

/** Las palabras que se abrevian en el rotulo de la Red, como en cualquier mapa. */
/* Los nombres de las calles son nombres propios: se abrevian igual en cualquier idioma. */
/* no-traducir:desde */
const ABREVIATURAS = {
  Avenida: 'Av.', Autopista: 'Au.', General: 'Gral.', Teniente: 'Tte.', Presidente: 'Pres.', Coronel: 'Cnel.',
  Intendente: 'Int.', Doctor: 'Dr.', Ingeniero: 'Ing.'
};
/* no-traducir:hasta */
const PALABRAS = new RegExp(`(^|\\s)(${Object.keys(ABREVIATURAS).join('|')})(?=\\s|$)`, 'g');

/**
 * El rotulo de una calle de la Red: el nombre con Avenida, Autopista, General y los cargos abreviados.
 *
 * A zoom 12 un pixel son ~31 m, y "AVENIDA JUAN BAUTISTA JUSTO" en negrita pedia 7 km de linea casi recta: de lejos
 * solo entraban las autopistas. El nombre entero sigue en `name` (el filtro de calles-nombre y los avisos lo leen).
 *
 * @param {string|null|undefined} nombre
 */
export function rotuloDeLaRed(nombre) {
  if (!nombre) return nombre ?? null;
  return nombre.replace(PALABRAS, (_, antes, palabra) => antes + ABREVIATURAS[palabra]);
}

const punta = ([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`;

/**
 * Une los tramos de la Red que llevan el mismo nombre y se tocan en una punta.
 *
 * Un rotulo sobre linea (`symbol-placement: line`) sólo entra en un tramo mas
 * largo que el texto, y OSM parte las avenidas en tramos de una cuadra: con los
 * tramos sueltos, de lejos la Red casi no tenia nombres. Unidos son pocas lineas
 * largas, el nombre entra y se repite, y el resplandor transparente no se suma
 * en cada union. Los sin nombre se unen entre ellos. No se pierde ningun punto.
 *
 * @param {{features: {properties: object, geometry: {type: string, coordinates: number[][]}}[]}|null} geojson
 */
export function unirTramos(geojson) {
  const grupos = new Map();
  for (const f of geojson?.features ?? []) {
    if (f?.geometry?.type !== 'LineString' || f.geometry.coordinates.length < 2) continue;
    const clave = f.properties?.name ?? '';
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(f);
  }

  const features = [];
  for (const tramos of grupos.values()) {
    // De cada punta, los tramos que la tocan.
    const porPunta = new Map();
    const anotar = (clave, i) => { if (!porPunta.has(clave)) porPunta.set(clave, []); porPunta.get(clave).push(i); };
    tramos.forEach((f, i) => {
      const c = f.geometry.coordinates;
      anotar(punta(c[0]), i);
      anotar(punta(c.at(-1)), i);
    });

    const usado = new Array(tramos.length).fill(false);
    const siguiente = (clave) => (porPunta.get(clave) ?? []).find((i) => !usado[i]);

    for (let i = 0; i < tramos.length; i++) {
      if (usado[i]) continue;
      usado[i] = true;
      const linea = [...tramos[i].geometry.coordinates];

      // Hacia adelante desde la ultima punta, y despues hacia atras desde la primera.
      for (let j = siguiente(punta(linea.at(-1))); j !== undefined; j = siguiente(punta(linea.at(-1)))) {
        usado[j] = true;
        const c = tramos[j].geometry.coordinates;
        const derecho = punta(c[0]) === punta(linea.at(-1));
        linea.push(...(derecho ? c : [...c].reverse()).slice(1));
      }
      for (let j = siguiente(punta(linea[0])); j !== undefined; j = siguiente(punta(linea[0]))) {
        usado[j] = true;
        const c = tramos[j].geometry.coordinates;
        const derecho = punta(c.at(-1)) === punta(linea[0]);
        linea.unshift(...(derecho ? c : [...c].reverse()).slice(0, -1));
      }

      const properties = { ...tramos[i].properties };
      if (properties.name) properties.rotulo = rotuloDeLaRed(properties.name);
      features.push({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: linea } });
    }
  }

  return { type: 'FeatureCollection', features };
}

/**
 * Los nombres de las calles de la Red, sin repetir, para que el mapa base no
 * los dibuje una segunda vez (`filtroCallesNombre`).
 *
 * @param {{features: {properties: {name?: string|null}}[]}|null} geojson
 */
export function nombresDeLaRed(geojson) {
  const nombres = new Set();
  for (const f of geojson?.features ?? []) {
    const nombre = f.properties?.name;
    if (nombre) nombres.add(nombre);
  }
  return [...nombres].sort();
}

/**
 * Antes de que capa se apilan las lineas de la Red.
 *
 * Siempre DEBAJO de la ruta, brillo incluido (mapa/cinta.js): la ruta manda. El orden no puede depender de quien
 * se instalo primero, porque createMap reinstala las capas en cada 'style.load'
 * y una Red reinstalada con la ruta ya dibujada quedaria encima. Sin ruta, debajo
 * de los nombres de calle; en el raster de respaldo no hay ninguna de las dos y
 * va arriba de todo, que es lo unico posible.
 *
 * @param {(id: string) => boolean} existe
 */
export function anclaDeLaRed(existe) {
  return ['route-brillo', 'route-casing', 'calles-nombre'].find((id) => existe(id));
}
