/**
 * El mapa de ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §8): MapLibre a pantalla
 * completa, SIN tiles. Lo único que dibuja es el GeoJSON de la provincia (límite, rutas, ciudades,
 * lagos) sobre un fondo oscuro, así que no necesita `servicio.pmtiles` ni red. El GeoJSON llega ya
 * cargado: no viaja en el APK, lo baja la vista desde el backend.
 *
 * Tres trampas de MapLibre que este archivo ya pagó (CLAUDE.md):
 *  - una capa `circle` sólo dibuja puntos y una `fill` sólo polígonos; sobre otra geometría no
 *    dibujan nada y no avisan. Cada capa filtra por `geometry-type`, y un test lo recorre;
 *  - `['zoom']` va sólo como entrada de un `interpolate`/`step` de nivel superior;
 *  - un ícono no puede ser un emoji: los escudos y el pin son imágenes dibujadas en canvas,
 *    con colores fijos (se registran una sola vez), y los números van con los glifos vendorizados.
 *
 * Pegar el pin: `pegarARuta` (reglas.js) recorre los vértices de las rutas, y Córdoba tiene unos
 * 35.000. Se llama SÓLO en el toque, y antes se recortan las rutas a las líneas que pasan cerca
 * del dedo (`rutasEnVentana`): el resultado es el mismo y el costo no depende de la provincia.
 */

import { PEGAR_PX, pegarARuta } from './reglas.js';

/** Los colores del prototipo. La elegida y la correcta son las mismas que usan las pantallas. */
export const COLOR_MAPA = {
  fondo: '#0a1015',
  provincia: '#1a2f3d',
  provinciaBorde: '#2a6f94',
  agua: '#1d5576',
  aguaBorde: '#2f7aa3',
  nacional: '#d6e6ef',
  nacionalCanto: '#0a1116',
  provincial: '#3d5a6b',
  elegida: '#35b8e8',
  correcta: '#43c98b',
  linea: '#eaf1f5',
  ciudad: '#eaf1f5',
  pueblo: '#a8bcc7',
  halo: '#0d1418'
};

const FUENTE = 'provincia';
const CREDITO_OSM = '© colaboradores de OpenStreetMap';
/** La atribución de la ODbL: con enlace en el navegador; adentro de la app Android, sólo el texto. */
const atribucion = (enlaces) => (enlaces
  ? `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">${CREDITO_OSM}</a>`
  : CREDITO_OSM);
const NINGUNA = { type: 'FeatureCollection', features: [] };

/**
 * MapLibre abre la atribución compacta hasta la primera interacción. A los ATRIBUCION_MS de cargar
 * el mapa se pliega sola (como cuando se mueve el mapa): la "i" queda y al tocarla se abre, así que
 * el crédito de la ODbL sigue a un toque.
 */
export const ATRIBUCION_MS = 4000;

/** Un toque suave: el pin no se pudo poner. Es lo mismo que sentir "no hay nada ahí". */
const VIBRACION_SUAVE = [15];

/** Lo que tapan la cabecera (volver, título) y la tarjeta de abajo con CONFIRMAR. */
const MARGEN_DEL_MAPA = { top: 100, bottom: 190, left: 12, right: 12 };
/**
 * Lo que tapa la hoja del resultado, que es más alta que la tarjeta, cuando no se pudo medir: el
 * chip FOTO n DE 5 baja con el safe-top y la hoja mide lo que mida su contenido, así que la vista
 * pasa el margen medido (`margenDelResultado`) y éste queda de respaldo.
 */
export const MARGEN_DEL_RESULTADO = Object.freeze({ top: 90, bottom: 330, left: 50, right: 50 });
/** El aire entre el chip (o la hoja) y lo que se encuadra. */
export const AIRE_DEL_RESULTADO = 24;
/** Lo mínimo que tiene que quedar de mapa entre el chip y la hoja para que el margen medido sirva. */
const ALTO_MINIMO_DEL_ENCUADRE = 120;
/** Para acercarse al lugar sin pasarse cuando el pin y la foto casi coinciden. */
const ZOOM_MAXIMO_DEL_RESULTADO = 13;

/* ------------------------------------------------------------------ el estilo */

const esRuta = ['==', ['get', 'tipo'], 'ruta'];
const geometria = (tipo) => ['==', ['geometry-type'], tipo];

/**
 * Filtro de las capas que se encienden: las rutas cuyo `ref` está en la lista. Sin ninguna
 * (o `null`) no coincide nada. Una sola ruta se pasa como cadena; la correcta puede ser varias
 * ("Era la RN 8 o la RN 35").
 */
export function filtroDeRefs(refs) {
  const lista = refs == null ? [] : (Array.isArray(refs) ? refs : [refs]);
  return ['all', geometria('LineString'), ['in', ['get', 'ref'], ['literal', lista]]];
}

const filtroDeRutas = (...extra) => ['all', geometria('LineString'), esRuta, ...extra];
const esNacional = ['==', ['get', 'nacional'], true];

/** Un ancho que crece con el zoom: `[zoom, px, zoom, px, ...]`. El `['zoom']` va afuera, sin envolver. */
const alZoom = (...paradas) => ['interpolate', ['linear'], ['zoom'], ...paradas];

/** Las dos capas con que se enciende una ruta: un brillo difuso debajo y la línea encima. */
function capasEncendidas(id, color, filtro) {
  return [
    {
      id: `${id}-brillo`,
      type: 'line',
      source: FUENTE,
      filter: filtro,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-opacity': 0.45, 'line-blur': 3, 'line-width': alZoom(4, 6, 8, 9, 12, 13) }
    },
    {
      id,
      type: 'line',
      source: FUENTE,
      filter: filtro,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': alZoom(4, 2.4, 8, 4.2, 12, 6.5) }
    }
  ];
}

/** El escudo de una ruta: la imagen de abajo y el número, con los glifos, encima. */
function capaDeEscudo(id, imagen, filtro, { colorDelNumero, minzoom, separacion, tamano }) {
  return {
    id,
    type: 'symbol',
    source: FUENTE,
    minzoom,
    filter: filtroDeRutas(filtro),
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': separacion,
      // Parados: el escudo no gira con la ruta, se lee derecho.
      'icon-rotation-alignment': 'viewport',
      'text-rotation-alignment': 'viewport',
      'icon-image': imagen,
      'icon-size': 1,
      // "RN 38" → "38"; "RP E53" → "E53".
      'text-field': ['slice', ['get', 'ref'], 3],
      'text-font': ['NotoSans-Bold'],
      'text-size': tamano,
      'text-offset': [0, imagen === 'donde-escudo-nacional' ? -0.12 : 0],
      'text-padding': 4
    },
    paint: { 'text-color': colorDelNumero }
  };
}

/**
 * El estilo de MapLibre, sin una sola fuente remota: el GeoJSON de la provincia va adentro
 * (`data` es el objeto, no una url) y las otras dos fuentes, el pin y el resultado, nacen vacías.
 *
 * `elegida` y `correcta` son refs ("RN 38") o `null`; se pueden cambiar después con `setFilter`
 * (`filtroDeRefs`) sin volver a armar el estilo.
 */
export function estiloDelMapa(geojson, { elegida = null, correcta = null } = {}) {
  const C = COLOR_MAPA;
  const filtroElegida = filtroDeRefs(elegida);
  const filtroCorrecta = filtroDeRefs(correcta);

  return {
    version: 8,
    // Sin glifos MapLibre no dibuja ni una letra. Están vendorizados en wwwroot/fonts.
    glyphs: 'fonts/{fontstack}/{range}.pbf',
    sources: {
      [FUENTE]: { type: 'geojson', data: geojson },
      pin: { type: 'geojson', data: NINGUNA },
      resultado: { type: 'geojson', data: NINGUNA }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': C.fondo } },

      // La provincia y sus lagos: polígonos.
      {
        id: 'limite-relleno', type: 'fill', source: FUENTE,
        filter: ['all', geometria('Polygon'), ['==', ['get', 'tipo'], 'limite']],
        paint: { 'fill-color': C.provincia }
      },
      {
        id: 'limite-borde', type: 'line', source: FUENTE,
        filter: ['all', geometria('Polygon'), ['==', ['get', 'tipo'], 'limite']],
        layout: { 'line-join': 'round' },
        paint: { 'line-color': C.provinciaBorde, 'line-width': 2.2 }
      },
      {
        id: 'agua', type: 'fill', source: FUENTE,
        filter: ['all', geometria('Polygon'), ['==', ['get', 'tipo'], 'agua']],
        paint: { 'fill-color': C.agua, 'fill-outline-color': C.aguaBorde }
      },

      // Las rutas: las provinciales finas, las nacionales claras con su canto oscuro encima.
      {
        id: 'rutas-provinciales', type: 'line', source: FUENTE,
        filter: filtroDeRutas(['!=', ['get', 'nacional'], true]),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C.provincial, 'line-width': alZoom(4, 0.6, 8, 1.4, 12, 2.2) }
      },
      {
        id: 'rutas-nacionales-canto', type: 'line', source: FUENTE,
        filter: filtroDeRutas(esNacional),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C.nacionalCanto, 'line-width': alZoom(4, 2.6, 8, 4.4, 12, 7) }
      },
      {
        id: 'rutas-nacionales', type: 'line', source: FUENTE,
        filter: filtroDeRutas(esNacional),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C.nacional, 'line-width': alZoom(4, 1.2, 8, 2.4, 12, 4) }
      },

      // La elegida (celeste) y, encima, la correcta (verde).
      ...capasEncendidas('ruta-elegida', C.elegida, filtroElegida),
      ...capasEncendidas('ruta-correcta', C.correcta, filtroCorrecta),

      // Ciudades: el punto es un `circle` y sólo funciona sobre geometría Point.
      {
        id: 'ciudades', type: 'circle', source: FUENTE,
        filter: ['all', geometria('Point'), ['==', ['get', 'tipo'], 'ciudad']],
        paint: {
          'circle-color': C.ciudad,
          'circle-stroke-color': C.nacionalCanto,
          'circle-stroke-width': 1.2,
          'circle-radius': ['case', ['==', ['get', 'ciudad'], true], 3.2, 2.2]
        }
      },
      {
        id: 'ciudades-nombre', type: 'symbol', source: FUENTE,
        filter: ['all', geometria('Point'), ['==', ['get', 'tipo'], 'ciudad']],
        layout: {
          'text-field': ['get', 'nombre'],
          'text-font': ['NotoSans-Bold'],
          'text-size': ['case', ['==', ['get', 'ciudad'], true], 11, 9.5],
          'text-anchor': 'left',
          'text-offset': [0.7, 0],
          'text-padding': 3,
          'text-max-width': 8
        },
        paint: {
          'text-color': ['case', ['==', ['get', 'ciudad'], true], C.ciudad, C.pueblo],
          'text-halo-color': C.halo,
          'text-halo-width': 1.5
        }
      },

      // Los escudos: las provinciales primero, así las nacionales ganan cuando chocan.
      capaDeEscudo('escudos-provinciales', 'donde-escudo-provincial', ['!=', ['get', 'nacional'], true],
        { colorDelNumero: C.pueblo, minzoom: 7.5, separacion: 320, tamano: 9.5 }),
      capaDeEscudo('escudos-nacionales', 'donde-escudo-nacional', esNacional,
        { colorDelNumero: C.halo, minzoom: 5, separacion: 260, tamano: 11 }),

      // El resultado: la línea punteada del pin a la foto y el punto de la foto.
      {
        id: 'resultado-linea', type: 'line', source: 'resultado',
        filter: geometria('LineString'),
        layout: { 'line-cap': 'butt' },
        paint: { 'line-color': C.linea, 'line-width': 2.5, 'line-dasharray': [2.4, 2.4] }
      },
      {
        id: 'foto-halo', type: 'circle', source: 'resultado',
        filter: geometria('Point'),
        paint: { 'circle-color': C.correcta, 'circle-opacity': 0.35, 'circle-radius': 14 }
      },
      {
        id: 'foto-punto', type: 'circle', source: 'resultado',
        filter: geometria('Point'),
        paint: { 'circle-color': C.linea, 'circle-stroke-color': C.correcta, 'circle-stroke-width': 3, 'circle-radius': 7 }
      },

      // El pin del camionero, encima de todo.
      {
        id: 'pin', type: 'symbol', source: 'pin',
        filter: geometria('Point'),
        layout: { 'icon-image': 'donde-pin', 'icon-anchor': 'bottom', 'icon-size': 1.15, 'icon-allow-overlap': true }
      }
    ]
  };
}

/* ------------------------------------------------------------------ las imágenes en canvas */

/**
 * Las imágenes que el estilo nombra, dibujadas a mano en un canvas (un emoji por encima del
 * carácter 511 no se dibuja, y una imagen se registra una sola vez: colores fijos). `dibujar(g)`
 * dibuja en coordenadas lógicas; `dibujarImagen` escala el lienzo.
 */
export const IMAGENES = {
  // El escudo de una ruta nacional: blanco, con punta, como el .dd-escudo de las pantallas.
  'donde-escudo-nacional': {
    ancho: 30,
    alto: 26,
    dibujar(g) {
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(2, 2);
      g.lineTo(28, 2);
      g.lineTo(28, 13);
      g.bezierCurveTo(28, 18, 22, 21, 15, 24);
      g.bezierCurveTo(8, 21, 2, 18, 2, 13);
      g.closePath();
      g.fillStyle = '#f4f8fb';
      g.fill();
      g.strokeStyle = COLOR_MAPA.nacionalCanto;
      g.lineWidth = 1.5;
      g.stroke();
    }
  },
  // La chapa de una provincial: rectángulo redondeado, pizarra.
  'donde-escudo-provincial': {
    ancho: 32,
    alto: 18,
    dibujar(g) {
      g.beginPath();
      g.roundRect(1, 1, 30, 16, 4);
      g.fillStyle = '#1e3442';
      g.fill();
      g.strokeStyle = COLOR_MAPA.provincial;
      g.lineWidth = 1;
      g.stroke();
    }
  },
  // El pin del camionero (el del prototipo): violeta con el centro oscuro.
  'donde-pin': {
    ancho: 26,
    alto: 26,
    dibujar(g) {
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(13, 25);
      g.bezierCurveTo(13, 25, 3, 15, 3, 9);
      g.arc(13, 9, 10, Math.PI, 0);
      g.bezierCurveTo(23, 15, 13, 25, 13, 25);
      g.closePath();
      g.fillStyle = '#c9a8ff';
      g.fill();
      g.strokeStyle = COLOR_MAPA.halo;
      g.lineWidth = 2;
      g.stroke();
      g.beginPath();
      g.arc(13, 9, 3.5, 0, Math.PI * 2);
      g.fillStyle = COLOR_MAPA.halo;
      g.fill();
    }
  }
};

const lienzoDelDocumento = (ancho, alto) => {
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  return canvas;
};

/**
 * Dibuja la imagen `id` y devuelve `{ imagen, opciones }` para `map.addImage`, o `null` si no
 * existe. `lienzo(ancho, alto)` y `escala` se inyectan para correrlo entero en un test.
 */
export function dibujarImagen(id, { lienzo = lienzoDelDocumento, escala = globalThis.devicePixelRatio || 1 } = {}) {
  const def = IMAGENES[id];
  if (!def) return null;

  const px = Math.max(1, Math.round(escala));
  const canvas = lienzo(def.ancho * px, def.alto * px);
  const g = canvas.getContext('2d');
  g.scale(px, px);
  def.dibujar(g);

  return {
    imagen: g.getImageData(0, 0, def.ancho * px, def.alto * px),
    opciones: { pixelRatio: px }
  };
}

/* ------------------------------------------------------------------ las rutas cerca del toque */

const lineasDe = (feature) => {
  const g = feature?.geometry;
  if (g?.type === 'MultiLineString') return g.coordinates ?? [];
  if (g?.type === 'LineString') return [g.coordinates ?? []];
  return [];
};

/**
 * Una parte por cada línea de cada ruta, con su recuadro `[oeste, sur, este, norte]`. Se arma una
 * sola vez al crear el mapa; `orden` es el lugar de la ruta en el GeoJSON, para que un empate lo
 * siga ganando la primera, como en el servidor.
 */
export function prepararPartes(geojson) {
  const partes = [];
  (geojson?.features ?? []).forEach((feature, orden) => {
    if (feature?.properties?.tipo !== 'ruta') return;
    for (const linea of lineasDe(feature)) {
      if (linea.length === 0) continue;
      let oeste = Infinity, sur = Infinity, este = -Infinity, norte = -Infinity;
      for (const [lon, lat] of linea) {
        if (lon < oeste) oeste = lon;
        if (lon > este) este = lon;
        if (lat < sur) sur = lat;
        if (lat > norte) norte = lat;
      }
      partes.push({ orden, feature, linea, bbox: [oeste, sur, este, norte] });
    }
  });
  return partes;
}

/**
 * Las rutas (como features `MultiLineString`) cuyas líneas tocan la ventana `[oeste, sur, este,
 * norte]`, en el orden del GeoJSON y con sólo esas líneas. Es lo que se le da a `pegarARuta`.
 */
export function rutasEnVentana(partes, [oeste, sur, este, norte]) {
  const grupos = new Map();
  for (const parte of partes) {
    const [o, s, e, n] = parte.bbox;
    if (e < oeste || o > este || n < sur || s > norte) continue;
    const grupo = grupos.get(parte.orden);
    if (grupo) grupo.geometry.coordinates.push(parte.linea);
    else grupos.set(parte.orden, {
      type: 'Feature',
      properties: parte.feature.properties,
      geometry: { type: 'MultiLineString', coordinates: [parte.linea] }
    });
  }
  return [...grupos.values()];
}

/* ------------------------------------------------------------------ crear el mapa */

/** `[oeste, sur, este, norte]` del límite de la provincia. */
function recuadroDelLimite(geojson) {
  let oeste = Infinity, sur = Infinity, este = -Infinity, norte = -Infinity;
  const recorrer = (c) => {
    if (typeof c[0] === 'number') {
      if (c[0] < oeste) oeste = c[0];
      if (c[0] > este) este = c[0];
      if (c[1] < sur) sur = c[1];
      if (c[1] > norte) norte = c[1];
    } else c.forEach(recorrer);
  };
  for (const f of geojson?.features ?? []) if (f.properties?.tipo === 'limite') recorrer(f.geometry.coordinates);
  return [oeste, sur, este, norte];
}

const movimientoReducido = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
const puntoGeo = (coordenadas, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coordenadas } });

/**
 * Crea el mapa de la provincia en `contenedor`.
 *
 * `geojson` es el objeto ya cargado (features `limite`, `ruta`, `ciudad`, `agua`). Opciones:
 *  - `alTocar({ ref, punto: {lat, lon}, px })`: cada toque que pegó el pin a una ruta;
 *  - `bbox` `[oeste, sur, este, norte]`: el recuadro de `provincias.json` (Tierra del Fuego sin
 *    las Malvinas); por omisión, el del límite;
 *  - `vibrar(patron)`: cómo vibrar cuando el toque no está cerca de ninguna ruta. En el teléfono
 *    se le pasa `vibrate` de platform.js; por omisión `navigator.vibrate`;
 *  - `enlaces`: si la atribución de OpenStreetMap es un enlace (por omisión sí). Adentro de la app
 *    Android va en falso: la cáscara no maneja urls externas y un `_blank` puede sacar la app entera;
 *  - `reducirMovimiento`, `maplibre`, `lienzo`: inyectables para los tests.
 *
 * Devuelve el control: `{ mapa, fijar(pegado|null), zoomMas(), zoomMenos(), pausar(), reanudar(), destruir() }` más
 * lo que usa `mostrarResultado`. Gira e inclina NO: son gestos que salen sin querer. Pellizcar sí.
 */
export function crearMapa(contenedor, geojson, {
  alTocar = null,
  bbox = null,
  vibrar = (patron) => globalThis.navigator?.vibrate?.(patron),
  reducirMovimiento = movimientoReducido(),
  maplibre = globalThis.maplibregl,
  lienzo = lienzoDelDocumento,
  enlaces = true
} = {}) {
  const [oeste, sur, este, norte] = bbox ?? recuadroDelLimite(geojson);
  const partes = prepararPartes(geojson);

  const mapa = new maplibre.Map({
    container: contenedor,
    style: estiloDelMapa(geojson, {}),
    bounds: [[oeste, sur], [este, norte]],
    fitBoundsOptions: { padding: MARGEN_DEL_MAPA },
    minZoom: 3,   // hasta el `load`: ahí pasa a ser el encuadre de la provincia menos uno
    maxZoom: 14,
    // La ODbL pide la atribución (el enlace, sólo en el navegador). Ninguna hoja de la vista la tapa.
    attributionControl: { compact: true, customAttribution: atribucion(enlaces) },
    // Girar e inclinar salen sin querer con el pellizco y dejan el mapa torcido (AD-34).
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false
  });
  mapa.touchZoomRotate.disableRotation();
  mapa.keyboard?.disableRotation();

  let destruido = false;
  let bloqueado = false;   // con el resultado en pantalla, para siempre
  let pausado = false;     // mientras viaja CONFIRMAR: lo que se ve es lo que se manda
  let pegado = null;

  // Lo que se pide antes de que cargue el estilo (setFilter/setData tiran) espera al `load`.
  let cargado = false;
  const cola = [];
  // Después de destruir no se toca nada: un pedido que vuelve tarde no puede revivir el mapa.
  const aplicar = (fn) => {
    if (destruido) return;
    if (cargado) fn();
    else cola.push(fn);
  };
  // Se pliega con lo mismo que usa MapLibre al mover el mapa: quitar `maplibregl-compact-show`.
  // El atributo `open` no se toca: el control lo deja puesto al plegarse y lo saca al abrirse.
  let plegar = null;
  mapa.on('load', () => {
    // Con minZoom 3 se alejaba hasta ver media Sudamérica y la provincia quedaba chiquita: el piso
    // es el encuadre de la provincia (el zoom que dejó `bounds`) menos uno.
    mapa.setMinZoom(mapa.getZoom() - 1);
    plegar = setTimeout(() => {
      plegar = null;
      mapa.getContainer?.()?.querySelector?.('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    }, ATRIBUCION_MS);
    cargado = true;
    while (cola.length) cola.shift()();
  });

  // Las imágenes se registran cuando una capa las pide: una sola vez, sin depender del orden.
  mapa.on('styleimagemissing', (e) => {
    const dibujo = dibujarImagen(e.id, { lienzo });
    if (dibujo && !mapa.hasImage(e.id)) mapa.addImage(e.id, dibujo.imagen, dibujo.opciones);
  });

  // Una capa inválida no tira excepción: MapLibre la rechaza por este evento. Que quede rastro.
  mapa.on('error', (e) => console.warn('[Donde] mapa:', e?.error?.message ?? e));

  const proyectar = (coordenada) => {
    const p = mapa.project(coordenada);
    return [p.x, p.y];
  };

  /** Enciende la ruta `ref` y pone el pin en `punto`; `null` los quita. */
  const fijar = (nuevo) => {
    pegado = nuevo ? { ref: nuevo.ref, punto: nuevo.punto } : null;
    const copia = pegado;
    aplicar(() => {
      const filtro = filtroDeRefs(copia?.ref ?? null);
      mapa.setFilter('ruta-elegida-brillo', filtro);
      mapa.setFilter('ruta-elegida', filtro);
      mapa.getSource('pin').setData(copia
        ? { type: 'FeatureCollection', features: [puntoGeo([copia.punto.lon, copia.punto.lat])] }
        : NINGUNA);
    });
  };

  mapa.on('click', (e) => {
    if (destruido || bloqueado || pausado) return;

    const toque = [e.point.x, e.point.y];
    // La ventana del dedo en el mapa: sin rotación ni inclinación es un rectángulo.
    const m = PEGAR_PX + 4;
    const a = mapa.unproject([toque[0] - m, toque[1] - m]);
    const b = mapa.unproject([toque[0] + m, toque[1] + m]);
    const ventana = [Math.min(a.lng, b.lng), Math.min(a.lat, b.lat), Math.max(a.lng, b.lng), Math.max(a.lat, b.lat)];

    const encontrado = pegarARuta(rutasEnVentana(partes, ventana), toque, proyectar);
    if (!encontrado) {
      vibrar?.(VIBRACION_SUAVE);
      return;
    }

    fijar(encontrado);
    alTocar?.(encontrado);
  });

  const duracion = (ms) => (reducirMovimiento ? 0 : ms);

  return {
    mapa,
    fijar,
    zoomMas: () => { if (!destruido) mapa.zoomIn({ duration: duracion(250) }); },
    zoomMenos: () => { if (!destruido) mapa.zoomOut({ duration: duracion(250) }); },
    destruir() {
      if (destruido) return;
      destruido = true;
      clearTimeout(plegar);
      plegar = null;
      cola.length = 0;
      mapa.remove();
    },
    // Lo que usa mostrarResultado.
    aplicar,
    duracion,
    elegido: () => pegado,
    bloquear: () => { bloqueado = true; },
    // Mientras la respuesta viaja el pin no se mueve: si el pedido falla se reintenta el mismo.
    pausar: () => { pausado = true; },
    reanudar: () => { pausado = false; }
  };
}

const medido = (r) => Boolean(r) && Number.isFinite(r.top) && Number.isFinite(r.bottom) && r.height > 0;

/**
 * El padding con que se encuadra el resultado, con los rectángulos (`getBoundingClientRect()`) del
 * contenedor del mapa, del chip de arriba y de la hoja de abajo: arriba hasta el borde inferior del
 * chip, abajo desde el borde superior de la hoja, más AIRE_DEL_RESULTADO. Lo que no se pudo medir
 * queda en MARGEN_DEL_RESULTADO, y también todo si lo medido no deja lugar para encuadrar.
 */
export function margenDelResultado({ contenedor, chip, hoja } = {}) {
  if (!medido(contenedor)) return { ...MARGEN_DEL_RESULTADO };
  const margen = { ...MARGEN_DEL_RESULTADO };
  if (medido(chip)) margen.top = Math.round(chip.bottom - contenedor.top + AIRE_DEL_RESULTADO);
  if (medido(hoja)) margen.bottom = Math.round(contenedor.bottom - hoja.top + AIRE_DEL_RESULTADO);
  if (contenedor.height - margen.top - margen.bottom < ALTO_MINIMO_DEL_ENCUADRE) return { ...MARGEN_DEL_RESULTADO };
  return margen;
}

/**
 * El resultado de una foto: la ruta correcta en verde (`rutas`: una o varias), el pin del
 * camionero (`pin`, o el que ya puso), el punto de la foto (`foto`) con una línea punteada
 * hasta el pin, y la cámara encuadrando los dos con lugar para la hoja de abajo.
 * Después de esto los toques ya no mueven el pin. `margen` es el padding del encuadre (el de
 * `margenDelResultado`); sin él, MARGEN_DEL_RESULTADO.
 */
export function mostrarResultado(control, { rutas = [], pin = null, foto = null, margen = MARGEN_DEL_RESULTADO } = {}) {
  const lugarDelPin = pin ?? control.elegido()?.punto ?? null;
  control.bloquear();

  const a = lugarDelPin ? [lugarDelPin.lon, lugarDelPin.lat] : null;
  const b = foto ? [foto.lon, foto.lat] : null;

  control.aplicar(() => {
    const { mapa } = control;
    const filtro = filtroDeRefs(rutas);
    mapa.setFilter('ruta-correcta-brillo', filtro);
    mapa.setFilter('ruta-correcta', filtro);

    if (a) mapa.getSource('pin').setData({ type: 'FeatureCollection', features: [puntoGeo(a)] });

    const piezas = [];
    if (a && b) piezas.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [a, b] } });
    if (b) piezas.push(puntoGeo(b));
    mapa.getSource('resultado').setData({ type: 'FeatureCollection', features: piezas });

    const puntos = [a, b].filter(Boolean);
    if (puntos.length === 0) return;
    const lons = puntos.map((p) => p[0]);
    const lats = puntos.map((p) => p[1]);
    mapa.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], {
      padding: margen,
      maxZoom: ZOOM_MAXIMO_DEL_RESULTADO,
      duration: control.duracion(700)
    });
  });
}
