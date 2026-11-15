/**
 * La ruta del viaje como cinta turquesa (boceto B2 aprobado el 15/11/2026):
 * brillo suave, contorno negro finito, relieve sin blanco y chevrones.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { capasDeLaRuta, capaDeChevrones, IMAGEN_CHEVRON, CAPAS_DE_LA_CINTA } =
  await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/cinta.js');
const { ANCHO_DE_RUTA } = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/estilo-mapa.js');
const { anclaDeLaRed } = await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/red.js');

const COLORES = { ruta: '#19e6d4', luz: '#9ffbf1', sombra: '#0b9a8e', canto: '#04080c' };
const capas = capasDeLaRuta(COLORES);
const porId = Object.fromEntries(capas.map((c) => [c.id, c]));

const paradas = (expr) => {
  assert.deepEqual(expr.slice(0, 3), ['interpolate', ['exponential', 1.4], ['zoom']], 'el zoom va en el nivel superior');
  const pares = {};
  for (let i = 3; i < expr.length; i += 2) pares[expr[i]] = expr[i + 1];
  return pares;
};
const ZOOMS = [13, 15, 17, 19];

test('la cinta se apila de abajo arriba: brillo, contorno, turquesa, sombra y luz', () => {
  assert.deepEqual(capas.map((c) => c.id), ['route-brillo', 'route-casing', 'route-line', 'route-sombra', 'route-luz']);
  assert.deepEqual(CAPAS_DE_LA_CINTA, [...capas.map((c) => c.id), 'route-flechas']);
  for (const c of capas) assert.equal(c.source, 'route', c.id);
});

test('ningún blanco en la cinta: el relieve es de la misma turquesa, más clara y más oscura', () => {
  for (const c of capas) assert.notEqual(c.paint['line-color'].toLowerCase(), '#ffffff', c.id);
  assert.equal(porId['route-line'].paint['line-color'], COLORES.ruta);
  assert.equal(porId['route-brillo'].paint['line-color'], COLORES.ruta);
  assert.equal(porId['route-luz'].paint['line-color'], COLORES.luz);
  assert.equal(porId['route-sombra'].paint['line-color'], COLORES.sombra);
});

test('el contorno es negro y finito: menos de un píxel por lado, en todo zoom', () => {
  const canto = porId['route-casing'];
  assert.equal(canto.paint['line-color'], COLORES.canto);
  assert.equal(canto.paint['line-opacity'], undefined, 'opaco: tiene que cortar la Red donde se cruzan');
  const linea = paradas(porId['route-line'].paint['line-width']);
  const borde = paradas(canto.paint['line-width']);
  for (const z of ZOOMS) {
    const porLado = (borde[z] - linea[z]) / 2;
    assert.ok(porLado > 0.5 && porLado < 1, `zoom ${z}: ${porLado} px por lado`);
  }
});

test('la turquesa tiene el ancho de siempre de la ruta', () => {
  assert.deepEqual(porId['route-line'].paint['line-width'], ANCHO_DE_RUTA.linea);
});

test('el relieve: la luz a un lado y la sombra al otro, adentro de la cinta y difuminadas', () => {
  const linea = paradas(ANCHO_DE_RUTA.linea);
  for (const [id, signo] of [['route-luz', -1], ['route-sombra', 1]]) {
    const p = porId[id].paint;
    const desplazo = paradas(p['line-offset']);
    const ancho = paradas(p['line-width']);
    const blur = paradas(p['line-blur']);
    for (const z of ZOOMS) {
      assert.equal(Math.sign(desplazo[z]), signo, `${id} en ${z}`);
      // El borde de afuera del filete no se sale de la cinta.
      assert.ok(Math.abs(desplazo[z]) + ancho[z] / 2 <= linea[z] / 2 + 1e-9, `${id} se sale en ${z}`);
      assert.ok(blur[z] < ancho[z], `${id}: el blur se come la línea en ${z}`);
    }
    assert.ok(p['line-opacity'] > 0 && p['line-opacity'] < 1, id);
  }
});

test('el brillo es más ancho que la cinta y está difuminado', () => {
  const p = porId['route-brillo'].paint;
  const linea = paradas(ANCHO_DE_RUTA.linea);
  const ancho = paradas(p['line-width']);
  const blur = paradas(p['line-blur']);
  for (const z of ZOOMS) {
    assert.ok(ancho[z] > linea[z] * 2, `zoom ${z}`);
    assert.ok(blur[z] < ancho[z], `zoom ${z}`);
  }
  assert.ok(p['line-opacity'] < 0.6);
});

test('los chevrones siguen la ruta, apoyados en el piso y más chicos que la cinta', () => {
  const c = capaDeChevrones();
  assert.equal(c.id, 'route-flechas');
  assert.equal(c.type, 'symbol');
  assert.equal(c.source, 'route');
  assert.equal(c.layout['symbol-placement'], 'line');
  assert.equal(c.layout['icon-image'], IMAGEN_CHEVRON);
  assert.equal(c.layout['icon-rotation-alignment'], 'map');
  assert.equal(c.layout['icon-pitch-alignment'], 'map');
  assert.equal(c.layout['icon-allow-overlap'], true);
  assert.equal(c.layout['icon-ignore-placement'], true, 'no le sacan lugar a los nombres de calle');
  // La imagen mide 12 px de alto a tamaño 1: el chevron queda en tres cuartos de la cinta.
  const tam = paradas(c.layout['icon-size']);
  const linea = paradas(ANCHO_DE_RUTA.linea);
  for (const z of ZOOMS) assert.ok(Math.abs(tam[z] * 12 - linea[z] * 0.75) < 1e-9, `zoom ${z}`);
});

test('la Red se apila debajo del brillo de la ruta, no entre el brillo y la cinta', () => {
  const hay = (ids) => (id) => ids.includes(id);
  assert.equal(anclaDeLaRed(hay(['route-brillo', 'route-casing', 'calles-nombre'])), 'route-brillo');
  assert.equal(anclaDeLaRed(hay(['route-casing', 'calles-nombre'])), 'route-casing');
});

test('los colores de la cinta son tokens de app.css, de noche y de día, y la ruta es turquesa', () => {
  const css = readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');
  for (const token of ['--gps-ruta', '--gps-ruta-luz', '--gps-ruta-sombra', '--gps-ruta-canto']) {
    const valores = [...css.matchAll(new RegExp(`${token}:\\s*(#[0-9a-f]{6})`, 'gi'))].map((m) => m[1]);
    assert.ok(valores.length >= 2, `${token}: noche y día`);
  }
  // Turquesa, no el celeste de la Red: el matiz va entre 165° y 185°.
  for (const [, hex] of css.matchAll(/--gps-ruta:\s*(#[0-9a-f]{6})/gi)) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = max === g ? 60 * ((b - r) / (max - min)) + 120 : max === b ? 60 * ((r - g) / (max - min)) + 240 : 60 * ((g - b) / (max - min));
    if (h < 0) h += 360;
    assert.ok(h >= 165 && h <= 185, `${hex}: matiz ${h.toFixed(0)}°`);
  }
});
