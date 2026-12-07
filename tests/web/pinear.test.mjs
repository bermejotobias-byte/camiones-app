// Pinear dos veces seguidas (19/11/2026, lo encontró el usuario): la app se quedaba con el primer pin.
// Dos causas: con la lista de rutas abierta el segundo pin no recalculaba, y la dirección del primero
// —el geocoder tarda hasta 15 s— volvía después y ponía el destino otra vez en el primer punto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { recalculaAlPinear, crearTurnos } from '../../src/TruckNavigator.Api/wwwroot/js/mapa/pinear.js';

test('un destino pineado recalcula en reposo, con la lista de rutas y con los detalles abiertos', () => {
  for (const stage of ['search', 'route', 'detalles']) {
    assert.equal(recalculaAlPinear({ which: 'destination', stage, hayOrigen: true }), true, stage);
  }
});

test('un origen pineado con la lista abierta también recalcula: la ruta de la lista ya no sale de ahí', () => {
  assert.equal(recalculaAlPinear({ which: 'origin', stage: 'route', hayOrigen: true }), true);
  assert.equal(recalculaAlPinear({ which: 'origin', stage: 'detalles', hayOrigen: true }), true);
});

test('no recalcula sin origen, armando un reparto, buscando ni en viaje', () => {
  assert.equal(recalculaAlPinear({ which: 'destination', stage: 'search', hayOrigen: false }), false);
  assert.equal(recalculaAlPinear({ which: 'stop', stage: 'delivery', hayOrigen: true }), false);
  assert.equal(recalculaAlPinear({ which: 'destination', stage: 'buscar', hayOrigen: true }), false);
  assert.equal(recalculaAlPinear({ which: 'destination', stage: 'navigation', hayOrigen: true }), false);
  // Un origen en reposo se fija y nada más, como siempre.
  assert.equal(recalculaAlPinear({ which: 'origin', stage: 'search', hayOrigen: true }), false);
});

test('sólo el último turno sigue vigente: lo que vuelve tarde de uno viejo no escribe', () => {
  const turnos = crearTurnos();
  const primero = turnos.nuevo();
  const segundo = turnos.nuevo();
  assert.equal(turnos.vigente(primero), false);
  assert.equal(turnos.vigente(segundo), true);
});

test('navigate.js guarda el turno del pin y el de la ruta, y pregunta antes de escribir', () => {
  const js = fs.readFileSync(new URL('../../src/TruckNavigator.Api/wwwroot/js/views/navigate.js', import.meta.url), 'utf8');
  const pin = js.slice(js.indexOf('async function setPointFromMap'), js.indexOf('async function locate'));
  assert.match(pin, /turnosDePin\.nuevo\(\)/);
  assert.match(pin, /if \(!turnosDePin\.vigente\(turno\)\) return;/);
  assert.match(pin, /recalculaAlPinear\(/);
  assert.doesNotMatch(pin, /stage === 'search' && origin/, 'la regla vieja dejaba sin recalcular con la lista abierta');

  const calc = js.slice(js.indexOf('async function calculate'), js.indexOf('function arrancarViaje'));
  assert.match(calc, /turnosDeRuta\.nuevo\(\)/);
  assert.match(calc, /if \(!turnosDeRuta\.vigente\(turno\)\) return;/);
});
