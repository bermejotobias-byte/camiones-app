/**
 * ¿DÓNDE ESTOY?: el mapa de las 23 provincias, tal como lo deja
 * data/donde/mapa.mjs en wwwroot/data/donde/. El teléfono lo dibuja y el
 * servidor pega el pin con la misma geometría, así que la forma es contrato:
 * un límite, cada ruta un MultiLineString por `ref` normalizado, ciudades,
 * agua, y provincias.json con el rectángulo y su diagonal (la D de la curva).
 *
 * Correr con:  node --test tests/web/donde-mapa-datos.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizarRef } from '../../data/donde/mapa.mjs';

const CARPETA = join(dirname(fileURLToPath(import.meta.url)), '../../src/TruckNavigator.Api/wwwroot/data/donde');

// Las 23 provincias por su código ISO 3166-2. CABA (AR-C) no: no tiene rutas que adivinar.
const CODIGOS = [
  'AR-A', 'AR-B', 'AR-D', 'AR-E', 'AR-F', 'AR-G', 'AR-H', 'AR-J', 'AR-K', 'AR-L', 'AR-M', 'AR-N',
  'AR-P', 'AR-Q', 'AR-R', 'AR-S', 'AR-T', 'AR-U', 'AR-V', 'AR-W', 'AR-X', 'AR-Y', 'AR-Z'
];
const PESO_MAXIMO = 1_500_000;
// Las provinciales con letra ("RP E53", "RP 9C") son rutas reales: entran. Las variantes y
// los accesos se descartan sólo en las nacionales.
const REF = /^R[NP] [A-Z]?\d+[A-Z]?$/;

function diagonal([oeste, sur, este, norte]) {
  const rad = Math.PI / 180;
  const dLat = (norte - sur) * rad, dLon = (este - oeste) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(sur * rad) * Math.cos(norte * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

function rectangulo(poligonos) {
  let oeste = Infinity, sur = Infinity, este = -Infinity, norte = -Infinity;
  for (const poligono of poligonos)
    for (const [lon, lat] of poligono[0]) {
      oeste = Math.min(oeste, lon); este = Math.max(este, lon);
      sur = Math.min(sur, lat); norte = Math.max(norte, lat);
    }
  return [oeste, sur, este, norte];
}

// Área en grados², alcanza para comparar anillos de la misma provincia.
const area = (anillo) => Math.abs(anillo.reduce((s, [x, y], i) => {
  const [x2, y2] = anillo[(i + 1) % anillo.length];
  return s + x * y2 - x2 * y;
}, 0)) / 2;

const poligonosDe = (geometria) => geometria.type === 'Polygon' ? [geometria.coordinates] : geometria.coordinates;

function leer(codigo) {
  return JSON.parse(readFileSync(join(CARPETA, `${codigo}.geojson`), 'utf8'));
}

test('normalizarRef: la forma de OSM pasa a "RN 9" / "RP E53"; variantes y accesos nacionales, afuera', () => {
  const casos = [
    ['RN9', 'RN 9'], ['Ruta Nacional N° 9', 'RN 9'],
    ['RP E53', 'RP E53'], ['RPE53', 'RP E53'], ['RP 9C', 'RP 9C'], ['RP 73a', 'RP 73A']
  ];
  for (const [crudo, ref] of casos) assert.deepEqual(normalizarRef(crudo), { ref, refs: [] }, crudo);
  assert.equal(normalizarRef('RN 1V09'), null);
  // Camino del partido 133 (o 098), no una ruta 133: el número es el código del partido.
  assert.equal(normalizarRef('RP133-01'), null);
  assert.equal(normalizarRef('098-CR-11'), null);
  assert.equal(normalizarRef('RNA019'), null);
  assert.deepEqual(normalizarRef('RN 8;RN 35'), { ref: 'RN 8', refs: ['RN 35'] });
});

test('hay un archivo por cada una de las 23 provincias, y ninguno de CABA', () => {
  assert.equal(CODIGOS.length, 23);
  for (const codigo of CODIGOS)
    assert.ok(existsSync(join(CARPETA, `${codigo}.geojson`)), `falta ${codigo}.geojson`);
  assert.ok(!existsSync(join(CARPETA, 'AR-C.geojson')));
});

for (const codigo of CODIGOS) {
  test(`${codigo}: un límite, rutas nacionales, todo ref normalizado y menos de 1,5 MB`, () => {
    const archivo = join(CARPETA, `${codigo}.geojson`);
    assert.ok(statSync(archivo).size < PESO_MAXIMO, `${codigo} pesa ${statSync(archivo).size} bytes`);

    const mapa = leer(codigo);
    assert.equal(mapa.type, 'FeatureCollection');
    const tipos = new Set(['limite', 'ruta', 'ciudad', 'agua']);
    for (const f of mapa.features) assert.ok(tipos.has(f.properties.tipo), `tipo ${f.properties.tipo}`);

    const limites = mapa.features.filter((f) => f.properties.tipo === 'limite');
    assert.equal(limites.length, 1);
    assert.ok(['Polygon', 'MultiPolygon'].includes(limites[0].geometry.type));

    const rutas = mapa.features.filter((f) => f.properties.tipo === 'ruta');
    assert.ok(rutas.some((r) => r.properties.nacional), `${codigo} sin ruta nacional`);
    const vistas = new Set();
    for (const { geometry, properties } of rutas) {
      assert.equal(geometry.type, 'MultiLineString');
      assert.match(properties.ref, REF);
      assert.equal(properties.nacional, properties.ref.startsWith('RN '));
      assert.ok(!vistas.has(properties.ref), `${properties.ref} repetida: una ruta es UN MultiLineString`);
      vistas.add(properties.ref);
      for (const otra of properties.refs ?? []) assert.match(otra, REF);
      for (const tramo of geometry.coordinates) assert.ok(tramo.length >= 2);
    }

    for (const f of mapa.features.filter((f) => f.properties.tipo === 'ciudad')) {
      assert.equal(f.geometry.type, 'Point');
      assert.equal(typeof f.properties.nombre, 'string');
      assert.equal(typeof f.properties.ciudad, 'boolean');
    }
    for (const f of mapa.features.filter((f) => f.properties.tipo === 'agua')) {
      assert.equal(f.geometry.type, 'Polygon');
      assert.equal(typeof f.properties.nombre, 'string');
    }
  });
}

test('provincias.json: las 23, con el rectángulo del límite y su diagonal', () => {
  const provincias = JSON.parse(readFileSync(join(CARPETA, 'provincias.json'), 'utf8'));
  assert.deepEqual(provincias.map((p) => p.codigo).sort(), [...CODIGOS].sort());

  for (const { codigo, nombre, bbox, diagonal: d } of provincias) {
    assert.equal(typeof nombre, 'string');
    assert.ok(d > 0, `${codigo} sin diagonal`);
    const [oeste, sur, este, norte] = bbox;
    assert.ok(oeste < este && sur < norte, `${codigo} con el rectángulo dado vuelta`);

    const limite = leer(codigo).features.find((f) => f.properties.tipo === 'limite');
    const poligonos = poligonosDe(limite.geometry);
    assert.deepEqual(bbox, rectangulo(poligonos), `${codigo}: el bbox no es el del límite`);

    if (codigo === 'AR-V') {
      // Tierra del Fuego dibuja también las Malvinas, pero la D sale de la Isla Grande.
      const isla = poligonos.reduce((a, b) => (area(b[0]) > area(a[0]) ? b : a));
      assert.ok(Math.abs(d - diagonal(rectangulo([isla]))) < 1, `AR-V: ${d} no es la diagonal de la Isla Grande`);
      assert.ok(d < diagonal(bbox));
      assert.ok(bbox[2] > -60, 'AR-V sin las Malvinas');
      assert.ok(bbox[1] > -56, 'AR-V con la Antártida');
    } else {
      assert.ok(Math.abs(d - diagonal(bbox)) < 1, `${codigo}: ${d} no es la diagonal del bbox`);
    }
  }
});
