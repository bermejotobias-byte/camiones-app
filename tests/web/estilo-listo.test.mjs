/**
 * Esperar el estilo del mapa sin el evento 'idle'. Desde el destello de la Red
 * (AD-66) el mapa repinta siempre y 'idle' no llega nunca: lo que esperaba
 * 'idle' —los lugares del arranque, la ruta, los reportes— no se dibujaba.
 *
 * Correr con:  node --test tests/web/
 */

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { cuandoCargueElEstilo, estiloCargado, ESPERA_DEL_ESTILO_MS } =
  await import('../../src/TruckNavigator.Api/wwwroot/js/mapa/estilo-listo.js');

/** Un mapa que no dispara 'idle' nunca, como el de la Red con su destello. */
function mapaSinIdle(cargado = false) {
  return { cargado, isStyleLoaded() { return this.cargado; }, once() { throw new Error('no se espera idle'); } };
}

test('con el estilo cargado corre en el acto', () => {
  const corridas = [];
  cuandoCargueElEstilo(mapaSinIdle(true), 'lugares', () => corridas.push('ya'));
  assert.deepEqual(corridas, ['ya']);
});

test('sin el estilo espera mirando, sin depender de idle, y corre cuando carga', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const mapa = mapaSinIdle(false);
    const corridas = [];
    cuandoCargueElEstilo(mapa, 'lugares', () => corridas.push('lugares'));
    mock.timers.tick(ESPERA_DEL_ESTILO_MS * 3);
    assert.deepEqual(corridas, []);
    mapa.cargado = true;
    mock.timers.tick(ESPERA_DEL_ESTILO_MS);
    assert.deepEqual(corridas, ['lugares']);
    mock.timers.tick(ESPERA_DEL_ESTILO_MS * 5);
    assert.deepEqual(corridas, ['lugares'], 'una sola vez');
  } finally {
    mock.timers.reset();
  }
});

test('gana el último pedido de cada cosa: uno viejo que esperaba no pisa al nuevo', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const mapa = mapaSinIdle(false);
    const corridas = [];
    cuandoCargueElEstilo(mapa, 'lugares', () => corridas.push('viejos'));
    cuandoCargueElEstilo(mapa, 'reportes', () => corridas.push('reportes'));
    cuandoCargueElEstilo(mapa, 'lugares', () => corridas.push('nuevos'));
    mapa.cargado = true;
    mock.timers.tick(ESPERA_DEL_ESTILO_MS);
    assert.deepEqual(corridas.sort(), ['nuevos', 'reportes']);

    // Uno que esperaba y otro que llega con el estilo ya cargado: el de ahora gana.
    mapa.cargado = false;
    cuandoCargueElEstilo(mapa, 'lugares', () => corridas.push('esperando'));
    mapa.cargado = true;
    cuandoCargueElEstilo(mapa, 'lugares', () => corridas.push('de ahora'));
    mock.timers.tick(ESPERA_DEL_ESTILO_MS * 2);
    assert.deepEqual(corridas.slice(2), ['de ahora']);
  } finally {
    mock.timers.reset();
  }
});

test('la promesa se resuelve cuando carga, también sin idle', async () => {
  const mapa = mapaSinIdle(false);
  setTimeout(() => { mapa.cargado = true; }, 50);
  await estiloCargado(mapa);
  assert.equal(mapa.cargado, true);
});

test('ningún módulo del mapa espera idle', () => {
  for (const archivo of ['js/map.js', 'js/layers.js', 'js/mapa/holograma.js']) {
    const codigo = readFileSync(new URL(`../../src/TruckNavigator.Api/wwwroot/${archivo}`, import.meta.url), 'utf8');
    assert.doesNotMatch(codigo, /once\(['"]idle['"]/, archivo);
  }
});
