/**
 * ¿DÓNDE ESTOY?: lo puro del teléfono. Pegar el pin a la ruta más cercana EN PANTALLA tiene que
 * dar la misma ruta que el servidor (DondeMapa.Pegar): los dos leen el mismo fixture
 * (tests/fixtures/donde-pegar.json) y el test exige el mismo `ref` en los diez toques.
 *
 * Correr con:  node --test tests/web/donde-reglas.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PEGAR_PX, pegarARuta, nombreDeRuta, rutaCorta, numeroDeRuta, esNacional, kmOm, faltaParaMañana, conMiles
} from '../../src/TruckNavigator.Api/wwwroot/js/juegos/donde/reglas.js';

const FIXTURE = JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../fixtures/donde-pegar.json'), 'utf8'));

const R = 6371008.8;
const RAD = Math.PI / 180;

// El fixture trae [lat, lon]; el GeoJSON del mapa, [lon, lat] y un MultiLineString por ruta.
const RUTAS = FIXTURE.provincia.rutas.map((r) => ({
  type: 'Feature',
  properties: { tipo: 'ruta', ref: r.ref },
  geometry: { type: 'MultiLineString', coordinates: r.tramos.map((t) => t.map(([lat, lon]) => [lon, lat])) }
}));

/** Equirectangular isótropa a `pxPorMetro`, centrada en la latitud del toque (como el dominio). */
const proyeccion = (latDelToque, pxPorMetro) => ([lon, lat]) => [
  lon * R * Math.cos(latDelToque * RAD) * RAD * pxPorMetro,
  -lat * R * RAD * pxPorMetro
];

const aMetros = (a, b, lat) => Math.hypot((a.lon - b.lon) * R * Math.cos(lat * RAD) * RAD, (a.lat - b.lat) * R * RAD);

test('el pin se pega a 40 px', () => {
  assert.equal(PEGAR_PX, 40);
});

test('pegarARuta da la misma ruta y el mismo punto que el dominio en los diez toques del fixture', () => {
  assert.equal(FIXTURE.toques.length, 10);
  for (const t of FIXTURE.toques) {
    // 1 px = 200 m: el más lejano (7,3 km) cae a 37 px y entra en los 40.
    const proyectar = proyeccion(t.lat, 0.005);
    const toque = proyectar([t.lon, t.lat]);
    const pegado = pegarARuta(RUTAS, toque, proyectar);
    assert.ok(pegado, t.nombre);
    assert.equal(pegado.ref, t.ref, t.nombre);
    assert.ok(aMetros(pegado.punto, { lat: t.puntoLat, lon: t.puntoLon }, t.lat) <= 1, `${t.nombre}: punto`);
    const metros = Math.hypot(pegado.px[0] - toque[0], pegado.px[1] - toque[1]) / 0.005;
    assert.ok(Math.abs(metros - t.distanciaMetros) <= 1, `${t.nombre}: distancia ${metros}`);
  }
});

test('el px devuelto es el punto pegado proyectado', () => {
  const t = FIXTURE.toques[1];
  const proyectar = proyeccion(t.lat, 0.2);
  const pegado = pegarARuta(RUTAS, proyectar([t.lon, t.lat]), proyectar);
  const esperado = proyectar([pegado.punto.lon, pegado.punto.lat]);
  assert.ok(Math.hypot(pegado.px[0] - esperado[0], pegado.px[1] - esperado[1]) < 1e-6);
});

test('a 39 px se pega, a 40 todavía, y a 41 px no', () => {
  // Sólo RN9, para que ninguna otra ruta esté más cerca; el primer tramo es horizontal.
  const sola = RUTAS.filter((r) => r.properties.ref === 'RN9');
  const proyectar = (p) => [p[0] * 1000, -p[1] * 1000];
  const [x, y] = proyectar([-64.25, -31.4]);
  assert.ok(pegarARuta(sola, [x, y + 39], proyectar), '39 px');
  assert.ok(pegarARuta(sola, [x, y - 40], proyectar), '40 px');
  assert.equal(pegarARuta(sola, [x, y + 41], proyectar), null);
  assert.equal(pegarARuta(sola, [x, y - 41], proyectar), null);
});

test('sin rutas, o sin tramos, no hay a qué pegarse', () => {
  const identidad = (p) => p;
  assert.equal(pegarARuta([], [0, 0], identidad), null);
  assert.equal(pegarARuta(null, [0, 0], identidad), null);
  assert.equal(pegarARuta([{ properties: { ref: 'RN 1' }, geometry: { type: 'MultiLineString', coordinates: [] } }], [0, 0], identidad), null);
});

test('una ruta de una sola línea (LineString) también se pega', () => {
  const linea = [{ properties: { ref: 'RN 7' }, geometry: { type: 'LineString', coordinates: [[0, 0], [10, 0]] } }];
  const pegado = pegarARuta(linea, [5, 3], (p) => p);
  assert.equal(pegado.ref, 'RN 7');
  assert.deepEqual(pegado.punto, { lat: 0, lon: 5 });
  assert.deepEqual(pegado.px, [5, 0]);
});

test('en un empate exacto gana la primera ruta', () => {
  const dos = [
    { properties: { ref: 'RN 1' }, geometry: { type: 'LineString', coordinates: [[0, 0], [10, 0]] } },
    { properties: { ref: 'RN 2' }, geometry: { type: 'LineString', coordinates: [[0, 4], [10, 4]] } }
  ];
  assert.equal(pegarARuta(dos, [5, 2], (p) => p).ref, 'RN 1');
});

test('un tramo de un solo punto cuenta como punto', () => {
  const punto = [{ properties: { ref: 'RN 3' }, geometry: { type: 'MultiLineString', coordinates: [[[2, 2]]] } }];
  const pegado = pegarARuta(punto, [2, 5], (p) => p);
  assert.equal(pegado.ref, 'RN 3');
  assert.deepEqual(pegado.punto, { lat: 2, lon: 2 });
});

test('los nombres de las rutas', () => {
  assert.equal(nombreDeRuta('RN 38'), 'Ruta Nacional 38');
  assert.equal(nombreDeRuta('RP 5'), 'Ruta Provincial 5');
  assert.equal(nombreDeRuta('RP E53'), 'Ruta Provincial E53');
  assert.equal(rutaCorta('RN 38'), 'Ruta 38');
  assert.equal(rutaCorta('RP E53'), 'Ruta Provincial E53');
  assert.equal(numeroDeRuta('RN 38'), '38');
  assert.equal(numeroDeRuta('RP E53'), 'E53');
  assert.equal(esNacional('RN 38'), true);
  assert.equal(esNacional('RP 38'), false);
  assert.equal(nombreDeRuta(null), '');
});

test('la distancia en metros o en kilómetros con coma', () => {
  assert.equal(kmOm(420), '420 m');
  assert.equal(kmOm(3100), '3,1 km');
  assert.equal(kmOm(3149), '3,1 km');
  assert.equal(kmOm(999.4), '999 m');
  assert.equal(kmOm(0), '0 m');
  assert.equal(kmOm(1000), '1,0 km');
  assert.equal(kmOm(125_340), '125,3 km');
});

test('los miles de la EXP van con punto', () => {
  assert.equal(conMiles(0), '0');
  assert.equal(conMiles(999), '999');
  assert.equal(conMiles(4212), '4.212');
  assert.equal(conMiles(15391), '15.391');
  assert.equal(conMiles(1234567), '1.234.567');
});

test('algo que no es un número no se vuelve NaN', () => {
  for (const malo of [undefined, null, NaN, Infinity, 'x', {}]) {
    assert.equal(kmOm(malo), '');
    assert.equal(conMiles(malo), '');
  }
});

test('cuánto falta para las fotos de mañana', () => {
  const ahora = Date.parse('2026-10-16T20:48:00Z');
  const H = 3_600_000, M = 60_000;
  assert.equal(faltaParaMañana(new Date(ahora + 7 * H + 12 * M).toISOString(), new Date(ahora).toISOString()), '7 h 12 min');
  assert.equal(faltaParaMañana(ahora + 7 * H + 12 * M, ahora), '7 h 12 min');
  assert.equal(faltaParaMañana(ahora + 7 * H + 5 * M, ahora), '7 h 05 min');
  assert.equal(faltaParaMañana(ahora + 42 * M, ahora), '42 min');
  assert.equal(faltaParaMañana(ahora + 30_000, ahora), 'menos de un minuto');
  assert.equal(faltaParaMañana(ahora - 1, ahora), 'ya');
});

// ---- los pedidos ----

globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: true });
globalThis.document = { activeElement: null, dispatchEvent() {} };
const { api } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');

test('los pedidos de ¿Dónde estoy? van a su ruta', async () => {
  const pedidos = [];
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, opciones) => {
    pedidos.push({ url, metodo: opciones.method, cuerpo: opciones.body ? JSON.parse(opciones.body) : undefined });
    return { status: 200, ok: true, text: async () => '{"ok":true}' };
  };
  try {
    await api.dondeEstado();
    await api.dondeFoto(2);
    await api.dondeContestar(2, '2026-10-17', -31.4, -64.25);
    await api.dondeResultado(2, '2026-10-17');
    await api.dondeRanking('hoy');
    await api.dondeRanking('semana');
    await api.dondeRanking('cualquiera');
  } finally {
    globalThis.fetch = fetchOriginal;
  }
  assert.deepEqual(pedidos, [
    { url: '/api/juegos/donde', metodo: 'GET', cuerpo: undefined },
    { url: '/api/juegos/donde/fotos/2', metodo: 'GET', cuerpo: undefined },
    { url: '/api/juegos/donde/fotos/2/respuesta', metodo: 'POST', cuerpo: { dia: '2026-10-17', lat: -31.4, lon: -64.25 } },
    { url: '/api/juegos/donde/fotos/2/resultado?dia=2026-10-17', metodo: 'GET', cuerpo: undefined },
    { url: '/api/juegos/donde/ranking?periodo=hoy', metodo: 'GET', cuerpo: undefined },
    { url: '/api/juegos/donde/ranking?periodo=semana', metodo: 'GET', cuerpo: undefined },
    { url: '/api/juegos/donde/ranking?periodo=hoy', metodo: 'GET', cuerpo: undefined }
  ]);
});
