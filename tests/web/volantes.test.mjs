/**
 * Los volantes: la nota de un lugar, de 0 a 5, como estrellas (GPS sobrio, 08/11/2026). Es la parte
 * de votos "apto" sobre el total, por cinco, con un decimal. Sin votos no hay nota (RF 3): un lugar
 * que nadie votó no tiene cero volantes, no tiene volantes.
 *
 * Correr con:  node --test tests/web/volantes.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// Un teléfono en español: sin idioma elegido, la web habla el del teléfono (i18n.js).
import './telefono-es.mjs';

import { notaEnVolantes, volantesMarkup } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/volantes.js';

test('la nota es la parte apta por cinco, con un decimal', () => {
  const a = notaEnVolantes({ suitable: 33, notSuitable: 5 });
  assert.equal(a.nota, 4.3);
  assert.equal(a.texto, '4,3');

  const b = notaEnVolantes({ suitable: 1, notSuitable: 0 });
  assert.equal(b.nota, 5);
  assert.equal(b.texto, '5');

  const c = notaEnVolantes({ suitable: 0, notSuitable: 4 });
  assert.equal(c.nota, 0);
  assert.equal(c.texto, '0');
});

test('cada volante sabe cuánto se llena', () => {
  assert.deepEqual(notaEnVolantes({ suitable: 33, notSuitable: 5 }).llenos, [1, 1, 1, 1, 0.3]);
  assert.deepEqual(notaEnVolantes({ suitable: 0, notSuitable: 4 }).llenos, [0, 0, 0, 0, 0]);
});

test('sin votos no hay volantes', () => {
  assert.equal(notaEnVolantes({ suitable: 0, notSuitable: 0 }), null);
  assert.equal(notaEnVolantes(null), null);
  assert.equal(volantesMarkup({ suitable: 0, notSuitable: 0 }), '');
  assert.equal(volantesMarkup(null), '');
});

test('el marcado dice la nota y cuántos votaron', () => {
  const html = volantesMarkup({ suitable: 33, notSuitable: 5 });

  assert.ok(html.includes('aria-label="4,3 de 5 volantes"'));
  assert.ok(html.includes('<b>4,3</b> de 5'));
  assert.ok(html.includes('38 camioneros'));

  const radios = [...html.matchAll(/--r: (\d+)%/g)].map((m) => m[1]);
  assert.deepEqual(radios, ['0', '0', '0', '0', '70'], 'el último volante lleva --r: 70%');
});

test('un solo voto dice camionero, y la línea de abajo va si se la pide', () => {
  assert.ok(volantesMarkup({ suitable: 1, notSuitable: 0 }).includes('1 camionero<'));
  assert.ok(volantesMarkup({ suitable: 1, notSuitable: 0 }, { sub: '12 como el tuyo lo recomiendan' }).includes('12 como el tuyo lo recomiendan'));
  assert.ok(!volantesMarkup({ suitable: 1, notSuitable: 0 }).includes('como el tuyo'));
});
