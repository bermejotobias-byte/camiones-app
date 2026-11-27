// Los pines del origen y del destino (19/11/2026): gotas como las de la referencia del usuario, en
// lugar de los círculos con A y B. Se prueba el marcado; el anclaje lo pone map.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';
import fs from 'node:fs';
import { pinDeViaje, PUNTA_DEL_PIN } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/pines.js';

test('origen y destino son gotas, sin letra adentro', () => {
  for (const tipo of ['origen', 'destino']) {
    const html = pinDeViaje(tipo);
    assert.match(html, /class="pin-gota pin-gota-[a-z]+"/);
    assert.match(html, /<svg[^>]*viewBox="0 0 40 52"/);
    assert.match(html, /<path class="pin-gota-cuerpo"/);
    assert.match(html, /<circle class="pin-gota-ojo"/);
    assert.doesNotMatch(html, />[AB]</, 'la letra se va: el pin ya dice qué es por su forma y su color');
  }
});

test('cada uno dice qué es para el lector de pantalla', () => {
  assert.match(pinDeViaje('origen'), /aria-label="Origen"/);
  assert.match(pinDeViaje('destino'), /aria-label="Destino"/);
});

test('la punta de la gota cae sobre el punto: lo que sobra abajo es la sombra', () => {
  // La gota termina en y=46 de 52; con 44 px de alto sobran 6 · 44/52 ≈ 5 px.
  assert.equal(PUNTA_DEL_PIN, 5);
  assert.match(pinDeViaje('origen'), /L20 46|20 46/);
});

test('ni rojo ni verde: el destino no compite con el gálibo que no pasa', () => {
  const css = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/app.css', import.meta.url), 'utf8');
  const bloque = css.slice(css.indexOf('/* Los pines del viaje'), css.indexOf('/* Fin de los pines del viaje */'));
  assert.ok(bloque.length > 0, 'falta el bloque de los pines en app.css');
  assert.doesNotMatch(bloque, /--danger|--ok|--origin|--destination|#f0736a|#43c98b/);
});

test('map.js usa los pines nuevos con el anclaje abajo', () => {
  const js = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/map.js', import.meta.url), 'utf8');
  assert.match(js, /pinGota\('origen'\)/);
  assert.match(js, /pinGota\('destino'\)/);
  assert.match(js, /pinDeViaje\(tipo\)/);
  assert.match(js, /anchor: 'bottom', offset: \[0, PUNTA_DEL_PIN\]/);
  assert.doesNotMatch(js, /'pin-origin', 'A'/);
});
