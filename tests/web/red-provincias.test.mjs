/**
 * La Red y los gálibos fuera de CABA (spec del 04/11/2026, §6): qué tramo es una arteria, qué altura sirve, y
 * que los archivos generados tengan la forma de los de CABA, entren en el presupuesto y no viajen en el APK.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

import { esArteria, alturaUtil, PROVINCIAS, RECTANGULO } from '../../data/fetch-red-provincias.mjs';

const DATOS = new URL('../../src/TruckNavigator.Api/wwwroot/data/', import.meta.url);
const leer = (archivo) => JSON.parse(readFileSync(new URL(archivo, DATOS), 'utf8'));

test('una ruta nacional es arteria de motorway a secondary, con sus enlaces', () => {
  for (const highway of ['motorway', 'trunk', 'primary', 'secondary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link']) {
    assert.equal(esArteria({ highway, ref: 'RN 14' }), true, highway);
  }
  assert.equal(esArteria({ highway: 'primary', ref: 'N-12' }), true);
});

test('una ruta provincial es arteria sólo si es de clase trunk o primary', () => {
  for (const highway of ['motorway', 'trunk', 'primary', 'trunk_link', 'primary_link']) {
    assert.equal(esArteria({ highway, ref: 'RP 6' }), true, highway);
  }
  assert.equal(esArteria({ highway: 'secondary', ref: 'RP 24' }), false);
  assert.equal(esArteria({ highway: 'secondary_link', ref: 'P-24' }), false);
});

test('sin ref de ruta, de tierra, con hgv=no o tertiary, no es arteria', () => {
  assert.equal(esArteria({ highway: 'primary' }), false);
  assert.equal(esArteria({ highway: 'primary', ref: 'Colectora' }), false);
  assert.equal(esArteria({ highway: 'primary', ref: 'RN 14', surface: 'unpaved' }), false);
  assert.equal(esArteria({ highway: 'trunk', ref: 'RP 6', surface: 'ground' }), false);
  assert.equal(esArteria({ highway: 'trunk', ref: 'RN 9', hgv: 'no' }), false);
  assert.equal(esArteria({ highway: 'tertiary', ref: 'RN 14' }), false);
  assert.equal(esArteria({ highway: 'residential', ref: 'RP 6' }), false);
  assert.equal(esArteria({ ref: 'RN 14' }), false);
});

test('una ref con dos rutas vale por la nacional, esté donde esté', () => {
  assert.equal(esArteria({ highway: 'secondary', ref: 'RP 2;RN 14' }), true);
});

test('una altura útil va de 1,5 a 8 m, con punto o con coma', () => {
  assert.equal(alturaUtil({ maxheight: '4.5' }), 4.5);
  assert.equal(alturaUtil({ maxheight: '4,5' }), 4.5);
  assert.equal(alturaUtil({ maxheight: '3.5 m' }), 3.5);
  assert.equal(alturaUtil({ maxheight: '1.5' }), 1.5);
  assert.equal(alturaUtil({ maxheight: '8' }), 8);
});

test('lo que no es una altura de calle queda afuera', () => {
  for (const maxheight of ['1.4', '9', 'default', 'none', 'below_default', '8\'', '13\'6"', '', '4.5.1']) {
    assert.equal(alturaUtil({ maxheight }), null, maxheight);
  }
  assert.equal(alturaUtil({}), null);
  assert.equal(alturaUtil({ barrier: 'height_restrictor' }), null);
});

test('el rectángulo es el de servicio', () => {
  assert.deepEqual(RECTANGULO, [-61, -35.2, -53.5, -25.4]);
  assert.deepEqual(PROVINCIAS, ['AR-N', 'AR-W', 'AR-E', 'AR-S', 'AR-B', 'AR-H', 'AR-P']);
});

const adentro = ([lng, lat]) =>
  lng >= RECTANGULO[0] && lng <= RECTANGULO[2] && lat >= RECTANGULO[1] && lat <= RECTANGULO[3];

test('el índice dice cada provincia, su recuadro y su tamaño de verdad', () => {
  const indice = leer('provincias/indice.json');

  assert.deepEqual(indice.map((p) => p.codigo).sort(), [...PROVINCIAS].sort());

  for (const p of indice) {
    const [oeste, sur, este, norte] = p.bbox;
    assert.ok(oeste < este && sur < norte, p.codigo);
    assert.ok(adentro([oeste, sur]) && adentro([este, norte]), p.codigo);

    const bytes = statSync(new URL(`provincias/${p.codigo}-red.geojson`, DATOS)).size
      + statSync(new URL(`provincias/${p.codigo}-alturas.geojson`, DATOS)).size;
    assert.equal(p.bytes, bytes, p.codigo);
  }
});

for (const codigo of PROVINCIAS) {
  test(`${codigo}: la Red tiene la forma de la de CABA, dentro del rectángulo y del presupuesto`, () => {
    const archivo = `provincias/${codigo}-red.geojson`;
    const red = leer(archivo);
    const deCaba = leer('red-transito-pesado.geojson').features[0];

    assert.equal(red.type, 'FeatureCollection');
    assert.ok(red.features.length > 0);
    assert.ok(statSync(new URL(archivo, DATOS)).size < 2_000_000);

    for (const f of red.features) {
      assert.deepEqual(Object.keys(f.properties), Object.keys(deCaba.properties));
      assert.match(f.properties.osm, /^way\/\d+$/);
      assert.ok(f.properties.name === null || f.properties.name.length > 0);
      assert.equal(f.geometry.type, 'LineString');
      assert.ok(f.geometry.coordinates.length >= 2);
      assert.ok(f.geometry.coordinates.every(adentro), f.properties.osm);
    }
  });

  test(`${codigo}: los gálibos tienen la forma de los de CABA y una altura útil`, () => {
    const archivo = `provincias/${codigo}-alturas.geojson`;
    const alturas = leer(archivo);
    const deCaba = leer('alturas.geojson').features[0];

    assert.ok(statSync(new URL(archivo, DATOS)).size < 2_000_000);

    for (const f of alturas.features) {
      assert.deepEqual(Object.keys(f.properties), Object.keys(deCaba.properties));
      assert.ok(f.properties.metres >= 1.5 && f.properties.metres <= 8, f.properties.osm);
      assert.match(f.properties.osm, /^(way|node)\/\d+$/);
      assert.equal(f.geometry.type, 'Point');
      assert.ok(adentro(f.geometry.coordinates), f.properties.osm);
    }
  });
}

test('las arterias que el corredor necesita están: la RN 14 en Misiones, Corrientes y Entre Ríos', () => {
  for (const codigo of ['AR-N', 'AR-W', 'AR-E']) {
    const refs = leer(`provincias/${codigo}-red.geojson`).features.map((f) => f.properties.ref ?? '');
    assert.ok(refs.some((ref) => /\b(RN|N)[- ]?14\b/.test(ref)), codigo);
  }
});

test('el APK no los lleva: el teléfono se los pide al backend', () => {
  const csproj = readFileSync(new URL('../../src/TruckNavigator.Mobile/TruckNavigator.Mobile.csproj', import.meta.url), 'utf8');
  const exclude = /<MauiAsset Include="[^"]*wwwroot[^"]*"\s+Exclude="([^"]*)"/.exec(csproj)?.[1] ?? '';

  assert.match(exclude, /data\\provincias\\\*\*/);
  assert.match(exclude, /data\\donde\\\*\*/);
});
