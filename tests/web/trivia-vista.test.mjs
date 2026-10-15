/**
 * La vista de la trivia montada sobre un anfitrión falso, con el reloj simulado y `api`
 * reemplazado: lo que se fija acá es cuándo arranca una partida. Sólo con un toque detrás
 * (montarla desde la tarjeta de Juegos, REINTENTAR); nunca sola, porque el reloj de la
 * pregunta correría sin nadie mirando y pincharía una rueda.
 *
 * Correr con:  node --test tests/web/
 */

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// platform.js decide al cargarse si está adentro de la cáscara: se le arma el mismo andamio.
globalThis.window = { HybridWebView: { SendRawMessage() {} } };
globalThis.location = { hostname: '0.0.0.0' };
globalThis.matchMedia = () => ({ matches: true });
globalThis.document = { activeElement: null, dispatchEvent() {} };

const { api } = await import('../../src/TruckNavigator.Api/wwwroot/js/api.js');
const { triviaView } = await import('../../src/TruckNavigator.Api/wwwroot/js/views/trivia.js');
const { tomarAbrir } = await import('../../src/TruckNavigator.Api/wwwroot/js/juegos/trivia/eleccion.js');

const AHORA = Date.parse('2026-10-15T15:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const pinchadas = () => Array.from({ length: 5 }, (_, i) => ({ inflada: false, vuelveAt: iso(AHORA + 1000 + i * 3_600_000) }));
const unaInflada = () => [{ inflada: true, vuelveAt: null }, ...pinchadas().slice(1)];
const PREGUNTA = {
  id: 'q1', numero: 1, categoria: 'Geografia', nivel: 'Media', texto: '¿Capital de Chubut?', escribible: true,
  opciones: null, foto: null, pistas: 3, pistasDadas: [], pistasHoy: 3,
  dadaAt: iso(AHORA), venceAt: iso(AHORA + 30_000), ahora: iso(AHORA)
};

const anfitrion = () => ({
  className: '', innerHTML: '',
  addEventListener() {}, removeEventListener() {},
  querySelector: () => null, querySelectorAll: () => []
});

/** Deja correr las promesas pendientes (el reloj simulado no toca setImmediate). */
const vaciar = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

function simular(estados) {
  const pedidos = [];
  const originales = { ...api };
  api.trivia = async () => { pedidos.push('trivia'); return estados.shift(); };
  api.progressTracks = async () => [];
  api.triviaEmpezar = async (eleccion) => {
    pedidos.push(`empezar ${JSON.stringify(eleccion)}`);
    return { partidaId: 'P1', ruedas: unaInflada(), pregunta: PREGUNTA, ahora: iso(AHORA) };
  };
  api.triviaTerminar = async () => { pedidos.push('terminar'); return {}; };
  return { pedidos, restaurar: () => Object.assign(api, originales) };
}

test('una rueda que vuelve mirando "sin ruedas" no arranca la partida sola: vuelve a Juegos con la tarjeta de la trivia abierta', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: AHORA });
  const { pedidos, restaurar } = simular([
    { ruedas: pinchadas(), infladas: 0, proximaRuedaAt: iso(AHORA + 1000), categorias: [], eleccion: null, ahora: iso(AHORA) },
    { ruedas: unaInflada(), infladas: 1, proximaRuedaAt: iso(AHORA + 3_601_000), categorias: [], eleccion: null, ahora: iso(AHORA + 1000) }
  ]);
  const idas = [];
  const host = anfitrion();
  tomarAbrir();

  const desmontar = triviaView(host, { go: (ruta) => idas.push(ruta) });
  await vaciar();
  assert.match(host.innerHTML, /Te quedaste sin ruedas/);

  t.mock.timers.tick(1250);
  await vaciar();

  assert.deepEqual(idas, ['juegos']);
  assert.equal(tomarAbrir(), 'trivia');
  assert.equal(pedidos.filter((p) => p.startsWith('empezar')).length, 0, `arrancó sola: ${pedidos.join(', ')}`);

  desmontar();
  restaurar();
});

test('al montarse con una rueda inflada arranca la partida con la elección del servidor: ahí hubo un toque', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: AHORA });
  const { pedidos, restaurar } = simular([
    { ruedas: unaInflada(), infladas: 1, proximaRuedaAt: null, categorias: [], eleccion: { dificultad: 'Media', categorias: ['Geografia'] }, ahora: iso(AHORA) }
  ]);
  const host = anfitrion();

  const desmontar = triviaView(host, { go: () => {} });
  await vaciar();

  assert.deepEqual(pedidos, ['trivia', 'empezar {"dificultad":"Media","categorias":["Geografia"]}']);
  assert.match(host.innerHTML, /tv-partida/);

  desmontar();
  await vaciar();
  restaurar();
});
