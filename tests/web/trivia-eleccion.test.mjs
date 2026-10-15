/**
 * Lo que la tarjeta de la trivia en Juegos le pasa a la partida, y la tarjeta que se abre
 * sola al volver del final.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as E from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js';

test('la elección se toma una vez, y es una copia', () => {
  const original = { dificultad: 'Dificil', categorias: ['Rutas'] };
  E.guardarEleccion(original);
  original.categorias.push('Marcas');
  assert.deepEqual(E.tomarEleccion(), { dificultad: 'Dificil', categorias: ['Rutas'] });
  assert.equal(E.tomarEleccion(), null);
});

test('la tarjeta que se abre al volver se toma una vez', () => {
  E.abrirAlVolver('trivia');
  assert.equal(E.tomarAbrir(), 'trivia');
  assert.equal(E.tomarAbrir(), null);
});
