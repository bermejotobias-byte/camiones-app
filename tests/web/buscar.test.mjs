/**
 * La hoja de búsqueda (waze-05 y el prototipo): qué secciones se muestran
 * según lo que se escribió y lo que hay guardado, y cómo se nombra cada
 * objetivo (destino, origen, Casa, Depósito).
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

import { readFileSync } from 'node:fs';

import { seccionesDeBusqueda, tituloDeBusqueda, CATEGORIAS, cercaDeLaBusqueda, hojaBuscar, cuerpoDeBusqueda } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/buscar.js';
import { hojaReposo } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/reposo.js';

const base = { texto: '', casa: null, deposito: null, recientes: [], sugerencias: null };

// Lo que devuelve map.getBounds() de MapLibre: la misma forma que lee bboxVisible.
const caja = (oeste, sur, este, norte) => ({
  getWest: () => oeste, getSouth: () => sur, getEast: () => este, getNorth: () => norte,
});

test('cerca de la búsqueda: el GPS le gana al mapa', () => {
  assert.deepEqual(
    cercaDeLaBusqueda({ fix: { lat: -27.3, lng: -55.9, speed: 3 }, bounds: caja(-59, -35, -58, -34) }),
    { lat: -27.3, lng: -55.9 });
});

test('cerca de la búsqueda: sin GPS, el centro del mapa', () => {
  assert.deepEqual(
    cercaDeLaBusqueda({ fix: null, bounds: caja(-59, -35, -58, -34) }),
    { lat: -34.5, lng: -58.5 });
});

test('cerca de la búsqueda: sin GPS y sin mapa no se inventa nada', () => {
  assert.equal(cercaDeLaBusqueda({ fix: null, bounds: null }), null);
  assert.equal(cercaDeLaBusqueda({}), null);
});

test('cerca de la búsqueda: un fix sin coordenadas no vale', () => {
  assert.deepEqual(
    cercaDeLaBusqueda({ fix: { lat: Number.NaN, lng: -55.9 }, bounds: caja(-59, -35, -58, -34) }),
    { lat: -34.5, lng: -58.5 });
});

test('la API lleva la posición sólo si la hay', async (t) => {
  globalThis.window = { HybridWebView: { SendRawMessage() {} } };
  globalThis.location = { hostname: '0.0.0.0' };
  const { api } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');

  const pedidos = [];
  const antes = globalThis.fetch;
  globalThis.fetch = async (url) => { pedidos.push(String(url)); return new Response('[]', { status: 200 }); };
  t.after(() => { globalThis.fetch = antes; });

  await api.searchPlaces('Goya', { lat: -27.3, lng: -55.9 });
  await api.searchPlaces('Goya', null);

  assert.match(pedidos[0], /[?&]lat=-27\.3&lng=-55\.9/);
  assert.doesNotMatch(pedidos[1], /lat|lng/);
});

test('las dos búsquedas de navigate.js piden cerca de la posición', () => {
  // navigate.js no corre en node (monta MapLibre): se lee su código.
  const codigo = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/navigate.js', import.meta.url), 'utf8');

  assert.equal((codigo.match(/api\.searchPlaces\(/g) ?? []).length, 2);
  assert.equal((codigo.match(/api\.searchPlaces\(\w+, cercaDeLaPantalla\(\)\)/g) ?? []).length, 2);
});

test('sin escribir nada: categorías, Casa y Depósito, recientes si hay, y más opciones', () => {
  const secciones = seccionesDeBusqueda({ ...base, recientes: [{ label: 'Puerto' }] });

  assert.deepEqual(secciones, ['lugares', 'categorias', 'recientes', 'mas']);
});

test('sin recientes, esa sección no aparece', () => {
  assert.deepEqual(seccionesDeBusqueda(base), ['lugares', 'categorias', 'mas']);
});

test('con tres letras o más solo se ven las sugerencias', () => {
  assert.deepEqual(seccionesDeBusqueda({ ...base, texto: 'Sáe', sugerencias: [] }), ['sugerencias']);
  assert.deepEqual(seccionesDeBusqueda({ ...base, texto: 'Sá' }), ['lugares', 'categorias', 'mas']);
});

test('buscando la Casa o el Depósito no se ofrecen atajos ni categorías: solo dónde queda', () => {
  assert.deepEqual(seccionesDeBusqueda({ ...base, objetivo: 'Home', recientes: [{ label: 'Puerto' }] }), ['recientes', 'mas']);
  assert.deepEqual(seccionesDeBusqueda({ ...base, objetivo: 'origin' }), ['mas']);
});

test('el título de la píldora dice qué se está buscando', () => {
  assert.equal(tituloDeBusqueda('destination'), '¿Adónde vas?');
  assert.equal(tituloDeBusqueda('origin'), '¿Desde dónde salís?');
  assert.equal(tituloDeBusqueda('Home'), '¿Dónde queda tu casa?');
  assert.equal(tituloDeBusqueda('Depot'), '¿Dónde queda el depósito?');
});

test('las seis categorías llevan la categoría del servidor y su calcomanía', () => {
  assert.equal(CATEGORIAS.length, 6);

  for (const c of CATEGORIAS) {
    assert.ok(c.id && c.categoria && c.calcomania && c.nombre, JSON.stringify(c));
  }

  assert.equal(CATEGORIAS.find((c) => c.id === 'gomeria').categoria, 'TyreShop');
  assert.equal(CATEGORIAS.find((c) => c.id === 'playa').categoria, 'TruckParking');
});

/* ---------------------------------------------------------------------------
   El GPS sobrio (08/11/2026): Buscar es una hoja de vidrio con la identidad de
   Reparto —título, bajada y cruz—, y Reposo suma el camión y el último reciente.
--------------------------------------------------------------------------- */

test('buscar es una hoja con su título, su bajada y la cruz para cerrar', () => {
  const html = hojaBuscar({ ...base, objetivo: 'destination' });

  assert.match(html, /class="gps-titulo"[^>]*>¿Adónde vas\?</);
  assert.ok(html.includes('class="gps-bajada"'));
  assert.match(html, /data-accion="volver"[^>]*aria-label="Cerrar"/);
  assert.ok(html.includes('id="gps-buscar-texto"'));

  // Buscando la Casa el título dice qué se busca.
  assert.match(hojaBuscar({ ...base, objetivo: 'Home' }), /class="gps-titulo"[^>]*>¿Dónde queda tu casa\?</);
});

test('las categorías van en una grilla de tres, después de Casa y Depósito', () => {
  const html = cuerpoDeBusqueda({ ...base, objetivo: 'destination', categorias: ['taller'] });

  assert.ok(html.includes('class="gps-cats"'));
  assert.ok(html.includes('Lugares para tu camión'));
  assert.equal(html.match(/class="gps-chip-cat[^"]*"/g)?.length, CATEGORIAS.length);
  assert.ok(html.indexOf('data-kind="Home"') < html.indexOf('class="gps-cats"'));
});

test('reposo: el camión arriba, la búsqueda, los atajos y el último reciente', () => {
  const html = hojaReposo({
    camion: { name: 'Camión <b>liviano</b>' },
    reciente: { label: 'Rodolfo Walsh, Puerto Madero, CABA' }
  });

  assert.match(html, /data-accion="camion"[\s\S]*Camión &lt;b&gt;liviano&lt;\/b&gt;/);
  assert.ok(html.includes('¿Adónde vas?'));
  assert.match(html, /data-accion="reciente" data-indice="0"[\s\S]*<b>Rodolfo Walsh<\/b>[\s\S]*Puerto Madero, CABA/);
  assert.ok(html.includes('class="gps-sep"'));
});

test('reposo sin camión ni recientes no deja huecos', () => {
  const html = hojaReposo({});

  assert.ok(!html.includes('data-accion="camion"'));
  assert.ok(!html.includes('data-accion="reciente"'));
  assert.ok(!html.includes('class="gps-sep"'));
});

test('las hojas de antes de salir son de vidrio (el nodo lo pone navigate.js)', () => {
  const nav = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/navigate.js', import.meta.url), 'utf8');

  for (const clase of ['gps-hoja-reposo gps-vidrio', 'gps-hoja-buscar gps-vidrio', 'gps-hoja-reparto gps-vidrio']) {
    assert.ok(nav.includes(`sheetAs('${clase}')`), `falta sheetAs('${clase}')`);
  }
});
