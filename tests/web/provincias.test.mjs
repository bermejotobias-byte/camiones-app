/**
 * Qué provincia se pide y cuándo (spec del 04/11/2026, §6): lo que se mira a zoom 7 o más y lo que toca la ruta,
 * cada una una vez, con freno si falla; y cómo se suma a las capas de siempre sin perderse en un cambio de estilo.
 * Los datos salen del índice y de los archivos reales, no de la cabeza.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import { readFileSync } from 'node:fs';

import {
  provinciasEnVista, provinciasDeLaRuta, unirCapas, crearCargador, ZOOM_MINIMO
} from '../../src/TruckNavigator.Api/wwwroot/js/mapa/provincias.js';
import { frenoDeRed } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/reportes.js';
import { sumarProvincia, installTruckLayers, truckDataset } from '../../src/TruckNavigator.Api/wwwroot/js/layers.js';
import { hojaCapas, capasActivas } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/capas.js';

const DATOS = new URL('../../src/TruckNavigator.Api/wwwroot/data/', import.meta.url);
const leer = (archivo) => JSON.parse(readFileSync(new URL(archivo, DATOS), 'utf8'));
const indice = leer('provincias/indice.json');

// Lo que devuelve map.getBounds() de MapLibre: la misma forma que lee bboxVisible.
const caja = (oeste, sur, este, norte) => ({
  getWest: () => oeste, getSouth: () => sur, getEast: () => este, getNorth: () => norte,
});

const POSADAS = caja(-55.95, -27.42, -55.85, -27.32);
const MAR = caja(-40, -50, -39, -49);

test('la vista pide las provincias cuyo recuadro toca, desde zoom 7', () => {
  assert.ok(provinciasEnVista(indice, POSADAS, ZOOM_MINIMO).includes('AR-N'));
  assert.ok(!provinciasEnVista(indice, POSADAS, ZOOM_MINIMO).includes('AR-B'));
  assert.deepEqual(provinciasEnVista(indice, POSADAS, ZOOM_MINIMO - 0.1), []);
  assert.deepEqual(provinciasEnVista(indice, MAR, 10), []);
  assert.deepEqual(provinciasEnVista(indice, null, 10), []);
});

test('la ruta pide las provincias que toca, con cualquier zoom', () => {
  const codigos = provinciasDeLaRuta(indice, [[-55.9, -27.37], [-58.8, -27.47], [-58.5, -34.55]]);

  assert.ok(codigos.includes('AR-N'));
  assert.ok(codigos.includes('AR-W'));
  assert.ok(codigos.includes('AR-B'));
  assert.deepEqual(provinciasDeLaRuta(indice, []), []);
  assert.deepEqual(provinciasDeLaRuta(indice, null), []);
});

test('unir suma los tramos sin tocar lo que había', () => {
  const base = { type: 'FeatureCollection', name: 'red', features: [{ id: 1 }] };
  const union = unirCapas(base, [{ features: [{ id: 2 }] }, { features: [{ id: 3 }] }]);

  assert.deepEqual(union.features.map((f) => f.id), [1, 2, 3]);
  assert.equal(union.name, 'red');
  assert.equal(base.features.length, 1);
  assert.deepEqual(unirCapas(null, [{ features: [{ id: 2 }] }]).features, [{ id: 2 }]);
  assert.equal(unirCapas(null, []).type, 'FeatureCollection');
});

/** Un servidor con los archivos reales del índice y sus provincias en vacío, que anota lo que le piden. */
function servidor({ falla = () => false } = {}) {
  const pedidos = [];
  const pedir = async (archivo) => {
    pedidos.push(archivo);
    if (falla(archivo)) throw new Error('sin red');
    return archivo === 'indice.json' ? indice : { type: 'FeatureCollection', features: [] };
  };
  return { pedidos, pedir };
}

const deProvincia = (pedidos) => pedidos.filter((p) => p !== 'indice.json');

test('bajo zoom 7 no se pide nada, ni siquiera el índice', async () => {
  const { pedidos, pedir } = servidor();
  const cargador = crearCargador({ pedir, alLlegar() {}, freno: frenoDeRed() });

  await cargador.mirar(POSADAS, 6.9);

  assert.deepEqual(pedidos, []);
});

test('la ruta se pide con cualquier zoom', async () => {
  const { pedidos, pedir } = servidor();
  const llegaron = [];
  const cargador = crearCargador({ pedir, alLlegar: (d) => llegaron.push(d.codigo), freno: frenoDeRed() });

  await cargador.ruta([[-55.9, -27.37]]);

  assert.ok(deProvincia(pedidos).includes('AR-N-red.geojson'));
  assert.ok(deProvincia(pedidos).includes('AR-N-alturas.geojson'));
  assert.ok(llegaron.includes('AR-N'));
});

test('cada provincia se pide una vez, aunque la pidan dos seguidas', async () => {
  const { pedidos, pedir } = servidor();
  const llegaron = [];
  const cargador = crearCargador({ pedir, alLlegar: (d) => llegaron.push(d.codigo), freno: frenoDeRed() });

  await Promise.all([cargador.mirar(POSADAS, 8), cargador.mirar(POSADAS, 8), cargador.ruta([[-55.9, -27.37]])]);
  await cargador.mirar(POSADAS, 9);

  assert.equal(pedidos.filter((p) => p === 'indice.json').length, 1);
  assert.equal(pedidos.filter((p) => p === 'AR-N-red.geojson').length, 1);
  assert.equal(llegaron.filter((c) => c === 'AR-N').length, 1);
});

test('lo que llega trae las dos capas juntas', async () => {
  const { pedir } = servidor();
  const llegaron = [];
  const cargador = crearCargador({ pedir, alLlegar: (d) => llegaron.push(d), freno: frenoDeRed() });

  await cargador.mirar(POSADAS, 8);

  const misiones = llegaron.find((d) => d.codigo === 'AR-N');
  assert.equal(misiones.red.type, 'FeatureCollection');
  assert.equal(misiones.alturas.type, 'FeatureCollection');
});

test('un fallo frena, y después de la espera se reintenta', async () => {
  let reloj = 1_000_000;
  let caido = true;
  const { pedidos, pedir } = servidor({ falla: (a) => caido && a !== 'indice.json' });
  const llegaron = [];
  const cargador = crearCargador({ pedir, alLlegar: (d) => llegaron.push(d.codigo), freno: frenoDeRed(), ahora: () => reloj });

  await cargador.mirar(POSADAS, 8);
  const hechos = pedidos.length;
  assert.deepEqual(llegaron, []);

  // Mover el mapa adentro de la espera no sale a la red.
  await cargador.mirar(POSADAS, 8);
  assert.equal(pedidos.length, hechos);

  caido = false;
  reloj += 2_001;
  await cargador.mirar(POSADAS, 8);
  assert.ok(llegaron.includes('AR-N'));
});

test('un 404 también frena: en el viaje el mapa se mueve cada segundo', async () => {
  let reloj = 1_000_000;
  const { pedidos, pedir } = servidor({ falla: (a) => a !== 'indice.json' });
  const pedirConEstado = (a) => pedir(a).catch(() => { throw Object.assign(new Error('404'), { status: 404 }); });
  const cargador = crearCargador({ pedir: pedirConEstado, alLlegar() {}, freno: frenoDeRed(), ahora: () => reloj });

  await cargador.mirar(POSADAS, 8);
  const hechos = pedidos.length;
  reloj += 1_000;
  await cargador.mirar(POSADAS, 8);

  assert.equal(pedidos.length, hechos);
});

test('lo que falló se reintenta aunque ya no se esté mirando ahí', async () => {
  let reloj = 1_000_000;
  let caido = true;
  const { pedir } = servidor({ falla: () => caido });
  const llegaron = [];
  const cargador = crearCargador({ pedir, alLlegar: (d) => llegaron.push(d.codigo), freno: frenoDeRed(), ahora: () => reloj });

  // Falla el índice: la ruta no puede perderse aunque el mapa quede lejos y de lejos.
  await cargador.ruta([[-55.9, -27.37]]);

  caido = false;
  reloj += 2_001;
  await cargador.mirar(MAR, 5);

  assert.ok(llegaron.includes('AR-N'));
});

test('una provincia que no se pudo dibujar no rompe al cargador', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { pedir } = servidor();
  const cargador = crearCargador({ pedir, alLlegar() { throw new Error('sin mapa'); }, freno: frenoDeRed() });

  await cargador.mirar(POSADAS, 8);
});

/* ------------------------------------------------- sumar a las capas de siempre */

function mapaFalso({ fuentes = [] } = {}) {
  const datos = new Map(fuentes.map((f) => [f, null]));
  const filtros = {};
  return {
    datos,
    filtros,
    isStyleLoaded: () => true,
    getSource: (id) => (datos.has(id) ? { setData: (d) => datos.set(id, d) } : undefined),
    addSource: (id, { data }) => datos.set(id, data),
    getLayer: (id) => id === 'calles-nombre',
    setFilter: (id, f) => { filtros[id] = f; },
    addLayer() {}, addImage() {}, hasImage: () => true, setLayoutProperty() {}, setPaintProperty() {}, on() {}, once() {}
  };
}

const coleccion = (...features) => ({ type: 'FeatureCollection', features });
const tramo = (name) => ({ type: 'Feature', properties: { name, ref: 'RN 14', osm: 'way/1' }, geometry: { type: 'LineString', coordinates: [[-55, -27], [-55.1, -27.1]] } });
const galibo = () => ({ type: 'Feature', properties: { metres: 4.1, name: null, osm: 'way/2' }, geometry: { type: 'Point', coordinates: [-55, -27] } });

test('sumar una provincia carga las dos fuentes', () => {
  const map = mapaFalso({ fuentes: ['red', 'alturas'] });

  sumarProvincia(map, { red: coleccion(tramo('Ruta Sumada Uno')), alturas: coleccion(galibo()) });

  assert.ok(map.datos.get('red').features.some((f) => f.properties.name === 'Ruta Sumada Uno'));
  assert.ok(map.datos.get('alturas').features.some((f) => f.properties.osm === 'way/2'));
  assert.ok(truckDataset('red').features.some((f) => f.properties.name === 'Ruta Sumada Uno'));
});

/**
 * El filtro va por nombre y vale para todo el mapa. Una arteria que se llama Avenida Rivadavia en un pueblo dejaba
 * sin rótulo a la Avenida Rivadavia de CABA, que no es de la Red: 541 nombres más, y muchos son de todas las ciudades.
 */
test('un nombre de afuera no le saca el rótulo a la calle que se llama igual en otro lado', () => {
  const map = mapaFalso({ fuentes: ['red', 'alturas'] });

  sumarProvincia(map, { red: coleccion(tramo('Avenida Rivadavia')), alturas: coleccion() });

  assert.doesNotMatch(JSON.stringify(map.filtros['calles-nombre'] ?? ''), /Avenida Rivadavia/);
});

test('un mapa sin la fuente, o sin mapa, no tira y la provincia no se pierde', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});

  sumarProvincia(mapaFalso(), { red: coleccion(tramo('Ruta Sin Fuente')), alturas: coleccion() });
  sumarProvincia(null, { red: coleccion(tramo('Ruta Sin Mapa')), alturas: coleccion() });

  // El cambio de estilo: un mapa nuevo sin fuentes reinstala desde el archivo de CABA.
  const base = leer('red-transito-pesado.geojson');
  t.mock.method(globalThis, 'fetch', async (url) => {
    const nombre = String(url);
    if (nombre.endsWith('red-transito-pesado.geojson')) return new Response(JSON.stringify(base));
    return new Response(JSON.stringify(coleccion()));
  });
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#000000' });
  globalThis.document ??= { documentElement: {}, createElement: () => ({ getContext: () => null }) };
  t.after(() => { delete globalThis.getComputedStyle; });

  // El destello de la Red late con un intervalo: sin esto el proceso del test no termina nunca.
  const intervalo = globalThis.setInterval;
  globalThis.setInterval = (...a) => intervalo(...a).unref();
  t.after(() => { globalThis.setInterval = intervalo; });

  const nuevo = mapaFalso();
  await installTruckLayers(nuevo);

  const nombres = nuevo.datos.get('red').features.map((f) => f.properties.name);
  assert.ok(nombres.includes('Ruta Sin Fuente'));
  assert.ok(nombres.includes('Ruta Sin Mapa'));
  assert.ok(nombres.includes('Ruta Sumada Uno'));
  assert.ok(nombres.includes(base.features[0].properties.name));
  assert.ok(nuevo.datos.get('alturas').features.some((f) => f.properties.osm === 'way/2'));
  assert.doesNotMatch(JSON.stringify(nuevo.filtros['calles-nombre']), /Ruta Sin Mapa/);
  assert.ok(JSON.stringify(nuevo.filtros['calles-nombre']).includes(JSON.stringify(base.features.find((f) => f.properties.name).properties.name)));
});

/* ------------------------------------------------- lo que no corre en node: se lee el código */

const WWW = new URL('../../src/TruckNavigator.Api/wwwroot/js/', import.meta.url);
const codigo = (archivo) => readFileSync(new URL(archivo, WWW), 'utf8');

test('las provincias se piden al terminar de mover, nunca en idle', () => {
  const navigate = codigo('views/navigate.js');

  assert.match(navigate, /gl\.alTerminarDeMover\(/);
  assert.match(navigate, /onRouteDrawn:/);

  for (const m of navigate.matchAll(/gl\.onIdle\(/g)) {
    assert.doesNotMatch(navigate.slice(m.index, m.index + 300), /zonasDelMapa|cargadorDeProvincias/);
  }
});

test('adentro del WebView se piden al backend, no con un fetch relativo', () => {
  assert.match(codigo('views/navigate.js'), /currentApiBase\(\)\s*\}?\/?.*data\/provincias/);
});

test('el mapa avisa la ruta dibujada', () => {
  const mapa = codigo('map.js');
  const dibujar = mapa.slice(mapa.indexOf('export function drawRoute'));

  assert.match(mapa, /onRouteDrawn = handlers\.onRouteDrawn/);
  assert.match(dibujar.slice(0, dibujar.indexOf('\n}\n')), /onRouteDrawn\?\.\(/);
  assert.match(mapa, /export function alTerminarDeMover\(/);
  assert.match(mapa, /export function viewportZoom\(/);
});

/* ------------------------------------------------- lo que la app dice */

test('la hoja de capas dice lo que sólo hay en CABA', () => {
  const html = hojaCapas({ capas: capasActivas({}), categorias: [] });

  assert.match(html, /Radares, pasos a nivel y zonas: sólo en CABA\./);
});

test('Fuentes tiene la sección de fuera de CABA, y la Red de ahí no es una norma', () => {
  const fuentes = codigo('views/fuentes.js');

  assert.match(fuentes, /Fuera de CABA/);
  assert.match(fuentes, /no es una norma/i);
  assert.match(fuentes, /Sin dato no es/);
  assert.doesNotMatch(fuentes, /Google Maps[^.]*Fuera de CABA/);
});
