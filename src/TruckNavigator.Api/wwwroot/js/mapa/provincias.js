/**
 * La Red y los gálibos fuera de CABA: qué provincia se pide y cuándo (spec del 04/11/2026, §6).
 *
 * No entran al APK. Se pide lo que se mira, a zoom 7 o más, y lo que toca la ruta con cualquier zoom; cada provincia
 * una vez por sesión. Se pide al terminar de mover y **nunca en `idle`**, que con el servidor caído se dispara para
 * siempre (CLAUDE.md). Lo descargado se suma a las fuentes de siempre desde layers.js (`sumarProvincia`).
 */

import { t } from '../i18n.js';

export const ZOOM_MINIMO = 7;

/** Lo que cubre el mapa base (oeste, sur, este, norte): el `Bounds` de data/build-basemap.ps1 y L-17. */
export const RECTANGULO = [-61, -35.2, -53.5, -25.4];

/**
 * Qué decir cuando el mapa está vacío y no es un error. Afuera del rectángulo no hay mapa base ni Red; lejos, la Red
 * de las provincias todavía no se pidió. Se mira el centro de la vista: a zoom bajo el rectángulo entra entero y su
 * centro adentro es lo que se está mirando.
 *
 * @returns {string|null}
 */
export function avisoDelMapa({ zoom, bounds, faltaRed }) {
  if (!bounds) return null;

  const lng = (bounds.getWest() + bounds.getEast()) / 2;
  const lat = (bounds.getSouth() + bounds.getNorth()) / 2;
  const [oeste, sur, este, norte] = RECTANGULO;

  if (lng < oeste || lng > este || lat < sur || lat > norte) return t('Esta zona todavía no está en el mapa');
  if (zoom < ZOOM_MINIMO && faltaRed) return t('Acercá el mapa para ver la Red');

  return null;
}

const seTocan = ([oeste, sur, este, norte], o, s, e, n) => oeste <= e && este >= o && sur <= n && norte >= s;

/** Los códigos de las provincias cuyo recuadro toca lo que se ve. Más lejos que zoom 7, ninguna. */
export function provinciasEnVista(indice, bounds, zoom) {
  if (!indice || !bounds || !(zoom >= ZOOM_MINIMO)) return [];

  const o = bounds.getWest(), s = bounds.getSouth(), e = bounds.getEast(), n = bounds.getNorth();

  return indice.filter((p) => seTocan(p.bbox, o, s, e, n)).map((p) => p.codigo);
}

/** Los códigos de las provincias que toca una ruta, con cualquier zoom. */
export function provinciasDeLaRuta(indice, coords) {
  if (!indice || !coords?.length) return [];

  return indice
    .filter(({ bbox: [oeste, sur, este, norte] }) =>
      coords.some(([lng, lat]) => lng >= oeste && lng <= este && lat >= sur && lat <= norte))
    .map((p) => p.codigo);
}

/** Una capa con lo suyo y lo que llegó de cada provincia. No toca ninguna de las dos. */
export function unirCapas(base, extras) {
  return {
    ...(base ?? { type: 'FeatureCollection' }),
    features: [...(base?.features ?? []), ...extras.flatMap((e) => e.features)]
  };
}

/**
 * El cargador. Vive una sola vez por sesión: lo descargado también, y volver a la pantalla del mapa no pide de nuevo.
 *
 * @param {object} d
 * @param {(archivo: string) => Promise<object>} d.pedir  Baja un archivo de data/provincias/.
 * @param {(datos: {codigo: string, red: object, alturas: object}) => void} d.alLlegar
 * @param {{permite: Function, fallo: Function, exito: Function}} d.freno  Un `frenoDeRed`.
 * @param {() => number} [d.ahora]
 */
export function crearCargador({ pedir, alLlegar, freno, ahora = Date.now }) {
  let indice = null;
  let indiceEnCamino = null;
  let rutaSinPedir = null;

  const listas = new Set();
  const enCamino = new Set();
  const fallidas = new Set();

  // Acá toda falla frena, no sólo la de red: un 404 o un 502 repetido en cada moveend del viaje son lo mismo.
  const frenar = () => freno.fallo({ status: 0 }, ahora());

  function conseguirIndice() {
    if (indice) return Promise.resolve(indice);

    indiceEnCamino ??= pedir('indice.json')
      .then((datos) => { indice = datos; freno.exito(); return datos; })
      .catch(() => { frenar(); return null; })
      .finally(() => { indiceEnCamino = null; });

    return indiceEnCamino;
  }

  /** @returns {Promise<boolean|null>} si llegó, o `null` si no había que pedirla. */
  async function traer(codigo) {
    if (listas.has(codigo) || enCamino.has(codigo)) return null;

    enCamino.add(codigo);
    fallidas.delete(codigo);

    let datos;
    try {
      const [red, alturas] = await Promise.all([pedir(`${codigo}-red.geojson`), pedir(`${codigo}-alturas.geojson`)]);
      datos = { codigo, red, alturas };
      listas.add(codigo);
    } catch {
      fallidas.add(codigo);
      return false;
    } finally {
      enCamino.delete(codigo);
    }

    try {
      alLlegar(datos);
    } catch (error) {
      console.error(`No se pudo sumar ${codigo} al mapa: ${error.message}`);
    }

    return true;
  }

  async function pedirLoQueFalta(bounds, zoom) {
    if (!freno.permite(ahora())) return;

    const hayDeudas = rutaSinPedir || fallidas.size > 0;
    if (!hayDeudas && !(zoom >= ZOOM_MINIMO)) return;

    const lista = await conseguirIndice();
    if (!lista) return;

    const codigos = new Set([
      ...provinciasEnVista(lista, bounds, zoom),
      ...provinciasDeLaRuta(lista, rutaSinPedir),
      ...fallidas
    ]);
    rutaSinPedir = null;

    // Una vuelta con tres provincias caídas es UNA falla: contadas por separado, la espera saltaba a la del tercer fallo.
    const resultados = await Promise.all([...codigos].map(traer));

    if (resultados.includes(false)) frenar();
    else if (resultados.includes(true)) freno.exito();
  }

  return {
    /** Terminó de moverse el mapa. */
    mirar: (bounds, zoom) => pedirLoQueFalta(bounds, zoom),

    /** Si a lo que se ve le falta alguna provincia. Sin índice todavía no se bajó ninguna. */
    faltaEnVista(bounds) {
      if (!indice) return true;

      const o = bounds.getWest(), s = bounds.getSouth(), e = bounds.getEast(), n = bounds.getNorth();
      return indice.some((p) => seTocan(p.bbox, o, s, e, n) && !listas.has(p.codigo));
    },

    /** Se dibujó una ruta. Si ahora no se puede pedir, queda para el próximo movimiento. */
    ruta(coords) {
      rutaSinPedir = coords;
      return pedirLoQueFalta(null, 0);
    }
  };
}
