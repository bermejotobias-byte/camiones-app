/**
 * El mapa de ¿DÓNDE ESTOY? (spec 2026-10-16-donde-estoy-design, §8): MapLibre sin tiles, sólo
 * el GeoJSON de la provincia sobre un fondo oscuro. Lo que se fija acá es lo que no se ve hasta
 * jugar: que el estilo no pida nada a la red, que cada capa dibuje lo que su geometría permite
 * (un `circle` sobre un polígono no dibuja y no avisa), que los colores sean los del prototipo,
 * que el toque llegue a `pegarARuta` con la geometría de la provincia y que el resultado
 * encuadre el pin y la foto.
 *
 * Correr con:  node --test tests/web/donde-mapa.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COLOR_MAPA, estiloDelMapa, filtroDeRefs, prepararPartes, rutasEnVentana, IMAGENES,
  dibujarImagen, crearMapa, mostrarResultado, ATRIBUCION_MS, margenDelResultado, MARGEN_DEL_RESULTADO, AIRE_DEL_RESULTADO
} from '../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/mapa.js';
import { PEGAR_PX, pegarARuta } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/reglas.js';
import { COLOR } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/pantallas.js';

const DATOS = join(dirname(fileURLToPath(import.meta.url)), '../../src/TruckNavigator.Api/wwwroot/data/donde');
const cordoba = () => JSON.parse(readFileSync(join(DATOS, 'AR-X.geojson'), 'utf8'));

const linea = (ref, lineas, extra = {}) => ({
  type: 'Feature',
  properties: { tipo: 'ruta', ref, nacional: ref.startsWith('RN'), ...extra },
  geometry: { type: 'MultiLineString', coordinates: lineas }
});

// Una provincia mínima: un límite, dos rutas que se cruzan, una ciudad y un lago.
const CHICO = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { tipo: 'limite' }, geometry: { type: 'Polygon', coordinates: [[[-65, -33], [-63, -33], [-63, -31], [-65, -31], [-65, -33]]] } },
    linea('RN 38', [[[-65, -32], [-63, -32]]]),
    linea('RP 5', [[[-64, -33], [-64, -31]]]),
    { type: 'Feature', properties: { tipo: 'ciudad', nombre: 'Cosquín', ciudad: false }, geometry: { type: 'Point', coordinates: [-64.4, -31.2] } },
    { type: 'Feature', properties: { tipo: 'agua', nombre: 'Dique' }, geometry: { type: 'Polygon', coordinates: [[[-64.5, -32.5], [-64.2, -32.5], [-64.2, -32.3], [-64.5, -32.3], [-64.5, -32.5]]] } }
  ]
};

const capas = (estilo) => Object.fromEntries(estilo.layers.map((c) => [c.id, c]));

/* ------------------------------------------------------------------ el estilo */

test('el estilo no pide nada a la red: ninguna fuente es remota ni lleva url', () => {
  const estilo = estiloDelMapa(CHICO, { elegida: null, correcta: null });

  assert.equal(estilo.version, 8);
  for (const [nombre, fuente] of Object.entries(estilo.sources)) {
    assert.equal(fuente.type, 'geojson', `${nombre} es geojson`);
    assert.equal(typeof fuente.data, 'object', `${nombre} lleva los datos adentro, no una url`);
    assert.ok(!('url' in fuente) && !('tiles' in fuente), `${nombre} no tiene url ni tiles`);
  }
  assert.equal(estilo.sources.provincia.data, CHICO);
});

test('los glifos son los vendorizados: sin ellos MapLibre no dibuja ni una letra', () => {
  const estilo = estiloDelMapa(CHICO, {});
  assert.equal(estilo.glyphs, 'fonts/{fontstack}/{range}.pbf');
  for (const capa of estilo.layers.filter((c) => c.type === 'symbol' && c.layout['text-field'])) {
    assert.ok(Array.isArray(capa.layout['text-font']), `${capa.id} nombra su fuente`);
    assert.ok(capa.layout['text-font'].every((f) => /^NotoSans-(Regular|Bold)$/.test(f)), `${capa.id} usa una fuente que existe en fonts/`);
  }
});

test('existe cada capa del prototipo, en el orden que se apila', () => {
  const ids = estiloDelMapa(CHICO, {}).layers.map((c) => c.id);
  const orden = [
    'fondo', 'limite-relleno', 'limite-borde', 'agua', 'rutas-provinciales', 'rutas-nacionales-canto',
    'rutas-nacionales', 'ruta-elegida', 'ruta-correcta', 'ciudades', 'ciudades-nombre', 'escudos-provinciales', 'escudos-nacionales', 'pin'
  ];
  let desde = -1;
  for (const id of orden) {
    const donde = ids.indexOf(id);
    assert.ok(donde >= 0, `falta la capa ${id}`);
    assert.ok(donde > desde, `${id} va despues de la anterior`);
    desde = donde;
  }
  assert.equal(new Set(ids).size, ids.length, 'ningun id repetido');
});

test('cada capa lee una fuente que existe', () => {
  const estilo = estiloDelMapa(CHICO, {});
  for (const capa of estilo.layers.filter((c) => c.type !== 'background')) {
    assert.ok(estilo.sources[capa.source], `${capa.id} lee ${capa.source}`);
  }
});

test('los colores son los del prototipo', () => {
  const c = capas(estiloDelMapa(CHICO, { elegida: 'RN 38', correcta: 'RN 38' }));
  assert.equal(c.fondo.paint['background-color'], '#0a1015');
  assert.equal(c['limite-relleno'].paint['fill-color'], '#1a2f3d');
  assert.equal(c['limite-borde'].paint['line-color'], '#2a6f94');
  assert.equal(c.agua.paint['fill-color'], '#1d5576');
  assert.equal(c['rutas-nacionales'].paint['line-color'], '#d6e6ef');
  assert.equal(c['rutas-nacionales-canto'].paint['line-color'], '#0a1116');
  assert.equal(c['rutas-provinciales'].paint['line-color'], '#3d5a6b');
});

test('la elegida es celeste y la correcta verde, los mismos que las pantallas', () => {
  const c = capas(estiloDelMapa(CHICO, { elegida: 'RN 38', correcta: 'RP 5' }));
  assert.equal(c['ruta-elegida'].paint['line-color'], '#35b8e8');
  assert.equal(c['ruta-elegida'].paint['line-color'], COLOR.elegida);
  assert.equal(c['ruta-correcta'].paint['line-color'], '#43c98b');
  assert.equal(c['ruta-correcta'].paint['line-color'], COLOR.acierto);
  assert.equal(COLOR_MAPA.elegida, COLOR.elegida);
  assert.equal(COLOR_MAPA.correcta, COLOR.acierto);
});

test('la elegida y la correcta filtran por su ref; sin ninguna no se enciende nada', () => {
  const con = capas(estiloDelMapa(CHICO, { elegida: 'RN 38', correcta: ['RN 8', 'RN 35'] }));
  assert.deepEqual(JSON.stringify(con['ruta-elegida'].filter), JSON.stringify(filtroDeRefs('RN 38')));
  assert.deepEqual(JSON.stringify(con['ruta-correcta'].filter), JSON.stringify(filtroDeRefs(['RN 8', 'RN 35'])));

  assert.deepEqual(filtroDeRefs(null), ['all', ['==', ['geometry-type'], 'LineString'], ['in', ['get', 'ref'], ['literal', []]]]);
  assert.deepEqual(filtroDeRefs(undefined), filtroDeRefs(null));
  assert.deepEqual(filtroDeRefs(['RN 8']), filtroDeRefs('RN 8'));
});

test('cada capa dibuja sólo la geometría que sabe dibujar (circle sólo puntos, fill sólo polígonos)', () => {
  const estilo = estiloDelMapa(CHICO, {});
  const geometria = (capa) => {
    const m = JSON.stringify(capa.filter ?? null).match(/"geometry-type"\]?,?"?(Point|LineString|Polygon)/);
    return m?.[1] ?? null;
  };

  for (const capa of estilo.layers) {
    if (capa.type === 'circle') assert.equal(geometria(capa), 'Point', `${capa.id}: circle sólo sobre puntos`);
    if (capa.type === 'fill') assert.equal(geometria(capa), 'Polygon', `${capa.id}: fill sólo sobre polígonos`);
    if (capa.id.startsWith('ruta') && capa.type === 'line') assert.equal(geometria(capa), 'LineString', `${capa.id}: las rutas son líneas`);
  }
});

test('["zoom"] va sólo en el nivel superior de un interpolate: si no MapLibre rechaza la capa sin avisar', () => {
  const estilo = estiloDelMapa(CHICO, {});
  const revisar = (valor, ruta, esRaiz) => {
    if (!Array.isArray(valor)) return;
    if (valor[0] === 'zoom') assert.ok(esRaiz, `${ruta}: ["zoom"] no es la entrada de un interpolate/step`);
    valor.forEach((v, i) => revisar(v, ruta, (valor[0] === 'interpolate' && i === 2) || (valor[0] === 'step' && i === 1)));
  };
  for (const capa of estilo.layers) {
    for (const [k, v] of Object.entries({ ...capa.paint, ...capa.layout })) revisar(v, `${capa.id}.${k}`, false);
  }
});

test('el estilo es serializable: es lo que MapLibre copia al worker', () => {
  const estilo = estiloDelMapa(cordoba(), { elegida: 'RN 38' });
  assert.doesNotThrow(() => structuredClone(estilo));
});

test('los escudos se dibujan con una imagen y sus números con los glifos', () => {
  const c = capas(estiloDelMapa(CHICO, {}));
  assert.equal(c['escudos-nacionales'].layout['icon-image'], 'donde-escudo-nacional');
  assert.equal(c['escudos-provinciales'].layout['icon-image'], 'donde-escudo-provincial');
  assert.ok(IMAGENES['donde-escudo-nacional'] && IMAGENES['donde-escudo-provincial'] && IMAGENES['donde-pin']);
  assert.equal(c.pin.layout['icon-image'], 'donde-pin');
  // Los escudos de las nacionales se filtran por nacional; los de las provinciales por no nacional.
  assert.match(JSON.stringify(c['escudos-nacionales'].filter), /nacional/);
  assert.match(JSON.stringify(c['escudos-provinciales'].filter), /nacional/);
});

/* ------------------------------------------------------------------ las imágenes en canvas */

function lienzoFalso(registro) {
  return (ancho, alto) => {
    const g = new Proxy({}, {
      get: (_, nombre) => {
        if (nombre === 'getImageData') return (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        return (...args) => { registro.push([String(nombre), ...args]); };
      },
      set: (_, nombre, valor) => { registro.push(['=' + String(nombre), valor]); return true; }
    });
    return { width: ancho, height: alto, getContext: () => g };
  };
}

test('cada imagen se dibuja entera en un lienzo falso y devuelve datos y opciones', () => {
  for (const id of Object.keys(IMAGENES)) {
    const registro = [];
    const { imagen, opciones } = dibujarImagen(id, { lienzo: lienzoFalso(registro), escala: 2 });

    assert.ok(imagen.width > 0 && imagen.height > 0, `${id} tiene tamaño`);
    assert.equal(opciones.pixelRatio, 2);
    assert.ok(registro.some(([nombre]) => nombre === 'fill'), `${id} rellena algo`);
    assert.ok(registro.some(([nombre]) => nombre === 'stroke'), `${id} tiene canto`);
  }
});

test('un id de imagen que no existe no revienta: devuelve null', () => {
  assert.equal(dibujarImagen('nada', { lienzo: lienzoFalso([]) }), null);
});

/* ------------------------------------------------------------------ las rutas cerca del toque */

test('prepararPartes saca una parte por cada línea de cada ruta, y nada más', () => {
  const partes = prepararPartes({
    type: 'FeatureCollection',
    features: [...CHICO.features, linea('RN 9', [[[-64, -32], [-63.9, -32]], [[-60, -30], [-59, -30]]])]
  });
  assert.equal(partes.length, 4);
  assert.deepEqual(partes[0].bbox, [-65, -32, -63, -32]);
  assert.deepEqual(prepararPartes({ features: [] }), []);
  assert.deepEqual(prepararPartes(null), []);
});

test('rutasEnVentana deja sólo las líneas que tocan la ventana y mantiene el orden de las rutas', () => {
  const lejos = linea('RN 9', [[[-60, -30], [-59, -30]]]);
  const doble = linea('RN 40', [[[-64, -31.5], [-63.5, -31.5]], [[-50, -50], [-49, -50]]]);
  const partes = prepararPartes({ features: [CHICO.features[1], lejos, CHICO.features[2], doble] });

  const cerca = rutasEnVentana(partes, [-64.1, -32.1, -63.9, -31.4]);
  assert.deepEqual(cerca.map((r) => r.properties.ref), ['RN 38', 'RP 5', 'RN 40']);
  // De la RN 40 sólo viaja la línea que toca la ventana.
  assert.equal(cerca[2].geometry.coordinates.length, 1);
  assert.equal(cerca[2].geometry.type, 'MultiLineString');
  assert.deepEqual(rutasEnVentana(partes, [10, 10, 11, 11]), []);
});

test('pegar con las rutas de la ventana da lo mismo que pegar con todas (Córdoba, 3000 toques)', () => {
  const geojson = cordoba();
  const rutas = geojson.features.filter((f) => f.properties.tipo === 'ruta');
  const partes = prepararPartes(geojson);

  // Un mapa de juguete: 1 grado = 200 px, sin rotación. Mismo cálculo que el teléfono.
  const ESC = 200;
  const proyectar = ([lon, lat]) => [lon * ESC, -lat * ESC];
  const desproyectar = ([x, y]) => [x / ESC, -y / ESC];

  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };

  let pegados = 0;
  for (let i = 0; i < 3000; i++) {
    // Puntos sobre la provincia (recuadro de Córdoba), muchos cerca de una ruta.
    const toque = proyectar([-65.7 + azar() * 3.2, -34.6 + azar() * 4.2]);
    const m = PEGAR_PX + 4;
    const [oeste, norte] = desproyectar([toque[0] - m, toque[1] - m]);
    const [este, sur] = desproyectar([toque[0] + m, toque[1] + m]);

    const completo = pegarARuta(rutas, toque, proyectar);
    const recortado = pegarARuta(rutasEnVentana(partes, [oeste, sur, este, norte]), toque, proyectar);
    assert.deepEqual(recortado, completo, `toque ${i}`);
    if (completo) pegados++;
  }
  assert.ok(pegados > 100, `el barrido toca rutas de verdad (${pegados})`);
});

/* ------------------------------------------------------------------ crearMapa y mostrarResultado */

// Un MapLibre de juguete: guarda lo que le piden y deja disparar eventos. 1 grado = 200 px.
function maplibreFalso({ cargado = true } = {}) {
  const instancias = [];
  class Mapa {
    constructor(opciones) {
      this.opciones = opciones;
      this.escuchas = {};
      this.fuentes = {};
      this.filtros = {};
      this.llamadas = [];
      this.estilo = opciones.style;
      for (const [id, f] of Object.entries(opciones.style.sources)) this.fuentes[id] = { datos: f.data, setData: (d) => { this.fuentes[id].datos = d; } };
      this.touchZoomRotate = { disableRotation: () => this.llamadas.push(['disableRotation']) };
      this.keyboard = { disableRotation: () => {} };
      this.cargado = cargado;
      // La atribución compacta de MapLibre: nace abierta, con 'maplibregl-compact-show'.
      const clases = new Set(['maplibregl-ctrl', 'maplibregl-ctrl-attrib', 'maplibregl-compact', 'maplibregl-compact-show']);
      this.atribucion = {
        clases,
        classList: { contains: (c) => clases.has(c), add: (c) => clases.add(c), remove: (c) => clases.delete(c) }
      };
      instancias.push(this);
    }
    on(evento, a, b) {
      const fn = b ?? a;
      (this.escuchas[evento] ??= []).push(fn);
      // Un mapa que ya cargó avisa 'load' en el acto, como si el listener llegara tarde.
      if (evento === 'load' && this.cargado) fn();
      return this;
    }
    once(evento, fn) { return this.on(evento, fn); }
    off() {}
    isStyleLoaded() { return this.cargado; }
    getZoom() { return this.zoom ?? 6; }
    setMinZoom(z) { this.llamadas.push(['setMinZoom', z]); }
    getContainer() { return { querySelector: (sel) => (sel === '.maplibregl-ctrl-attrib' ? this.atribucion : null) }; }
    getSource(id) { return this.fuentes[id]; }
    getLayer(id) { return this.estilo.layers.find((c) => c.id === id); }
    setFilter(id, filtro) { this.filtros[id] = filtro; }
    setLayoutProperty(id, k, v) { this.llamadas.push(['setLayoutProperty', id, k, v]); }
    hasImage() { return false; }
    addImage(id, imagen, opciones) { this.llamadas.push(['addImage', id, imagen, opciones]); }
    project([lon, lat]) { return { x: lon * 200, y: -lat * 200 }; }
    unproject([x, y]) { return { lng: x / 200, lat: -y / 200 }; }
    fitBounds(b, o) { this.llamadas.push(['fitBounds', b, o]); }
    easeTo(o) { this.llamadas.push(['easeTo', o]); }
    zoomIn(o) { this.llamadas.push(['zoomIn', o]); }
    zoomOut(o) { this.llamadas.push(['zoomOut', o]); }
    remove() { this.llamadas.push(['remove']); }
    emitir(evento, datos) { for (const fn of this.escuchas[evento] ?? []) fn(datos); }
    ultima(nombre) { return this.llamadas.findLast((l) => l[0] === nombre); }
  }
  class LngLatBounds {
    constructor(a, b) { this.a = a; this.b = b; }
    extend(p) { this.p = [...(this.p ?? []), p]; return this; }
  }
  return { Map: Mapa, LngLatBounds, instancias };
}

const toqueEn = (lon, lat, dx = 0, dy = 0) => ({ point: { x: lon * 200 + dx, y: -lat * 200 + dy }, lngLat: { lng: lon, lat } });

test('crearMapa encuadra la provincia, sin girar ni inclinar, y deja pellizcar', () => {
  const ml = maplibreFalso();
  const contenedor = {};
  crearMapa(contenedor, CHICO, { maplibre: ml });
  const { opciones } = ml.instancias[0];

  assert.equal(opciones.container, contenedor);
  assert.deepEqual(opciones.bounds, [[-65, -33], [-63, -31]]);
  assert.equal(opciones.dragRotate, false);
  assert.equal(opciones.pitchWithRotate, false);
  assert.equal(opciones.touchPitch, false);
  assert.ok(opciones.fitBoundsOptions.padding.top > 0 && opciones.fitBoundsOptions.padding.bottom > 0, 'deja lugar a la cabecera y a la tarjeta');
  assert.notEqual(opciones.dragPan, false);
  assert.notEqual(opciones.touchZoomRotate, false);
  assert.deepEqual(ml.instancias[0].ultima('disableRotation'), ['disableRotation']);
  assert.deepEqual(opciones.style.sources.provincia.data, CHICO);
});

test('al cargar, el zoom mínimo queda un paso más lejos que el encuadre de la provincia (no se aleja hasta media Sudamérica)', () => {
  const ml = maplibreFalso({ cargado: false });
  crearMapa({}, CHICO, { maplibre: ml });
  const mapa = ml.instancias[0];
  assert.equal(mapa.ultima('setMinZoom'), undefined, 'antes de cargar no se sabe el encuadre');

  mapa.zoom = 6.4;   // el zoom que dejó el encuadre de la provincia
  mapa.emitir('load');
  assert.deepEqual(mapa.ultima('setMinZoom'), ['setMinZoom', 5.4]);
});

test('el recuadro del rectángulo de provincias.json manda sobre el del límite (Tierra del Fuego sin Malvinas)', () => {
  const ml = maplibreFalso();
  crearMapa({}, CHICO, { maplibre: ml, bbox: [-64.5, -32.5, -63.5, -31.5] });
  assert.deepEqual(ml.instancias[0].opciones.bounds, [[-64.5, -32.5], [-63.5, -31.5]]);
});

test('tocar cerca de una ruta la elige, pone el pin sobre ella y avisa con el punto pegado', () => {
  const ml = maplibreFalso();
  const tocados = [];
  const vibradas = [];
  crearMapa({}, CHICO, { maplibre: ml, alTocar: (p) => tocados.push(p), vibrar: (p) => vibradas.push(p) });
  const mapa = ml.instancias[0];

  // A 12 px de la RN 38 (lat -32), sobre ella en longitud.
  mapa.emitir('click', toqueEn(-64.3, -32, 0, 12));

  assert.equal(tocados.length, 1);
  assert.equal(tocados[0].ref, 'RN 38');
  assert.ok(Math.abs(tocados[0].punto.lat - -32) < 1e-9);
  assert.ok(Math.abs(tocados[0].punto.lon - -64.3) < 1e-9);
  assert.deepEqual(vibradas, []);

  // La ruta elegida se enciende y el pin se pone en el punto pegado, no en el toque.
  assert.deepEqual(mapa.filtros['ruta-elegida'], filtroDeRefs('RN 38'));
  assert.deepEqual(mapa.filtros['ruta-elegida-brillo'], filtroDeRefs('RN 38'));
  const pin = mapa.fuentes.pin.datos;
  assert.deepEqual(pin.features[0].geometry.coordinates, [-64.3, -32]);
});

test('en el cruce de dos rutas el pin va a la más cercana, y sólo se enciende esa', () => {
  const ml = maplibreFalso();
  const tocados = [];
  crearMapa({}, CHICO, { maplibre: ml, alTocar: (p) => tocados.push(p) });
  const mapa = ml.instancias[0];

  // Cerca del cruce (-64, -32): a 5 px de la RP 5 (vertical) y a 9 de la RN 38 (horizontal).
  mapa.emitir('click', toqueEn(-64, -32, 5, 9));
  assert.equal(tocados.at(-1).ref, 'RP 5');
  assert.deepEqual(mapa.filtros['ruta-elegida'], filtroDeRefs('RP 5'));
});

test('tocar lejos de toda ruta no pone el pin, vibra suave y no avisa', () => {
  const ml = maplibreFalso();
  const tocados = [];
  const vibradas = [];
  crearMapa({}, CHICO, { maplibre: ml, alTocar: (p) => tocados.push(p), vibrar: (p) => vibradas.push(p) });
  const mapa = ml.instancias[0];

  mapa.emitir('click', toqueEn(-64.5, -32, 0, PEGAR_PX + 30));

  assert.deepEqual(tocados, []);
  assert.equal(vibradas.length, 1);
  assert.ok(vibradas[0].length >= 1 && vibradas[0].every((n) => n > 0 && n <= 40), 'es un toque suave');
  assert.equal(mapa.filtros['ruta-elegida'], undefined);
  assert.deepEqual(mapa.fuentes.pin.datos.features, []);
});

test('un toque lejos después de uno bueno deja el pin donde estaba', () => {
  const ml = maplibreFalso();
  crearMapa({}, CHICO, { maplibre: ml, vibrar: () => {} });
  const mapa = ml.instancias[0];

  mapa.emitir('click', toqueEn(-64.3, -32));
  mapa.emitir('click', toqueEn(-64.5, -32, 0, 200));

  assert.deepEqual(mapa.fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32]);
  assert.deepEqual(mapa.filtros['ruta-elegida'], filtroDeRefs('RN 38'));
});

test('fijar restaura una elección (volver a la foto y regresar al mapa) y fijar(null) la quita', () => {
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml });
  const mapa = ml.instancias[0];

  control.fijar({ ref: 'RP 5', punto: { lat: -31.5, lon: -64 } });
  assert.deepEqual(mapa.filtros['ruta-elegida'], filtroDeRefs('RP 5'));
  assert.deepEqual(mapa.fuentes.pin.datos.features[0].geometry.coordinates, [-64, -31.5]);

  control.fijar(null);
  assert.deepEqual(mapa.filtros['ruta-elegida'], filtroDeRefs(null));
  assert.deepEqual(mapa.fuentes.pin.datos.features, []);
});

test('el + y el − acercan y alejan, sin animar con reducir movimiento', () => {
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml, reducirMovimiento: true });
  control.zoomMas();
  control.zoomMenos();
  assert.deepEqual(ml.instancias[0].ultima('zoomIn')[1], { duration: 0 });
  assert.deepEqual(ml.instancias[0].ultima('zoomOut')[1], { duration: 0 });
});

test('las imágenes se registran cuando el mapa las pide y no antes', () => {
  const ml = maplibreFalso();
  crearMapa({}, CHICO, { maplibre: ml, lienzo: lienzoFalso([]) });
  const mapa = ml.instancias[0];

  mapa.emitir('styleimagemissing', { id: 'donde-pin' });
  mapa.emitir('styleimagemissing', { id: 'otra-cosa' });
  const agregadas = mapa.llamadas.filter((l) => l[0] === 'addImage').map((l) => l[1]);
  assert.deepEqual(agregadas, ['donde-pin']);
});

test('mostrarResultado enciende la correcta en verde, dibuja la línea al punto de la foto y encuadra los dos', () => {
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml });
  const mapa = ml.instancias[0];

  mostrarResultado(control, { rutas: ['RN 38'], pin: { lat: -32, lon: -64.3 }, foto: { lat: -31.9, lon: -64.1 } });

  assert.deepEqual(mapa.filtros['ruta-correcta'], filtroDeRefs(['RN 38']));
  assert.deepEqual(mapa.filtros['ruta-correcta-brillo'], filtroDeRefs(['RN 38']));

  const { features } = mapa.fuentes.resultado.datos;
  const linea = features.find((f) => f.geometry.type === 'LineString');
  const punto = features.find((f) => f.geometry.type === 'Point');
  assert.deepEqual(linea.geometry.coordinates, [[-64.3, -32], [-64.1, -31.9]]);
  assert.deepEqual(punto.geometry.coordinates, [-64.1, -31.9]);
  assert.deepEqual(mapa.fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32]);

  const [limites, opciones] = mapa.ultima('fitBounds').slice(1);
  assert.deepEqual(limites, [[-64.3, -32], [-64.1, -31.9]]);
  assert.ok(opciones.padding.top > 0 && opciones.padding.bottom > opciones.padding.top, 'deja lugar a la hoja de abajo');
  assert.ok(opciones.maxZoom > 0);
});

test('mostrarResultado usa el pin que el camionero ya puso si el resultado no trae otro', () => {
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml });
  const mapa = ml.instancias[0];
  control.fijar({ ref: 'RP 5', punto: { lat: -31.5, lon: -64 } });

  mostrarResultado(control, { rutas: ['RN 38'], foto: { lat: -32, lon: -64.5 } });

  assert.deepEqual(mapa.ultima('fitBounds')[1], [[-64.5, -32], [-64, -31.5]]);
});

test('mostrarResultado sin animar con reducir movimiento, y sin foto no revienta', () => {
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml, reducirMovimiento: true });
  const mapa = ml.instancias[0];

  mostrarResultado(control, { rutas: ['RN 38'], pin: { lat: -32, lon: -64.3 }, foto: { lat: -31.9, lon: -64.1 } });
  assert.equal(mapa.ultima('fitBounds')[2].duration, 0);

  assert.doesNotThrow(() => mostrarResultado(control, { rutas: ['RN 38'] }));
});

test('lo que se pide antes de que cargue el estilo espera al load y se aplica entero', () => {
  const ml = maplibreFalso({ cargado: false });
  const control = crearMapa({}, CHICO, { maplibre: ml });
  const mapa = ml.instancias[0];

  control.fijar({ ref: 'RN 38', punto: { lat: -32, lon: -64.3 } });
  assert.equal(mapa.filtros['ruta-elegida'], undefined, 'todavia no se toca el estilo');

  mapa.emitir('load');
  assert.deepEqual(mapa.filtros['ruta-elegida'], filtroDeRefs('RN 38'));
  assert.deepEqual(mapa.fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32]);
});

test('con el resultado en pantalla los toques ya no mueven el pin', () => {
  const ml = maplibreFalso();
  const tocados = [];
  const control = crearMapa({}, CHICO, { maplibre: ml, alTocar: (p) => tocados.push(p) });
  const mapa = ml.instancias[0];
  control.fijar({ ref: 'RN 38', punto: { lat: -32, lon: -64.3 } });

  mostrarResultado(control, { rutas: ['RP 5'], foto: { lat: -31.9, lon: -64.1 } });
  mapa.emitir('click', toqueEn(-64, -32));

  assert.deepEqual(tocados, []);
  assert.deepEqual(mapa.fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32]);
});

test('destruir suelta el mapa y un toque posterior no hace nada', () => {
  const ml = maplibreFalso();
  const tocados = [];
  const control = crearMapa({}, CHICO, { maplibre: ml, alTocar: (p) => tocados.push(p) });
  const mapa = ml.instancias[0];

  control.destruir();
  assert.ok(mapa.ultima('remove'));
  mapa.emitir('click', toqueEn(-64.3, -32));
  assert.deepEqual(tocados, []);
});

test('después de destruir, fijar y el + y el − no tocan el mapa (un pedido que llega tarde no revienta)', () => {
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml });
  const mapa = ml.instancias[0];

  control.destruir();
  control.fijar({ ref: 'RN 38', punto: { lat: -32, lon: -64.3 } });
  control.zoomMas();
  control.zoomMenos();
  mostrarResultado(control, { rutas: ['RN 38'], pin: { lat: -32, lon: -64.3 }, foto: { lat: -31.9, lon: -64.1 } });

  assert.equal(mapa.filtros['ruta-elegida'], undefined);
  assert.equal(mapa.filtros['ruta-correcta'], undefined);
  assert.equal(mapa.ultima('zoomIn'), undefined);
  assert.equal(mapa.ultima('zoomOut'), undefined);
  assert.equal(mapa.ultima('fitBounds'), undefined);
});

test('sin enlaces (la app Android) la atribución de OpenStreetMap va como texto, sin href', () => {
  const ml = maplibreFalso();
  crearMapa({}, CHICO, { maplibre: ml, enlaces: false });
  const { customAttribution } = ml.instancias[0].opciones.attributionControl;
  assert.equal(customAttribution, '© colaboradores de OpenStreetMap');
});

test('la atribución de OpenStreetMap (ODbL) enlaza a su página de derechos', () => {
  const ml = maplibreFalso();
  crearMapa({}, CHICO, { maplibre: ml });
  const { customAttribution } = ml.instancias[0].opciones.attributionControl;
  assert.match(customAttribution, /<a href="https:\/\/www\.openstreetmap\.org\/copyright"[^>]*>© colaboradores de OpenStreetMap<\/a>/);
});

test('en pausa (mientras viaja CONFIRMAR) un toque no mueve el pin ni avisa; al reanudar, sí', () => {
  const ml = maplibreFalso();
  const tocados = [];
  const control = crearMapa({}, CHICO, { maplibre: ml, alTocar: (p) => tocados.push(p.ref) });
  const mapa = ml.instancias[0];
  control.fijar({ ref: 'RN 38', punto: { lat: -32, lon: -64.3 } });

  control.pausar();
  mapa.emitir('click', toqueEn(-64, -31.5));
  assert.deepEqual(tocados, []);
  assert.deepEqual(mapa.fuentes.pin.datos.features[0].geometry.coordinates, [-64.3, -32]);

  control.reanudar();
  mapa.emitir('click', toqueEn(-64, -31.5));
  assert.deepEqual(tocados, ['RP 5']);
});

test('la leyenda de OpenStreetMap se pliega sola a los 4 s de cargar el mapa, y la "i" sigue ahí', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ml = maplibreFalso();
  crearMapa({}, CHICO, { maplibre: ml });
  const { atribucion } = ml.instancias[0];

  assert.equal(ATRIBUCION_MS, 4000);
  assert.ok(atribucion.classList.contains('maplibregl-compact-show'), 'nace abierta');

  t.mock.timers.tick(ATRIBUCION_MS - 1);
  assert.ok(atribucion.classList.contains('maplibregl-compact-show'), 'a los 3,999 s sigue abierta');

  t.mock.timers.tick(1);
  assert.ok(!atribucion.classList.contains('maplibregl-compact-show'), 'a los 4 s se plegó');
  assert.ok(atribucion.classList.contains('maplibregl-compact'), 'sigue compacta: la "i" queda para abrirla (ODbL)');
  assert.ok(atribucion.classList.contains('maplibregl-ctrl-attrib'));
});

test('la leyenda cuenta los 4 s desde que carga el mapa, no desde que se lo crea', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ml = maplibreFalso({ cargado: false });
  crearMapa({}, CHICO, { maplibre: ml });
  const { atribucion } = ml.instancias[0];

  t.mock.timers.tick(ATRIBUCION_MS * 3);
  assert.ok(atribucion.classList.contains('maplibregl-compact-show'), 'sin load no se pliega');

  ml.instancias[0].emitir('load');
  t.mock.timers.tick(ATRIBUCION_MS);
  assert.ok(!atribucion.classList.contains('maplibregl-compact-show'));
});

test('destruir antes de los 4 s no toca la leyenda ni deja el temporizador', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml });
  const { atribucion } = ml.instancias[0];

  control.destruir();
  t.mock.timers.tick(ATRIBUCION_MS * 2);
  assert.ok(atribucion.classList.contains('maplibregl-compact-show'), 'nadie la tocó');
});

test('si el mapa no ofrece su contenedor o la leyenda no está, plegar no revienta', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ml = maplibreFalso();
  ml.Map.prototype.getContainer = function () { return { querySelector: () => null }; };
  crearMapa({}, CHICO, { maplibre: ml });
  t.mock.timers.tick(ATRIBUCION_MS);
});

/* ------------------------------------------------------------------ el encuadre del resultado, medido */

// Un teléfono de 390 x 844 con notch (47 px): el chip FOTO n DE 5 baja con el safe-top y la hoja
// del resultado mide lo que mida su contenido (con parador, más alta).
const PANTALLA = { top: 0, bottom: 844, left: 0, right: 390, width: 390, height: 844 };
const CHIP = { top: 61, bottom: 95, left: 140, right: 250, width: 110, height: 34 };
const HOJA = { top: 470, bottom: 844, left: 0, right: 390, width: 390, height: 374 };

test('margenDelResultado: el borde de abajo del chip y el de arriba de la hoja, con aire, medidos contra el mapa', () => {
  assert.equal(AIRE_DEL_RESULTADO, 24);
  assert.deepEqual(margenDelResultado({ contenedor: PANTALLA, chip: CHIP, hoja: HOJA }), {
    top: 95 + 24, bottom: 844 - 470 + 24, left: MARGEN_DEL_RESULTADO.left, right: MARGEN_DEL_RESULTADO.right
  });
  // El mapa no empieza en el borde de la ventana: se mide contra el contenedor.
  const corrido = margenDelResultado({
    contenedor: { ...PANTALLA, top: 10, bottom: 854 }, chip: { ...CHIP, top: 71, bottom: 105 }, hoja: { ...HOJA, top: 480, bottom: 854 }
  });
  assert.deepEqual([corrido.top, corrido.bottom], [95 + 24, 844 - 470 + 24]);
});

test('margenDelResultado: sin medidas (o vacías, o que no dejan lugar al mapa) quedan los márgenes de siempre', () => {
  assert.deepEqual(MARGEN_DEL_RESULTADO, { top: 90, bottom: 330, left: 50, right: 50 });
  const cero = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
  assert.deepEqual(margenDelResultado({}), MARGEN_DEL_RESULTADO);
  assert.deepEqual(margenDelResultado({ contenedor: PANTALLA }), MARGEN_DEL_RESULTADO);
  assert.deepEqual(margenDelResultado({ contenedor: cero, chip: CHIP, hoja: HOJA }), MARGEN_DEL_RESULTADO);
  // Sólo el chip medido: arriba se mide, abajo queda el de siempre.
  assert.deepEqual(margenDelResultado({ contenedor: PANTALLA, chip: CHIP, hoja: cero }), { ...MARGEN_DEL_RESULTADO, top: 119 });
  // Una hoja que tapa casi todo: no hay encuadre posible, quedan los de siempre.
  assert.deepEqual(margenDelResultado({ contenedor: PANTALLA, chip: CHIP, hoja: { ...HOJA, top: 150 } }), MARGEN_DEL_RESULTADO);
});

test('mostrarResultado encuadra con el margen que le pasan', () => {
  const ml = maplibreFalso();
  const control = crearMapa({}, CHICO, { maplibre: ml });
  const margen = { top: 119, bottom: 398, left: 50, right: 50 };

  mostrarResultado(control, { rutas: ['RN 38'], pin: { lat: -32, lon: -64.3 }, foto: { lat: -31.9, lon: -64.1 }, margen });
  assert.deepEqual(ml.instancias[0].ultima('fitBounds')[2].padding, margen);

  mostrarResultado(control, { rutas: ['RN 38'], pin: { lat: -32, lon: -64.3 }, foto: { lat: -31.9, lon: -64.1 } });
  assert.deepEqual(ml.instancias[0].ultima('fitBounds')[2].padding, MARGEN_DEL_RESULTADO, 'sin margen, el de siempre');
});
