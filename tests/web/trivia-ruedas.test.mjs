/**
 * Las ruedas de la trivia, las vidas (spec §4): cuatro dibujos con la estética de los
 * íconos del zócalo —cubierta negra, llanta plateada— y cuál va según el reloj.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { estadoDeRueda, rueda, filaDeRuedas } from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/ruedas.js';

const AHORA = Date.parse('2026-10-07T15:00:00Z');
const H = 3_600_000;

test('una rueda inflada, o una que ya volvió, está inflada', () => {
  assert.deepEqual(estadoDeRueda({ inflada: true, vuelveAt: null }, AHORA), { estado: 'inflada' });
  assert.deepEqual(estadoDeRueda({ inflada: false, vuelveAt: new Date(AHORA - 1).toISOString() }, AHORA), { estado: 'inflada' });
});

test('una pinchada vuelve llenando su anillo en 24 horas', () => {
  const recien = estadoDeRueda({ inflada: false, vuelveAt: new Date(AHORA + 24 * H).toISOString() }, AHORA);
  const mitad = estadoDeRueda({ inflada: false, vuelveAt: new Date(AHORA + 12 * H).toISOString() }, AHORA);
  assert.deepEqual(recien, { estado: 'volviendo', progreso: 0 });
  assert.deepEqual(mitad, { estado: 'volviendo', progreso: 0.5 });
});

test('la inflada es cubierta negra y llanta plateada, y gira', () => {
  const svg = rueda('inflada', 32);
  assert.match(svg, /#1c1f23/);
  assert.match(svg, /#c3ccd4/);
  assert.match(svg, /rueda-girar 9s/);
  assert.match(svg, /width="32" height="32"/);
});

test('la que se pincha tiembla y pierde aire en rojo', () => {
  const svg = rueda('pinchandose', 32);
  assert.match(svg, /rueda-temblar/);
  assert.match(svg, /rueda-soplo/);
  assert.match(svg, /#f0736a/);
});

test('la pinchada está quieta y la que vuelve late con su anillo celeste', () => {
  assert.doesNotMatch(rueda('pinchada', 32), /animation/);
  const vuelve = rueda('volviendo', 32, 0.75);
  assert.match(vuelve, /#35b8e8/);
  assert.match(vuelve, /rueda-latir/);
  assert.match(vuelve, /stroke-dasharray="68\.8 91\.7"/);
});

test('todas llevan la clase que apaga el movimiento', () => {
  for (const e of ['inflada', 'pinchandose', 'pinchada', 'volviendo']) assert.match(rueda(e), /class="rueda-anim"/);
});

test('la fila de la partida: infladas, y la recién pinchada al lado', () => {
  const ruedas = [
    { inflada: true, vuelveAt: null }, { inflada: true, vuelveAt: null }, { inflada: true, vuelveAt: null },
    { inflada: false, vuelveAt: new Date(AHORA + 4 * H).toISOString() },
    { inflada: false, vuelveAt: new Date(AHORA + 24 * H).toISOString() }
  ];
  const fila = filaDeRuedas(ruedas, AHORA, { pinchandose: true });
  const dibujos = fila.match(/<svg[\s\S]*?<\/svg>/g);
  assert.equal(dibujos.length, 5);
  assert.match(dibujos[3], /rueda-temblar/, 'la recién pinchada va pegada a las infladas');
  assert.doesNotMatch(dibujos[4], /rueda-temblar|rueda-latir/);
  assert.match(fila, /tv-menos/);
});

test('la fila del inicio dibuja el anillo de lo que vuelve', () => {
  const fila = filaDeRuedas([{ inflada: true, vuelveAt: null }, { inflada: false, vuelveAt: new Date(AHORA + 6 * H).toISOString() }], AHORA, { anillo: true, tam: 40 });
  assert.match(fila, /rueda-latir/);
  assert.match(fila, /width="40"/);
});
