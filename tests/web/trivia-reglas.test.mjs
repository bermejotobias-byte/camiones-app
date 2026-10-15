/**
 * Las reglas de la Trivia del camionero del lado de la pantalla (spec §3, §4 y §7).
 * Los mismos números que el servidor (Domain/Juegos/Trivia.cs); acá sólo se dibuja.
 *
 * Correr con:  node --test tests/web/
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import * as R from '../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/reglas.js';

// platform.js decide al cargarse si está adentro de la cáscara: se le arma el mismo andamio.
globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };

test('cinco ruedas, veinte segundos y veinticuatro horas', () => {
  assert.equal(R.RUEDAS, 5);
  assert.equal(R.SEGUNDOS, 20);
  assert.equal(R.VUELTA_MS, 24 * 60 * 60 * 1000);
});

test('las diez categorías con los colores de la spec, ninguno rojo ni verde', () => {
  assert.deepEqual(
    Object.entries(R.CATEGORIAS).map(([k, c]) => [k, c.color]),
    [
      ['Rutas', '#1f86ad'], ['Senales', '#d9631d'], ['Mecanica', '#5a6b7c'], ['Marcas', '#2f62c4'],
      ['Geografia', '#158b8b'], ['Futbol', '#5552d6'], ['Argentina', '#c7457f'], ['Historia', '#94653f'],
      ['Oficio', '#a443b8'], ['CualEs', '#7f55d1']
    ]);
  for (const c of Object.values(R.CATEGORIAS)) {
    assert.notEqual(c.color, '#43c98b');
    assert.notEqual(c.color, '#f0736a');
    assert.ok(c.nombre && c.sombra && c.tiempo && c.icono);
  }
});

test('las estrellas son las del servidor: 90, 70 y 40 por ciento', () => {
  const casos = [[10, 10, 3], [9, 10, 3], [8, 10, 2], [7, 10, 2], [6, 10, 1], [4, 10, 1], [3, 10, 0], [0, 0, 0], [15, 20, 2], [3, 4, 2]];
  for (const [c, r, e] of casos) assert.equal(R.estrellas(c, r), e, `${c} de ${r}`);
});

test('el título del final sigue a las estrellas', () => {
  assert.deepEqual([3, 2, 1, 0].map(R.tituloDelFin), ['¡QUÉ PARTIDA!', '¡MUY BIEN!', '¡BIEN AHÍ!', '¡A LA PRÓXIMA!']);
  assert.deepEqual([3, 2, 1, 0].map(R.estrellasEnPalabras),
    ['tres estrellas de tres', 'dos estrellas de tres', 'una estrella de tres', 'sin estrellas']);
});

test('el reloj es el del servidor, corrido por lo que pasó desde que llegó', () => {
  const reloj = R.relojDelServidor('2026-10-07T15:00:00Z', 1_000);
  const real = Date.now;
  try {
    Date.now = () => 4_500;
    assert.equal(reloj(), Date.parse('2026-10-07T15:00:00Z') + 3_500);
  } finally {
    Date.now = real;
  }
});

test('los segundos que quedan se redondean para arriba y no bajan de cero', () => {
  const vence = '2026-10-07T15:00:20Z';
  const t0 = Date.parse('2026-10-07T15:00:00Z');
  assert.equal(R.segundosQueQuedan(vence, t0), 20);
  assert.equal(R.segundosQueQuedan(vence, t0 + 100), 20);
  assert.equal(R.segundosQueQuedan(vence, t0 + 19_100), 1);
  assert.equal(R.segundosQueQuedan(vence, t0 + 20_000), 0);
  assert.equal(R.segundosQueQuedan(vence, t0 + 99_000), 0);
  assert.equal(R.fraccionQueQueda(vence, t0 + 5_000), 0.75);
  assert.equal(R.fraccionQueQueda(vence, t0 + 50_000), 0);
});

test('lo que falta para una rueda se lee como en el prototipo', () => {
  const h = 3_600_000, m = 60_000;
  assert.equal(R.faltaTexto(18 * h + 42 * m + 5_000), 'en 18 h 42 min');
  assert.equal(R.faltaTexto(15 * h + 2 * m), 'en 15 h 02 min');
  assert.equal(R.faltaTexto(24 * h - 1_000), 'en 23 h 59 min');
  assert.equal(R.faltaTexto(42 * m), 'en 42 min');
  assert.equal(R.faltaTexto(30_000), 'en menos de un minuto');
  assert.equal(R.faltaTexto(-5), 'ya');
});

test('la rueda que vuelve se nombra por su lugar', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(R.ordinalDeRueda), ['LA PRIMERA', 'LA SEGUNDA', 'LA TERCERA', 'LA CUARTA', 'LA QUINTA']);
});

test('los dos patrones de la trivia son propios', async () => {
  const { VIBRACION } = await import('../../src/TruckNavigator.Api/wwwroot/js/platform.js');
  const otros = Object.entries(VIBRACION).filter(([k]) => k !== 'acierto' && k !== 'pinchazo').map(([, v]) => v.join(','));
  assert.ok(Array.isArray(VIBRACION.acierto) && Array.isArray(VIBRACION.pinchazo));
  assert.notEqual(VIBRACION.acierto.join(','), VIBRACION.pinchazo.join(','));
  assert.ok(!otros.includes(VIBRACION.acierto.join(',')));
  assert.ok(!otros.includes(VIBRACION.pinchazo.join(',')));
});

test('sin un pedido en vuelo, terminar sale en el acto', async () => {
  let llamadas = 0;
  const terminar = R.despuesDe(null, () => { llamadas++; return Promise.resolve('fin'); });
  assert.equal(llamadas, 1);
  assert.equal(await terminar, 'fin');
});

test('con un pedido en vuelo, terminar espera a que vuelva y no sale en paralelo', async () => {
  let soltar;
  const enVuelo = new Promise((ok) => { soltar = ok; });
  const orden = [];
  const terminar = R.despuesDe(enVuelo, () => { orden.push('terminar'); return Promise.resolve(); });
  await Promise.resolve();
  assert.deepEqual(orden, []);
  orden.push('volvió la respuesta');
  soltar({ correcta: true });
  await terminar;
  assert.deepEqual(orden, ['volvió la respuesta', 'terminar']);
});

test('si el pedido en vuelo falla, terminar sale igual', async () => {
  let fallar;
  const enVuelo = new Promise((_, mal) => { fallar = mal; });
  let llamadas = 0;
  const terminar = R.despuesDe(enVuelo, () => { llamadas++; return Promise.resolve(); });
  fallar(new Error('sin red'));
  await terminar;
  assert.equal(llamadas, 1);
});
